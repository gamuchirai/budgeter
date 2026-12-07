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
  readonly startDate: LocalCalendarDate;
  readonly endDateInclusive: LocalCalendarDate;
  readonly label: string;
  readonly rangeLabel: string;
}

export interface SelectablePeriod extends BudgetPeriodWindow {
  /** Period offset relative to the current active period (`0`, `-1`, ..., `-12`). */
  readonly offset: number;
}

const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
});

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
});

const SHORT_DATE_YEAR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/** Returns the number of calendar days in `(year, month)` where `month` is `1..12`. */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** Validates `budgetResetDay` is an integer in `1..31`, throwing `RangeError` otherwise. */
export function assertValidBudgetResetDay(budgetResetDay: number): void {
  if (!Number.isInteger(budgetResetDay) || budgetResetDay < 1 || budgetResetDay > 31) {
    throw new RangeError(
      `budgetResetDay must be an integer between 1 and 31, got ${budgetResetDay}`,
    );
  }
}

/** Validates a `LocalCalendarDate`, throwing `RangeError` if invalid. */
function assertValidCalendarDate(date: LocalCalendarDate): void {
  if (!Number.isInteger(date.year)) {
    throw new RangeError(`referenceDate.year must be an integer, got ${date.year}`);
  }
  if (!Number.isInteger(date.month) || date.month < 1 || date.month > 12) {
    throw new RangeError(`referenceDate.month must be 1..12, got ${date.month}`);
  }
  const maxDay = getDaysInMonth(date.year, date.month);
  if (!Number.isInteger(date.day) || date.day < 1 || date.day > maxDay) {
    throw new RangeError(`referenceDate.day must be 1..${maxDay}, got ${date.day}`);
  }
}

/** Shifts `(year, month)` by `monthDelta` (positive or negative) using 1-based months. */
export function shiftYearMonth(
  year: number,
  month: number,
  monthDelta: number,
): { readonly year: number; readonly month: number } {
  const totalMonths = year * 12 + (month - 1) + monthDelta;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (((totalMonths % 12) + 12) % 12) + 1;
  return { year: nextYear, month: nextMonth };
}

/** Checks whether `(year, month, day)` exists in the device's local calendar. */
function localDateExists(year: number, month: number, day: number): boolean {
  const probe = new Date(year, month - 1, day, 12, 0, 0, 0);
  return (
    probe.getFullYear() === year &&
    probe.getMonth() === month - 1 &&
    probe.getDate() === day
  );
}

/** Steps forward one calendar day. */
function nextCalendarDate(date: LocalCalendarDate): LocalCalendarDate {
  const maxDay = getDaysInMonth(date.year, date.month);
  if (date.day < maxDay) {
    return { year: date.year, month: date.month, day: date.day + 1 };
  }
  const next = shiftYearMonth(date.year, date.month, 1);
  return { year: next.year, month: next.month, day: 1 };
}

/** Steps backward one calendar day. */
export function previousCalendarDate(date: LocalCalendarDate): LocalCalendarDate {
  if (date.day > 1) {
    return { year: date.year, month: date.month, day: date.day - 1 };
  }
  const prev = shiftYearMonth(date.year, date.month, -1);
  return { year: prev.year, month: prev.month, day: getDaysInMonth(prev.year, prev.month) };
}

/**
 * Resolves the first valid local instant on `(year, month, day)`, or on the next
 * existing local calendar date if the entire date was skipped by a time zone transition.
 */
export function resolveLocalDateStart(
  year: number,
  month: number,
  day: number,
): { readonly ms: number; readonly date: LocalCalendarDate } {
  let candidate: LocalCalendarDate = { year, month, day };
  while (!localDateExists(candidate.year, candidate.month, candidate.day)) {
    candidate = nextCalendarDate(candidate);
  }

  let ms = new Date(candidate.year, candidate.month - 1, candidate.day, 0, 0, 0, 0).getTime();
  // Guard against sub-hour DST spring-forward shifts at midnight by stepping back by 1 minute
  // while still remaining on the same local calendar date.
  while (true) {
    const earlier = new Date(ms - 60_000);
    if (
      earlier.getFullYear() === candidate.year &&
      earlier.getMonth() === candidate.month - 1 &&
      earlier.getDate() === candidate.day
    ) {
      ms = earlier.getTime();
    } else {
      break;
    }
  }

  return { ms, date: candidate };
}

/**
 * Steps back from an exclusive end calendar date to the previous existing local
 * calendar date using calendar date arithmetic (never subtracting fixed milliseconds).
 */
export function resolveInclusiveEndDate(exclusiveEnd: LocalCalendarDate): LocalCalendarDate {
  let candidate = previousCalendarDate(exclusiveEnd);
  while (!localDateExists(candidate.year, candidate.month, candidate.day)) {
    candidate = previousCalendarDate(candidate);
  }
  return candidate;
}

/** Formats a `LocalCalendarDate` in `en-US` as `MMM D` or `MMM D, YYYY`. */
export function formatShortCalendarDate(date: LocalCalendarDate, includeYear: boolean): string {
  const safeNoon = new Date(date.year, date.month - 1, date.day, 12, 0, 0, 0);
  return includeYear
    ? SHORT_DATE_YEAR_FORMATTER.format(safeNoon)
    : SHORT_DATE_FORMATTER.format(safeNoon);
}

/** Formats a period's `Month YYYY` label from its start month. */
export function formatPeriodMonthLabel(year: number, month: number): string {
  return MONTH_YEAR_FORMATTER.format(new Date(year, month - 1, 1, 12, 0, 0, 0));
}

