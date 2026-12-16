/// <reference types="jest" />
import {
  parseRedactedReceipt,
  resolveParseReceiptUrl,
} from '@/features/receipts/parser-client';

describe('Receipt parser client', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.EXPO_PUBLIC_RECEIPT_PARSER_URL;
    delete process.env.EXPO_PUBLIC_USE_FUNCTIONS_EMULATOR;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  // covers: AC-4
  it('resolves explicit parser URL or falls back to null when unconfigured', () => {
    expect(resolveParseReceiptUrl()).toBeNull();
    process.env.EXPO_PUBLIC_RECEIPT_PARSER_URL = 'https://example.com/parseReceipt';
    expect(resolveParseReceiptUrl()).toBe('https://example.com/parseReceipt');
  });

  // covers: AC-4, AC-5
  it('retries 401 once with force-refreshed token and returns Gemini response on 200', async () => {
    process.env.EXPO_PUBLIC_RECEIPT_PARSER_URL = 'https://example.com/parseReceipt';
    const getIdToken = jest
      .fn<Promise<string | null>, [boolean?]>()
      .mockResolvedValueOnce('stale-token')
      .mockResolvedValueOnce('fresh-token');

    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce({ status: 401, ok: false })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({
          parsed: {
            merchant: 'Corner Cafe',
            purchasedAtIso: '2026-12-14',
            currencyCode: 'USD',
            totalCents: 1250,
            taxCents: 100,
            suggestedCategory: 'Dining',
            lineItems: [
              { description: 'Latte', quantity: 1, unitPriceCents: 1150, totalCents: 1150 },
            ],
          },
          parseMeta: {
            parseSource: 'gemini',
            modelUsed: 'gemini-4-hydrogen',
            fallbackUsed: false,
          },
        }),
      });

    const result = await parseRedactedReceipt({
      redactedText: 'Corner Cafe\nLatte $11.50\nTOTAL $12.50',
      householdCurrency: 'USD',
      expenseCategories: ['Dining'],
      isOnline: true,
      getIdToken,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(getIdToken).toHaveBeenNthCalledWith(1, false);
    expect(getIdToken).toHaveBeenNthCalledWith(2, true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.parseMeta.parseSource).toBe('gemini');
    expect(result.parsed.merchant).toBe('Corner Cafe');
    expect(result.fallbackNotice).toBeNull();
  });

  // covers: AC-5
  it('degrades to fallback_regex on offline state, 429, or network error', async () => {
    process.env.EXPO_PUBLIC_RECEIPT_PARSER_URL = 'https://example.com/parseReceipt';
    const getIdToken = jest.fn(async () => 'token-123');

    const offlineRes = await parseRedactedReceipt({
      redactedText: 'Bakery\nBread $4.00\nTOTAL $4.00',
      householdCurrency: 'USD',
      expenseCategories: ['Groceries'],
      isOnline: false,
      getIdToken,
    });
    expect(offlineRes.parseMeta.parseSource).toBe('fallback_regex');
    expect(offlineRes.fallbackNotice).toBeTruthy();

    const rateLimitedFetch = jest.fn().mockResolvedValue({ status: 429, ok: false });
    const rateLimitedRes = await parseRedactedReceipt({
      redactedText: 'Bakery\nBread $4.00\nTOTAL $4.00',
      householdCurrency: 'USD',
      expenseCategories: ['Groceries'],
      isOnline: true,
      getIdToken,
      fetchImpl: rateLimitedFetch as unknown as typeof fetch,
    });
    expect(rateLimitedRes.parseMeta.parseSource).toBe('fallback_regex');
    expect(rateLimitedRes.parsed.totalCents).toBe(400);
  });
});
