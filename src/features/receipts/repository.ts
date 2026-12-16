import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import { receipts, transactions, type ReceiptRow } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { generateUuid } from '../../lib/uuid';
import { deleteReceiptFile } from './files';
import { clampAndSerializeLineItems } from './line-items';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';
import {
  MAX_RECEIPT_LINE_ITEMS_BYTES,
  receiptLineItemDtoSchema,
  stripReceiptLocalFields,
  transactionDocSchema,
  utf8ByteLength,
} from '../sync/schemas';

const createReceiptInputSchema = z.object({
  householdId: z.string().min(1),
  transactionId: z.string().min(1),
  merchant: z.string().trim().min(1).max(120),
  purchasedAtMs: z.number().int().nullable().optional(),
  currencyCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{3}$/)),
  totalCents: z.number().int().nonnegative(),
  taxCents: z.number().int().nonnegative().nullable().optional(),
  lineItems: z.array(receiptLineItemDtoSchema).default([]),
  storagePath: z.string().min(1).nullable().optional(),
  localImageUri: z.string().min(1).nullable().optional(),
  ocrRawText: z.string().nullable().optional(),
});

const updateReceiptInputSchema = z.object({
  householdId: z.string().min(1),
  receiptId: z.string().min(1),
  merchant: z.string().trim().min(1).max(120).optional(),
  purchasedAtMs: z.number().int().nullable().optional(),
  currencyCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{3}$/))
    .optional(),
  totalCents: z.number().int().nonnegative().optional(),
  taxCents: z.number().int().nonnegative().nullable().optional(),
  lineItems: z.array(receiptLineItemDtoSchema).optional(),
  storagePath: z.string().min(1).nullable().optional(),
  localImageUri: z.string().min(1).nullable().optional(),
  ocrRawText: z.string().nullable().optional(),
});

export type CreateReceiptInput = z.input<typeof createReceiptInputSchema>;
export type UpdateReceiptInput = z.input<typeof updateReceiptInputSchema>;

/** Reads the active receipt linked to a transaction, if any. */
export function getReceiptByTransactionId(
  params: { readonly householdId: string; readonly transactionId: string },
  dbInstance: HearthDatabase = db,
): Result<ReceiptRow | null, StorageError> {
  try {
    const row =
      dbInstance
        .select()
        .from(receipts)
        .where(
          and(
            eq(receipts.householdId, params.householdId),
            eq(receipts.transactionId, params.transactionId),
            isNull(receipts.deletedAtMs),
          ),
        )
        .get() ?? null;
    return ok(row);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to read receipt');
  }
}

/**
 * Creates a receipt, stores `localImageUri`/`ocrRawText` locally only, strips
 * them from the queued `sync_outbox` payload, and atomically flips
 * `transactions.hasReceipt = true` with its own outbox entry.
 */
