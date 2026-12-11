import { Router, Response } from 'express';
import {
  getDb,
  saveDb,
  saveDbLocalOnly,
  getTodayStr,
  calculateAttendanceStatus,
  enrichAttendance,
  normalizeIsoDateTime,
  logAudit,
  createNotification,
} from '../db';
import { authenticate, requireRole, AuthenticatedRequest } from '../auth';
import { AttendanceRecord } from '../types';
import {
  isTiDBConfigured,
  upsertAttendanceInTiDB,
  getAttendanceForUserDateFromTiDB,
  getOpenPastAttendanceFromTiDB,
  getAttendanceHistoryForUserFromTiDB,
  getAllAttendanceFromTiDB,
} from '../tidb';

const router = Router();

function mergeAttendanceRecord(db: ReturnType<typeof getDb>, rec: AttendanceRecord): AttendanceRecord {
  const idx = db.attendance.findIndex(
    (a) => a.id === rec.id || (a.user_id === rec.user_id && a.work_date === rec.work_date)
  );
  if (idx >= 0) {
    db.attendance[idx] = rec;
    return db.attendance[idx];
  }
  db.attendance.unshift(rec);
  return rec;
}

/**
 * Persist an attendance change locally (<1ms) and sync directly to TiDB Cloud
 * so serverless deployments never lose check-in / check-out state on refresh.
 */
async function persistAttendanceDirect(record: AttendanceRecord): Promise<void> {
  const db = getDb();
  saveDbLocalOnly(db);
  await Promise.race([
    upsertAttendanceInTiDB(record).catch((err) => {
      console.warn('[TiDB] Direct attendance upsert warning:', err?.message || err);
      return false;
    }),
    new Promise((resolve) => setTimeout(resolve, 8000)),
  ]);
}

// POST /api/attendance/check-in
router.post('/check-in', authenticate, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const db = getDb();
  const userId = req.user!.id;
  const today = getTodayStr();

  // 1. Check TiDB + memory for existing session today (prevent duplicate check-ins per day)
  if (isTiDBConfigured()) {
    const tidbExisting = await getAttendanceForUserDateFromTiDB(userId, today);
    if (tidbExisting) {
      mergeAttendanceRecord(db, tidbExisting);
    }
  }

  const existing = db.attendance.find(
    (a) => a.user_id === userId && a.work_date === today
  );

  if (existing) {
    if (existing.check_out) {
      res.status(400).json({
        success: false,
        message: 'You have already completed attendance checkout for today.',
      });
      return;
    }
    res.status(400).json({
      success: false,
      message: 'You are already checked in for today.',
      attendance: enrichAttendance(existing),
    });
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();

  // Evaluate late status against company settings
  const { status, isLate } = calculateAttendanceStatus(now, db.company_settings);

  const newRecord: AttendanceRecord = {
    id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    user_id: userId,
    work_date: today,
    check_in: nowIso,
    check_out: null,
    total_minutes: 0,
    status,
    notes: isLate ? `Late arrival (checked in after grace window)` : undefined,
    ip_address: req.ip || '127.0.0.1',
    created_at: nowIso,
    updated_at: nowIso,
  };

  db.attendance.unshift(newRecord);
  await persistAttendanceDirect(newRecord);

  // Notify admins and manager in real-time
  const recipients = db.users.filter(
    (u) => u.role === 'admin' || (req.user!.manager_id && u.id === req.user!.manager_id)
  );
  recipients.forEach((recipient) => {
    createNotification(
      recipient.id,
      'Attendance Clock-In',
      `${req.user!.name} checked in for ${today} (${status === 'late' ? 'Late Arrival' : 'On Time'}).`,
      status === 'late' ? 'warning' : 'info',
      '/admin/attendance'
    );
  });

  logAudit(
    { id: req.user!.id, name: req.user!.name },
    'ATTENDANCE_CHECK_IN',
    'ATTENDANCE',
    newRecord.id,
    { work_date: today, check_in: nowIso, status },
    req.ip || '127.0.0.1'
  );

  res.status(201).json({
    success: true,
    message: isLate
      ? 'Checked in successfully. Note: Marked as Late arrival based on company policy.'
      : 'Checked in successfully. Have a productive day at BUILDREX!',
    attendance: enrichAttendance(newRecord),
  });
});

