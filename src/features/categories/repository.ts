import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import { categories, type CategoryRow } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { generateUuid } from '../../lib/uuid';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';
import { categoryDocSchema } from '../sync/schemas';

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const createCategoryInputSchema = z.object({
  householdId: z.string().min(1),
  name: z.string().trim().min(1).max(40),
  kind: z.enum(['expense', 'income']),
  icon: z.string().trim().min(1).max(32),
  colorToken: z.string().trim().regex(HEX_COLOR_REGEX, 'Expected #RRGGBB hex color'),
  isDefault: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

const updateCategoryInputSchema = z.object({
  householdId: z.string().min(1),
  categoryId: z.string().min(1),
  name: z.string().trim().min(1).max(40).optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  colorToken: z.string().trim().regex(HEX_COLOR_REGEX, 'Expected #RRGGBB hex color').optional(),
  sortOrder: z.number().int().optional(),
});

export type CreateCategoryInput = z.input<typeof createCategoryInputSchema>;
export type UpdateCategoryInput = z.input<typeof updateCategoryInputSchema>;

/** Lists active categories for a household, optionally filtered by kind. */
export function listActiveCategories(
  householdId: string,
  kind?: 'expense' | 'income',
  dbInstance: HearthDatabase = db,
): Result<CategoryRow[], StorageError> {
  try {
    const conditions = [eq(categories.householdId, householdId), isNull(categories.deletedAtMs)];
    if (kind) {
      conditions.push(eq(categories.kind, kind));
    }

    const rows = dbInstance
      .select()
      .from(categories)
      .where(and(...conditions))
      .orderBy(asc(categories.sortOrder), asc(categories.name))
      .all();

    return ok(rows);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to list categories');
  }
}

/** Creates a category and enqueues an atomic `sync_outbox` upsert. */
export function createCategory(
  rawInput: CreateCategoryInput,
  dbInstance: HearthDatabase = db,
): Result<CategoryRow, StorageError> {
  const parsed = createCategoryInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid category input');
  }
  const input = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const existingActive = tx
        .select({
          name: categories.name,
          sortOrder: categories.sortOrder,
        })
        .from(categories)
        .where(
          and(
            eq(categories.householdId, input.householdId),
            eq(categories.kind, input.kind),
            isNull(categories.deletedAtMs),
          ),
        )
        .all();

      const normalizedName = input.name.toLowerCase();
      if (existingActive.some((row) => row.name.trim().toLowerCase() === normalizedName)) {
        return storageErr(
          'CONSTRAINT_ERROR',
          `A ${input.kind} category named "${input.name}" already exists.`,
        );
      }

      const maxSortOrder = existingActive.reduce(
        (max, row) => (row.sortOrder > max ? row.sortOrder : max),
        -1,
      );
      const sortOrder = input.sortOrder ?? (existingActive.length === 0 ? 0 : maxSortOrder + 1);

      const nowMs = Date.now();
      const row: CategoryRow = {
        id: generateUuid(),
        householdId: input.householdId,
        name: input.name,
        kind: input.kind,
        icon: input.icon,
        colorToken: input.colorToken,
        isDefault: input.isDefault ?? false,
        isLoanEnvelope: false,
        sortOrder,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
      };

      const payload = categoryDocSchema.parse(row);

      tx.insert(categories).values(row).run();

      enqueueOutbox(tx, {
        entityType: 'category',
        entityId: row.id,
        householdId: row.householdId,
        op: 'upsert',
        payload,
        clientUpdatedAtMs: nowMs,
      });

      return ok(row);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to create category');
  }
}

/** Updates an active category and enqueues an atomic `sync_outbox` upsert. */
export function updateCategory(
  rawInput: UpdateCategoryInput,
  dbInstance: HearthDatabase = db,
): Result<CategoryRow, StorageError> {
  const parsed = updateCategoryInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid category input');
  }
  const input = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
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

      if (!existing) {
        return storageErr('NOT_FOUND', 'Category not found.');
      }

      if (input.name && input.name.trim().toLowerCase() !== existing.name.trim().toLowerCase()) {
        const siblings = tx
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(
            and(
              eq(categories.householdId, existing.householdId),
              eq(categories.kind, existing.kind),
              isNull(categories.deletedAtMs),
            ),
          )
          .all();

        const normalizedName = input.name.trim().toLowerCase();
        if (
          siblings.some(
            (row) => row.id !== existing.id && row.name.trim().toLowerCase() === normalizedName,
          )
        ) {
          return storageErr(
            'CONSTRAINT_ERROR',
            `A ${existing.kind} category named "${input.name}" already exists.`,
          );
        }
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const updated: CategoryRow = {
        ...existing,
        name: input.name ?? existing.name,
        icon: input.icon ?? existing.icon,
        colorToken: input.colorToken ?? existing.colorToken,
        sortOrder: input.sortOrder ?? existing.sortOrder,
        updatedAtMs,
      };

      const payload = categoryDocSchema.parse(updated);

      tx.update(categories)
        .set({
          name: updated.name,
          icon: updated.icon,
          colorToken: updated.colorToken,
          sortOrder: updated.sortOrder,
          updatedAtMs: updated.updatedAtMs,
        })
        .where(eq(categories.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'category',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'upsert',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(updated);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to update category');
  }
}

/** Soft-deletes a category and enqueues an atomic `sync_outbox` delete tombstone. */
export function softDeleteCategory(
  params: { readonly householdId: string; readonly categoryId: string },
  dbInstance: HearthDatabase = db,
): Result<CategoryRow, StorageError> {
  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.id, params.categoryId),
            eq(categories.householdId, params.householdId),
            isNull(categories.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Category not found.');
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const deleted: CategoryRow = {
        ...existing,
        updatedAtMs,
        deletedAtMs: updatedAtMs,
      };

      const payload = categoryDocSchema.parse(deleted);

      tx.update(categories)
        .set({
          updatedAtMs: deleted.updatedAtMs,
          deletedAtMs: deleted.deletedAtMs,
        })
        .where(eq(categories.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'category',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'delete',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(deleted);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to delete category');
  }
}
