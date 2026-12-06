import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import { budgets, categories, type BudgetRow } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';
import { budgetDocSchema } from '../sync/schemas';

const upsertBudgetInputSchema = z.object({
  householdId: z.string().min(1),
  categoryId: z.string().min(1),
  monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM'),
  limitCents: z.number().int().positive(),
});

export type UpsertBudgetInput = z.input<typeof upsertBudgetInputSchema>;

export function makeBudgetId(householdId: string, categoryId: string, monthKey: string): string {
  return `${householdId}_${categoryId}_${monthKey}`;
}

/** Lists active budgets for a household and period `monthKey` (`YYYY-MM`). */
export function listActiveBudgetsForMonth(
  householdId: string,
  monthKey: string,
  dbInstance: HearthDatabase = db,
): Result<BudgetRow[], StorageError> {
  try {
    const rows = dbInstance
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.householdId, householdId),
          eq(budgets.monthKey, monthKey),
          isNull(budgets.deletedAtMs),
        ),
      )
      .orderBy(asc(budgets.createdAtMs))
      .all();
    return ok(rows);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to list budgets');
  }
}

/**
 * Creates or updates a monthly category budget using its deterministic
 * `${householdId}_${categoryId}_${monthKey}` ID and enqueues an atomic
 * `sync_outbox` upsert.
 */
export function upsertBudget(
  rawInput: UpsertBudgetInput,
  dbInstance: HearthDatabase = db,
): Result<BudgetRow, StorageError> {
  const parsed = upsertBudgetInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid budget input');
  }
  const input = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const category = tx
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.id, input.categoryId),
            eq(categories.householdId, input.householdId),
            isNull(categories.deletedAtMs),
          ),
        )
        .get();

      if (!category) {
        return storageErr('NOT_FOUND', 'Active category not found for budget.');
      }

      const id = makeBudgetId(input.householdId, input.categoryId, input.monthKey);
      const existing = tx.select().from(budgets).where(eq(budgets.id, id)).get();

      if (existing && existing.deletedAtMs !== null) {
        return storageErr(
          'CONSTRAINT_ERROR',
          'A deleted budget for this category and month cannot be restored.',
        );
      }

      if (existing) {
        const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
        const updated: BudgetRow = {
          ...existing,
          limitCents: input.limitCents,
          updatedAtMs,
        };
        const payload = budgetDocSchema.parse(updated);

        tx.update(budgets)
          .set({
            limitCents: updated.limitCents,
            updatedAtMs: updated.updatedAtMs,
          })
          .where(eq(budgets.id, existing.id))
          .run();

        enqueueOutbox(tx, {
          entityType: 'budget',
          entityId: existing.id,
          householdId: existing.householdId,
          op: 'upsert',
          payload,
          clientUpdatedAtMs: updatedAtMs,
        });

        return ok(updated);
      }

      const nowMs = Date.now();
      const created: BudgetRow = {
        id,
        householdId: input.householdId,
        categoryId: input.categoryId,
        monthKey: input.monthKey,
        limitCents: input.limitCents,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
      };
      const payload = budgetDocSchema.parse(created);

      tx.insert(budgets).values(created).run();

      enqueueOutbox(tx, {
        entityType: 'budget',
        entityId: created.id,
        householdId: created.householdId,
        op: 'upsert',
        payload,
        clientUpdatedAtMs: nowMs,
      });

      return ok(created);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to upsert budget');
  }
}

/** Soft-deletes a budget and enqueues an atomic `sync_outbox` delete tombstone. */
export function softDeleteBudget(
  params: { readonly householdId: string; readonly budgetId: string },
  dbInstance: HearthDatabase = db,
): Result<BudgetRow, StorageError> {
  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(budgets)
        .where(
          and(
            eq(budgets.id, params.budgetId),
            eq(budgets.householdId, params.householdId),
            isNull(budgets.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Budget not found.');
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const deleted: BudgetRow = {
        ...existing,
        updatedAtMs,
        deletedAtMs: updatedAtMs,
      };
      const payload = budgetDocSchema.parse(deleted);

      tx.update(budgets)
        .set({
          updatedAtMs: deleted.updatedAtMs,
          deletedAtMs: deleted.deletedAtMs,
        })
        .where(eq(budgets.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'budget',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'delete',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(deleted);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to delete budget');
  }
}
