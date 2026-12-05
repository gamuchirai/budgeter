/// <reference types="jest" />
import type {
  ParsedReceiptDto,
  ReceiptLineItemDto,
} from '../../src/types/receipt';

describe('mobile receipt DTO types', () => {
  // covers: REQ-3, REQ-6
  it('supports integer *_cents minor units and nullable optional metadata', () => {
    const lineItem: ReceiptLineItemDto = {
      description: 'Whole Grain Bread',
      quantity: 2,
      unitPriceCents: 349,
      totalCents: 698,
    };

    const receipt: ParsedReceiptDto = {
      merchant: 'Green Grocer',
      purchasedAtIso: '2026-12-05T10:15:00Z',
      currencyCode: 'USD',
      totalCents: 698,
      taxCents: null,
      suggestedCategory: 'Groceries',
      lineItems: [lineItem],
    };

    expect(Number.isInteger(receipt.totalCents)).toBe(true);
    expect(Number.isInteger(receipt.lineItems[0]?.unitPriceCents)).toBe(true);
    expect(Number.isInteger(receipt.lineItems[0]?.totalCents)).toBe(true);
    expect(receipt.taxCents).toBeNull();
  });

  it('allows empty lineItems and null purchasedAtIso and suggestedCategory', () => {
    const receipt: ParsedReceiptDto = {
      merchant: 'Local Cafe',
      purchasedAtIso: null,
      currencyCode: 'EUR',
      totalCents: 0,
      taxCents: 0,
      suggestedCategory: null,
      lineItems: [],
    };

    expect(receipt.lineItems).toEqual([]);
    expect(receipt.purchasedAtIso).toBeNull();
    expect(receipt.suggestedCategory).toBeNull();
    expect(receipt.totalCents).toBe(0);
  });
});
