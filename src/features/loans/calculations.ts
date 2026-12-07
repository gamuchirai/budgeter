import {
  type BudgetPeriodWindow,
  formatShortCalendarDate,
  getDaysInMonth,
  type LocalCalendarDate,
  resolveLocalDateStart,
  shiftYearMonth,
} from '../../lib/period';

export type LoanDueStatus =
  | 'paid_off'
  | 'paid_this_cycle'
  | 'overdue'
  | 'due_soon'
  | 'upcoming';

export interface PayoffSummary {
  readonly remainingPrincipalCents: number;
  readonly payoffPercent: number;
}

export interface LoanCycleDueInfo {
  readonly cycleDueDate: LocalCalendarDate;
  readonly nextCycleDueDate: LocalCalendarDate;
  readonly dueDateMs: number;
  readonly dueStatus: LoanDueStatus;
  readonly remainingPrincipalCents: number;
  readonly payoffPercent: number;
}

const MS_PER_DAY = 86_400_000;

/**
 * Computes remaining principal (clamped at 0) and integer payoff percentage.
 * Caps payoff at `99%` while `remainingPrincipalCents > 0`, and returns `100%`
 * only when `remainingPrincipalCents === 0`.
 */
export function computePayoffPercent(
  originalPrincipalCents: number,
  paidPrincipalCents: number,
): PayoffSummary {
  const safeOriginal = Math.max(0, Math.trunc(originalPrincipalCents));
  const safePaid = Math.max(0, Math.trunc(paidPrincipalCents));
  const remainingPrincipalCents = Math.max(0, safeOriginal - safePaid);

  if (remainingPrincipalCents === 0) {
    return { remainingPrincipalCents: 0, payoffPercent: 100 };
  }

  if (safeOriginal <= 0) {
    return { remainingPrincipalCents, payoffPercent: 0 };
  }

  const rawPercent = Math.floor((safePaid * 100) / safeOriginal);
  return {
    remainingPrincipalCents,
    payoffPercent: Math.min(99, Math.max(0, rawPercent)),
  };
}

/** Formats a loan due date, appending `, YYYY` only when the year differs from `currentDate.year`. */
export function formatLoanDueDate(
  dueDate: LocalCalendarDate,
  currentDate: LocalCalendarDate,
): string {
  return formatShortCalendarDate(dueDate, dueDate.year !== currentDate.year);
}

function assertValidDueDay(dueDayOfMonth: number): void {
  if (!Number.isInteger(dueDayOfMonth) || dueDayOfMonth < 1 || dueDayOfMonth > 31) {
    throw new RangeError(
      `dueDayOfMonth must be an integer between 1 and 31, got ${dueDayOfMonth}`,
    );
  }
}

function resolveCycleDueDateInWindow(
  dueDayOfMonth: number,
  window: BudgetPeriodWindow,
): { readonly date: LocalCalendarDate; readonly ms: number } {
  const candidateMonths: { readonly year: number; readonly month: number }[] = [
    { year: window.startDate.year, month: window.startDate.month },
  ];

  if (
    window.endDateInclusive.year !== window.startDate.year ||
    window.endDateInclusive.month !== window.startDate.month
  ) {
    candidateMonths.push({
      year: window.endDateInclusive.year,
      month: window.endDateInclusive.month,
    });
  }

  for (const ym of candidateMonths) {
    const clampedDay = Math.min(dueDayOfMonth, getDaysInMonth(ym.year, ym.month));
    const resolved = resolveLocalDateStart(ym.year, ym.month, clampedDay);
    if (resolved.ms >= window.startMs && resolved.ms < window.endMs) {
      return resolved;
    }
  }

  // Fallback for edge cases where a short cycle (e.g., resetDay 31 -> Feb) skips day 29..31:
  // anchor to the window's start month clamped to its last day.
  const fallbackDay = Math.min(
    dueDayOfMonth,
    getDaysInMonth(window.startDate.year, window.startDate.month),
  );
  return resolveLocalDateStart(window.startDate.year, window.startDate.month, fallbackDay);
}

/**
 * Resolves the clamped cycle due date, next cycle due date, due status,
 * remaining principal, and payoff percentage for a loan within a billing window.
 */
export function resolveLoanCycleDueInfo(params: {
  readonly dueDayOfMonth: number;
  readonly window: BudgetPeriodWindow;
  readonly currentDate: LocalCalendarDate;
  readonly originalPrincipalCents: number;
  readonly paidPrincipalCents: number;
  readonly paidThisCycleCents: number;
}): LoanCycleDueInfo {
  assertValidDueDay(params.dueDayOfMonth);

  const { remainingPrincipalCents, payoffPercent } = computePayoffPercent(
    params.originalPrincipalCents,
    params.paidPrincipalCents,
  );

  const currentDue = resolveCycleDueDateInWindow(params.dueDayOfMonth, params.window);
  const nextYm = shiftYearMonth(currentDue.date.year, currentDue.date.month, 1);
  const nextClampedDay = Math.min(
    params.dueDayOfMonth,
    getDaysInMonth(nextYm.year, nextYm.month),
  );
  const nextCycleDueDate: LocalCalendarDate = {
    year: nextYm.year,
    month: nextYm.month,
    day: nextClampedDay,
  };

  let dueStatus: LoanDueStatus;
  if (remainingPrincipalCents === 0) {
    dueStatus = 'paid_off';
  } else if (params.paidThisCycleCents > 0) {
    dueStatus = 'paid_this_cycle';
  } else {
    const utcCurrent = Date.UTC(
      params.currentDate.year,
      params.currentDate.month - 1,
      params.currentDate.day,
    );
    const utcDue = Date.UTC(
      currentDue.date.year,
      currentDue.date.month - 1,
      currentDue.date.day,
    );
    const diffDays = Math.round((utcDue - utcCurrent) / MS_PER_DAY);

    if (diffDays < 0) {
      dueStatus = 'overdue';
    } else if (diffDays <= 7) {
      dueStatus = 'due_soon';
    } else {
      dueStatus = 'upcoming';
    }
  }

  return {
    cycleDueDate: currentDue.date,
    nextCycleDueDate,
    dueDateMs: currentDue.ms,
    dueStatus,
    remainingPrincipalCents,
    payoffPercent,
  };
}