export function createReceipt(
  rawInput: CreateReceiptInput,
  dbInstance: HearthDatabase = db,
): Result<ReceiptRow, StorageError> {
  const parsed = createReceiptInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid receipt input',
    );
  }
  const input = parsed.data;
  const lineItemsJson = JSON.stringify(input.lineItems);
  if (utf8ByteLength(lineItemsJson) > MAX_RECEIPT_LINE_ITEMS_BYTES) {
    return storageErr(
      'VALIDATION_ERROR',
      `lineItemsJson exceeds ${MAX_RECEIPT_LINE_ITEMS_BYTES} byte limit.`,
    );
  }

  try {
    return dbInstance.transaction((tx) => {
      const txRow = tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.id, input.transactionId),
            eq(transactions.householdId, input.householdId),
            isNull(transactions.deletedAtMs),
          ),
        )
        .get();

      if (!txRow) {
        return storageErr('NOT_FOUND', 'Linked active transaction not found.');
      }

      const nowMs = Date.now();
      const row: ReceiptRow = {
        id: generateUuid(),
        householdId: input.householdId,
        transactionId: input.transactionId,
        merchant: input.merchant,
        purchasedAtMs: input.purchasedAtMs ?? null,
        currencyCode: input.currencyCode,
        totalCents: input.totalCents,
        taxCents: input.taxCents ?? null,
        lineItemsJson,
        storagePath: input.storagePath ?? null,
        localImageUri: input.localImageUri ?? null,
        ocrRawText: input.ocrRawText ?? null,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
      };

      const syncedPayload = stripReceiptLocalFields(row);

      tx.insert(receipts).values(row).run();

      enqueueOutbox(tx, {
        entityType: 'receipt',
        entityId: row.id,
        householdId: row.householdId,
        op: 'upsert',
        payload: syncedPayload,
        clientUpdatedAtMs: nowMs,
      });

      const txUpdatedAtMs = nextMonotonicTimestamp(txRow.updatedAtMs, nowMs);
      const updatedTx = transactionDocSchema.parse({
        ...txRow,
        hasReceipt: true,
        updatedAtMs: txUpdatedAtMs,
      });

      tx.update(transactions)
        .set({
          hasReceipt: true,
          updatedAtMs: txUpdatedAtMs,
        })
        .where(eq(transactions.id, txRow.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'transaction',
        entityId: txRow.id,
        householdId: txRow.householdId,
        op: 'upsert',
        payload: updatedTx,
        clientUpdatedAtMs: txUpdatedAtMs,
      });

      return ok(row);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to create receipt');
  }
}

/**
 * Updates an active receipt, keeping `localImageUri` and `ocrRawText` strictly
 * local while enqueueing a stripped `sync_outbox` upsert.
 */
