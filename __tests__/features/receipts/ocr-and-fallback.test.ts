/// <reference types="jest" />
import { clampAndSerializeLineItems } from '@/features/receipts/line-items';
import {
  clusterOcrLines,
  isValidLuhn,
  processOcrResult,
  redactReceiptPii,
} from '@/features/receipts/ocr-pipeline';
import { parseReceiptFallback } from '@/features/receipts/regex-fallback';

describe('Receipt OCR pipeline, PII redaction, and regex fallback', () => {
  // covers: AC-3
  it('clusters ML Kit lines by vertical midpoint and >= 50% overlap, appending unframed lines', () => {
    const clustered = clusterOcrLines({
      blocks: [
        {
          lines: [
            { text: '$4.50', frame: { top: 102, left: 220, width: 50, height: 20 } },
            { text: 'Oat Milk', frame: { top: 100, left: 10, width: 90, height: 22 } },
            { text: 'TRADER JOES', frame: { top: 20, left: 40, width: 120, height: 24 } },
            { text: 'Thank you!', frame: null },
          ],
        },
      ],
    });

    expect(clustered).toBe('TRADER JOES\nOat Milk $4.50\nThank you!');
  });

  // covers: AC-3
  it('redacts Luhn PANs, masked cards, emails, phones, and auth codes while preserving EAN-13 barcodes', () => {
    const raw = [
      'FRESH MARKET',
      '4006381333931 Organic Apples 4.99', // non-Luhn EAN-13 barcode
      'VISA **** 4821',
      'PAN 4532-0151-1283-0366',
      'Support: help@freshmarket.com',
      'Tel: (555) 234-5678',
      'AUTH: 981234',
      'LOYALTY #A112233',
      'TOTAL 12.99 at 14:35:00',
    ].join('\n');

    expect(isValidLuhn('4006381333931')).toBe(false);
    expect(isValidLuhn('4532015112830366')).toBe(true);

    const { redactedText, redactionCount } = redactReceiptPii(raw);
    expect(redactionCount).toBeGreaterThanOrEqual(6);
    expect(redactedText).toContain('4006381333931');
    expect(redactedText).toContain('12.99');
    expect(redactedText).toContain('14:35:00');
    expect(redactedText).toContain('[CARD]');
    expect(redactedText).toContain('[EMAIL]');
    expect(redactedText).toContain('[PHONE]');
    expect(redactedText).toContain('[CODE]');
    expect(redactedText).not.toContain('4821');
    expect(redactedText).not.toContain('4532-0151-1283-0366');
    expect(redactedText).not.toContain('help@freshmarket.com');
    expect(redactedText).not.toContain('234-5678');
    expect(redactedText).not.toContain('981234');
    expect(redactedText).not.toContain('A112233');
  });

  // covers: AC-3
  it('reports hasText: false when OCR yields empty text', () => {
    const result = processOcrResult({ text: '', blocks: [] });
    expect(result.hasText).toBe(false);
    expect(result.redactedText).toBe('');
  });

  // covers: AC-5
  it('parses EUR comma decimals and excludes summary keywords from line items', () => {
    const res = parseReceiptFallback({
      redactedText: [
        'Boulangerie Paris',
        '2026-12-10',
        'Croissant €3,50',
        'Espresso €2,50',
        'SUBTOTAL €6,00',
        'VAT €0,60',
        'TOTAL €6,60',
        'VISA [CARD]',
      ].join('\n'),
      householdCurrency: 'USD',
      expenseCategories: ['Groceries', 'Dining'],
      nowDate: new Date(2026, 11, 15),
    });

    expect(res.parseMeta).toEqual({
      parseSource: 'fallback_regex',
      modelUsed: null,
      fallbackUsed: true,
    });
    expect(res.parsed.merchant).toBe('Boulangerie Paris');
    expect(res.parsed.currencyCode).toBe('EUR');
    expect(res.parsed.purchasedAtIso).toBe('2026-12-10');
    expect(res.parsed.totalCents).toBe(660);
    expect(res.parsed.taxCents).toBe(60);
    expect(res.parsed.lineItems).toHaveLength(2);
    expect(res.parsed.lineItems[0]?.totalCents).toBe(350);
  });

  // covers: AC-5
  it('scales JPY with 0 decimal places', () => {
    const res = parseReceiptFallback({
      redactedText: 'Tokyo Mart\nRamen ¥850\nTOTAL ¥850',
      householdCurrency: 'USD',
      expenseCategories: ['Dining'],
      nowDate: new Date(2026, 11, 15),
    });
    expect(res.parsed.currencyCode).toBe('JPY');
    expect(res.parsed.totalCents).toBe(850);
  });

  // covers: AC-7
  it('clamps line item descriptions to 200 chars and trims trailing items under 32768 bytes', () => {
    const manyItems = Array.from({ length: 250 }, (_, i) => ({
      description: `${'A'.repeat(250)}-${i}`,
      quantity: 1,
      unitPriceCents: 100,
      totalCents: 100,
    }));

    const clamped = clampAndSerializeLineItems(manyItems);
    expect(clamped.truncated).toBe(true);
    expect(clamped.items[0]?.description.length).toBe(200);
    expect(Buffer.byteLength(clamped.lineItemsJson, 'utf8')).toBeLessThanOrEqual(32_768);
  });
});
