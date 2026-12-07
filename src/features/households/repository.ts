import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import { households, members, type HouseholdRow } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';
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

      const updated: HouseholdRow = {
        ...existing,
        name: nextName,
        baseCurrency: nextBaseCurrency,
        budgetResetDay: nextBudgetResetDay,
        updatedAtMs,
      };

      tx.update(households)
        .set({
          name: updated.name,
          baseCurrency: updated.baseCurrency,
          budgetResetDay: updated.budgetResetDay,
          updatedAtMs: updated.updatedAtMs,
        })
        .where(eq(households.id, existing.id))
        .run();

      const payload = householdClientUpdatePayloadSchema.parse({
        name: updated.name,
        baseCurrency: updated.baseCurrency,
        budgetResetDay: updated.budgetResetDay,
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
