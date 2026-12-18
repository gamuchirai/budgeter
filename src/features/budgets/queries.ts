import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db, type HearthDatabase } from '../../db/client';
import {
  budgetAlertDismissals,
  budgets,
  categories,
  households,
  members,
  transactions,
  type BudgetRow,
  type CategoryRow,
  type HouseholdRow,
} from '../../db/schema';
import {
  getBudgetPeriodWindow,
  getCycleDaysRemaining,
  getPreviousMonthKey,
  listSelectablePeriods,
  type LocalCalendarDate,
  type SelectablePeriod,
} from '../../lib/period';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { colors } from '../../theme/tokens';
import { toStorageFailure } from '../sync/outbox';
import { type BudgetAlertTier } from './alerts';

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
        and(
          eq(budgets.categoryId, categories.id),
          eq(categories.kind, 'expense'),
          isNull(categories.deletedAtMs),
        ),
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

export type BudgetStatus = 'healthy' | 'warning' | 'at_limit' | 'over';

export interface BudgetCategoryItem {
  readonly budget: BudgetRow;
  readonly category: CategoryRow;
  readonly spentCents: number;
  readonly limitCents: number;
  readonly remainingCents: number;
  readonly ratio: number;
  readonly percentUsed: number;
  readonly status: BudgetStatus;
}

export interface UnbudgetedCategoryItem {
  readonly category: CategoryRow;
  readonly spentCents: number;
}

export interface BudgetAlertBannerState {
  readonly tier: BudgetAlertTier;
  readonly affectedCount: number;
}

export interface BudgetsScreenSnapshot {
  readonly household: HouseholdRow;
  readonly periods: readonly SelectablePeriod[];
  readonly selectedPeriod: SelectablePeriod;
  readonly selectedOffset: number;
  readonly cycleDaysRemaining: number;
  readonly budgetedSpentCents: number;
  readonly totalAllocatedCents: number;
  readonly summaryProgressRatio: number;
  readonly budgetItems: readonly BudgetCategoryItem[];
  readonly unbudgetedItems: readonly UnbudgetedCategoryItem[];
  readonly expenseCategories: readonly CategoryRow[];
  readonly copyableFromPrevCount: number;
  readonly sourceMonthKey: string;
  readonly alertBanner: BudgetAlertBannerState | null;
}

export interface BudgetsScreenQueryInput {
  readonly currentDate: LocalCalendarDate;
  readonly selectedOffset: number;
  readonly householdId?: string;
  readonly currentUserId?: string | null;
}

export interface CategoryPeriodTransaction {
  readonly id: string;
  readonly title: string;
  readonly occurredAtMs: number;
  readonly amountCents: number;
  readonly hasReceipt: boolean;
  readonly memberInitial: string;
  readonly memberColor: string;
  readonly memberDisplayName: string;
}

export interface CategoryPeriodTransactionsInput {
  readonly householdId: string;
  readonly categoryId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly limit?: number;
  readonly includeLoanPayments?: boolean;
}

/**
 * Computes the complete `Budgets` screen snapshot for a period offset (`-12..0`),
 * including summary rollups, sorted budgeted category cards, unbudgeted expense
 * categories, copyable previous-month count, and alert banner visibility.
 */
