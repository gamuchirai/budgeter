import type {
  BudgetRow,
  CategoryRow,
  EnvelopeSplitRuleRow,
  EnvelopeTransferRow,
  TransactionRow,
} from '../../db/schema';

export interface EnvelopeCategoryComputation {
  readonly category: CategoryRow;
  readonly splitBasisPoints: number;
  readonly carriedOverCents: number;
  readonly fundedCents: number;
  readonly transfersInCents: number;
  readonly transfersOutCents: number;
  readonly transfersNetCents: number;
  readonly spentCents: number;
  readonly availableCents: number;
  readonly needsCover: boolean;
  readonly isLoanEnvelope: boolean;
}

export interface EnvelopeLedgerComputation {
  readonly readyToAssignCents: number;
  readonly leftInEnvelopesCents: number;
  readonly totalCashRemainingCents: number;
  readonly periodIncomeCents: number;
  readonly periodSpentCents: number;
  readonly unassignedSpentCents: number;
  readonly envelopes: EnvelopeCategoryComputation[];
}

export interface SalarySplitAllocation {
  readonly categoryId: string;
  readonly amountCents: number;
}

/**
 * Sorts expense categories deterministically for split rule display and
 * rounding remainder distribution: `sortOrder ASC, name ASC, id ASC`.
 */
