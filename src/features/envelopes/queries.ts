import { and, asc, desc, eq, isNull, lt } from 'drizzle-orm';
import { db, type HearthDatabase } from '../../db/client';
import {
  budgetAlertDismissals,
  categories,
  envelopeSplitRules,
  envelopeTransfers,
  households,
  members,
  transactions,
  type EnvelopeTransferRow,
  type HouseholdRow,
} from '../../db/schema';
import { type BudgetAlertTier } from '../budgets/alerts';
import { type BudgetAlertBannerState } from '../budgets/queries';
import {
  getBudgetPeriodWindow,
  getCycleDaysRemaining,
  listSelectablePeriods,
  type LocalCalendarDate,
  type SelectablePeriod,
} from '../../lib/period';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { toStorageFailure } from '../sync/outbox';
import { computeEnvelopeLedger, type EnvelopeCategoryComputation } from './math';

export interface EnvelopeTransferDetail {
  readonly transfer: EnvelopeTransferRow;
  readonly memberDisplayName: string | null;
  readonly fromCategoryName: string | null;
  readonly fromCategoryIcon: string | null;
  readonly toCategoryName: string | null;
  readonly toCategoryIcon: string | null;
}

export interface EnvelopeSnapshot {
  readonly household: HouseholdRow;
  readonly periods: SelectablePeriod[];
  readonly selectedPeriod: SelectablePeriod;
  readonly selectedOffset: number;
  readonly cycleDaysRemaining: number;
  readonly envelopeModeEnabledAtMs: number | null;
  readonly activeLoanEnvelopeCategoryId: string | null;
  readonly readyToAssignCents: number;
  readonly leftInEnvelopesCents: number;
  readonly totalCashRemainingCents: number;
  readonly periodIncomeCents: number;
  readonly periodSpentCents: number;
  readonly unassignedSpentCents: number;
  readonly envelopes: EnvelopeCategoryComputation[];
  readonly recentTransfers: EnvelopeTransferDetail[];
}

export function resolveActiveLoanEnvelopeCategoryIdFromRows(
  household: Pick<HouseholdRow, 'id' | 'loanEnvelopeCategoryId'>,
  activeExpenseCategories: readonly { readonly id: string; readonly isLoanEnvelope: boolean }[],
): string | null {
  if (
    household.loanEnvelopeCategoryId &&
    activeExpenseCategories.some((c) => c.id === household.loanEnvelopeCategoryId)
  ) {
    return household.loanEnvelopeCategoryId;
  }
  const deterministicId = `${household.id}_loan_envelope`;
  if (activeExpenseCategories.some((c) => c.id === deterministicId)) {
    return deterministicId;
  }
  const flagged = activeExpenseCategories.find((c) => c.isLoanEnvelope);
  return flagged?.id ?? null;
}

/**
 * Computes the household envelope snapshot for `selectedOffset` (`-12..0`)
 * relative to `currentDate`, including `readyToAssignCents`,
 * `leftInEnvelopesCents`, and per-category carried-over and available balances.
 */
