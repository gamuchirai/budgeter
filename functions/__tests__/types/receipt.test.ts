/// <reference types="jest" />
import {
  parsedReceiptSchema,
  receiptLineItemSchema,
} from '../../src/types/receipt';

describe('receiptLineItemSchema', () => {
  // covers: REQ-3, REQ-6
  it('parses a valid line item with integer *_cents fields', () => {
    const result = receiptLineItemSchema.parse({
      description: 'Organic Whole Milk',
      quantity: 2,
      unitPriceCents: 499,
      totalCents: 998,
    });

    expect(result).toEqual({
      description: 'Organic Whole Milk',
      quantity: 2,
      unitPriceCents: 499,
      totalCents: 998,
    });
  });

  it('defaults quantity to 1 when omitted and allows zero cent amounts', () => {
    const result = receiptLineItemSchema.parse({
      description: 'Free promotional bag',
      unitPriceCents: 0,
      totalCents: 0,
    });

    expect(result.quantity).toBe(1);
    expect(result.unitPriceCents).toBe(0);
    expect(result.totalCents).toBe(0);
  });

  it('rejects empty descriptions and non-positive quantities', () => {
    expect(() =>
      receiptLineItemSchema.parse({
        description: '',
        quantity: 1,
        unitPriceCents: 100,
        totalCents: 100,
      })
    ).toThrow();

    expect(() =>
      receiptLineItemSchema.parse({
        description: 'Bread',
        quantity: 0,
        unitPriceCents: 350,
        totalCents: 0,
      })
    ).toThrow();
  });

  // covers: REQ-6 (integer minor units)
  it('rejects float or negative *_cents amounts', () => {
    expect(() =>
      receiptLineItemSchema.parse({
        description: 'Coffee',
        quantity: 1,
        unitPriceCents: 4.5,
        totalCents: 450,
      })
    ).toThrow();

    expect(() =>
      receiptLineItemSchema.parse({
        description: 'Coffee',
        quantity: 1,
        unitPriceCents: 450,
        totalCents: -450,
      })
    ).toThrow();
  });
});

describe('parsedReceiptSchema', () => {
  // covers: REQ-3, REQ-6
  it('parses a complete receipt with line items and integer minor units', () => {
    const result = parsedReceiptSchema.parse({
      merchant: 'Fresh Market',
      purchasedAtIso: '2026-12-05T14:30:00Z',
      currencyCode: 'ZAR',
      totalCents: 2450,
      taxCents: 320,
      suggestedCategory: 'Groceries',
      lineItems: [
        {
          description: 'Apples',
          quantity: 1,
          unitPriceCents: 2130,
          totalCents: 2130,
        },
      ],
    });

    expect(result.merchant).toBe('Fresh Market');
    expect(result.currencyCode).toBe('ZAR');
    expect(result.totalCents).toBe(2450);
    expect(result.taxCents).toBe(320);
    expect(result.lineItems).toHaveLength(1);
  });

  it('applies defaults for currencyCode and lineItems and accepts nullable metadata', () => {
    const result = parsedReceiptSchema.parse({
      merchant: 'Corner Bakery',
      purchasedAtIso: null,
      totalCents: 800,
      taxCents: null,
      suggestedCategory: null,
    });

    expect(result.currencyCode).toBe('USD');
    expect(result.lineItems).toEqual([]);
    expect(result.purchasedAtIso).toBeNull();
    expect(result.taxCents).toBeNull();
    expect(result.suggestedCategory).toBeNull();
  });

  it('rejects invalid currency codes, empty merchant, and non-integer totals', () => {
    expect(() =>
      parsedReceiptSchema.parse({
        merchant: '',
        purchasedAtIso: null,
        totalCents: 1000,
        taxCents: null,
        suggestedCategory: null,
      })
    ).toThrow();

    expect(() =>
      parsedReceiptSchema.parse({
        merchant: 'Bakery',
        purchasedAtIso: null,
        currencyCode: 'US',
        totalCents: 1000,
        taxCents: null,
        suggestedCategory: null,
      })
    ).toThrow();

    expect(() =>
      parsedReceiptSchema.parse({
        merchant: 'Bakery',
        purchasedAtIso: null,
        totalCents: 10.99,
        taxCents: null,
        suggestedCategory: null,
      })
    ).toThrow();

    expect(() =>
      parsedReceiptSchema.parse({
        merchant: 'Bakery',
        purchasedAtIso: null,
        totalCents: 1000,
        taxCents: 1.5,
        suggestedCategory: null,
      })
    ).toThrow();
  });
});