export function sortEnvelopeCategories<T extends Pick<CategoryRow, 'sortOrder' | 'name' | 'id'>>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    const nameCmp = a.name.localeCompare(b.name);
    if (nameCmp !== 0) {
      return nameCmp;
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Computes prefilled salary split amounts from `baseCents` and `splitBasisPoints`
 * using `Math.floor`. When `sum(splitBasisPoints) === 10000` and `baseCents > 0`,
 * distributes rounding remainder cents 1-by-1 by `sortOrder ASC, name ASC, id ASC`.
 */
export function computeSalarySplitAllocations(
  baseCents: number,
  categoriesWithSplits: readonly {
    readonly category: Pick<CategoryRow, 'id' | 'name' | 'sortOrder'>;
    readonly splitBasisPoints: number;
  }[],
): SalarySplitAllocation[] {
  if (baseCents <= 0 || categoriesWithSplits.length === 0) {
    return categoriesWithSplits.map((item) => ({
      categoryId: item.category.id,
      amountCents: 0,
    }));
  }

  const ordered = [...categoriesWithSplits].sort((a, b) => {
    if (a.category.sortOrder !== b.category.sortOrder) {
      return a.category.sortOrder - b.category.sortOrder;
    }
    const nameCmp = a.category.name.localeCompare(b.category.name);
    if (nameCmp !== 0) {
      return nameCmp;
    }
    return a.category.id.localeCompare(b.category.id);
  });

  const totalBps = ordered.reduce((sum, item) => sum + Math.max(0, item.splitBasisPoints), 0);
  const allocations = ordered.map((item) => ({
    categoryId: item.category.id,
    splitBasisPoints: Math.max(0, item.splitBasisPoints),
    amountCents: Math.floor((baseCents * Math.max(0, item.splitBasisPoints)) / 10000),
  }));

  if (totalBps === 10000) {
    const allocatedSum = allocations.reduce((sum, item) => sum + item.amountCents, 0);
    let remainder = baseCents - allocatedSum;
    for (const item of allocations) {
      if (remainder <= 0) {
        break;
      }
      if (item.splitBasisPoints > 0) {
        item.amountCents += 1;
        remainder -= 1;
      }
    }
  }

  return allocations.map((item) => ({
    categoryId: item.categoryId,
    amountCents: item.amountCents,
  }));
}

/**
 * Pure ledger computation for Ready to Assign and per-category envelope
 * balances across `[effectiveSinceMs, periodEndMs)` and current period
 * `[periodStartMs, periodEndMs)`.
 */
export function computeEnvelopeLedger(params: {
  readonly effectiveSinceMs: number;
  readonly periodStartMs: number;
  readonly periodEndMs: number;
  readonly activeExpenseCategories: readonly CategoryRow[];
  readonly splitRules: readonly EnvelopeSplitRuleRow[];
  readonly transfers: readonly EnvelopeTransferRow[];
  readonly transactions: readonly TransactionRow[];
  readonly activeLoanEnvelopeCategoryId: string | null;
  readonly legacyBudgets?: readonly BudgetRow[];
}): EnvelopeLedgerComputation {
  const {
    effectiveSinceMs,
    periodStartMs,
    periodEndMs,
    activeExpenseCategories,
    splitRules,
    transfers,
    transactions,
    activeLoanEnvelopeCategoryId,
  } = params;

  const sortedCategories = sortEnvelopeCategories(activeExpenseCategories);
  const activeCategoryIds = new Set(sortedCategories.map((c) => c.id));
  const splitMap = new Map<string, number>();
  for (const rule of splitRules) {
    if (rule.deletedAtMs === null) {
      splitMap.set(rule.categoryId, rule.splitBasisPoints);
    }
  }

  const acc = new Map<
    string,
    {
      priorNet: number;
      funded: number;
      transfersIn: number;
      transfersOut: number;
      spent: number;
    }
  >();
  for (const cat of sortedCategories) {
    acc.set(cat.id, {
      priorNet: 0,
      funded: 0,
      transfersIn: 0,
      transfersOut: 0,
      spent: 0,
    });
  }

  let totalIncomeCents = 0;
  let totalOutflowCents = 0;
  let periodIncomeCents = 0;
  let periodSpentCents = 0;
  let unassignedSpentCents = 0;

  for (const tx of transactions) {
    if (tx.deletedAtMs !== null) {
      continue;
    }
    if (tx.occurredAtMs < effectiveSinceMs || tx.occurredAtMs >= periodEndMs) {
      continue;
    }
    const isCurrentPeriod = tx.occurredAtMs >= periodStartMs;

    if (tx.type === 'income') {
      totalIncomeCents += tx.amountCents;
      if (isCurrentPeriod) {
        periodIncomeCents += tx.amountCents;
      }
      continue;
    }

    // expense or loan_payment
    totalOutflowCents += tx.amountCents;
    if (isCurrentPeriod) {
      periodSpentCents += tx.amountCents;
    }

    const effectiveCategoryId =
      tx.type === 'loan_payment'
        ? (tx.categoryId ?? activeLoanEnvelopeCategoryId)
        : tx.categoryId;

    if (effectiveCategoryId && activeCategoryIds.has(effectiveCategoryId)) {
      const bucket = acc.get(effectiveCategoryId);
      if (bucket) {
        if (isCurrentPeriod) {
          bucket.spent += tx.amountCents;
        } else {
          bucket.priorNet -= tx.amountCents;
        }
      }
    } else if (isCurrentPeriod) {
      unassignedSpentCents += tx.amountCents;
    }
  }

  for (const tr of transfers) {
    if (tr.deletedAtMs !== null) {
      continue;
    }
    if (tr.occurredAtMs < effectiveSinceMs || tr.occurredAtMs >= periodEndMs) {
      continue;
    }
    const isCurrentPeriod = tr.occurredAtMs >= periodStartMs;

    if (tr.fromCategoryId && activeCategoryIds.has(tr.fromCategoryId)) {
      const fromBucket = acc.get(tr.fromCategoryId);
      if (fromBucket) {
        if (isCurrentPeriod) {
          fromBucket.transfersOut += tr.amountCents;
        } else {
          fromBucket.priorNet -= tr.amountCents;
        }
      }
    }

    if (tr.toCategoryId && activeCategoryIds.has(tr.toCategoryId)) {
      const toBucket = acc.get(tr.toCategoryId);
      if (toBucket) {
        if (isCurrentPeriod) {
          if (tr.fromCategoryId === null) {
            toBucket.funded += tr.amountCents;
          } else {
            toBucket.transfersIn += tr.amountCents;
          }
        } else {
          toBucket.priorNet += tr.amountCents;
        }
      }
    }
  }

  let leftInEnvelopesCents = 0;
  const envelopes: EnvelopeCategoryComputation[] = sortedCategories.map((category) => {
    const bucket = acc.get(category.id)!;
    const availableCents =
      bucket.priorNet + bucket.funded + bucket.transfersIn - bucket.transfersOut - bucket.spent;
    leftInEnvelopesCents += availableCents;

    return {
      category,
      splitBasisPoints: splitMap.get(category.id) ?? 0,
      carriedOverCents: bucket.priorNet,
      fundedCents: bucket.funded,
      transfersInCents: bucket.transfersIn,
      transfersOutCents: bucket.transfersOut,
      transfersNetCents: bucket.transfersIn - bucket.transfersOut,
      spentCents: bucket.spent,
      availableCents,
      needsCover: availableCents < 0,
      isLoanEnvelope:
        activeLoanEnvelopeCategoryId !== null
          ? category.id === activeLoanEnvelopeCategoryId
          : category.isLoanEnvelope,
    };
  });

  const totalCashRemainingCents = totalIncomeCents - totalOutflowCents;
  const readyToAssignCents = totalCashRemainingCents - leftInEnvelopesCents;

  return {
    readyToAssignCents,
    leftInEnvelopesCents,
    totalCashRemainingCents,
    periodIncomeCents,
    periodSpentCents,
    unassignedSpentCents,
    envelopes,
  };
}
