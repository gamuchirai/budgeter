import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import { budgets, categories, type BudgetRow } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';
import { budgetDocSchema } from '../sync/schemas';

const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_BUDGET_CENTS = 999_999_999;

const upsertBudgetInputSchema = z.object({
  householdId: z.string().min(1),
  categoryId: z.string().min(1),
  monthKey: z.string().regex(MONTH_KEY_REGEX, 'Expected YYYY-MM'),
  limitCents: z.number().int().min(1).max(MAX_BUDGET_CENTS),
});

const copyBudgetsInputSchema = z
  .object({
    householdId: z.string().min(1),
    sourceMonthKey: z.string().regex(MONTH_KEY_REGEX, 'Expected YYYY-MM'),
    targetMonthKey: z.string().regex(MONTH_KEY_REGEX, 'Expected YYYY-MM'),
  })
  .refine((val) => val.sourceMonthKey !== val.targetMonthKey, {
    message: 'Source and target month keys must differ.',
  });

export type UpsertBudgetInput = z.input<typeof upsertBudgetInputSchema>;
export type CopyBudgetsFromPreviousMonthInput = z.input<typeof copyBudgetsInputSchema>;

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
      if (category.kind !== 'expense') {
        return storageErr('VALIDATION_ERROR', 'Budgets can only be set for expense categories.');
      }

      const id = makeBudgetId(input.householdId, input.categoryId, input.monthKey);
      const existing = tx.select().from(budgets).where(eq(budgets.id, id)).get();

      if (existing) {
        const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
        const updated: BudgetRow = {
          ...existing,
          limitCents: input.limitCents,
          updatedAtMs,
          deletedAtMs: null,
        };
        const payload = budgetDocSchema.parse(updated);

        tx.update(budgets)
          .set({
            limitCents: updated.limitCents,
            updatedAtMs: updated.updatedAtMs,
            deletedAtMs: null,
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

/**
 * Atomically copies missing active expense category budgets from `sourceMonthKey`
 * into `targetMonthKey`, restoring soft-deleted target rows when needed and
 * leaving existing active target budgets untouched.
 */
export function copyBudgetsFromPreviousMonth(
  rawInput: CopyBudgetsFromPreviousMonthInput,
  dbInstance: HearthDatabase = db,
): Result<{ readonly copiedCount: number }, StorageError> {
  const parsed = copyBudgetsInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid copy input');
  }
  const { householdId, sourceMonthKey, targetMonthKey } = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const sourceRows = tx
        .select({
          categoryId: budgets.categoryId,
          limitCents: budgets.limitCents,
        })
        .from(budgets)
        .innerJoin(
          categories,
          and(
            eq(categories.id, budgets.categoryId),
            eq(categories.householdId, householdId),
            eq(categories.kind, 'expense'),
            isNull(categories.deletedAtMs),
          ),
        )
        .where(
          and(
            eq(budgets.householdId, householdId),
            eq(budgets.monthKey, sourceMonthKey),
            isNull(budgets.deletedAtMs),
          ),
        )
        .all();

      const targetRows = tx
        .select()
        .from(budgets)
        .where(and(eq(budgets.householdId, householdId), eq(budgets.monthKey, targetMonthKey)))
        .all();

      const targetByCategory = new Map<string, BudgetRow>();
      for (const row of targetRows) {
        targetByCategory.set(row.categoryId, row);
      }

      let copiedCount = 0;
      const nowMs = Date.now();

      for (const source of sourceRows) {
        const existingTarget = targetByCategory.get(source.categoryId);
        if (existingTarget && existingTarget.deletedAtMs === null) {
          continue;
        }

        if (existingTarget) {
          const updatedAtMs = nextMonotonicTimestamp(existingTarget.updatedAtMs);
          const restored: BudgetRow = {
            ...existingTarget,
            limitCents: source.limitCents,
            updatedAtMs,
            deletedAtMs: null,
          };
          const payload = budgetDocSchema.parse(restored);

          tx.update(budgets)
            .set({
              limitCents: restored.limitCents,
              updatedAtMs: restored.updatedAtMs,
              deletedAtMs: null,
            })
            .where(eq(budgets.id, existingTarget.id))
            .run();

          enqueueOutbox(tx, {
            entityType: 'budget',
            entityId: restored.id,
            householdId,
            op: 'upsert',
            payload,
            clientUpdatedAtMs: updatedAtMs,
          });
          copiedCount += 1;
        } else {
          const id = makeBudgetId(householdId, source.categoryId, targetMonthKey);
          const created: BudgetRow = {
            id,
            householdId,
            categoryId: source.categoryId,
            monthKey: targetMonthKey,
            limitCents: source.limitCents,
            createdAtMs: nowMs,
            updatedAtMs: nowMs,
            deletedAtMs: null,
          };
          const payload = budgetDocSchema.parse(created);

          tx.insert(budgets).values(created).run();

          enqueueOutbox(tx, {
            entityType: 'budget',
            entityId: created.id,
            householdId,
            op: 'upsert',
            payload,
            clientUpdatedAtMs: nowMs,
          });
          copiedCount += 1;
        }
      }

      return ok({ copiedCount });
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to copy budgets from previous month');
  }
}
