import { and, asc, desc, eq, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import {
  categories,
  envelopeSplitRules,
  envelopeTransfers,
  households,
  members,
  transactions,
  type CategoryRow,
  type EnvelopeSplitRuleRow,
  type EnvelopeTransferRow,
  type HouseholdRow,
} from '../../db/schema';
import { getBudgetPeriodWindow, toLocalCalendarDate } from '../../lib/period';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { generateUuid } from '../../lib/uuid';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure, type SqliteExecutor } from '../sync/outbox';
import {
  categoryDocSchema,
  envelopeSplitRuleDocSchema,
  envelopeTransferDocSchema,
  householdClientUpdatePayloadSchema,
} from '../sync/schemas';
import { computeEnvelopeLedger } from './math';
import { resolveActiveLoanEnvelopeCategoryIdFromRows } from './queries';

const MAX_AMOUNT_CENTS = 999_999_999;

const createEnvelopeTransferInputSchema = z
  .object({
    householdId: z.string().min(1),
    actorMemberId: z.string().min(1),
    fromCategoryId: z.string().min(1).nullable(),
    toCategoryId: z.string().min(1).nullable(),
    amountCents: z.number().int().min(1).max(MAX_AMOUNT_CENTS),
    note: z.string().trim().max(1000).nullable().optional(),
    occurredAtMs: z.number().int().optional(),
  })
  .refine((val) => val.fromCategoryId !== null || val.toCategoryId !== null, {
    message: 'Transfer must involve at least one envelope category.',
  })
  .refine((val) => val.fromCategoryId !== val.toCategoryId, {
    message: 'Source and destination envelopes must differ.',
  });

const applySalarySplitInputSchema = z.object({
  householdId: z.string().min(1),
  actorMemberId: z.string().min(1),
  allocations: z.array(
    z.object({
      categoryId: z.string().min(1),
      amountCents: z.number().int().min(0).max(MAX_AMOUNT_CENTS),
    }),
  ),
  occurredAtMs: z.number().int().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
});

const updateSplitRulesInputSchema = z.object({
  householdId: z.string().min(1),
  actorMemberId: z.string().min(1),
  splits: z.array(
    z.object({
      categoryId: z.string().min(1),
      splitBasisPoints: z.number().int().min(0).max(10000),
    }),
  ),
});

export type CreateEnvelopeTransferInput = z.input<typeof createEnvelopeTransferInputSchema>;
export type ApplySalarySplitInput = z.input<typeof applySalarySplitInputSchema>;
export type UpdateCategorySplitRulesInput = z.input<typeof updateSplitRulesInputSchema>;

export function makeSplitRuleId(householdId: string, categoryId: string): string {
  return `${householdId}_${categoryId}`;
}

export function makeLoanEnvelopeCategoryId(householdId: string): string {
  return `${householdId}_loan_envelope`;
}

/**
 * Ensures the deterministic `${householdId}_loan_envelope` (`Debt & Loans`)
 * expense category exists and is active, restoring or creating it inside `tx`.
 */
export function ensureLoanEnvelopeCategory(
  tx: SqliteExecutor,
  householdId: string,
  nowMs: number = Date.now(),
): CategoryRow {
  const id = makeLoanEnvelopeCategoryId(householdId);
  const existing = tx.select().from(categories).where(eq(categories.id, id)).get();
  if (existing && existing.deletedAtMs === null) {
    return existing;
  }

  if (existing) {
    const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs, nowMs);
    const restored: CategoryRow = {
      ...existing,
      kind: 'expense',
      isLoanEnvelope: true,
      updatedAtMs,
      deletedAtMs: null,
    };
    const payload = categoryDocSchema.parse(restored);
    tx.update(categories)
      .set({
        kind: restored.kind,
        isLoanEnvelope: true,
        updatedAtMs: restored.updatedAtMs,
        deletedAtMs: null,
      })
      .where(eq(categories.id, id))
      .run();
    enqueueOutbox(tx, {
      entityType: 'category',
      entityId: restored.id,
      householdId,
      op: 'upsert',
      payload,
      clientUpdatedAtMs: updatedAtMs,
    });
    return restored;
  }

  const created: CategoryRow = {
    id,
    householdId,
    name: 'Debt & Loans',
    kind: 'expense',
    icon: '💳',
    colorToken: '#3B28CC',
    isDefault: true,
    isLoanEnvelope: true,
    sortOrder: 999,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    deletedAtMs: null,
  };
  const payload = categoryDocSchema.parse(created);
  tx.insert(categories).values(created).run();
  enqueueOutbox(tx, {
    entityType: 'category',
    entityId: created.id,
    householdId,
    op: 'upsert',
    payload,
    clientUpdatedAtMs: nowMs,
  });
  return created;
}