export function getEnvelopeSnapshot(
  params: {
    readonly householdId: string;
    readonly currentDate: LocalCalendarDate;
    readonly selectedOffset?: number;
  },
  dbInstance: HearthDatabase = db,
): Result<EnvelopeSnapshot, StorageError> {
  const selectedOffset = Math.max(-12, Math.min(0, Math.trunc(params.selectedOffset ?? 0)));

  try {
    const household = dbInstance
      .select()
      .from(households)
      .where(and(eq(households.id, params.householdId), isNull(households.deletedAtMs)))
      .get();

    if (!household) {
      return storageErr('NOT_FOUND', 'Active household not found.');
    }

    let periods: SelectablePeriod[];
    try {
      periods = listSelectablePeriods(params.currentDate, household.budgetResetDay, 13);
    } catch (cause) {
      return storageErr(
        'VALIDATION_ERROR',
        cause instanceof Error ? cause.message : 'Invalid household budget reset day',
        cause,
      );
    }

    const selectableSelected: SelectablePeriod =
      periods.find((p) => p.offset === selectedOffset) ?? {
        ...getBudgetPeriodWindow(params.currentDate, household.budgetResetDay),
        offset: 0,
      };

    const cycleDaysRemaining =
      selectedOffset === 0
        ? getCycleDaysRemaining(params.currentDate, selectableSelected.endMs)
        : 0;

    const activeExpenseCategories = dbInstance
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

    const splitRules = dbInstance
      .select()
      .from(envelopeSplitRules)
      .where(
        and(
          eq(envelopeSplitRules.householdId, household.id),
          isNull(envelopeSplitRules.deletedAtMs),
        ),
      )
      .all();

    const transfers = dbInstance
      .select()
      .from(envelopeTransfers)
      .where(
        and(
          eq(envelopeTransfers.householdId, household.id),
          isNull(envelopeTransfers.deletedAtMs),
          lt(envelopeTransfers.occurredAtMs, selectableSelected.endMs),
        ),
      )
      .orderBy(desc(envelopeTransfers.occurredAtMs), desc(envelopeTransfers.createdAtMs))
      .all();

    const txRows = dbInstance
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, household.id),
          isNull(transactions.deletedAtMs),
          lt(transactions.occurredAtMs, selectableSelected.endMs),
        ),
      )
      .all();

    const activeLoanEnvelopeCategoryId = resolveActiveLoanEnvelopeCategoryIdFromRows(
      household,
      activeExpenseCategories,
    );

    const effectiveSinceMs = household.envelopeModeEnabledAtMs ?? 0;
    const ledger = computeEnvelopeLedger({
      effectiveSinceMs,
      periodStartMs: selectableSelected.startMs,
      periodEndMs: selectableSelected.endMs,
      activeExpenseCategories,
      splitRules,
      transfers,
      transactions: txRows,
      activeLoanEnvelopeCategoryId,
    });

    const memberRows = dbInstance
      .select({ id: members.id, displayName: members.displayName })
      .from(members)
      .where(eq(members.householdId, household.id))
      .all();
    const memberMap = new Map(memberRows.map((m) => [m.id, m.displayName]));

    const allCategoryRows = dbInstance
      .select({ id: categories.id, name: categories.name, icon: categories.icon })
      .from(categories)
      .where(eq(categories.householdId, household.id))
      .all();
    const categoryMap = new Map(allCategoryRows.map((c) => [c.id, c]));

    const periodTransfers = transfers.filter(
      (t) =>
        t.occurredAtMs >= Math.max(effectiveSinceMs, selectableSelected.startMs) &&
        t.occurredAtMs < selectableSelected.endMs,
    );

    const recentTransfers: EnvelopeTransferDetail[] = periodTransfers.slice(0, 50).map((transfer) => {
      const fromCat = transfer.fromCategoryId ? categoryMap.get(transfer.fromCategoryId) : null;
      const toCat = transfer.toCategoryId ? categoryMap.get(transfer.toCategoryId) : null;
      return {
        transfer,
        memberDisplayName: memberMap.get(transfer.memberId) ?? null,
        fromCategoryName: fromCat?.name ?? null,
        fromCategoryIcon: fromCat?.icon ?? null,
        toCategoryName: toCat?.name ?? null,
        toCategoryIcon: toCat?.icon ?? null,
      };
    });

    return ok({
      household,
      periods,
      selectedPeriod: selectableSelected,
      selectedOffset,
      cycleDaysRemaining,
      envelopeModeEnabledAtMs: household.envelopeModeEnabledAtMs,
      activeLoanEnvelopeCategoryId,
      readyToAssignCents: ledger.readyToAssignCents,
      leftInEnvelopesCents: ledger.leftInEnvelopesCents,
      totalCashRemainingCents: ledger.totalCashRemainingCents,
      periodIncomeCents: ledger.periodIncomeCents,
      periodSpentCents: ledger.periodSpentCents,
      unassignedSpentCents: ledger.unassignedSpentCents,
      envelopes: ledger.envelopes,
      recentTransfers,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to load envelope snapshot');
  }
}

/**
 * Computes the active `Needs Cover` (`over`) or `80%` (`warning`) alert banner
 * directly from `envelopeSnapshot.envelopes` and `budgetAlertDismissals`.
 */
export function getEnvelopeAlertBanner(
  params: {
    readonly householdId: string;
    readonly monthKey: string;
    readonly selectedOffset: number;
    readonly envelopes: readonly EnvelopeCategoryComputation[];
    readonly currentUserId: string | null;
  },
  dbInstance: HearthDatabase = db,
): BudgetAlertBannerState | null {
  if (params.selectedOffset !== 0) {
    return null;
  }

  try {
    let alert80PctEnabled = true;
    if (params.currentUserId) {
      const currentMember = dbInstance
        .select({ alert80PctEnabled: members.alert80PctEnabled })
        .from(members)
        .where(
          and(
            eq(members.householdId, params.householdId),
            eq(members.userId, params.currentUserId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();
      if (currentMember) {
        alert80PctEnabled = currentMember.alert80PctEnabled;
      }
    }

    const overCount = params.envelopes.filter((item) => item.availableCents < 0).length;
    const warningCount = params.envelopes.filter((item) => {
      if (item.availableCents < 0) {
        return false;
      }
      const totalFunds = item.availableCents + item.spentCents;
      return totalFunds > 0 && item.spentCents * 5 >= totalFunds * 4;
    }).length;

    const activeTier: BudgetAlertTier | 'none' =
      overCount > 0 ? 'over' : alert80PctEnabled && warningCount > 0 ? 'warning' : 'none';

    if (activeTier === 'none') {
      return null;
    }

    const dismissal = dbInstance
      .select({ dismissedTier: budgetAlertDismissals.dismissedTier })
      .from(budgetAlertDismissals)
      .where(eq(budgetAlertDismissals.id, `${params.householdId}_${params.monthKey}`))
      .get();

    const dismissedTier = dismissal?.dismissedTier ?? null;
    if (activeTier === 'over' && dismissedTier !== 'over') {
      return { tier: 'over', affectedCount: overCount };
    }
    if (activeTier === 'warning' && dismissedTier === null) {
      return { tier: 'warning', affectedCount: warningCount + overCount };
    }
    return null;
  } catch {
    return null;
  }
}
