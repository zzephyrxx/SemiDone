import { t } from '../i18n/runtime';
import type { Task } from '../types';

export interface ParsedDueDate {
  date: Date;
  hasTime: boolean;
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Format a Date into a local YYYY-MM-DD key (never shifts day via UTC).
 */
export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Format a Date into a local YYYY-MM-DDTHH:mm string suitable for task dueDate storage.
 */
export function toLocalDateTimeString(date: Date): string {
  return `${toLocalDateKey(date)}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * Parse a task dueDate string into a local Date.
 * - Legacy date-only `YYYY-MM-DD` is treated as end of that local day (`23:59:59.999`).
 * - Local datetime `YYYY-MM-DDTHH:mm(:ss)` is parsed in local timezone.
 * - Timezone-qualified ISO strings (`Z` / `+HH:mm`) are parsed via `new Date(...)`.
 */
export function parseDueDate(dueDate?: string | null): ParsedDueDate | null {
  if (!dueDate) return null;
  const trimmed = dueDate.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const date = new Date(year, month - 1, day, 23, 59, 59, 999);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    return { date, hasTime: false };
  }

  const localDateTimeMatch = LOCAL_DATE_TIME_PATTERN.exec(trimmed);
  if (localDateTimeMatch) {
    const year = Number(localDateTimeMatch[1]);
    const month = Number(localDateTimeMatch[2]);
    const day = Number(localDateTimeMatch[3]);
    const hour = Number(localDateTimeMatch[4]);
    const minute = Number(localDateTimeMatch[5]);
    const second = localDateTimeMatch[6] ? Number(localDateTimeMatch[6]) : 0;
    const msRaw = localDateTimeMatch[7] ?? '0';
    const ms = Number(msRaw.slice(0, 3).padEnd(3, '0'));
    if (hour > 23 || minute > 59 || second > 59) return null;
    const date = new Date(year, month - 1, day, hour, minute, second, ms);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day ||
      date.getHours() !== hour ||
      date.getMinutes() !== minute
    ) {
      return null;
    }
    return { date, hasTime: true };
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return { date: parsed, hasTime: true };
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Exact timestamp check: unfinished task whose due moment is strictly before `now`.
 * A task due earlier today IS overdue.
 */
export function isTaskOverdue(
  task: Pick<Task, 'completed' | 'dueDate'>,
  now: Date = new Date(),
): boolean {
  if (task.completed || !task.dueDate) return false;
  const parsed = parseDueDate(task.dueDate);
  if (!parsed) return false;
  return parsed.date.getTime() < now.getTime();
}

/**
 * Local calendar day check: unfinished task due on the same local day as `now`.
 * Intentionally NOT mutually exclusive with `isTaskOverdue`.
 */
export function isTaskDueToday(
  task: Pick<Task, 'completed' | 'dueDate'>,
  now: Date = new Date(),
): boolean {
  if (task.completed || !task.dueDate) return false;
  const parsed = parseDueDate(task.dueDate);
  if (!parsed) return false;
  return isSameLocalDay(parsed.date, now);
}

export function getDueDateTimestamp(dueDate?: string | null): number {
  return parseDueDate(dueDate)?.date.getTime() ?? Number.POSITIVE_INFINITY;
}

export interface TaskDueStatus {
  label: string;
  tone: 'overdue' | 'today' | 'upcoming';
}

export function getTaskDueStatus(dueDate: string, now: Date = new Date()): TaskDueStatus {
  const parsed = parseDueDate(dueDate);
  if (!parsed) {
    return { label: t('task.invalidDate'), tone: 'upcoming' };
  }

  const dueDayStart = new Date(
    parsed.date.getFullYear(),
    parsed.date.getMonth(),
    parsed.date.getDate(),
  );
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const calendarDiffDays = Math.round(
    (dueDayStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (parsed.date.getTime() < now.getTime()) {
    if (calendarDiffDays >= 0) {
      return { label: t('dueDate.overdueToday'), tone: 'overdue' };
    }
    return { label: t('dueDate.overdueDays', { count: Math.abs(calendarDiffDays) }), tone: 'overdue' };
  }

  if (calendarDiffDays === 0) {
    return { label: t('dueDate.dueToday'), tone: 'today' };
  }
  if (calendarDiffDays === 1) {
    return { label: t('dueDate.dueTomorrow'), tone: 'upcoming' };
  }
  return { label: t('dueDate.dueInDays', { count: calendarDiffDays }), tone: 'upcoming' };
}
