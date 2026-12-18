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
  getDaysInMonth,
  listSelectablePeriods,
  resolveLocalDateStart,
  shiftYearMonth,
  type LocalCalendarDate,
  type SelectablePeriod,
} from '../../lib/period';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { colors } from '../../theme/tokens';
import { getEnvelopeAlertBanner, getEnvelopeSnapshot } from '../envelopes/queries';
import { toStorageFailure } from '../sync/outbox';

export type HeroBasis = 'income' | 'none';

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
  readonly periods: readonly SelectablePeriod[];
  readonly selectedPeriod: SelectablePeriod;
  readonly totalBudgetedCents: number;
  readonly periodIncomeCents: number;
  readonly totalOutflowCents: number;
  readonly heroBasis: HeroBasis;
  readonly budgetTargetCents: number;
  readonly safeToSpendCents: number;
  readonly isOver: boolean;
  readonly progressRatio: number;
  readonly loanReminder: HomeLoanReminder | null;
  readonly alerts: readonly HomeAlert[];
  readonly recentTransactions: readonly HomeRecentTransaction[];
  readonly envelopeSummary?: {
    readonly readyToAssignCents: number;
    readonly leftInEnvelopesCents: number;
    readonly isEnvelopeModeActive: boolean;
  };
}

export interface HomeDashboardQueryInput {
  readonly currentDate: LocalCalendarDate;
  readonly selectedOffset: number;
  readonly currentUserId?: string | null;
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
  window: SelectablePeriod,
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

    const periods = listSelectablePeriods(input.currentDate, household.budgetResetDay, 13);
    const clampedOffset = Math.max(-12, Math.min(0, Math.trunc(input.selectedOffset)));
    const selectedPeriod =
      periods.find((p) => p.offset === clampedOffset) ?? periods[0];

    const activeMembers = dbInstance
      .select()
      .from(members)
      .where(and(eq(members.householdId, household.id), isNull(members.deletedAtMs)))
      .orderBy(asc(members.createdAtMs))
      .all();

    const totalBudgetedCents = 0;

    const periodTotalsRows = dbInstance
      .select({
        type: transactions.type,
        totalCents: sql<number>`coalesce(sum(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, household.id),
          isNull(transactions.deletedAtMs),
          gte(transactions.occurredAtMs, selectedPeriod.startMs),
          lt(transactions.occurredAtMs, selectedPeriod.endMs),
        ),
      )
      .groupBy(transactions.type)
      .all();

    let periodIncomeCents = 0;
    let totalOutflowCents = 0;
    for (const row of periodTotalsRows) {
      const amount = Number(row.totalCents ?? 0);
      if (row.type === 'income') {
        periodIncomeCents += amount;
      } else if (row.type === 'expense' || row.type === 'loan_payment') {
        totalOutflowCents += amount;
      }
    }

    const heroBasis: HeroBasis = periodIncomeCents > 0 ? 'income' : 'none';
    const budgetTargetCents = periodIncomeCents;

    const loanReminder =
      clampedOffset === 0
        ? resolveEarliestLoanReminder(
            dbInstance,
            household.id,
            input.currentDate,
            selectedPeriod,
          )
        : null;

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
      .where(
        and(
          eq(transactions.householdId, household.id),
          isNull(transactions.deletedAtMs),
          gte(transactions.occurredAtMs, selectedPeriod.startMs),
          lt(transactions.occurredAtMs, selectedPeriod.endMs),
        ),
      )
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
        selectedOffset: clampedOffset,
      },
      dbInstance,
    );
    const readyToAssignCents = envelopeRes.ok ? envelopeRes.value.readyToAssignCents : 0;
    const leftInEnvelopesCents = envelopeRes.ok ? envelopeRes.value.leftInEnvelopesCents : 0;
    const envelopeSpentCents = envelopeRes.ok
      ? envelopeRes.value.periodSpentCents
      : totalOutflowCents;
    const totalEnvelopeFundsCents = Math.max(0, leftInEnvelopesCents + envelopeSpentCents);
    const envelopeProgressRatio =
      totalEnvelopeFundsCents > 0
        ? Math.min(1, envelopeSpentCents / totalEnvelopeFundsCents)
        : envelopeSpentCents > 0
          ? 1
          : 0;
    const envelopeSummary = {
      readyToAssignCents,
      leftInEnvelopesCents,
      isEnvelopeModeActive: true,
    };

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
          monthKey: selectedPeriod.monthKey,
          selectedOffset: clampedOffset,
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
      periods,
      selectedPeriod,
      totalBudgetedCents,
      periodIncomeCents,
      totalOutflowCents,
      heroBasis,
      budgetTargetCents,
      safeToSpendCents: leftInEnvelopesCents,
      isOver: leftInEnvelopesCents < 0,
      progressRatio: envelopeProgressRatio,
      loanReminder,
      alerts,
      recentTransactions,
      envelopeSummary,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to load home dashboard snapshot');
  }
}
