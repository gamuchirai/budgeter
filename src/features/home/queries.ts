import { and, asc, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';

import { db, type HearthDatabase } from '../../db/client';
import {
  categories,
  households,
  loans,
  members,
  transactions,
  type HouseholdRow,
  type MemberRow,
} from '../../db/schema';
import {
  assertValidBudgetResetDay,
  formatRelativeCalendarDate,
  formatShortCalendarDate,
  getBudgetPeriodWindow,
  getDaysInMonth,
  resolveLocalDateStart,
  shiftYearMonth,
  type BudgetPeriodWindow,
  type LocalCalendarDate,
} from '../../lib/period';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { colors } from '../../theme/tokens';
import { getEnvelopeAlertBanner, getEnvelopeSnapshot } from '../envelopes/queries';
import { toStorageFailure } from '../sync/outbox';

export type HomeTimeframe = 'all_time' | 'this_year' | 'this_month';

export interface TimeframeTotals {
  readonly netBalanceCents: number;
  readonly incomeCents: number;
  readonly outflowCents: number;
}

export interface HomeLoanReminder {
  readonly loanId: string;
  readonly name: string;
  readonly icon: string;
  readonly minimumPaymentCents: number | null;
  readonly dueLabel: string;
  readonly dueMs: number;
}

export interface HomeRecentTransaction {
  readonly id: string;
  readonly type: 'expense' | 'income' | 'loan_payment';
  readonly amountCents: number;
  readonly title: string;
  readonly note: string | null;
  readonly occurredAtMs: number;
  readonly dateLabel: string;
  readonly hasReceipt: boolean;
  readonly icon: string;
  readonly categoryColorToken?: string | null;
  readonly categoryOrLoanLabel: string;
  readonly memberInitial: string;
  readonly memberDisplayName: string;
  readonly memberColor: string;
}

export type HomeAlert =
  | {
      readonly id: string;
      readonly kind: 'loan_due';
      readonly title: string;
      readonly subtitle: string;
      readonly icon: string;
      readonly loanId: string;
    }
  | {
      readonly id: string;
      readonly kind: 'envelope_warning';
      readonly tier: 'warning' | 'over';
      readonly title: string;
      readonly subtitle: string;
      readonly icon: string;
      readonly affectedCount: number;
    };

export interface HomeDashboardSnapshot {
  readonly household: HouseholdRow;
  readonly members: readonly MemberRow[];
  readonly currentPeriodMonthKey: string;
  readonly totalsByTimeframe: Record<HomeTimeframe, TimeframeTotals>;
  readonly loanReminder: HomeLoanReminder | null;
  readonly alerts: readonly HomeAlert[];
  readonly recentTransactions: readonly HomeRecentTransaction[];
}

export interface HomeDashboardQueryInput {
  readonly currentDate: LocalCalendarDate;
  readonly currentUserId?: string | null;
}

function buildTimeframeTotals(incomeRaw: number, outflowRaw: number): TimeframeTotals {
  const incomeCents = Number(incomeRaw ?? 0);
  const outflowCents = Number(outflowRaw ?? 0);
  const netRaw = incomeCents - outflowCents;
  const netBalanceCents = netRaw === 0 ? 0 : netRaw;
  return {
    netBalanceCents,
    incomeCents,
    outflowCents,
  };
}

function compareCalendarDates(a: LocalCalendarDate, b: LocalCalendarDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

function addCalendarDays(date: LocalCalendarDate, days: number): LocalCalendarDate {
  let { year, month, day } = date;
  for (let i = 0; i < days; i += 1) {
    const maxDay = getDaysInMonth(year, month);
    if (day < maxDay) {
      day += 1;
    } else {
      const next = shiftYearMonth(year, month, 1);
      year = next.year;
      month = next.month;
      day = 1;
    }
  }
  return { year, month, day };
}

function resolveEarliestLoanReminder(
  dbInstance: HearthDatabase,
  householdId: string,
  currentDate: LocalCalendarDate,
  window: BudgetPeriodWindow,
): HomeLoanReminder | null {
  const activeLoans = dbInstance
    .select()
    .from(loans)
    .where(and(eq(loans.householdId, householdId), isNull(loans.deletedAtMs)))
    .all();

  if (activeLoans.length === 0) {
    return null;
  }

  const paidRows = dbInstance
    .select({
      loanId: transactions.loanId,
      paidCents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, householdId),
        eq(transactions.type, 'loan_payment'),
        isNull(transactions.deletedAtMs),
      ),
    )
    .groupBy(transactions.loanId)
    .all();

  const paidMap = new Map<string, number>();
  for (const row of paidRows) {
    if (row.loanId) {
      paidMap.set(row.loanId, Number(row.paidCents));
    }
  }

  const periodPaidRows = dbInstance
    .select({ loanId: transactions.loanId })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, householdId),
        eq(transactions.type, 'loan_payment'),
        isNull(transactions.deletedAtMs),
        gte(transactions.occurredAtMs, window.startMs),
        lt(transactions.occurredAtMs, window.endMs),
      ),
    )
    .all();

  const paidInPeriodSet = new Set<string>();
  for (const row of periodPaidRows) {
    if (row.loanId) {
      paidInPeriodSet.add(row.loanId);
    }
  }

  const sevenDaysAheadDate = addCalendarDays(currentDate, 7);
  const nextMonthFromCurrent = shiftYearMonth(currentDate.year, currentDate.month, 1);
  const candidateMonthsMap = new Map<string, { year: number; month: number }>();
  for (const ym of [
    { year: window.startDate.year, month: window.startDate.month },
    { year: currentDate.year, month: currentDate.month },
    nextMonthFromCurrent,
  ]) {
    candidateMonthsMap.set(`${ym.year}-${ym.month}`, ym);
  }
  const candidateMonths = Array.from(candidateMonthsMap.values());

  const candidates: HomeLoanReminder[] = [];

  for (const loan of activeLoans) {
    const paidCents = paidMap.get(loan.id) ?? 0;
    const remainingPrincipalCents = Math.max(0, loan.originalPrincipalCents - paidCents);
    if (remainingPrincipalCents <= 0) continue;
    if (paidInPeriodSet.has(loan.id)) continue;
    if (loan.reminderDismissedMonth === window.monthKey) continue;

    let bestForLoan: HomeLoanReminder | null = null;

    for (const ym of candidateMonths) {
      const clampedDay = Math.min(loan.dueDayOfMonth, getDaysInMonth(ym.year, ym.month));
      const dueResolved = resolveLocalDateStart(ym.year, ym.month, clampedDay);
      const dueDate = dueResolved.date;
      const dueMs = dueResolved.ms;

      const cmpToday = compareCalendarDates(dueDate, currentDate);
      const cmpSeven = compareCalendarDates(dueDate, sevenDaysAheadDate);

      let dueLabel: string | null = null;
      if (cmpToday >= 0 && cmpSeven <= 0) {
        dueLabel =
          cmpToday === 0 ? 'due Today' : `due ${formatShortCalendarDate(dueDate, false)}`;
      } else if (cmpToday < 0 && dueMs >= window.startMs && dueMs < window.endMs) {
        dueLabel = `overdue since ${formatShortCalendarDate(dueDate, false)}`;
      }

      if (dueLabel !== null) {
        if (!bestForLoan || dueMs < bestForLoan.dueMs) {
          bestForLoan = {
            loanId: loan.id,
            name: loan.name,
            icon: loan.icon,
            minimumPaymentCents: loan.minimumPaymentCents,
            dueLabel,
            dueMs,
          };
        }
      }
    }

    if (bestForLoan) {
      candidates.push(bestForLoan);
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    if (a.dueMs !== b.dueMs) return a.dueMs - b.dueMs;
    const nameCmp = a.name.localeCompare(b.name);
    if (nameCmp !== 0) return nameCmp;
    return a.loanId.localeCompare(b.loanId);
  });

  return candidates[0];
}