// POST /api/attendance/check-out
router.post('/check-out', authenticate, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const db = getDb();
  const userId = req.user!.id;
  const today = getTodayStr();

  // Find active session strictly for today (sync from TiDB first so cross-lambda check-out works)
  if (isTiDBConfigured()) {
    const tidbToday = await getAttendanceForUserDateFromTiDB(userId, today);
    if (tidbToday) {
      mergeAttendanceRecord(db, tidbToday);
    }
  }

  let record = db.attendance.find(
    (a) => a.user_id === userId && a.work_date === today
  );

  if (!record) {
    res.status(400).json({
      success: false,
      message: 'No active check-in record found for today. Please check in first.',
    });
    return;
  }

  if (record.check_out) {
    res.status(400).json({
      success: false,
      message: 'You have already checked out for today.',
      attendance: enrichAttendance(record),
    });
    return;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const checkInIso = normalizeIsoDateTime(record.check_in) || record.check_in;
  const checkInTime = new Date(checkInIso);
  const diffMs = isNaN(checkInTime.getTime()) ? 60000 : Math.max(0, now.getTime() - checkInTime.getTime());
  const totalMinutes = Math.max(1, Math.round(diffMs / (1000 * 60)));

  record.check_in = checkInIso;
  record.check_out = nowIso;
  record.total_minutes = totalMinutes;
  record.updated_at = nowIso;

  // Determine if half-day if minutes below threshold
  const halfDayThreshold = db.company_settings.half_day_minutes || 240;
  if (totalMinutes < halfDayThreshold && record.status === 'present') {
    record.status = 'half_day';
    record.notes = (record.notes ? record.notes + '; ' : '') + 'Shift under 4 hours (Half Day)';
  }

  // Persist immediately locally and directly to TiDB Cloud
  await persistAttendanceDirect(record);

  // Notify admins and manager in real-time
  const checkoutRecipients = db.users.filter(
    (u) => u.role === 'admin' || (req.user!.manager_id && u.id === req.user!.manager_id)
  );
  checkoutRecipients.forEach((recipient) => {
    createNotification(
      recipient.id,
      'Attendance Clock-Out',
      `${req.user!.name} checked out. Recorded duration: ${(totalMinutes / 60).toFixed(1)} hrs.`,
      'info',
      '/admin/attendance'
    );
  });

  logAudit(
    { id: req.user!.id, name: req.user!.name },
    'ATTENDANCE_CHECK_OUT',
    'ATTENDANCE',
    record.id,
    { work_date: today, check_out: nowIso, total_minutes: totalMinutes, status: record.status },
    req.ip || '127.0.0.1'
  );

  res.json({
    success: true,
    message: 'Checked out successfully. Today\'s working duration has been recorded.',
    attendance: enrichAttendance(record),
  });
});

