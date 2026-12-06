export interface LocalCalendarDate {
  readonly year: number;
  /** 1-based calendar month (1 = January .. 12 = December). */
  readonly month: number;
  /** 1-based day of month (1..31). */
  readonly day: number;
}

export interface BudgetPeriodWindow {
  readonly startMs: number;
  readonly endMs: number;
  readonly monthKey: string;
}

/**
 * Extracts a local calendar `{ year, month, day }` (1-based month) from a `Date`.
 */
export function toLocalCalendarDate(date: Date = new Date()): LocalCalendarDate {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  };
}

/**
 * Computes the half-open local calendar window `[startMs, endMs)` and
 * `'YYYY-MM'` `monthKey` for a reference date and `budgetResetDay` (`1..28`).
 */
export function getBudgetPeriodWindow(
  referenceDate: LocalCalendarDate,
  budgetResetDay: number,
): BudgetPeriodWindow {
  if (!Number.isInteger(budgetResetDay) || budgetResetDay < 1 || budgetResetDay > 28) {
    throw new RangeError(`budgetResetDay must be an integer between 1 and 28, got ${budgetResetDay}`);
  }
  if (!Number.isInteger(referenceDate.month) || referenceDate.month < 1 || referenceDate.month > 12) {
    throw new RangeError(`referenceDate.month must be 1..12, got ${referenceDate.month}`);
  }
  if (!Number.isInteger(referenceDate.day) || referenceDate.day < 1 || referenceDate.day > 31) {
    throw new RangeError(`referenceDate.day must be 1..31, got ${referenceDate.day}`);
  }

  let startYear = referenceDate.year;
  let startMonth = referenceDate.month;

  if (referenceDate.day < budgetResetDay) {
    if (startMonth === 1) {
      startYear -= 1;
      startMonth = 12;
    } else {
      startMonth -= 1;
    }
  }

  const endYear = startMonth === 12 ? startYear + 1 : startYear;
  const endMonth = startMonth === 12 ? 1 : startMonth + 1;

  const startMs = new Date(startYear, startMonth - 1, budgetResetDay, 0, 0, 0, 0).getTime();
  const endMs = new Date(endYear, endMonth - 1, budgetResetDay, 0, 0, 0, 0).getTime();
  const monthKey = `${startYear}-${String(startMonth).padStart(2, '0')}`;

  return { startMs, endMs, monthKey };
}