export function updateReceipt(
  rawInput: UpdateReceiptInput,
  dbInstance: HearthDatabase = db,
): Result<ReceiptRow, StorageError> {
  const parsed = updateReceiptInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid receipt update input',
    );
  }
  const input = parsed.data;

  let nextLineItemsJson: string | undefined;
  if (input.lineItems !== undefined) {
    nextLineItemsJson = JSON.stringify(input.lineItems);
    if (utf8ByteLength(nextLineItemsJson) > MAX_RECEIPT_LINE_ITEMS_BYTES) {
      return storageErr(
        'VALIDATION_ERROR',
        `lineItemsJson exceeds ${MAX_RECEIPT_LINE_ITEMS_BYTES} byte limit.`,
      );
    }
  }

  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(receipts)
        .where(
          and(
            eq(receipts.id, input.receiptId),
            eq(receipts.householdId, input.householdId),
            isNull(receipts.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Receipt not found.');
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const updated: ReceiptRow = {
        ...existing,
        merchant: input.merchant ?? existing.merchant,
        purchasedAtMs:
          input.purchasedAtMs !== undefined ? input.purchasedAtMs : existing.purchasedAtMs,
        currencyCode: input.currencyCode ?? existing.currencyCode,
        totalCents: input.totalCents ?? existing.totalCents,
        taxCents: input.taxCents !== undefined ? input.taxCents : existing.taxCents,
        lineItemsJson: nextLineItemsJson ?? existing.lineItemsJson,
        storagePath: input.storagePath !== undefined ? input.storagePath : existing.storagePath,
        localImageUri:
          input.localImageUri !== undefined ? input.localImageUri : existing.localImageUri,
        ocrRawText: input.ocrRawText !== undefined ? input.ocrRawText : existing.ocrRawText,
        updatedAtMs,
      };

      const syncedPayload = stripReceiptLocalFields(updated);

      tx.update(receipts)
        .set({
          merchant: updated.merchant,
          purchasedAtMs: updated.purchasedAtMs,
          currencyCode: updated.currencyCode,
          totalCents: updated.totalCents,
          taxCents: updated.taxCents,
          lineItemsJson: updated.lineItemsJson,
          storagePath: updated.storagePath,
          localImageUri: updated.localImageUri,
          ocrRawText: updated.ocrRawText,
          updatedAtMs: updated.updatedAtMs,
        })
        .where(eq(receipts.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'receipt',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'upsert',
        payload: syncedPayload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(updated);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to update receipt');
  }
}

export interface AttachOrReplaceReceiptInput {
  readonly householdId: string;
  readonly transactionId: string;
  readonly receiptId?: string;
  readonly merchant: string;
  readonly purchasedAtMs?: number | null;
  readonly currencyCode: string;
  readonly totalCents: number;
  readonly taxCents?: number | null;
  readonly lineItems: CreateReceiptInput['lineItems'];
  readonly localImageUri?: string | null;
}

export interface AttachOrReplaceReceiptResult {
  readonly receipt: ReceiptRow;
  readonly replacedRelativeUri: string | null;
  readonly lineItemsTruncated: boolean;
}

/**
 * Atomically attaches a new receipt or replaces an existing active receipt on
 * an `expense` transaction, updating only `transactions.hasReceipt` and
 * `transactions.updatedAtMs`.
 */
export function attachOrReplaceReceipt(
  rawInput: AttachOrReplaceReceiptInput,
  dbInstance: HearthDatabase = db,
): Result<AttachOrReplaceReceiptResult, StorageError> {
  const clamped = clampAndSerializeLineItems(rawInput.lineItems ?? []);
  const parsed = createReceiptInputSchema.safeParse({
    householdId: rawInput.householdId,
    transactionId: rawInput.transactionId,
    merchant: rawInput.merchant,
    purchasedAtMs: rawInput.purchasedAtMs ?? null,
    currencyCode: rawInput.currencyCode,
    totalCents: rawInput.totalCents,
    taxCents: rawInput.taxCents ?? null,
    lineItems: clamped.items,
    storagePath: null,
    localImageUri: rawInput.localImageUri ?? null,
    ocrRawText: null,
  });

  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid receipt input',
    );
  }

  const input = parsed.data;
  const lineItemsJson = clamped.lineItemsJson;

  try {
    return dbInstance.transaction((tx) => {
      const txRow = tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.id, input.transactionId),
            eq(transactions.householdId, input.householdId),
            isNull(transactions.deletedAtMs),
          ),
        )
        .get();

      if (!txRow) {
        return storageErr('NOT_FOUND', 'Linked active transaction not found.');
      }
      if (txRow.type !== 'expense') {
        return storageErr(
          'VALIDATION_ERROR',
          'Receipts can only be attached to expense transactions.',
        );
      }

      const existingActive = tx
        .select()
        .from(receipts)
        .where(
          and(
            eq(receipts.householdId, input.householdId),
            eq(receipts.transactionId, input.transactionId),
            isNull(receipts.deletedAtMs),
          ),
        )
        .get();

      let replacedRelativeUri: string | null = null;
      let minTimestamp = txRow.updatedAtMs;

      if (existingActive) {
        replacedRelativeUri = existingActive.localImageUri;
        const replaceDeletedAtMs = nextMonotonicTimestamp(
          existingActive.updatedAtMs,
          minTimestamp,
        );
        minTimestamp = replaceDeletedAtMs;

        const deletedExisting: ReceiptRow = {
          ...existingActive,
          updatedAtMs: replaceDeletedAtMs,
          deletedAtMs: replaceDeletedAtMs,
        };

        tx.update(receipts)
          .set({
            updatedAtMs: deletedExisting.updatedAtMs,
            deletedAtMs: deletedExisting.deletedAtMs,
          })
          .where(eq(receipts.id, existingActive.id))
          .run();

        enqueueOutbox(tx, {
          entityType: 'receipt',
          entityId: existingActive.id,
          householdId: existingActive.householdId,
          op: 'delete',
          payload: stripReceiptLocalFields(deletedExisting),
          clientUpdatedAtMs: replaceDeletedAtMs,
        });
      }

      const nowMs = nextMonotonicTimestamp(minTimestamp);
      const id = rawInput.receiptId?.trim() || generateUuid();
      const row: ReceiptRow = {
        id,
        householdId: input.householdId,
        transactionId: input.transactionId,
        merchant: input.merchant,
        purchasedAtMs: input.purchasedAtMs ?? null,
        currencyCode: input.currencyCode,
        totalCents: input.totalCents,
        taxCents: input.taxCents ?? null,
        lineItemsJson,
        storagePath: null,
        localImageUri: input.localImageUri ?? null,
        ocrRawText: null,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
      };

      tx.insert(receipts).values(row).run();

      enqueueOutbox(tx, {
        entityType: 'receipt',
        entityId: row.id,
        householdId: row.householdId,
        op: 'upsert',
        payload: stripReceiptLocalFields(row),
        clientUpdatedAtMs: nowMs,
      });

      const txUpdatedAtMs = nextMonotonicTimestamp(txRow.updatedAtMs, nowMs);
      const updatedTx = transactionDocSchema.parse({
        ...txRow,
        hasReceipt: true,
        updatedAtMs: txUpdatedAtMs,
      });

      tx.update(transactions)
        .set({
          hasReceipt: true,
          updatedAtMs: txUpdatedAtMs,
        })
        .where(eq(transactions.id, txRow.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'transaction',
        entityId: txRow.id,
        householdId: txRow.householdId,
        op: 'upsert',
        payload: updatedTx,
        clientUpdatedAtMs: txUpdatedAtMs,
      });

      return ok({
        receipt: row,
        replacedRelativeUri,
        lineItemsTruncated: clamped.truncated,
      });
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to attach receipt');
  }
}

