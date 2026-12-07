import {
  formatRelativeCalendarDate,
  formatShortCalendarDate,
  getDaysInMonth,
  previousCalendarDate,
  toLocalCalendarDate,
  type LocalCalendarDate,
} from '../../lib/period';

/** Checks whether two `LocalCalendarDate` values represent the same calendar day. */
export function isSameLocalDate(a: LocalCalendarDate, b: LocalCalendarDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** Formats an Activity day header (`Today`, `Yesterday`, `MMM d`, or `MMM d, yyyy`). */
export function formatActivityDayHeader(
  occurredAtMs: number,
  currentDate: LocalCalendarDate = toLocalCalendarDate(),
): string {
  return formatRelativeCalendarDate(occurredAtMs, currentDate);
}

/** Formats the Quick Add date chip (`Today`, `Yesterday`, `MMM d`, or `MMM d, yyyy`). */
export function formatQuickAddDateChip(
  selectedDate: LocalCalendarDate,
  currentDate: LocalCalendarDate = toLocalCalendarDate(),
): string {
  if (isSameLocalDate(selectedDate, currentDate)) {
    return 'Today';
  }
  const yesterday = previousCalendarDate(currentDate);
  if (isSameLocalDate(selectedDate, yesterday)) {
    return 'Yesterday';
  }
  return formatShortCalendarDate(selectedDate, selectedDate.year !== currentDate.year);
}

/**
 * Resolves `occurredAtMs` on Save:
 * - Preserves `existingOccurredAtMs` on edit if the calendar day did not change.
 * - Uses `nowMs` (`Date.now()`) when `selectedDate` is `Today`.
 * - Uses local noon `12:00:00.000` for past dates.
 */
export function resolveTransactionOccurredAtMs(
  selectedDate: LocalCalendarDate,
  currentDate: LocalCalendarDate = toLocalCalendarDate(),
  existingOccurredAtMs?: number | null,
  nowMs: number = Date.now(),
): number {
  if (existingOccurredAtMs != null) {
    const existingDate = toLocalCalendarDate(new Date(existingOccurredAtMs));
    if (isSameLocalDate(selectedDate, existingDate)) {
      return existingOccurredAtMs;
    }
  }
  if (isSameLocalDate(selectedDate, currentDate)) {
    return nowMs;
  }
  return new Date(selectedDate.year, selectedDate.month - 1, selectedDate.day, 12, 0, 0, 0).getTime();
}

/** Builds a Sunday-start 7-column calendar month grid padded with `null` cells. */
export function buildCalendarMonthGrid(
  year: number,
  month: number,
): readonly (LocalCalendarDate | null)[] {
  const firstWeekday = new Date(year, month - 1, 1, 12, 0, 0, 0).getDay();
  const daysInMonth = getDaysInMonth(year, month);
  const cells: (LocalCalendarDate | null)[] = [];

  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ year, month, day });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}