/** Formats an inclusive cycle range such as `Jan 31 to Feb 27` or `Dec 15, 2025 to Jan 14, 2026`. */
export function formatPeriodRangeLabel(
  startDate: LocalCalendarDate,
  endDateInclusive: LocalCalendarDate,
): string {
  const crossYear = startDate.year !== endDateInclusive.year;
  return `${formatShortCalendarDate(startDate, crossYear)} to ${formatShortCalendarDate(endDateInclusive, crossYear)}`;
}

/** Formats a transaction timestamp as `Today`, `Yesterday`, `MMM D`, or `MMM D, YYYY`. */
export function formatRelativeCalendarDate(
  timestampMs: number,
  currentDate: LocalCalendarDate,
): string {
  const txDate = toLocalCalendarDate(new Date(timestampMs));
  if (
    txDate.year === currentDate.year &&
    txDate.month === currentDate.month &&
    txDate.day === currentDate.day
  ) {
    return 'Today';
  }
  const yesterday = previousCalendarDate(currentDate);
  if (
    txDate.year === yesterday.year &&
    txDate.month === yesterday.month &&
    txDate.day === yesterday.day
  ) {
    return 'Yesterday';
  }
  return formatShortCalendarDate(txDate, txDate.year !== currentDate.year);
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

/** Builds a `BudgetPeriodWindow` anchored at `(startYear, startMonth)` with clamped boundaries. */
function buildWindowForStartMonth(
  startYear: number,
  startMonth: number,
  budgetResetDay: number,
): BudgetPeriodWindow {
  const clampedStartDay = Math.min(budgetResetDay, getDaysInMonth(startYear, startMonth));
  const startResolved = resolveLocalDateStart(startYear, startMonth, clampedStartDay);

  const next = shiftYearMonth(startYear, startMonth, 1);
  const clampedEndDay = Math.min(budgetResetDay, getDaysInMonth(next.year, next.month));
  const endResolved = resolveLocalDateStart(next.year, next.month, clampedEndDay);

  const endDateInclusive = resolveInclusiveEndDate(endResolved.date);
  const monthKey = `${startYear}-${String(startMonth).padStart(2, '0')}`;

  return {
    startMs: startResolved.ms,
    endMs: endResolved.ms,
    monthKey,
    startDate: startResolved.date,
    endDateInclusive,
    label: formatPeriodMonthLabel(startYear, startMonth),
    rangeLabel: formatPeriodRangeLabel(startResolved.date, endDateInclusive),
  };
}

/**
 * Computes the half-open local calendar window `[startMs, endMs)` and
 * `'YYYY-MM'` `monthKey` for a reference date and `budgetResetDay` (`1..31`),
 * clamping each month's boundary independently to `min(budgetResetDay, daysInMonth)`.
 */
export function getBudgetPeriodWindow(
  referenceDate: LocalCalendarDate,
  budgetResetDay: number,
): BudgetPeriodWindow {
  assertValidBudgetResetDay(budgetResetDay);
  assertValidCalendarDate(referenceDate);

  const currentMonthBoundaryDay = Math.min(
    budgetResetDay,
    getDaysInMonth(referenceDate.year, referenceDate.month),
  );

  const startYearMonth =
    referenceDate.day < currentMonthBoundaryDay
      ? shiftYearMonth(referenceDate.year, referenceDate.month, -1)
      : { year: referenceDate.year, month: referenceDate.month };

  return buildWindowForStartMonth(startYearMonth.year, startYearMonth.month, budgetResetDay);
}

/**
 * Returns the active period (`offset = 0`) plus past periods (`-1 .. -(count - 1)`),
 * anchored on `getBudgetPeriodWindow(currentDate, budgetResetDay)`.
 */
export function listSelectablePeriods(
  currentDate: LocalCalendarDate,
  budgetResetDay: number,
  count: number = 13,
): SelectablePeriod[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError(`count must be a positive integer, got ${count}`);
  }

  const currentWindow = getBudgetPeriodWindow(currentDate, budgetResetDay);
  const [anchorYearStr, anchorMonthStr] = currentWindow.monthKey.split('-');
  const anchorYear = Number(anchorYearStr);
  const anchorMonth = Number(anchorMonthStr);

  const periods: SelectablePeriod[] = [];
  for (let i = 0; i < count; i += 1) {
    const offset = -i;
    if (i === 0) {
      periods.push({ ...currentWindow, offset: 0 });
    } else {
      const shifted = shiftYearMonth(anchorYear, anchorMonth, offset);
      periods.push({
        ...buildWindowForStartMonth(shifted.year, shifted.month, budgetResetDay),
        offset,
      });
    }
  }
  return periods;
}

/**
 * Returns the previous `'YYYY-MM'` month key for a valid `'YYYY-MM'` string.
 */
export function getPreviousMonthKey(monthKey: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
    throw new RangeError(`Expected YYYY-MM monthKey, got ${monthKey}`);
  }
  const [yearStr, monthStr] = monthKey.split('-');
  const prev = shiftYearMonth(Number(yearStr), Number(monthStr), -1);
  return `${prev.year}-${String(prev.month).padStart(2, '0')}`;
}

/**
 * Computes the whole calendar day count remaining between `currentDate` and
 * the local calendar date of exclusive `endMs` (clamped to `>= 0`).
 */
export function getCycleDaysRemaining(currentDate: LocalCalendarDate, endMs: number): number {
  assertValidCalendarDate(currentDate);
  const endDate = toLocalCalendarDate(new Date(endMs));
  const currentUtcMs = Date.UTC(currentDate.year, currentDate.month - 1, currentDate.day);
  const endUtcMs = Date.UTC(endDate.year, endDate.month - 1, endDate.day);
  const diffDays = Math.round((endUtcMs - currentUtcMs) / 86_400_000);
  return Math.max(0, diffDays);
}