// GET /api/attendance/today
router.get('/today', authenticate, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const db = getDb();
  const userId = req.user!.id;
  const today = getTodayStr();

  // Sync past open sessions & today's attendance directly from TiDB Cloud when configured
  let tidbToday: AttendanceRecord | null | undefined = undefined;
  if (isTiDBConfigured()) {
    const [todayRow, openPastRows] = await Promise.all([
      getAttendanceForUserDateFromTiDB(userId, today),
      getOpenPastAttendanceFromTiDB(userId, today),
    ]);
    tidbToday = todayRow;
    if (openPastRows && openPastRows.length > 0) {
      openPastRows.forEach((row) => mergeAttendanceRecord(db, row));
    }
    if (tidbToday) {
      mergeAttendanceRecord(db, tidbToday);
    } else if (tidbToday === null) {
      // TiDB confirmed no record exists for today; clear any stale in-memory entry
      db.attendance = db.attendance.filter((a) => !(a.user_id === userId && a.work_date === today));
    }
  }

  // Auto-close any unclosed sessions from previous days so stale check-ins never block today
  const danglingPastRecords = db.attendance.filter(
    (a) => a.user_id === userId && a.work_date < today && !a.check_out
  );
  if (danglingPastRecords.length > 0) {
    const nowMs = Date.now();
    for (const d of danglingPastRecords) {
      const checkInIso = normalizeIsoDateTime(d.check_in) || d.check_in;
      const inDate = new Date(checkInIso);
      const inMs = isNaN(inDate.getTime()) ? nowMs - 8 * 60 * 60 * 1000 : inDate.getTime();
      const autoOutMs = Math.min(nowMs, inMs + 8 * 60 * 60 * 1000);
      d.check_in = checkInIso;
      d.check_out = new Date(autoOutMs).toISOString();
      d.total_minutes = Math.max(1, Math.round((autoOutMs - inMs) / (1000 * 60)));
      if (!d.notes || !d.notes.includes('Auto-closed shift')) {
        d.notes = (d.notes ? d.notes + '; ' : '') + 'Auto-closed shift';
      }
      d.updated_at = new Date(nowMs).toISOString();
      await upsertAttendanceInTiDB(d).catch(() => {});
    }
    saveDbLocalOnly(db);
  }

  // Strictly look for today's attendance record
  const record = tidbToday !== undefined
    ? tidbToday
    : db.attendance.find((a) => a.user_id === userId && a.work_date === today) || null;

  // Compute live duration if currently checked in
  let currentDurationMinutes = 0;
  if (record) {
    if (record.check_out) {
      currentDurationMinutes = record.total_minutes;
    } else {
      const checkInIso = normalizeIsoDateTime(record.check_in) || record.check_in;
      const start = new Date(checkInIso).getTime();
      const now = Date.now();
      currentDurationMinutes = isNaN(start) ? 0 : Math.max(0, Math.round((now - start) / (1000 * 60)));
    }
  }

  res.json({
    success: true,
    work_date: today,
    record: record ? enrichAttendance(record) : null,
    current_duration_minutes: currentDurationMinutes,
    status_summary: !record
      ? 'Not Started'
      : !record.check_out
      ? 'Checked In'
      : 'Checked Out',
  });
});

// GET /api/attendance/history
router.get('/history', authenticate, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const db = getDb();
  const userId = req.user!.id;
  const { start_date, end_date, status, limit, page } = req.query;

  let records: AttendanceRecord[];
  if (isTiDBConfigured()) {
    const tidbRecords = await getAttendanceHistoryForUserFromTiDB(userId);
    if (tidbRecords) {
      tidbRecords.forEach((r) => mergeAttendanceRecord(db, r));
      records = tidbRecords;
    } else {
      records = db.attendance.filter((a) => a.user_id === userId);
    }
  } else {
    records = db.attendance.filter((a) => a.user_id === userId);
  }

  if (start_date) {
    records = records.filter((a) => a.work_date >= (start_date as string));
  }
  if (end_date) {
    records = records.filter((a) => a.work_date <= (end_date as string));
  }
  if (status && status !== 'all') {
    records = records.filter((a) => a.status === status);
  }

  // Sort descending by work_date
  records.sort((a, b) => b.work_date.localeCompare(a.work_date));

  // Compute metrics with live active session enrichment
  const enriched = records.map(enrichAttendance);
  const totalDays = enriched.length;
  const totalMinutes = enriched.reduce((acc, cur) => acc + (cur.total_minutes || 0), 0);
  const lateDays = enriched.filter((r) => r.status === 'late').length;
  const halfDays = enriched.filter((r) => r.status === 'half_day').length;

  const pageSize = Number(limit) || 20;
  const currentPage = Number(page) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginated = enriched.slice(startIndex, startIndex + pageSize);

  res.json({
    success: true,
    total: enriched.length,
    page: currentPage,
    page_size: pageSize,
    summary: {
      total_days_logged: totalDays,
      total_hours_worked: Number((totalMinutes / 60).toFixed(1)),
      average_hours_per_day: totalDays > 0 ? Number((totalMinutes / 60 / totalDays).toFixed(1)) : 0,
      late_arrivals_count: lateDays,
      half_days_count: halfDays,
    },
    records: paginated,
  });
});

