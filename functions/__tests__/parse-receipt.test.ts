/// <reference types="jest" />
import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';

jest.mock('firebase-functions/params', () => ({
  defineSecret: jest.fn((name: string) => ({
    name,
    value: () => process.env[name] ?? '',
  })),
}));

jest.mock('firebase-functions/v2/https', () => ({
  onRequest: jest.fn((_opts: unknown, handler: unknown) => handler),
}));

import { createParseReceiptHandler } from '../src/receipts/parse-receipt';

function createMockReq(overrides: Partial<Request> = {}): Request & EventEmitter {
  const emitter = new EventEmitter() as Request & EventEmitter;
  emitter.method = 'POST';
  emitter.headers = { authorization: 'Bearer valid-token' };
  emitter.body = {
    redactedText: 'Coffee Shop\nLatte $5.00\nTOTAL $5.00',
    householdCurrency: 'USD',
    expenseCategories: ['Dining', 'Groceries'],
  };
  Object.assign(emitter, overrides);
  return emitter;
}

function createMockRes() {
  const headers = new Map<string, string>();
  const res = {
    writableEnded: false,
    statusCode: 200,
    body: null as unknown,
    setHeader: jest.fn((k: string, v: string) => {
      headers.set(k, v);
    }),
    status: jest.fn(function (this: { statusCode: number }, code: number) {
      this.statusCode = code;
      return this;
    }),
    json: jest.fn(function (this: { body: unknown; writableEnded: boolean }, data: unknown) {
      this.body = data;
      this.writableEnded = true;
      return this;
    }),
    headers,
  };
  return res;
}

describe('POST /parseReceipt handler', () => {
  // covers: AC-4
  it('rejects unauthenticated requests with 401 and inactive membership with 403', async () => {
    const handler = createParseReceiptHandler({
      verifyIdToken: jest.fn().mockRejectedValue(new Error('invalid')),
      checkActiveMembership: jest.fn(),
      consumeQuota: jest.fn(),
      log: jest.fn(),
    });

    const res401 = createMockRes();
    await handler(createMockReq({ headers: {} }), res401 as unknown as Response);
    expect(res401.status).toHaveBeenCalledWith(401);

    const handler403 = createParseReceiptHandler({
      verifyIdToken: jest.fn().mockResolvedValue({ uid: 'user-1' }),
      checkActiveMembership: jest.fn().mockResolvedValue(false),
      consumeQuota: jest.fn(),
      log: jest.fn(),
    });
    const res403 = createMockRes();
    await handler403(createMockReq(), res403 as unknown as Response);
    expect(res403.status).toHaveBeenCalledWith(403);
  });

  // covers: AC-4
  it('rejects oversized 16KB payloads with 400 and enforces 429 with Retry-After', async () => {
    const log = jest.fn();
    const handler400 = createParseReceiptHandler({
      verifyIdToken: jest.fn().mockResolvedValue({ uid: 'user-1' }),
      checkActiveMembership: jest.fn().mockResolvedValue(true),
      consumeQuota: jest.fn(),
      log,
    });
    const res400 = createMockRes();
    await handler400(
      createMockReq({
        body: {
          redactedText: 'X'.repeat(16_385),
          householdCurrency: 'USD',
          expenseCategories: [],
        },
      }),
      res400 as unknown as Response,
    );
    expect(res400.status).toHaveBeenCalledWith(400);

    const handler429 = createParseReceiptHandler({
      verifyIdToken: jest.fn().mockResolvedValue({ uid: 'user-1' }),
      checkActiveMembership: jest.fn().mockResolvedValue(true),
      consumeQuota: jest.fn().mockResolvedValue({ allowed: false, retryAfterSeconds: 120 }),
      log,
    });
    const res429 = createMockRes();
    await handler429(createMockReq(), res429 as unknown as Response);
    expect(res429.status).toHaveBeenCalledWith(429);
    expect(res429.setHeader).toHaveBeenCalledWith('Retry-After', '120');
  });

  // covers: AC-4
  it('falls back to secondary model on immediate non-timeout error and logs zero PII', async () => {
    const log = jest.fn();
    const invokeGemini = jest
      .fn()
      .mockRejectedValueOnce(new Error('upstream 503'))
      .mockResolvedValueOnce(
        JSON.stringify({
          merchant: 'Corner Store',
          purchasedAtIso: '2026-12-14',
          currencyCode: 'USD',
          totalCents: 999,
          taxCents: 80,
          suggestedCategory: 'Groceries',
          lineItems: [
            { description: 'Milk', quantity: 1, unitPriceCents: 919, totalCents: 919 },
          ],
        }),
      );

    const handler = createParseReceiptHandler({
      verifyIdToken: jest.fn().mockResolvedValue({ uid: 'user-1' }),
      checkActiveMembership: jest.fn().mockResolvedValue(true),
      consumeQuota: jest.fn().mockResolvedValue({ allowed: true }),
      invokeGemini,
      getApiKey: () => 'test-key',
      log,
    });

    const res = createMockRes();
    await handler(createMockReq(), res as unknown as Response);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(invokeGemini).toHaveBeenCalledTimes(2);
    expect(res.body).toEqual({
      parsed: {
        merchant: 'Corner Store',
        purchasedAtIso: '2026-12-14',
        currencyCode: 'USD',
        totalCents: 999,
        taxCents: 80,
        suggestedCategory: 'Groceries',
        lineItems: [
          { description: 'Milk', quantity: 1, unitPriceCents: 919, totalCents: 919 },
        ],
      },
      parseMeta: {
        parseSource: 'gemini',
        modelUsed: 'gemini-3.5-flash-lite',
        fallbackUsed: true,
      },
    });

    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain('Coffee Shop');
    expect(logged).not.toContain('Latte');
    expect(logged).not.toContain('test-key');
  });
});
