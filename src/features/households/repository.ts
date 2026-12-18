import { and, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import {
  budgets,
  envelopeSplitRules,
  envelopeTransfers,
  households,
  loans,
  members,
  receipts,
  syncOutbox,
  transactions,
  type HouseholdRow,
} from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import {
  enqueueOutbox,
  nextMonotonicTimestamp,
  toStorageFailure,
  type SqliteExecutor,
} from '../sync/outbox';
import { householdClientUpdatePayloadSchema } from '../sync/schemas';

const updateHouseholdInputSchema = z.object({
  householdId: z.string().min(1),
  actorMemberId: z.string().min(1),
  name: z.string().trim().min(1).max(60).optional(),
  baseCurrency: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{3}$/))
    .optional(),
  budgetResetDay: z.number().int().min(1).max(31).optional(),
});

export type UpdateHouseholdInput = z.input<typeof updateHouseholdInputSchema>;

function hasFinancialHistory(
  householdId: string,
  executor: SqliteExecutor,
): boolean {
  const activeFinancialRows = [
    executor
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.householdId, householdId), isNull(transactions.deletedAtMs)))
      .limit(1)
      .get(),
    executor
      .select({ id: budgets.id })
      .from(budgets)
      .where(and(eq(budgets.householdId, householdId), isNull(budgets.deletedAtMs)))
      .limit(1)
      .get(),
    executor
      .select({ id: loans.id })
      .from(loans)
      .where(and(eq(loans.householdId, householdId), isNull(loans.deletedAtMs)))
      .limit(1)
      .get(),
    executor
      .select({ id: receipts.id })
      .from(receipts)
      .where(and(eq(receipts.householdId, householdId), isNull(receipts.deletedAtMs)))
      .limit(1)
      .get(),
    executor
      .select({ id: envelopeTransfers.id })
      .from(envelopeTransfers)
      .where(and(eq(envelopeTransfers.householdId, householdId), isNull(envelopeTransfers.deletedAtMs)))
      .limit(1)
      .get(),
    executor
      .select({ id: envelopeSplitRules.id })
      .from(envelopeSplitRules)
      .where(and(eq(envelopeSplitRules.householdId, householdId), isNull(envelopeSplitRules.deletedAtMs)))
      .limit(1)
      .get(),
  ];

  if (activeFinancialRows.some(Boolean)) {
    return true;
  }

  const financialOutboxRow = executor
    .select({ id: syncOutbox.id })
    .from(syncOutbox)
    .where(
      and(
        eq(syncOutbox.householdId, householdId),
        inArray(syncOutbox.entityType, [
          'transaction',
          'budget',
          'loan',
          'receipt',
          'envelope_transfer',
          'envelope_split_rule',
        ]),
        inArray(syncOutbox.status, ['pending', 'in_flight', 'failed']),
      ),
    )
    .limit(1)
    .get();

  return financialOutboxRow !== undefined;
}

/** Checks whether a household has active financial data or unsynced financial writes. */
export function getHouseholdFinancialHistory(
  householdId: string,
  dbInstance: HearthDatabase = db,
): Result<{ readonly hasFinancialHistory: boolean }, StorageError> {
  try {
    return ok({ hasFinancialHistory: hasFinancialHistory(householdId, dbInstance) });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to check household financial history');
  }
}

/** Reads an active household row by ID from SQLite. */
export function getHousehold(
  householdId: string,
  dbInstance: HearthDatabase = db,
): Result<HouseholdRow | null, StorageError> {
  try {
    const row =
      dbInstance
        .select()
        .from(households)
        .where(and(eq(households.id, householdId), isNull(households.deletedAtMs)))
        .get() ?? null;
    return ok(row);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to read household');
  }
}

/**
 * Updates client-editable household settings (`name`, `baseCurrency`,
 * `budgetResetDay`) after verifying the actor is an active household admin,
 * enqueueing a partial-update `sync_outbox` entry in the same SQLite transaction.
 */
export function updateHouseholdSettings(
  rawInput: UpdateHouseholdInput,
  dbInstance: HearthDatabase = db,
): Result<HouseholdRow, StorageError> {
  const parsed = updateHouseholdInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid household input');
  }
  const input = parsed.data;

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

      if (!actor || actor.role !== 'admin') {
        return storageErr('FORBIDDEN', 'Only an active household admin can update household settings.');
      }

      const existing = tx
        .select()
        .from(households)
        .where(and(eq(households.id, input.householdId), isNull(households.deletedAtMs)))
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Household not found.');
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const nextName = input.name ?? existing.name;
      const nextBaseCurrency = input.baseCurrency ?? existing.baseCurrency;
      const nextBudgetResetDay = input.budgetResetDay ?? existing.budgetResetDay;

      if (
        input.baseCurrency !== undefined &&
        input.baseCurrency !== existing.baseCurrency &&
        hasFinancialHistory(input.householdId, tx)
      ) {
        return storageErr(
          'VALIDATION_ERROR',
          'Base currency cannot change after financial history exists.',
        );
      }

      const changedFields: Partial<
        Pick<HouseholdRow, 'name' | 'baseCurrency' | 'budgetResetDay'>
      > = {};
      if (input.name !== undefined && input.name !== existing.name) {
        changedFields.name = nextName;
      }
      if (
        input.baseCurrency !== undefined &&
        input.baseCurrency !== existing.baseCurrency
      ) {
        changedFields.baseCurrency = nextBaseCurrency;
      }
      if (
        input.budgetResetDay !== undefined &&
        input.budgetResetDay !== existing.budgetResetDay
      ) {
        changedFields.budgetResetDay = nextBudgetResetDay;
      }

      if (Object.keys(changedFields).length === 0) {
        return ok(existing);
      }

      const updated: HouseholdRow = {
        ...existing,
        name: nextName,
        baseCurrency: nextBaseCurrency,
        budgetResetDay: nextBudgetResetDay,
        updatedAtMs,
      };

      tx.update(households)
        .set({ ...changedFields, updatedAtMs: updated.updatedAtMs })
        .where(eq(households.id, existing.id))
        .run();

      const payload = householdClientUpdatePayloadSchema.parse({
        ...changedFields,
        updatedAtMs: updated.updatedAtMs,
        deletedAtMs: updated.deletedAtMs,
      });

      enqueueOutbox(tx, {
        entityType: 'household',
        entityId: existing.id,
        householdId: existing.id,
        op: 'upsert',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(updated);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to update household settings');
  }
}
