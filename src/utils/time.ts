/**
 * Unified Time, Date, and Attendance Duration Utilities
 * Handles timezone normalization between MySQL DATETIME and ISO 8601 UTC strings.
 */

export function parseAttendanceDate(val?: string | null): Date | null {
  if (!val) return null;
  let s = String(val).trim();

  // If format is YYYY-MM-DD HH:mm:ss (MySQL / TiDB DATETIME), standardize to UTC ISO
  if (!s.includes('T') && /^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}/.test(s)) {
    s = s.replace(' ', 'T') + 'Z';
  } else if (s.includes('T') && !s.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(s)) {
    s = s + 'Z';
  }

  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Returns formatted 12-hour clock time (e.g. "07:46 PM" or "--:--")
 */
export function formatClockTime(val?: string | null): string {
  if (!val) return '--:--';
  const d = parseAttendanceDate(val);
  if (!d) return '--:--';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Calculates live seconds elapsed from check-in to now (or total seconds if checked out)
 */
export function getElapsedSeconds(checkIn?: string | null, checkOut?: string | null, storedMinutes?: number): number {
  if (checkOut) {
    if (typeof storedMinutes === 'number' && storedMinutes > 0) {
      return storedMinutes * 60;
    }
    const start = parseAttendanceDate(checkIn);
    const end = parseAttendanceDate(checkOut);
    if (start && end) {
      return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 1000));
    }
    return 0;
  }

  if (!checkIn) return 0;
  const start = parseAttendanceDate(checkIn);
  if (!start) return 0;
  return Math.max(0, Math.floor((Date.now() - start.getTime()) / 1000));
}

/**
 * Formats a running live session timer as HH:MM:SS (e.g. "01:01:34")
 */
export function formatLiveTimer(checkIn?: string | null, checkOut?: string | null, storedMinutes?: number): string {
  const totalSec = getElapsedSeconds(checkIn, checkOut, storedMinutes);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Formats working duration as human-friendly string (e.g. "1.0 hrs" or "1h 01m")
 */
export function formatWorkingDuration(totalMinutes: number): string {
  const safeMinutes = Math.max(0, Number(totalMinutes) || 0);
  const decimalHours = (safeMinutes / 60).toFixed(1);
  return `${decimalHours} hrs`;
}

/**
 * Detailed hours + minutes format: "1h 02m (1.0 hrs)"
 */
export function formatWorkingDurationDetailed(totalMinutes: number): string {
  const safeMinutes = Math.max(0, Number(totalMinutes) || 0);
  const h = Math.floor(safeMinutes / 60);
  const m = safeMinutes % 60;
  const decimalHours = (safeMinutes / 60).toFixed(1);

  if (h === 0) {
    return `${m}m (${decimalHours} hrs)`;
  }
  return `${h}h ${String(m).padStart(2, '0')}m (${decimalHours} hrs)`;
}

/**
 * Formats a timestamp into friendly date and time (e.g. "Oct 27, 07:06 PM" or "07:06 PM")
 */
export function getTodayISTDate(offsetDays = 0): string {
  const target = offsetDays === 0 ? new Date() : new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(target);
  } catch {
    return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
  }
}

export function formatCalendarDayShort(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(`${dateStr.slice(0, 10)}T12:00:00`);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

export function formatTimeHHMM(val?: string | null): string {
  if (!val) return '--:--';
  const parts = String(val).trim().split(':');
  if (parts.length < 2) return val;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (isNaN(h) || isNaN(m)) return val;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function formatDateTime(val?: string | null): string {
  if (!val) return '--';
  const d = parseAttendanceDate(val);
  if (!d) return '--';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

