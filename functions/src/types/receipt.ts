import { z } from 'zod';

/**
 * Mirrored receipt parse DTO shared structurally with apps/mobile.
 * All monetary amounts use integer minor units (*_cents).
 */
export const receiptLineItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().positive().default(1),
  unitPriceCents: z.number().int().nonnegative(),
  totalCents: z.number().int().nonnegative(),
});

export const parsedReceiptSchema = z.object({
  merchant: z.string().min(1),
  purchasedAtIso: z.string().nullable(),
  currencyCode: z.string().length(3).default('USD'),
  totalCents: z.number().int().nonnegative(),
  taxCents: z.number().int().nonnegative().nullable(),
  suggestedCategory: z.string().min(1).nullable(),
  lineItems: z.array(receiptLineItemSchema).default([]),
});

export type ReceiptLineItemDto = z.infer<typeof receiptLineItemSchema>;
export type ParsedReceiptDto = z.infer<typeof parsedReceiptSchema>;
