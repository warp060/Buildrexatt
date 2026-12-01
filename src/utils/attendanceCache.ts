import { AttendanceRecord } from '../types';
import { getTodayISTDate } from './time';

export interface TodayAttendanceState {
  record: AttendanceRecord | null;
  status_summary: 'Not Started' | 'Checked In' | 'Checked Out';
}

const CACHE_KEY = 'buildrex_today_attendance_cache';
export const ATTENDANCE_UPDATED_EVENT = 'buildrex:attendance-updated';

export function getTodayDateKey(): string {
  return getTodayISTDate();
}

export function getCachedTodayAttendance(userId?: string): TodayAttendanceState {
  if (typeof window === 'undefined' || !userId) {
    return { record: null, status_summary: 'Not Started' };
  }
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { record: null, status_summary: 'Not Started' };
    const parsed = JSON.parse(raw);
    const today = getTodayDateKey();
    if (parsed && parsed.work_date === today && parsed.user_id === userId) {
      return {
        record: parsed.record || null,
        status_summary: parsed.status_summary || 'Not Started',
      };
    }
  } catch {
    // fallback
  }
  return { record: null, status_summary: 'Not Started' };
}

export function setCachedTodayAttendance(
  userId: string | undefined,
  state: TodayAttendanceState,
  emitEvent = true
): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const today = getTodayDateKey();
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        work_date: today,
        user_id: userId,
        record: state.record,
        status_summary: state.status_summary,
        saved_at: Date.now(),
      })
    );
    if (emitEvent) {
      window.dispatchEvent(
        new CustomEvent(ATTENDANCE_UPDATED_EVENT, {
          detail: { userId, state },
        })
      );
    }
  } catch {
    // ignore storage quota / access errors
  }
}

export function clearCachedTodayAttendance(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // ignore
  }
}