// GET /api/admin/attendance and /api/attendance/admin/attendance
router.get(['/admin/attendance', '/admin', '/attendance'], authenticate, requireRole('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const db = getDb();
  const { date, start_date, end_date, department_id, role, status, user_id, search, page, limit } = req.query;

  let records: AttendanceRecord[];
  if (isTiDBConfigured()) {
    const tidbAll = await getAllAttendanceFromTiDB();
    if (tidbAll) {
      db.attendance = tidbAll;
      records = [...tidbAll];
    } else {
      records = [...db.attendance];
    }
  } else {
    records = [...db.attendance];
  }

  if (date && date !== 'undefined' && date !== 'null') {
    records = records.filter((a) => a.work_date === date);
  }
  if (start_date && start_date !== 'undefined' && start_date !== 'null') {
    records = records.filter((a) => a.work_date >= (start_date as string));
  }
  if (end_date && end_date !== 'undefined' && end_date !== 'null') {
    records = records.filter((a) => a.work_date <= (end_date as string));
  }
  if (status && status !== 'all' && status !== 'undefined' && status !== 'null') {
    records = records.filter((a) => a.status === status);
  }
  if (user_id && user_id !== 'undefined' && user_id !== 'null') {
    records = records.filter((a) => a.user_id === user_id);
  }

  let enriched = records.map(enrichAttendance);

  if (department_id && department_id !== 'all' && department_id !== 'undefined' && department_id !== 'null') {
    enriched = enriched.filter((a) => {
      const u = db.users.find((user) => user.id === a.user_id);
      return u?.department_id === department_id;
    });
  }

  if (role && role !== 'all' && role !== 'undefined' && role !== 'null') {
    enriched = enriched.filter((a) => a.role === role);
  }

  if (search && search !== 'undefined' && search !== 'null') {
    const q = (search as string).toLowerCase().trim();
    if (q) {
      enriched = enriched.filter(
        (a) =>
          a.user_name?.toLowerCase().includes(q) ||
          a.employee_code?.toLowerCase().includes(q) ||
          a.department_name?.toLowerCase().includes(q)
      );
    }
  }

  // Sort descending by date, then check-in
  enriched.sort((a, b) => {
    const dateComp = (b.work_date || '').localeCompare(a.work_date || '');
    if (dateComp !== 0) return dateComp;
    return (b.check_in || '').localeCompare(a.check_in || '');
  });

  const pageSize = Number(limit) || 20;
  const currentPage = Number(page) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginated = enriched.slice(startIndex, startIndex + pageSize);

  res.json({
    success: true,
    total: enriched.length,
    page: currentPage,
    page_size: pageSize,
    records: paginated,
  });
});

// GET /api/admin/attendance/:id
router.get(['/admin/attendance/:id', '/attendance/:id'], authenticate, requireRole('admin'), (req: AuthenticatedRequest, res: Response): void => {
  const db = getDb();
  const record = db.attendance.find((a) => a.id === req.params.id);

  if (!record) {
    res.status(404).json({ success: false, message: 'Attendance record not found.' });
    return;
  }

  res.json({
    success: true,
    record: enrichAttendance(record),
  });
});

// PATCH /api/admin/attendance/:id (manual adjustment by administrator)
router.patch(['/admin/attendance/:id', '/attendance/:id'], authenticate, requireRole('admin'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const db = getDb();
  const record = db.attendance.find((a) => a.id === req.params.id);

  if (!record) {
    res.status(404).json({ success: false, message: 'Attendance record not found.' });
    return;
  }

  const { check_in, check_out, status, notes } = req.body;

  if (check_in) record.check_in = check_in;
  if (check_out !== undefined) record.check_out = check_out || null;
  if (status) record.status = status;
  if (notes !== undefined) record.notes = notes;

  // Recalculate duration if check_in and check_out exist
  if (record.check_in && record.check_out) {
    const inTime = new Date(normalizeIsoDateTime(record.check_in) || record.check_in).getTime();
    const outTime = new Date(normalizeIsoDateTime(record.check_out) || record.check_out).getTime();
    record.total_minutes = !isNaN(inTime) && !isNaN(outTime) ? Math.max(0, Math.round((outTime - inTime) / (1000 * 60))) : record.total_minutes;
  }

  record.updated_at = new Date().toISOString();
  await persistAttendanceDirect(record);

  logAudit(
    { id: req.user!.id, name: req.user!.name },
    'ADMIN_MANUAL_ATTENDANCE_UPDATE',
    'ATTENDANCE',
    record.id,
    { check_in: record.check_in, check_out: record.check_out, status: record.status },
    req.ip || '127.0.0.1'
  );

  res.json({
    success: true,
    message: 'Attendance record successfully adjusted by administrator.',
    record: enrichAttendance(record),
  });
});

export default router;