/**
 * Resolves the active expense category ID for loan payments inside a write
 * transaction, provisioning `${householdId}_loan_envelope` if needed.
 */
export function resolveOrProvisionLoanEnvelopeCategoryId(
  tx: SqliteExecutor,
  household: HouseholdRow,
  nowMs: number = Date.now(),
): string {
  const activeExpenseCategories = tx
    .select()
    .from(categories)
    .where(
      and(
        eq(categories.householdId, household.id),
        eq(categories.kind, 'expense'),
        isNull(categories.deletedAtMs),
      ),
    )
    .all();

  const resolved = resolveActiveLoanEnvelopeCategoryIdFromRows(household, activeExpenseCategories);
  if (resolved) {
    return resolved;
  }

  const created = ensureLoanEnvelopeCategory(tx, household.id, nowMs);
  return created.id;
}

export function computeLedgerAtTimestamp(
  tx: SqliteExecutor,
  household: HouseholdRow,
  referenceTimestampMs: number,
) {
  const periodWindow = getBudgetPeriodWindow(
    toLocalCalendarDate(new Date(referenceTimestampMs)),
    household.budgetResetDay,
  );
  const activeExpenseCategories = tx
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

  const splitRules = tx
    .select()
    .from(envelopeSplitRules)
    .where(
      and(
        eq(envelopeSplitRules.householdId, household.id),
        isNull(envelopeSplitRules.deletedAtMs),
      ),
    )
    .all();

  const transfers = tx
    .select()
    .from(envelopeTransfers)
    .where(
      and(
        eq(envelopeTransfers.householdId, household.id),
        isNull(envelopeTransfers.deletedAtMs),
        lt(envelopeTransfers.occurredAtMs, periodWindow.endMs),
      ),
    )
    .all();

  const txRows = tx
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, household.id),
        isNull(transactions.deletedAtMs),
        lt(transactions.occurredAtMs, periodWindow.endMs),
      ),
    )
    .all();

  const activeLoanEnvelopeCategoryId = resolveActiveLoanEnvelopeCategoryIdFromRows(
    household,
    activeExpenseCategories,
  );

  return computeEnvelopeLedger({
    effectiveSinceMs: household.envelopeModeEnabledAtMs ?? 0,
    periodStartMs: periodWindow.startMs,
    periodEndMs: periodWindow.endMs,
    activeExpenseCategories,
    splitRules,
    transfers,
    transactions: txRows,
    activeLoanEnvelopeCategoryId,
  });
}

/** Lists paginated active `envelope_transfers` for a household (optionally filtered by category). */
export function listEnvelopeTransfers(
  params: {
    readonly householdId: string;
    readonly categoryId?: string;
    readonly limit?: number;
    readonly offset?: number;
  },
  dbInstance: HearthDatabase = db,
): Result<EnvelopeTransferRow[], StorageError> {
  try {
    const limit = Math.max(1, Math.min(params.limit ?? 50, 200));
    const offset = Math.max(0, params.offset ?? 0);

    const rows = dbInstance
      .select()
      .from(envelopeTransfers)
      .where(
        and(
          eq(envelopeTransfers.householdId, params.householdId),
          isNull(envelopeTransfers.deletedAtMs),
        ),
      )
      .orderBy(desc(envelopeTransfers.occurredAtMs), desc(envelopeTransfers.createdAtMs))
      .all();

    const filtered = params.categoryId
      ? rows.filter(
          (row) => row.fromCategoryId === params.categoryId || row.toCategoryId === params.categoryId,
        )
      : rows;

    return ok(filtered.slice(offset, offset + limit));
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to list envelope transfers');
  }
}

/**
 * Inserts an `envelope_transfers` row inside `tx` without re-validating
 * balance (used by `createEnvelopeTransfer`, `applySalarySplit`, and atomic
 * shortfall coverage after the caller verifies balances).
 */
export function insertEnvelopeTransferInTx(
  tx: SqliteExecutor,
  params: {
    readonly householdId: string;
    readonly memberId: string;
    readonly fromCategoryId: string | null;
    readonly toCategoryId: string | null;
    readonly amountCents: number;
    readonly note: string | null;
    readonly occurredAtMs: number;
    readonly nowMs?: number;
  },
): EnvelopeTransferRow {
  const nowMs = params.nowMs ?? Date.now();
  const row: EnvelopeTransferRow = {
    id: generateUuid(),
    householdId: params.householdId,
    memberId: params.memberId,
    fromCategoryId: params.fromCategoryId,
    toCategoryId: params.toCategoryId,
    amountCents: params.amountCents,
    note: params.note,
    occurredAtMs: params.occurredAtMs,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    deletedAtMs: null,
  };
  const payload = envelopeTransferDocSchema.parse(row);
  tx.insert(envelopeTransfers).values(row).run();
  enqueueOutbox(tx, {
    entityType: 'envelope_transfer',
    entityId: row.id,
    householdId: row.householdId,
    op: 'upsert',
    payload,
    clientUpdatedAtMs: nowMs,
  });
  return row;
}

