import type { ReceiptLineItemDto } from '../../types/receipt';
import { MAX_RECEIPT_LINE_ITEMS_BYTES, utf8ByteLength } from '../sync/schemas';

export const MAX_LINE_ITEM_DESCRIPTION_LENGTH = 200;

export interface ClampedLineItemsResult {
  readonly items: readonly ReceiptLineItemDto[];
  readonly lineItemsJson: string;
  readonly truncated: boolean;
  readonly droppedCount: number;
}

/**
 * Normalizes line items, clamps descriptions to 200 chars, and trims trailing
 * rows so `lineItemsJson` fits within the 32,768-byte Firestore/SQLite limit.
 */
export function clampAndSerializeLineItems(
  rawItems: readonly ReceiptLineItemDto[],
): ClampedLineItemsResult {
  const normalized: ReceiptLineItemDto[] = [];

  for (const item of rawItems) {
    const trimmed = item.description.trim().slice(0, MAX_LINE_ITEM_DESCRIPTION_LENGTH);
    const description = trimmed.length > 0 ? trimmed : 'Item';
    const quantity =
      Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;
    const totalCents = Math.max(0, Math.round(item.totalCents));
    const unitPriceCents =
      Number.isFinite(item.unitPriceCents) && item.unitPriceCents >= 0
        ? Math.round(item.unitPriceCents)
        : quantity === 1
          ? totalCents
          : Math.round(totalCents / quantity);

    normalized.push({
      description,
      quantity,
      unitPriceCents,
      totalCents,
    });
  }

  let end = normalized.length;
  let serialized = JSON.stringify(normalized);
  while (end > 0 && utf8ByteLength(serialized) > MAX_RECEIPT_LINE_ITEMS_BYTES) {
    end -= 1;
    serialized = JSON.stringify(normalized.slice(0, end));
  }

  const kept = normalized.slice(0, end);
  const droppedCount = normalized.length - kept.length;
  return {
    items: kept,
    lineItemsJson: serialized,
    truncated: droppedCount > 0,
    droppedCount,
  };
}