export function getBudgetsScreenSnapshot(
  input: BudgetsScreenQueryInput,
  dbInstance: HearthDatabase = db,
): Result<BudgetsScreenSnapshot | null, StorageError> {
  if (
    !Number.isInteger(input.selectedOffset) ||
    input.selectedOffset < -12 ||
    input.selectedOffset > 0
  ) {
    return storageErr(
      'VALIDATION_ERROR',
      `selectedOffset must be an integer between -12 and 0, got ${input.selectedOffset}`,
    );
  }

  try {
    const household = input.householdId
      ? dbInstance
          .select()
          .from(households)
          .where(and(eq(households.id, input.householdId), isNull(households.deletedAtMs)))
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

    let periods: SelectablePeriod[];
    try {
      periods = listSelectablePeriods(input.currentDate, household.budgetResetDay, 13);
    } catch (cause) {
      return storageErr(
        'VALIDATION_ERROR',
        cause instanceof Error ? cause.message : 'Invalid household budget reset day',
        cause,
      );
    }

    const selectedPeriod =
      periods.find((period) => period.offset === input.selectedOffset) ?? periods[0];
    const cycleDaysRemaining =
      input.selectedOffset === 0
        ? getCycleDaysRemaining(input.currentDate, selectedPeriod.endMs)
        : 0;

    const expenseCategories = dbInstance
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.householdId, household.id),
          eq(categories.kind, 'expense'),
          isNull(categories.deletedAtMs),
        ),
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name))
      .all();

    const activeBudgets = dbInstance
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.householdId, household.id),
          eq(budgets.monthKey, selectedPeriod.monthKey),
          isNull(budgets.deletedAtMs),
        ),
      )
      .all();

    const spentRows = dbInstance
      .select({
        categoryId: transactions.categoryId,
        totalCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, household.id),
          eq(transactions.type, 'expense'),
          isNull(transactions.deletedAtMs),
          gte(transactions.occurredAtMs, selectedPeriod.startMs),
          lt(transactions.occurredAtMs, selectedPeriod.endMs),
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

    const categoryById = new Map(expenseCategories.map((cat) => [cat.id, cat]));
    const budgetedCategoryIds = new Set<string>();
    const budgetItems: BudgetCategoryItem[] = [];

    for (const budget of activeBudgets) {
      const category = categoryById.get(budget.categoryId);
      if (!category) {
        continue;
      }
      budgetedCategoryIds.add(category.id);

      const spentCents = spentByCategory.get(category.id) ?? 0;
      const limitCents = budget.limitCents;
      const remainingCents = limitCents - spentCents;
      const ratio = spentCents / limitCents;
      const percentUsed = Math.floor((spentCents * 100) / limitCents);
      const status: BudgetStatus =
        spentCents >= limitCents
          ? spentCents > limitCents
            ? 'over'
            : 'at_limit'
          : spentCents * 5 >= limitCents * 4
            ? 'warning'
            : 'healthy';

      budgetItems.push({
        budget,
        category,
        spentCents,
        limitCents,
        remainingCents,
        ratio,
        percentUsed,
        status,
      });
    }

    budgetItems.sort((a, b) => {
      if (b.ratio !== a.ratio) {
        return b.ratio - a.ratio;
      }
      if (a.category.sortOrder !== b.category.sortOrder) {
        return a.category.sortOrder - b.category.sortOrder;
      }
      return a.category.name.localeCompare(b.category.name);
    });

    const unbudgetedItems: UnbudgetedCategoryItem[] = [];
    for (const category of expenseCategories) {
      if (budgetedCategoryIds.has(category.id)) {
        continue;
      }
      const spentCents = spentByCategory.get(category.id) ?? 0;
      if (spentCents > 0) {
        unbudgetedItems.push({ category, spentCents });
      }
    }

    unbudgetedItems.sort((a, b) => {
      if (b.spentCents !== a.spentCents) {
        return b.spentCents - a.spentCents;
      }
      if (a.category.sortOrder !== b.category.sortOrder) {
        return a.category.sortOrder - b.category.sortOrder;
      }
      return a.category.name.localeCompare(b.category.name);
    });

    const totalAllocatedCents = budgetItems.reduce((sum, item) => sum + item.limitCents, 0);
    const budgetedSpentCents = budgetItems.reduce((sum, item) => sum + item.spentCents, 0);
    const summaryProgressRatio =
      totalAllocatedCents > 0 ? Math.min(1, budgetedSpentCents / totalAllocatedCents) : 0;

    const sourceMonthKey = getPreviousMonthKey(selectedPeriod.monthKey);
    const prevBudgets = dbInstance
      .select({ categoryId: budgets.categoryId })
      .from(budgets)
      .innerJoin(
        categories,
        and(
          eq(budgets.categoryId, categories.id),
          eq(categories.householdId, household.id),
          eq(categories.kind, 'expense'),
          isNull(categories.deletedAtMs),
        ),
      )
      .where(
        and(
          eq(budgets.householdId, household.id),
          eq(budgets.monthKey, sourceMonthKey),
          isNull(budgets.deletedAtMs),
        ),
      )
      .all();

    let copyableFromPrevCount = 0;
    for (const prev of prevBudgets) {
      if (!budgetedCategoryIds.has(prev.categoryId)) {
        copyableFromPrevCount += 1;
      }
    }

    let alertBanner: BudgetAlertBannerState | null = null;
    if (input.selectedOffset === 0) {
      let alert80PctEnabled = true;
      if (input.currentUserId) {
        const currentMember = dbInstance
          .select({ alert80PctEnabled: members.alert80PctEnabled })
          .from(members)
          .where(
            and(
              eq(members.householdId, household.id),
              eq(members.userId, input.currentUserId),
              isNull(members.deletedAtMs),
            ),
          )
          .get();
        if (currentMember) {
          alert80PctEnabled = currentMember.alert80PctEnabled;
        }
      }

      const overCount = budgetItems.filter((item) => item.spentCents >= item.limitCents).length;
      const warningCount = budgetItems.filter(
        (item) => item.spentCents * 5 >= item.limitCents * 4 && item.spentCents < item.limitCents,
      ).length;

      const activeTier: BudgetAlertTier | 'none' =
        overCount > 0 ? 'over' : alert80PctEnabled && warningCount > 0 ? 'warning' : 'none';

      if (activeTier !== 'none') {
        const dismissal = dbInstance
          .select({ dismissedTier: budgetAlertDismissals.dismissedTier })
          .from(budgetAlertDismissals)
          .where(eq(budgetAlertDismissals.id, `${household.id}_${selectedPeriod.monthKey}`))
          .get();

        const dismissedTier = dismissal?.dismissedTier ?? null;
        if (activeTier === 'over' && dismissedTier !== 'over') {
          alertBanner = { tier: 'over', affectedCount: overCount };
        } else if (activeTier === 'warning' && dismissedTier === null) {
          alertBanner = { tier: 'warning', affectedCount: warningCount + overCount };
        }
      }
    }

    return ok({
      household,
      periods,
      selectedPeriod,
      selectedOffset: input.selectedOffset,
      cycleDaysRemaining,
      budgetedSpentCents,
      totalAllocatedCents,
      summaryProgressRatio,
      budgetItems,
      unbudgetedItems,
      expenseCategories,
      copyableFromPrevCount,
      sourceMonthKey,
      alertBanner,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to query budgets screen snapshot');
  }
}

/**
 * Queries up to `limit` (default 100) active expense transactions for a
 * category inside `[startMs, endMs)`, joining active member metadata with
 * `'?'` / `'Former member'` fallbacks.
 */
export function getCategoryPeriodTransactions(
  input: CategoryPeriodTransactionsInput,
  dbInstance: HearthDatabase = db,
): Result<CategoryPeriodTransaction[], StorageError> {
  const limit = input.limit ?? 100;

  try {
    const rows = dbInstance
      .select({
        id: transactions.id,
        title: transactions.title,
        occurredAtMs: transactions.occurredAtMs,
        amountCents: transactions.amountCents,
        hasReceipt: transactions.hasReceipt,
        memberDisplayName: members.displayName,
        memberAvatarColor: members.avatarColor,
      })
      .from(transactions)
      .leftJoin(
        members,
        and(eq(transactions.memberId, members.id), isNull(members.deletedAtMs)),
      )
      .where(
        and(
          eq(transactions.householdId, input.householdId),
          eq(transactions.categoryId, input.categoryId),
          input.includeLoanPayments
            ? inArray(transactions.type, ['expense', 'loan_payment'])
            : eq(transactions.type, 'expense'),
          isNull(transactions.deletedAtMs),
          gte(transactions.occurredAtMs, input.startMs),
          lt(transactions.occurredAtMs, input.endMs),
        ),
      )
      .orderBy(desc(transactions.occurredAtMs), desc(transactions.createdAtMs))
      .limit(limit)
      .all();

    const result: CategoryPeriodTransaction[] = rows.map((row) => {
      const displayName = row.memberDisplayName?.trim() || 'Former member';
      const initial = row.memberDisplayName?.trim().charAt(0).toUpperCase() || '?';
      return {
        id: row.id,
        title: row.title,
        occurredAtMs: row.occurredAtMs,
        amountCents: row.amountCents,
        hasReceipt: row.hasReceipt,
        memberInitial: initial,
        memberColor: row.memberAvatarColor ?? colors.textSecondary,
        memberDisplayName: displayName,
      };
    });

    return ok(result);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to query category transactions');
  }
}