/**
 * Creates an envelope transfer between two active expense envelopes or between
 * Ready to Assign (`null`) and an active expense envelope, enforcing
 * non-negative source balance invariants.
 */
export function createEnvelopeTransfer(
  rawInput: CreateEnvelopeTransferInput,
  dbInstance: HearthDatabase = db,
): Result<EnvelopeTransferRow, StorageError> {
  const parsed = createEnvelopeTransferInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid envelope transfer input',
    );
  }
  const input = parsed.data;
  const nowMs = Date.now();
  const occurredAtMs = input.occurredAtMs ?? nowMs;

  try {
    return dbInstance.transaction((tx) => {
      const household = tx
        .select()
        .from(households)
        .where(and(eq(households.id, input.householdId), isNull(households.deletedAtMs)))
        .get();
      if (!household) {
        return storageErr('NOT_FOUND', 'Active household not found.');
      }

      const actor = tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, input.actorMemberId),
            eq(members.householdId, input.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();
      if (!actor) {
        return storageErr('FORBIDDEN', 'Active household membership is required.');
      }

      const ledger = computeLedgerAtTimestamp(tx, household, occurredAtMs);

      if (input.fromCategoryId !== null) {
        const source = ledger.envelopes.find((e) => e.category.id === input.fromCategoryId);
        if (!source) {
          return storageErr('NOT_FOUND', 'Source envelope category not found.');
        }
        if (source.availableCents < input.amountCents) {
          return storageErr(
            'VALIDATION_ERROR',
            `Insufficient balance in ${source.category.name} to transfer.`,
          );
        }
      } else if (ledger.readyToAssignCents < input.amountCents) {
        return storageErr('VALIDATION_ERROR', 'Insufficient Ready to Assign cash for transfer.');
      }

      if (input.toCategoryId !== null) {
        const dest = ledger.envelopes.find((e) => e.category.id === input.toCategoryId);
        if (!dest) {
          return storageErr('NOT_FOUND', 'Destination envelope category not found.');
        }
      }

      const row = insertEnvelopeTransferInTx(tx, {
        householdId: input.householdId,
        memberId: input.actorMemberId,
        fromCategoryId: input.fromCategoryId,
        toCategoryId: input.toCategoryId,
        amountCents: input.amountCents,
        note: input.note && input.note.length > 0 ? input.note : null,
        occurredAtMs,
        nowMs,
      });

      return ok(row);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to create envelope transfer');
  }
}

/**
 * Soft-deletes an envelope transfer if doing so does not leave the destination
 * envelope (or Ready to Assign) with a negative balance.
 */
export function softDeleteEnvelopeTransfer(
  params: {
    readonly householdId: string;
    readonly actorMemberId: string;
    readonly transferId: string;
  },
  dbInstance: HearthDatabase = db,
): Result<EnvelopeTransferRow, StorageError> {
  try {
    return dbInstance.transaction((tx) => {
      const household = tx
        .select()
        .from(households)
        .where(and(eq(households.id, params.householdId), isNull(households.deletedAtMs)))
        .get();
      if (!household) {
        return storageErr('NOT_FOUND', 'Active household not found.');
      }

      const actor = tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, params.actorMemberId),
            eq(members.householdId, params.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();
      if (!actor) {
        return storageErr('FORBIDDEN', 'Active household membership is required.');
      }

      const existing = tx
        .select()
        .from(envelopeTransfers)
        .where(
          and(
            eq(envelopeTransfers.id, params.transferId),
            eq(envelopeTransfers.householdId, params.householdId),
            isNull(envelopeTransfers.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Envelope transfer not found.');
      }

      const ledger = computeLedgerAtTimestamp(tx, household, Date.now());
      if (existing.toCategoryId !== null) {
        const dest = ledger.envelopes.find((e) => e.category.id === existing.toCategoryId);
        if (dest && dest.availableCents - existing.amountCents < 0) {
          return storageErr(
            'VALIDATION_ERROR',
            `Cannot delete transfer: ${dest.category.name} has already spent those funds.`,
          );
        }
      } else if (ledger.readyToAssignCents - existing.amountCents < 0) {
        return storageErr(
          'VALIDATION_ERROR',
          'Cannot delete transfer: Ready to Assign funds have already been allocated.',
        );
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const deleted: EnvelopeTransferRow = {
        ...existing,
        updatedAtMs,
        deletedAtMs: updatedAtMs,
      };
      const payload = envelopeTransferDocSchema.parse(deleted);

      tx.update(envelopeTransfers)
        .set({ updatedAtMs, deletedAtMs: updatedAtMs })
        .where(eq(envelopeTransfers.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'envelope_transfer',
        entityId: deleted.id,
        householdId: deleted.householdId,
        op: 'delete',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(deleted);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to delete envelope transfer');
  }
}

/**
 * Splits available Ready to Assign cash into multiple category envelopes
 * atomically via additive `envelope_transfers` rows (`fromCategoryId: null`).
 */
export function applySalarySplit(
  rawInput: ApplySalarySplitInput,
  dbInstance: HearthDatabase = db,
): Result<EnvelopeTransferRow[], StorageError> {
  const parsed = applySalarySplitInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid salary split input',
    );
  }
  const input = parsed.data;
  const positiveAllocations = input.allocations.filter((a) => a.amountCents > 0);
  if (positiveAllocations.length === 0) {
    return storageErr('VALIDATION_ERROR', 'Allocate at least $0.01 to one envelope.');
  }

  const nowMs = Date.now();
  const occurredAtMs = input.occurredAtMs ?? nowMs;

  try {
    return dbInstance.transaction((tx) => {
      const household = tx
        .select()
        .from(households)
        .where(and(eq(households.id, input.householdId), isNull(households.deletedAtMs)))
        .get();
      if (!household) {
        return storageErr('NOT_FOUND', 'Active household not found.');
      }

      const actor = tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, input.actorMemberId),
            eq(members.householdId, input.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();
      if (!actor) {
        return storageErr('FORBIDDEN', 'Active household membership is required.');
      }

      const ledger = computeLedgerAtTimestamp(tx, household, occurredAtMs);
      const totalRequested = positiveAllocations.reduce((sum, a) => sum + a.amountCents, 0);
      if (totalRequested > ledger.readyToAssignCents) {
        return storageErr(
          'VALIDATION_ERROR',
          'Split total exceeds available Ready to Assign cash.',
        );
      }

      const activeCategoryIds = new Set(ledger.envelopes.map((e) => e.category.id));
      for (const alloc of positiveAllocations) {
        if (!activeCategoryIds.has(alloc.categoryId)) {
          return storageErr('NOT_FOUND', 'Target envelope category not found.');
        }
      }

      const note = input.note && input.note.length > 0 ? input.note : 'Salary split';
      const created: EnvelopeTransferRow[] = positiveAllocations.map((alloc, index) =>
        insertEnvelopeTransferInTx(tx, {
          householdId: input.householdId,
          memberId: input.actorMemberId,
          fromCategoryId: null,
          toCategoryId: alloc.categoryId,
          amountCents: alloc.amountCents,
          note,
          occurredAtMs,
          nowMs: nowMs + index,
        }),
      );

      return ok(created);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to apply salary split');
  }
}

/**
 * Admin-only update of household `envelope_split_rules` (`sum <= 10000` bps).
 */
export function updateCategorySplitRules(
  rawInput: UpdateCategorySplitRulesInput,
  dbInstance: HearthDatabase = db,
): Result<EnvelopeSplitRuleRow[], StorageError> {
  const parsed = updateSplitRulesInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid split rules input',
    );
  }
  const input = parsed.data;

  const seenCategoryIds = new Set<string>();
  let totalBps = 0;
  for (const item of input.splits) {
    if (seenCategoryIds.has(item.categoryId)) {
      return storageErr('VALIDATION_ERROR', 'Duplicate categoryId in split rules.');
    }
    seenCategoryIds.add(item.categoryId);
    totalBps += item.splitBasisPoints;
  }
  if (totalBps > 10000) {
    return storageErr('VALIDATION_ERROR', 'Total split percentages cannot exceed 100%.');
  }

  try {
    return dbInstance.transaction((tx) => {
      const actor = tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, input.actorMemberId),
            eq(members.householdId, input.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();
      if (!actor) {
        return storageErr('FORBIDDEN', 'Active household membership is required.');
      }
      if (actor.role !== 'admin') {
        return storageErr('FORBIDDEN', 'Only household admins can edit salary split percentages.');
      }

      const activeExpenseCategories = tx
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.householdId, input.householdId),
            eq(categories.kind, 'expense'),
            isNull(categories.deletedAtMs),
          ),
        )
        .all();
      const activeIds = new Set(activeExpenseCategories.map((c) => c.id));
      for (const item of input.splits) {
        if (!activeIds.has(item.categoryId)) {
          return storageErr('NOT_FOUND', 'Expense category not found for split rule.');
        }
      }

      const existingRules = tx
        .select()
        .from(envelopeSplitRules)
        .where(eq(envelopeSplitRules.householdId, input.householdId))
        .all();
      const existingById = new Map(existingRules.map((r) => [r.id, r]));

      const nowMs = Date.now();
      const savedRows: EnvelopeSplitRuleRow[] = [];

      for (const item of input.splits) {
        const id = makeSplitRuleId(input.householdId, item.categoryId);
        const existing = existingById.get(id);
        if (existing) {
          const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs, nowMs);
          const updated: EnvelopeSplitRuleRow = {
            ...existing,
            splitBasisPoints: item.splitBasisPoints,
            updatedAtMs,
            deletedAtMs: null,
          };
          const payload = envelopeSplitRuleDocSchema.parse(updated);
          tx.update(envelopeSplitRules)
            .set({
              splitBasisPoints: updated.splitBasisPoints,
              updatedAtMs: updated.updatedAtMs,
              deletedAtMs: null,
            })
            .where(eq(envelopeSplitRules.id, id))
            .run();
          enqueueOutbox(tx, {
            entityType: 'envelope_split_rule',
            entityId: id,
            householdId: input.householdId,
            op: 'upsert',
            payload,
            clientUpdatedAtMs: updatedAtMs,
          });
          savedRows.push(updated);
        } else {
          const created: EnvelopeSplitRuleRow = {
            id,
            householdId: input.householdId,
            categoryId: item.categoryId,
            splitBasisPoints: item.splitBasisPoints,
            createdAtMs: nowMs,
            updatedAtMs: nowMs,
            deletedAtMs: null,
          };
          const payload = envelopeSplitRuleDocSchema.parse(created);
          tx.insert(envelopeSplitRules).values(created).run();
          enqueueOutbox(tx, {
            entityType: 'envelope_split_rule',
            entityId: id,
            householdId: input.householdId,
            op: 'upsert',
            payload,
            clientUpdatedAtMs: nowMs,
          });
          savedRows.push(created);
        }
      }

      return ok(savedRows);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to update salary split rules');
  }
}

/**
 * Sets which active expense envelope receives `loan_payment` transactions
 * (`households.loanEnvelopeCategoryId`), admin-only per `firestore.rules`.
 */
export function setLoanPaymentEnvelope(
  params: {
    readonly householdId: string;
    readonly actorMemberId: string;
    readonly categoryId: string | null;
  },
  dbInstance: HearthDatabase = db,
): Result<HouseholdRow, StorageError> {
  try {
    return dbInstance.transaction((tx) => {
      const household = tx
        .select()
        .from(households)
        .where(and(eq(households.id, params.householdId), isNull(households.deletedAtMs)))
        .get();
      if (!household) {
        return storageErr('NOT_FOUND', 'Active household not found.');
      }

      const actor = tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, params.actorMemberId),
            eq(members.householdId, params.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();
      if (!actor) {
        return storageErr('FORBIDDEN', 'Active household membership is required.');
      }
      if (actor.role !== 'admin') {
        return storageErr('FORBIDDEN', 'Only household admins can change the loan payment envelope.');
      }

      let targetCategoryId = params.categoryId;
      if (targetCategoryId !== null) {
        const cat = tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.id, targetCategoryId),
              eq(categories.householdId, params.householdId),
              eq(categories.kind, 'expense'),
              isNull(categories.deletedAtMs),
            ),
          )
          .get();
        if (!cat) {
          return storageErr('NOT_FOUND', 'Selected loan payment envelope not found.');
        }
      } else {
        targetCategoryId = ensureLoanEnvelopeCategory(tx, params.householdId).id;
      }

      const updatedAtMs = nextMonotonicTimestamp(household.updatedAtMs);
      const updated: HouseholdRow = {
        ...household,
        loanEnvelopeCategoryId: targetCategoryId,
        updatedAtMs,
      };
      const payload = householdClientUpdatePayloadSchema.parse({
        loanEnvelopeCategoryId: targetCategoryId,
        updatedAtMs,
        deletedAtMs: household.deletedAtMs,
      });

      tx.update(households)
        .set({
          loanEnvelopeCategoryId: targetCategoryId,
          updatedAtMs,
        })
        .where(eq(households.id, household.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'household',
        entityId: household.id,
        householdId: household.id,
        op: 'upsert',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(updated);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to set loan payment envelope');
  }
}