/**
 * Computes the complete Home dashboard snapshot for the single active local
 * household from SQLite. Returns `ok(null)` when no active household exists,
 * and `VALIDATION_ERROR` when the persisted `budgetResetDay` is invalid.
 */
export function getHomeDashboardSnapshot(
  input: HomeDashboardQueryInput,
  dbInstance: HearthDatabase = db,
): Result<HomeDashboardSnapshot | null, StorageError> {
  try {
    const household =
      dbInstance
        .select()
        .from(households)
        .where(isNull(households.deletedAtMs))
        .orderBy(asc(households.createdAtMs))
        .limit(1)
        .get() ?? null;

    if (!household) {
      return ok(null);
    }

    try {
      assertValidBudgetResetDay(household.budgetResetDay);
    } catch (validationError) {
      return storageErr(
        'VALIDATION_ERROR',
        validationError instanceof Error
          ? validationError.message
          : 'Invalid household budgetResetDay',
        validationError,
      );
    }

    const currentPeriod = getBudgetPeriodWindow(input.currentDate, household.budgetResetDay);

    const activeMembers = dbInstance
      .select()
      .from(members)
      .where(and(eq(members.householdId, household.id), isNull(members.deletedAtMs)))
      .orderBy(asc(members.createdAtMs))
      .all();

    const { year, month } = input.currentDate;
    const yearStartMs = resolveLocalDateStart(year, 1, 1).ms;
    const nextYearStartMs = resolveLocalDateStart(year + 1, 1, 1).ms;
    const monthStartMs = resolveLocalDateStart(year, month, 1).ms;
    const nextMonth = shiftYearMonth(year, month, 1);
    const nextMonthStartMs = resolveLocalDateStart(nextMonth.year, nextMonth.month, 1).ms;

    const totalsRow = dbInstance
      .select({
        allTimeIncomeCents: sql<number>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amountCents} else 0 end), 0)`,
        allTimeOutflowCents: sql<number>`coalesce(sum(case when ${transactions.type} in ('expense', 'loan_payment') then ${transactions.amountCents} else 0 end), 0)`,
        thisYearIncomeCents: sql<number>`coalesce(sum(case when ${transactions.type} = 'income' and ${transactions.occurredAtMs} >= ${yearStartMs} and ${transactions.occurredAtMs} < ${nextYearStartMs} then ${transactions.amountCents} else 0 end), 0)`,
        thisYearOutflowCents: sql<number>`coalesce(sum(case when ${transactions.type} in ('expense', 'loan_payment') and ${transactions.occurredAtMs} >= ${yearStartMs} and ${transactions.occurredAtMs} < ${nextYearStartMs} then ${transactions.amountCents} else 0 end), 0)`,
        thisMonthIncomeCents: sql<number>`coalesce(sum(case when ${transactions.type} = 'income' and ${transactions.occurredAtMs} >= ${monthStartMs} and ${transactions.occurredAtMs} < ${nextMonthStartMs} then ${transactions.amountCents} else 0 end), 0)`,
        thisMonthOutflowCents: sql<number>`coalesce(sum(case when ${transactions.type} in ('expense', 'loan_payment') and ${transactions.occurredAtMs} >= ${monthStartMs} and ${transactions.occurredAtMs} < ${nextMonthStartMs} then ${transactions.amountCents} else 0 end), 0)`,
      })
      .from(transactions)
      .where(and(eq(transactions.householdId, household.id), isNull(transactions.deletedAtMs)))
      .get();

    const totalsByTimeframe: Record<HomeTimeframe, TimeframeTotals> = {
      all_time: buildTimeframeTotals(
        totalsRow?.allTimeIncomeCents ?? 0,
        totalsRow?.allTimeOutflowCents ?? 0,
      ),
      this_year: buildTimeframeTotals(
        totalsRow?.thisYearIncomeCents ?? 0,
        totalsRow?.thisYearOutflowCents ?? 0,
      ),
      this_month: buildTimeframeTotals(
        totalsRow?.thisMonthIncomeCents ?? 0,
        totalsRow?.thisMonthOutflowCents ?? 0,
      ),
    };

    const loanReminder = resolveEarliestLoanReminder(
      dbInstance,
      household.id,
      input.currentDate,
      currentPeriod,
    );

    const recentRows = dbInstance
      .select({
        id: transactions.id,
        type: transactions.type,
        amountCents: transactions.amountCents,
        title: transactions.title,
        note: transactions.note,
        occurredAtMs: transactions.occurredAtMs,
        hasReceipt: transactions.hasReceipt,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColorToken: categories.colorToken,
        loanName: loans.name,
        loanIcon: loans.icon,
        memberDisplayName: members.displayName,
        memberAvatarColor: members.avatarColor,
      })
      .from(transactions)
      .leftJoin(
        categories,
        and(eq(transactions.categoryId, categories.id), isNull(categories.deletedAtMs)),
      )
      .leftJoin(
        loans,
        and(eq(transactions.loanId, loans.id), isNull(loans.deletedAtMs)),
      )
      .leftJoin(
        members,
        and(eq(transactions.memberId, members.id), isNull(members.deletedAtMs)),
      )
      .where(and(eq(transactions.householdId, household.id), isNull(transactions.deletedAtMs)))
      .orderBy(desc(transactions.occurredAtMs), desc(transactions.createdAtMs))
      .limit(5)
      .all();

    const recentTransactions: HomeRecentTransaction[] = recentRows.map((row) => {
      const isLoan = row.type === 'loan_payment';
      const icon = isLoan ? row.loanIcon ?? '💳' : row.categoryIcon ?? '🧾';
      const categoryOrLoanLabel = isLoan
        ? row.loanName ?? 'Loan'
        : row.categoryName ?? 'Uncategorized';
      const memberDisplayName = row.memberDisplayName ?? 'Former member';
      const memberInitial = row.memberDisplayName
        ? row.memberDisplayName.trim().charAt(0).toUpperCase() || '?'
        : '?';
      const memberColor = row.memberAvatarColor ?? colors.textSecondary;

      return {
        id: row.id,
        type: row.type,
        amountCents: row.amountCents,
        title: row.title,
        note: row.note,
        occurredAtMs: row.occurredAtMs,
        dateLabel: formatRelativeCalendarDate(row.occurredAtMs, input.currentDate),
        hasReceipt: row.hasReceipt,
        icon,
        categoryColorToken: isLoan ? null : row.categoryColorToken ?? null,
        categoryOrLoanLabel,
        memberInitial,
        memberDisplayName,
        memberColor,
      };
    });

    const envelopeRes = getEnvelopeSnapshot(
      {
        householdId: household.id,
        currentDate: input.currentDate,
        selectedOffset: 0,
      },
      dbInstance,
    );

    const alerts: HomeAlert[] = [];
    if (loanReminder) {
      alerts.push({
        id: `loan-${loanReminder.loanId}`,
        kind: 'loan_due',
        title: loanReminder.name,
        subtitle: loanReminder.dueLabel,
        icon: loanReminder.icon,
        loanId: loanReminder.loanId,
      });
    }
    if (envelopeRes.ok) {
      const envelopeBanner = getEnvelopeAlertBanner(
        {
          householdId: household.id,
          monthKey: currentPeriod.monthKey,
          selectedOffset: 0,
          envelopes: envelopeRes.value.envelopes,
          currentUserId: input.currentUserId ?? null,
        },
        dbInstance,
      );
      if (envelopeBanner) {
        const count = envelopeBanner.affectedCount;
        alerts.push({
          id: `envelope-${envelopeBanner.tier}`,
          kind: 'envelope_warning',
          tier: envelopeBanner.tier,
          title:
            envelopeBanner.tier === 'over'
              ? `${count} ${count === 1 ? 'envelope needs cover' : 'envelopes need cover'}`
              : `${count} ${count === 1 ? 'envelope at 80%+' : 'envelopes at 80%+'}`,
          subtitle: 'Tap to review in Envelopes',
          icon: envelopeBanner.tier === 'over' ? '⚠️' : '🔔',
          affectedCount: count,
        });
      }
    }

    return ok({
      household,
      members: activeMembers,
      currentPeriodMonthKey: currentPeriod.monthKey,
      totalsByTimeframe,
      loanReminder,
      alerts,
      recentTransactions,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to load home dashboard snapshot');
  }
}
