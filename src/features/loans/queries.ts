import { and, asc, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import { db, type HearthDatabase } from '../../db/client';
import {
  households,
  loans,
  members,
  transactions,
  type HouseholdRow,
  type LoanRow,
  type MemberRow,
} from '../../db/schema';
import {
  type BudgetPeriodWindow,
  formatRelativeCalendarDate,
  getBudgetPeriodWindow,
  type LocalCalendarDate,
} from '../../lib/period';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { colors } from '../../theme/tokens';
import { toStorageFailure } from '../sync/outbox';
import {
  type LoanDueStatus,
  resolveLoanCycleDueInfo,
} from './calculations';

export interface LoanWithPayoff {
  readonly loan: LoanRow;
  readonly paidPrincipalCents: number;
  readonly remainingPrincipalCents: number;
}

export interface LoanCardItem {
  readonly loan: LoanRow;
  readonly paidPrincipalCents: number;
  readonly remainingPrincipalCents: number;
  readonly paidThisCycleCents: number;
  readonly payoffPercent: number;
  readonly cycleDueDate: LocalCalendarDate;
  readonly nextCycleDueDate: LocalCalendarDate;
  readonly dueDateMs: number;
  readonly dueStatus: LoanDueStatus;
}

export interface LoansDashboardSummary {
  readonly totalRemainingCents: number;
  readonly totalOriginalCents: number;
  readonly paidThisMonthCents: number;
  readonly summaryProgressRatio: number;
}

export interface LoansDashboardSnapshot {
  readonly household: HouseholdRow;
  readonly members: readonly MemberRow[];
  readonly window: BudgetPeriodWindow;
  readonly summary: LoansDashboardSummary;
  readonly loans: readonly LoanCardItem[];
}

export interface LoanPaymentHistoryItem {
  readonly id: string;
  readonly title: string;
  readonly amountCents: number;
  readonly occurredAtMs: number;
  readonly dateLabel: string;
  readonly memberInitial: string;
  readonly memberColor: string;
  readonly memberName: string;
}

export interface LoanDetailSnapshot {
  readonly household: HouseholdRow;
  readonly window: BudgetPeriodWindow;
  readonly item: LoanCardItem;
  readonly recentPayments: readonly LoanPaymentHistoryItem[];
}

const LOAN_SORT_TIER: Record<LoanDueStatus, number> = {
  overdue: 0,
  due_soon: 0,
  upcoming: 0,
  paid_this_cycle: 1,
  paid_off: 2,
};

function compareLoanCardItems(a: LoanCardItem, b: LoanCardItem): number {
  const tierA = LOAN_SORT_TIER[a.dueStatus];
  const tierB = LOAN_SORT_TIER[b.dueStatus];
  if (tierA !== tierB) {
    return tierA - tierB;
  }

  if (tierA < 2 && a.dueDateMs !== b.dueDateMs) {
    return a.dueDateMs - b.dueDateMs;
  }

  const nameCmp = a.loan.name.localeCompare(b.loan.name);
  if (nameCmp !== 0) {
    return nameCmp;
  }

  return a.loan.id.localeCompare(b.loan.id);
}

/**
 * Lists active loans for a household with remaining principal computed dynamically
 * across all-time active `loan_payment` transactions:
 * `max(0, originalPrincipalCents - sum(all active loan_payment))`.
 */
export function listLoansWithRemainingPrincipal(
  householdId: string,
  dbInstance: HearthDatabase = db,
): Result<LoanWithPayoff[], StorageError> {
  try {
    const activeLoans = dbInstance
      .select()
      .from(loans)
      .where(and(eq(loans.householdId, householdId), isNull(loans.deletedAtMs)))
      .orderBy(asc(loans.dueDayOfMonth), asc(loans.name))
      .all();

    const paymentRows = dbInstance
      .select({
        loanId: transactions.loanId,
        paidCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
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

    const paidByLoanId = new Map<string, number>();
    for (const row of paymentRows) {
      if (row.loanId) {
        paidByLoanId.set(row.loanId, Number(row.paidCents) || 0);
      }
    }

    const result: LoanWithPayoff[] = activeLoans.map((loan) => {
      const paidPrincipalCents = paidByLoanId.get(loan.id) ?? 0;
      return {
        loan,
        paidPrincipalCents,
        remainingPrincipalCents: Math.max(0, loan.originalPrincipalCents - paidPrincipalCents),
      };
    });

    return ok(result);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to query loan remaining principal');
  }
}

/**
 * Computes the complete `Loans & Debt` dashboard snapshot from local SQLite
 * for the active household and current `budgetResetDay` billing period.
 */
export function getLoansDashboardSnapshot(
  params: {
    readonly currentDate: LocalCalendarDate;
    readonly householdId?: string;
  },
  dbInstance: HearthDatabase = db,
): Result<LoansDashboardSnapshot | null, StorageError> {
  try {
    const household = params.householdId
      ? dbInstance
          .select()
          .from(households)
          .where(and(eq(households.id, params.householdId), isNull(households.deletedAtMs)))
          .get()
      : dbInstance
          .select()
          .from(households)
          .where(isNull(households.deletedAtMs))
          .orderBy(asc(households.createdAtMs))
          .limit(1)
          .get();

    if (!household) {
      return ok(null);
    }

    let window: BudgetPeriodWindow;
    try {
      window = getBudgetPeriodWindow(params.currentDate, household.budgetResetDay);
    } catch (cause) {
      return storageErr(
        'VALIDATION_ERROR',
        cause instanceof Error ? cause.message : 'Invalid budget reset day',
      );
    }

    const activeMembers = dbInstance
      .select()
      .from(members)
      .where(and(eq(members.householdId, household.id), isNull(members.deletedAtMs)))
      .orderBy(asc(members.createdAtMs))
      .all();

    const activeLoans = dbInstance
      .select()
      .from(loans)
      .where(and(eq(loans.householdId, household.id), isNull(loans.deletedAtMs)))
      .all();

    const allTimePaymentRows = dbInstance
      .select({
        loanId: transactions.loanId,
        paidCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, household.id),
          eq(transactions.type, 'loan_payment'),
          isNull(transactions.deletedAtMs),
        ),
      )
      .groupBy(transactions.loanId)
      .all();

    const paidAllTimeByLoan = new Map<string, number>();
    for (const row of allTimePaymentRows) {
      if (row.loanId) {
        paidAllTimeByLoan.set(row.loanId, Number(row.paidCents) || 0);
      }
    }

    const cyclePaymentRows = dbInstance
      .select({
        loanId: transactions.loanId,
        paidCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, household.id),
          eq(transactions.type, 'loan_payment'),
          isNull(transactions.deletedAtMs),
          gte(transactions.occurredAtMs, window.startMs),
          lt(transactions.occurredAtMs, window.endMs),
        ),
      )
      .groupBy(transactions.loanId)
      .all();

    const paidThisCycleByLoan = new Map<string, number>();
    for (const row of cyclePaymentRows) {
      if (row.loanId) {
        paidThisCycleByLoan.set(row.loanId, Number(row.paidCents) || 0);
      }
    }

    const paidThisMonthRow = dbInstance
      .select({
        totalCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, household.id),
          eq(transactions.type, 'loan_payment'),
          isNull(transactions.deletedAtMs),
          gte(transactions.occurredAtMs, window.startMs),
          lt(transactions.occurredAtMs, window.endMs),
        ),
      )
      .get();

    const paidThisMonthCents = Number(paidThisMonthRow?.totalCents) || 0;

    let totalRemainingCents = 0;
    let totalOriginalCents = 0;

    const items: LoanCardItem[] = activeLoans.map((loan) => {
      const paidPrincipalCents = paidAllTimeByLoan.get(loan.id) ?? 0;
      const paidThisCycleCents = paidThisCycleByLoan.get(loan.id) ?? 0;
      const dueInfo = resolveLoanCycleDueInfo({
        dueDayOfMonth: loan.dueDayOfMonth,
        window,
        currentDate: params.currentDate,
        originalPrincipalCents: loan.originalPrincipalCents,
        paidPrincipalCents,
        paidThisCycleCents,
      });

      totalRemainingCents += dueInfo.remainingPrincipalCents;
      totalOriginalCents += loan.originalPrincipalCents;

      return {
        loan,
        paidPrincipalCents,
        remainingPrincipalCents: dueInfo.remainingPrincipalCents,
        paidThisCycleCents,
        payoffPercent: dueInfo.payoffPercent,
        cycleDueDate: dueInfo.cycleDueDate,
        nextCycleDueDate: dueInfo.nextCycleDueDate,
        dueDateMs: dueInfo.dueDateMs,
        dueStatus: dueInfo.dueStatus,
      };
    });

    items.sort(compareLoanCardItems);

    const summaryProgressRatio =
      totalOriginalCents > 0
        ? Math.min(1, Math.max(0, (totalOriginalCents - totalRemainingCents) / totalOriginalCents))
        : 0;

    return ok({
      household,
      members: activeMembers,
      window,
      summary: {
        totalRemainingCents,
        totalOriginalCents,
        paidThisMonthCents,
        summaryProgressRatio,
      },
      loans: items,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to query loans dashboard');
  }
}

/**
 * Fetches full details and up to `limit` (default `20`) recent active `loan_payment`
 * rows for a single active loan, with removed-member fallbacks.
 */
export function getLoanDetailSnapshot(
  params: {
    readonly householdId: string;
    readonly loanId: string;
    readonly currentDate: LocalCalendarDate;
    readonly limit?: number;
  },
  dbInstance: HearthDatabase = db,
): Result<LoanDetailSnapshot | null, StorageError> {
  try {
    const household = dbInstance
      .select()
      .from(households)
      .where(and(eq(households.id, params.householdId), isNull(households.deletedAtMs)))
      .get();

    if (!household) {
      return ok(null);
    }

    const loan = dbInstance
      .select()
      .from(loans)
      .where(
        and(
          eq(loans.id, params.loanId),
          eq(loans.householdId, household.id),
          isNull(loans.deletedAtMs),
        ),
      )
      .get();

    if (!loan) {
      return ok(null);
    }

    let window: BudgetPeriodWindow;
    try {
      window = getBudgetPeriodWindow(params.currentDate, household.budgetResetDay);
    } catch (cause) {
      return storageErr(
        'VALIDATION_ERROR',
        cause instanceof Error ? cause.message : 'Invalid budget reset day',
      );
    }

    const allTimeRow = dbInstance
      .select({
        paidCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, household.id),
          eq(transactions.loanId, loan.id),
          eq(transactions.type, 'loan_payment'),
          isNull(transactions.deletedAtMs),
        ),
      )
      .get();

    const cycleRow = dbInstance
      .select({
        paidCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, household.id),
          eq(transactions.loanId, loan.id),
          eq(transactions.type, 'loan_payment'),
          isNull(transactions.deletedAtMs),
          gte(transactions.occurredAtMs, window.startMs),
          lt(transactions.occurredAtMs, window.endMs),
        ),
      )
      .get();

    const paidPrincipalCents = Number(allTimeRow?.paidCents) || 0;
    const paidThisCycleCents = Number(cycleRow?.paidCents) || 0;

    const dueInfo = resolveLoanCycleDueInfo({
      dueDayOfMonth: loan.dueDayOfMonth,
      window,
      currentDate: params.currentDate,
      originalPrincipalCents: loan.originalPrincipalCents,
      paidPrincipalCents,
      paidThisCycleCents,
    });

    const limit = Math.max(1, Math.min(100, Math.trunc(params.limit ?? 20)));
    const paymentRows = dbInstance
      .select({
        id: transactions.id,
        title: transactions.title,
        amountCents: transactions.amountCents,
        occurredAtMs: transactions.occurredAtMs,
        memberColor: members.avatarColor,
        memberName: members.displayName,
      })
      .from(transactions)
      .leftJoin(
        members,
        and(eq(transactions.memberId, members.id), isNull(members.deletedAtMs)),
      )
      .where(
        and(
          eq(transactions.householdId, household.id),
          eq(transactions.loanId, loan.id),
          eq(transactions.type, 'loan_payment'),
          isNull(transactions.deletedAtMs),
        ),
      )
      .orderBy(desc(transactions.occurredAtMs), desc(transactions.createdAtMs))
      .limit(limit)
      .all();

    const recentPayments: LoanPaymentHistoryItem[] = paymentRows.map((row) => {
      const trimmedName = row.memberName?.trim() ?? '';
      return {
        id: row.id,
        title: row.title,
        amountCents: row.amountCents,
        occurredAtMs: row.occurredAtMs,
        dateLabel: formatRelativeCalendarDate(row.occurredAtMs, params.currentDate),
        memberInitial: trimmedName.length > 0 ? trimmedName.charAt(0).toUpperCase() : '?',
        memberColor: row.memberColor ?? colors.textSecondary,
        memberName: trimmedName.length > 0 ? trimmedName : 'Former member',
      };
    });

    return ok({
      household,
      window,
      item: {
        loan,
        paidPrincipalCents,
        remainingPrincipalCents: dueInfo.remainingPrincipalCents,
        paidThisCycleCents,
        payoffPercent: dueInfo.payoffPercent,
        cycleDueDate: dueInfo.cycleDueDate,
        nextCycleDueDate: dueInfo.nextCycleDueDate,
        dueDateMs: dueInfo.dueDateMs,
        dueStatus: dueInfo.dueStatus,
      },
      recentPayments,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to query loan detail');
  }
}
