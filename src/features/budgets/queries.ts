import { and, asc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db, type HearthDatabase } from '../../db/client';
import {
  budgets,
  categories,
  members,
  transactions,
  type BudgetRow,
  type CategoryRow,
} from '../../db/schema';
import { getBudgetPeriodWindow, type LocalCalendarDate } from '../../lib/period';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { toStorageFailure } from '../sync/outbox';

export interface PeriodQueryInput {
  readonly householdId: string;
  readonly referenceDate: LocalCalendarDate;
  readonly budgetResetDay: number;
}

export interface BudgetCategoryProgress {
  readonly budget: BudgetRow;
  readonly category: CategoryRow;
  readonly spentCents: number;
  readonly remainingCents: number;
}

export interface BudgetProgressPeriodResult {
  readonly monthKey: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly items: BudgetCategoryProgress[];
}

export interface MemberPeriodTotal {
  readonly memberId: string;
  readonly displayName: string | null;
  readonly avatarColor: string | null;
  readonly isActiveMember: boolean;
  readonly earnedCents: number;
  readonly spentCents: number;
}

export interface HouseholdPeriodSummary {
  readonly monthKey: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly periodIncomeCents: number;
  readonly periodSpentCents: number;
  readonly safeToSpendCents: number;
  readonly memberTotals: MemberPeriodTotal[];
}

/**
 * Computes monthly budget progress per active category for the period resolved
 * from `referenceDate` and `budgetResetDay` using half-open `[startMs, endMs)`
 * local calendar bounds.
 */
export function getBudgetProgressForPeriod(
  input: PeriodQueryInput,
  dbInstance: HearthDatabase = db,
): Result<BudgetProgressPeriodResult, StorageError> {
  let window;
  try {
    window = getBudgetPeriodWindow(input.referenceDate, input.budgetResetDay);
  } catch (cause) {
    return storageErr(
      'VALIDATION_ERROR',
      cause instanceof Error ? cause.message : 'Invalid budget period parameters',
      cause,
    );
  }

  try {
    const budgetRows = dbInstance
      .select({
        budget: budgets,
        category: categories,
      })
      .from(budgets)
      .innerJoin(
        categories,
        and(eq(budgets.categoryId, categories.id), isNull(categories.deletedAtMs)),
      )
      .where(
        and(
          eq(budgets.householdId, input.householdId),
          eq(budgets.monthKey, window.monthKey),
          isNull(budgets.deletedAtMs),
        ),
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name))
      .all();

    const spentRows = dbInstance
      .select({
        categoryId: transactions.categoryId,
        totalCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, input.householdId),
          eq(transactions.type, 'expense'),
          isNull(transactions.deletedAtMs),
          gte(transactions.occurredAtMs, window.startMs),
          lt(transactions.occurredAtMs, window.endMs),
        ),
      )
      .groupBy(transactions.categoryId)
      .all();

    const spentByCategory = new Map<string, number>();
    for (const row of spentRows) {
      if (row.categoryId) {
        spentByCategory.set(row.categoryId, Number(row.totalCents) || 0);
      }
    }

    const items: BudgetCategoryProgress[] = budgetRows.map(({ budget, category }) => {
      const spentCents = spentByCategory.get(category.id) ?? 0;
      return {
        budget,
        category,
        spentCents,
        remainingCents: budget.limitCents - spentCents,
      };
    });

    return ok({
      monthKey: window.monthKey,
      startMs: window.startMs,
      endMs: window.endMs,
      items,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to query budget progress');
  }
}

/**
 * Computes household-wide and per-member earned/spent totals for the period
 * `[startMs, endMs)`, counting `expense` + `loan_payment` as spent and
 * retaining historical transactions of removed members.
 */
export function getHouseholdPeriodSummary(
  input: PeriodQueryInput,
  dbInstance: HearthDatabase = db,
): Result<HouseholdPeriodSummary, StorageError> {
  let window;
  try {
    window = getBudgetPeriodWindow(input.referenceDate, input.budgetResetDay);
  } catch (cause) {
    return storageErr(
      'VALIDATION_ERROR',
      cause instanceof Error ? cause.message : 'Invalid budget period parameters',
      cause,
    );
  }

  try {
    const memberRows = dbInstance
      .select()
      .from(members)
      .where(eq(members.householdId, input.householdId))
      .all();

    const memberById = new Map(memberRows.map((m) => [m.id, m]));

    const txTotals = dbInstance
      .select({
        memberId: transactions.memberId,
        type: transactions.type,
        totalCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, input.householdId),
          isNull(transactions.deletedAtMs),
          inArray(transactions.type, ['expense', 'income', 'loan_payment']),
          gte(transactions.occurredAtMs, window.startMs),
          lt(transactions.occurredAtMs, window.endMs),
        ),
      )
      .groupBy(transactions.memberId, transactions.type)
      .all();

    let periodIncomeCents = 0;
    let periodSpentCents = 0;
    const perMember = new Map<string, { earnedCents: number; spentCents: number }>();

    for (const m of memberRows) {
      if (m.deletedAtMs === null) {
        perMember.set(m.id, { earnedCents: 0, spentCents: 0 });
      }
    }

    for (const row of txTotals) {
      const amount = Number(row.totalCents) || 0;
      const entry = perMember.get(row.memberId) ?? { earnedCents: 0, spentCents: 0 };

      if (row.type === 'income') {
        periodIncomeCents += amount;
        entry.earnedCents += amount;
      } else if (row.type === 'expense' || row.type === 'loan_payment') {
        periodSpentCents += amount;
        entry.spentCents += amount;
      }

      perMember.set(row.memberId, entry);
    }

    const memberTotals: MemberPeriodTotal[] = [];
    for (const [memberId, totals] of perMember.entries()) {
      const member = memberById.get(memberId);
      memberTotals.push({
        memberId,
        displayName: member?.displayName ?? null,
        avatarColor: member?.avatarColor ?? null,
        isActiveMember: member ? member.deletedAtMs === null : false,
        earnedCents: totals.earnedCents,
        spentCents: totals.spentCents,
      });
    }

    return ok({
      monthKey: window.monthKey,
      startMs: window.startMs,
      endMs: window.endMs,
      periodIncomeCents,
      periodSpentCents,
      safeToSpendCents: periodIncomeCents - periodSpentCents,
      memberTotals,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to query household period summary');
  }
}
