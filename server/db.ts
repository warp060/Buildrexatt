import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import {
  User,
  Department,
  AttendanceRecord,
  WorkUpdate,
  LeaveRequest,
  AttendanceCorrection,
  NotificationItem,
  AuditLogItem,
  CompanySettings,
  Holiday,
  DashboardStats,
} from './types';
import {
  initializeTiDB,
  loadAllFromTiDB,
  syncAllToTiDB,
  deleteUserFromTiDB,
  clearAllTiDBTables,
  getTiDBStatus,
  runMigrations,
  ensureDatabaseExists,
  isTiDBConfigured,
  getPool,
} from './tidb';

interface DatabaseSchema {
  users: User[];
  departments: Department[];
  attendance: AttendanceRecord[];
  work_updates: WorkUpdate[];
  leave_requests: LeaveRequest[];
  attendance_corrections: AttendanceCorrection[];
  notifications: NotificationItem[];
  audit_logs: AuditLogItem[];
  company_settings: CompanySettings;
  holidays: Holiday[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'buildrex.json');

// Ensure directory exists if filesystem is writable
try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch {
  // Read-only filesystem in serverless environments (Vercel)
}

let dbInstance: DatabaseSchema | null = null;

function getTodayDateString(): string {
  // Return YYYY-MM-DD in company timezone (Asia/Kolkata, UTC+5:30)
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}

import buildrexSeedData from '../data/buildrex.json';
import { generateSeedDatabase } from './sheetSeedData';

function generateInitialSeed(): DatabaseSchema {
  return generateSeedDatabase();
}

export function getDb(): DatabaseSchema {
  if (dbInstance) {
    return dbInstance;
  }

  if (fs.existsSync(DB_FILE)) {
    try {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(content);

      if (
        parsed &&
        Array.isArray(parsed.users) &&
        parsed.users.length > 0 &&
        Array.isArray(parsed.departments)
      ) {
        // Sanitize any legacy fake auto-generated records
        parsed.work_updates = (parsed.work_updates || []).filter((w: any) => !w.id.startsWith('wu-user-'));
        if (!parsed.leave_requests.some((l: any) => l.user_id === 'user-abbas' && l.start_date === '2026-11-17')) {
          parsed.leave_requests.push({
            id: 'leave-abbas-nov17-19-2026',
            user_id: 'user-abbas',
            leave_type: 'casual',
            start_date: '2026-11-17',
            end_date: '2026-11-19',
            days_count: 3,
            reason: 'Personal leave',
            status: 'approved',
            reviewed_by: 'user-admin-master',
            review_comment: 'Approved.',
            reviewed_at: '2026-11-17T09:00:00.000Z',
            created_at: '2026-11-16T18:00:00.000Z',
          });
        }
        parsed.attendance = (parsed.attendance || []).filter(
          (a: any) => !(a.user_id === 'user-abbas' && ['2026-11-17', '2026-11-18', '2026-11-19'].includes(a.work_date))
        );
        dbInstance = parsed;
        return dbInstance!;
      }
    } catch {
      // fallback to bundled dataset
    }
  }

  // Fallback to bundled dataset directly (instant 0ms cold start, no disk dependency in serverless)
  dbInstance = JSON.parse(JSON.stringify(buildrexSeedData)) as DatabaseSchema;
  return dbInstance;
}

let isTiDBActive = false;

export function isTiDBConnected(): boolean {
  return isTiDBActive;
}

let tempWriteCounter = 0;

export function saveDbLocalOnly(data: DatabaseSchema): void {
  dbInstance = data;
  try {
    tempWriteCounter = (tempWriteCounter + 1) % 100000;
    const tempFile = `${DB_FILE}.tmp.${Date.now()}.${tempWriteCounter}`;
    fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (err: any) {
    // In serverless environments (Vercel), repository filesystem is read-only.
    // In-memory dbInstance remains authoritative and TiDB Cloud handles persistence.
    try {
      const tmpFile = path.join('/tmp', 'buildrex.json');
      fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
    } catch {
      // Ignore filesystem write error in serverless environments
    }
  }
}

let isSyncingToTiDB = false;
let pendingSyncData: DatabaseSchema | null = null;
let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;

async function runSerializedTiDBSync(data: DatabaseSchema): Promise<void> {
  if (isSyncingToTiDB) {
    pendingSyncData = data;
    return;
  }
  isSyncingToTiDB = true;
  try {
    await syncAllToTiDB(data);
  } catch (err: any) {
    console.warn('[TiDB] Background sync warning:', err.message);
  } finally {
    isSyncingToTiDB = false;
    if (pendingSyncData) {
      const nextData = pendingSyncData;
      pendingSyncData = null;
      runSerializedTiDBSync(nextData).catch(() => {});
    }
  }
}

export async function saveDb(data: DatabaseSchema): Promise<void> {
  saveDbLocalOnly(data);

  if (isTiDBActive) {
    // Coalesce burst writes within the same request tick into one serialized TiDB sync.
    if (syncDebounceTimer) {
      clearTimeout(syncDebounceTimer);
    }
    syncDebounceTimer = setTimeout(() => {
      syncDebounceTimer = null;
      runSerializedTiDBSync(data).catch((err) => {
        console.warn('[TiDB] Background saveDb sync error:', err?.message || err);
      });
    }, 200);
  }
}

/**
 * Initialize backend database.
 * If TiDB Cloud is configured, connects, runs migrations, seeds or loads tables.
 * Falls back gracefully to JSON file storage if offline or not configured.
 */
export async function initDatabase(): Promise<{ engine: 'tidb' | 'json'; message: string }> {
  // First load local JSON store as fast initial baseline
  getDb();

  if (!isTiDBConfigured()) {
    console.log('[Database] 📁 TiDB credentials not found in .env. Operating in local JSON storage mode.');
    isTiDBActive = false;
    return { engine: 'json', message: 'Operating in local JSON storage mode.' };
  }

  try {
    const ok = await initializeTiDB();
    if (ok) {
      isTiDBActive = true;
      const tidbData = await loadAllFromTiDB();
      if (!tidbData) {
        console.warn('[Database] ⚠️ Could not load data from TiDB Cloud. Falling back to local JSON store without overwriting data.');
        isTiDBActive = false;
        return { engine: 'json', message: 'TiDB query failed. Operating in local JSON storage mode.' };
      }

      if (tidbData.users && tidbData.users.length > 0) {
        // Strip out any legacy auto-generated fake work updates
        tidbData.work_updates = (tidbData.work_updates || []).filter((w) => !w.id.startsWith('wu-user-'));
        
        // Ensure Abbas's Nov 17-19 approved leave exists
        if (!tidbData.leave_requests.some((l) => l.user_id === 'user-abbas' && l.start_date === '2026-11-17')) {
          tidbData.leave_requests.push({
            id: 'leave-abbas-nov17-19-2026',
            user_id: 'user-abbas',
            leave_type: 'casual',
            start_date: '2026-11-17',
            end_date: '2026-11-19',
            days_count: 3,
            reason: 'Personal leave',
            status: 'approved',
            reviewed_by: 'user-admin-master',
            review_comment: 'Approved.',
            reviewed_at: '2026-11-17T09:00:00.000Z',
            created_at: '2026-11-16T18:00:00.000Z',
          });
        }

        // Ensure no conflicting attendance on Abbas's leave days
        tidbData.attendance = (tidbData.attendance || []).filter(
          (a) => !(a.user_id === 'user-abbas' && ['2026-11-17', '2026-11-18', '2026-11-19'].includes(a.work_date))
        );

        dbInstance = tidbData;
        saveDbLocalOnly(dbInstance);

        // Background cleanup in TiDB Cloud tables
        try {
          const pool = getPool();
          pool.query("DELETE FROM work_updates WHERE id LIKE 'wu-user-%'").catch(() => {});
          pool.query("DELETE FROM attendance WHERE user_id = 'user-abbas' AND work_date IN ('2026-11-17', '2026-11-18', '2026-11-19')").catch(() => {});
          pool.query(
            `INSERT INTO leave_requests (id, user_id, leave_type, start_date, end_date, days_count, reason, status, reviewed_by, review_comment, reviewed_at, created_at)
             VALUES ('leave-abbas-nov17-19-2026', 'user-abbas', 'casual', '2026-11-17', '2026-11-19', 3, 'Personal leave', 'approved', 'user-admin-master', 'Approved.', '2026-11-17 09:00:00', '2026-11-16 18:00:00')
             ON DUPLICATE KEY UPDATE status = VALUES(status)`
          ).catch(() => {});
        } catch {
          // Non-blocking
        }

        console.log(`[Database] ☁️ Loaded ${dbInstance.users.length} users, ${dbInstance.attendance.length} attendance rows, and ${dbInstance.work_updates.length} real work updates.`);
        return { engine: 'tidb', message: 'Connected to TiDB Cloud and loaded active dataset.' };
      } else {
        const localDb = getDb();
        if (localDb.users && localDb.users.length > 0) {
          console.log('[Database] ☁️ TiDB tables empty. Syncing existing local dataset to TiDB Cloud...');
          dbInstance = localDb;
          await syncAllToTiDB(dbInstance);
          console.log('[Database] ✅ TiDB Cloud synced from local dataset.');
          return { engine: 'tidb', message: 'Connected to TiDB Cloud and synced local dataset.' };
        }
        console.log('[Database] ☁️ TiDB tables empty. Initializing initial seed dataset...');
        dbInstance = generateInitialSeed();
        saveDbLocalOnly(dbInstance);
        await syncAllToTiDB(dbInstance);
        console.log('[Database] ✅ TiDB Cloud seeded initial dataset.');
        return { engine: 'tidb', message: 'Connected to TiDB Cloud and seeded initial dataset.' };
      }
    } else {
      isTiDBActive = false;
      return { engine: 'json', message: 'Failed to connect to TiDB Cloud. Falling back to local JSON.' };
    }
  } catch (err: any) {
    console.warn('[Database] TiDB initialization error:', err.message);
    isTiDBActive = false;
    return { engine: 'json', message: `TiDB error: ${err.message}. Operating in JSON fallback mode.` };
  }
}

export { getTiDBStatus, syncAllToTiDB, deleteUserFromTiDB, runMigrations, ensureDatabaseExists };

/**
 * Permanently delete a user from local memory, disk JSON, and TiDB Cloud.
 */
export async function deleteUserAndPersist(userId: string): Promise<{ success: boolean; message: string }> {
  const db = getDb();
  const idx = db.users.findIndex((u) => u.id === userId);
  if (idx === -1) {
    return { success: false, message: 'User not found.' };
  }
  const user = db.users[idx];
  if (user.email.toLowerCase().trim() === 'adminbrx@gmail.com') {
    return { success: false, message: 'Cannot delete the system primary administrator account.' };
  }

  // Remove from in-memory arrays
  db.users.splice(idx, 1);
  db.attendance = db.attendance.filter((a) => a.user_id !== userId);
  db.work_updates = db.work_updates.filter((w) => w.user_id !== userId);
  db.leave_requests = db.leave_requests.filter((l) => l.user_id !== userId);
  db.attendance_corrections = db.attendance_corrections.filter((c) => c.user_id !== userId);
  db.notifications = db.notifications.filter((n) => n.user_id !== userId);

  // Save to local JSON and /tmp/buildrex.json
  saveDbLocalOnly(db);

  // Delete from TiDB Cloud
  if (isTiDBActive) {
    try {
      await deleteUserFromTiDB(userId);
    } catch (err: any) {
      console.warn('[TiDB] Error deleting user from TiDB:', err.message);
    }
  }

  return { success: true, message: `Member ${user.name} (${user.employee_code}) was removed successfully.` };
}


// ----------------- Data Access Helpers -----------------

export function logAudit(
  actor: { id: string | null; name: string },
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown> | null,
  ip = '127.0.0.1'
) {
  const db = getDb();
  const log: AuditLogItem = {
    id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    actor_id: actor.id,
    actor_name: actor.name,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
    ip_address: ip,
    created_at: new Date().toISOString(),
  };
  db.audit_logs.unshift(log);
  // Cap audit logs to 500 items
  if (db.audit_logs.length > 500) {
    db.audit_logs.length = 500;
  }
  saveDb(db);
  return log;
}

export function createNotification(
  userId: string,
  title: string,
  message: string,
  type: 'info' | 'success' | 'warning' | 'alert' = 'info',
  link?: string
) {
  const db = getDb();
  const notif: NotificationItem = {
    id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    user_id: userId,
    title,
    message,
    type,
    read_at: null,
    link,
    created_at: new Date().toISOString(),
  };
  db.notifications.unshift(notif);
  saveDb(db);
  return notif;
}

export function enrichUser(user: User): User {
  const db = getDb();
  const dept = db.departments.find((d) => d.id === user.department_id);
  const manager = db.users.find((u) => u.id === user.manager_id);
  return {
    ...user,
    department_name: dept?.name || 'Unassigned',
    manager_name: manager?.name || 'None',
  };
}

export function normalizeIsoDateTime(val?: string | null): string | null {
  if (!val) return null;
  let s = String(val).trim();
  if (!s.includes('T') && /^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}/.test(s)) {
    s = s.replace(' ', 'T') + 'Z';
  } else if (s.includes('T') && !s.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(s)) {
    s = s + 'Z';
  }
  return s;
}

export function enrichAttendance(rec: AttendanceRecord): AttendanceRecord {
  const db = getDb();
  const user = db.users.find((u) => u.id === rec.user_id);
  const dept = user?.department_id ? db.departments.find((d) => d.id === user.department_id) : undefined;

  const normalizedCheckIn = normalizeIsoDateTime(rec.check_in);
  const normalizedCheckOut = normalizeIsoDateTime(rec.check_out);

  let totalMinutes = Number(rec.total_minutes) || 0;
  // If active session (checked in, not checked out yet), compute live duration up to current moment
  if (normalizedCheckIn && !normalizedCheckOut) {
    const startMs = new Date(normalizedCheckIn).getTime();
    if (!isNaN(startMs)) {
      totalMinutes = Math.max(0, Math.floor((Date.now() - startMs) / (1000 * 60)));
    }
  }

  return {
    ...rec,
    check_in: normalizedCheckIn || rec.check_in,
    check_out: normalizedCheckOut || rec.check_out,
    total_minutes: totalMinutes,
    user_name: user?.name || 'Unknown',
    employee_code: user?.employee_code || '---',
    role: user?.role,
    department_name: dept?.name || 'Unassigned',
  };
}

export function enrichWorkUpdate(rec: WorkUpdate): WorkUpdate {
  const db = getDb();
  const user = db.users.find((u) => u.id === rec.user_id);
  const reviewer = rec.reviewed_by ? db.users.find((u) => u.id === rec.reviewed_by) : undefined;
  const dept = user?.department_id ? db.departments.find((d) => d.id === user.department_id) : undefined;
  return {
    ...rec,
    user_name: user?.name || 'Unknown',
    employee_code: user?.employee_code || '---',
    role: user?.role,
    department_name: dept?.name || 'Unassigned',
    reviewer_name: reviewer?.name,
  };
}

export function enrichLeave(rec: LeaveRequest): LeaveRequest {
  const db = getDb();
  const user = db.users.find((u) => u.id === rec.user_id);
  const reviewer = rec.reviewed_by ? db.users.find((u) => u.id === rec.reviewed_by) : undefined;
  const dept = user?.department_id ? db.departments.find((d) => d.id === user.department_id) : undefined;
  return {
    ...rec,
    user_name: user?.name || 'Unknown',
    employee_code: user?.employee_code || '---',
    role: user?.role,
    department_name: dept?.name || 'Unassigned',
    reviewer_name: reviewer?.name,
  };
}

export function enrichCorrection(rec: AttendanceCorrection): AttendanceCorrection {
  const db = getDb();
  const user = db.users.find((u) => u.id === rec.user_id);
  const reviewer = rec.reviewed_by ? db.users.find((u) => u.id === rec.reviewed_by) : undefined;
  const dept = user?.department_id ? db.departments.find((d) => d.id === user.department_id) : undefined;
  return {
    ...rec,
    user_name: user?.name || 'Unknown',
    employee_code: user?.employee_code || '---',
    role: user?.role,
    department_name: dept?.name || 'Unassigned',
    reviewer_name: reviewer?.name,
  };
}

export function calculateAttendanceStatus(
  checkInDate: Date,
  settings: CompanySettings
): { status: AttendanceRecord['status']; isLate: boolean } {
  const tz = settings.timezone || 'Asia/Kolkata';
  const [startH, startM] = String(settings.work_start_time || '09:00').split(':').map(Number);
  const graceMinutes = Number(settings.grace_period_minutes ?? 15);
  const thresholdMinutes = (Number.isFinite(startH) ? startH : 9) * 60 + (Number.isFinite(startM) ? startM : 0) + graceMinutes;

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(checkInDate);

    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? checkInDate.getHours());
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? checkInDate.getMinutes());
    const s = Number(parts.find((p) => p.type === 'second')?.value ?? checkInDate.getSeconds());
    const currentSeconds = ((h === 24 ? 0 : h) * 3600) + (m * 60) + s;
    const isLate = currentSeconds > thresholdMinutes * 60;
    return {
      status: isLate ? 'late' : 'present',
      isLate,
    };
  } catch {
    const scheduledStart = new Date(checkInDate);
    scheduledStart.setHours(startH || 9, startM || 0, 0, 0);
    const graceThreshold = new Date(scheduledStart.getTime() + graceMinutes * 60 * 1000);
    const isLate = checkInDate > graceThreshold;
    return {
      status: isLate ? 'late' : 'present',
      isLate,
    };
  }
}

export function getTodayStr(): string {
  return getTodayDateString();
}

export function getISTDateString(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
