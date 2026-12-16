/**
 * Mirrored receipt parse DTO matching functions/src/types/receipt.ts.
 * All monetary amounts use integer minor units (*_cents).
 */
export interface ReceiptLineItemDto {
  description: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface ParsedReceiptDto {
  merchant: string;
  purchasedAtIso: string | null;
  currencyCode: string;
  totalCents: number;
  taxCents: number | null;
  suggestedCategory: string | null;
  lineItems: ReceiptLineItemDto[];
}

export type ReceiptParseSource = 'gemini' | 'fallback_regex' | 'manual';

export interface ReceiptParseMeta {
  readonly parseSource: ReceiptParseSource;
  readonly modelUsed: string | null;
  readonly fallbackUsed: boolean;
}