/**
 * Soft-deletes a receipt and atomically clears `transactions.hasReceipt = false`
 * on the linked active transaction, enqueueing both `sync_outbox` operations.
 */
export function softDeleteReceipt(
  params: { readonly householdId: string; readonly receiptId: string },
  dbInstance: HearthDatabase = db,
): Result<ReceiptRow, StorageError> {
  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(receipts)
        .where(
          and(
            eq(receipts.id, params.receiptId),
            eq(receipts.householdId, params.householdId),
            isNull(receipts.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Receipt not found.');
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const deleted: ReceiptRow = {
        ...existing,
        updatedAtMs,
        deletedAtMs: updatedAtMs,
      };
      const syncedPayload = stripReceiptLocalFields(deleted);

      tx.update(receipts)
        .set({
          updatedAtMs: deleted.updatedAtMs,
          deletedAtMs: deleted.deletedAtMs,
        })
        .where(eq(receipts.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'receipt',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'delete',
        payload: syncedPayload,
        clientUpdatedAtMs: updatedAtMs,
      });

      const txRow = tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.id, existing.transactionId),
            eq(transactions.householdId, existing.householdId),
            isNull(transactions.deletedAtMs),
          ),
        )
        .get();

      if (txRow) {
        const txUpdatedAtMs = nextMonotonicTimestamp(txRow.updatedAtMs, updatedAtMs);
        const updatedTx = transactionDocSchema.parse({
          ...txRow,
          hasReceipt: false,
          updatedAtMs: txUpdatedAtMs,
        });

        tx.update(transactions)
          .set({
            hasReceipt: false,
            updatedAtMs: txUpdatedAtMs,
          })
          .where(eq(transactions.id, txRow.id))
          .run();

        enqueueOutbox(tx, {
          entityType: 'transaction',
          entityId: txRow.id,
          householdId: txRow.householdId,
          op: 'upsert',
          payload: updatedTx,
          clientUpdatedAtMs: txUpdatedAtMs,
        });
      }

      if (existing.localImageUri) {
        void deleteReceiptFile(existing.localImageUri);
      }

      return ok(deleted);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to delete receipt');
  }
}
