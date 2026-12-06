/// <reference types="jest" />
jest.mock('@react-native-firebase/app', () => ({
  getApp: jest.fn(() => ({})),
}));

jest.mock('@react-native-firebase/firestore', () => ({
  getFirestore: jest.fn(() => ({})),
  connectFirestoreEmulator: jest.fn(),
  collection: jest.fn((_db: unknown, path: string) => ({ path })),
  doc: jest.fn((_db: unknown, path: string) => ({ path })),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  onSnapshot: jest.fn(() => jest.fn()),
  orderBy: jest.fn((field: string, dir: string) => ({ field, dir })),
  query: jest.fn((...args: unknown[]) => ({ args })),
  serverTimestamp: jest.fn(() => ({ __serverTimestamp: true })),
  Timestamp: { fromMillis: jest.fn((ms: number) => ({ toMillis: () => ms })) },
  where: jest.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
  writeBatch: jest.fn(() => ({
    update: jest.fn(),
    set: jest.fn(),
    commit: jest.fn(async () => undefined),
  })),
}));

import {
  getDoc,
  getDocs,
  orderBy,
  where,
  writeBatch,
  type Firestore,
} from '@react-native-firebase/firestore';
import { createFirestoreSyncGatewayFromInstance } from '../../../src/features/sync/firestore-gateway';
import { toStorageFailure } from '../../../src/features/sync/outbox';
import {
  budgetDocSchema,
  extractServerUpdatedAtMs,
  lineItemsJsonSchema,
  stripReceiptLocalFields,
  syncedReceiptDocSchema,
  transactionDocSchema,
  utf8ByteLength,
} from '../../../src/features/sync/schemas';
import { err, ok, storageErr } from '../../../src/lib/result';
import { generateUuid } from '../../../src/lib/uuid';

describe('sync schemas and result helpers', () => {
  const householdId = generateUuid();
  const categoryId = generateUuid();
  const memberId = generateUuid();
  const txId = generateUuid();
  const receiptId = generateUuid();

  // covers: AC-3
  it('enforces UTF-8 byte limits on lineItemsJson and strips local receipt fields', () => {
    const multiByteItem = JSON.stringify([
      {
        description: '€'.repeat(10_920),
        quantity: 1,
        unitPriceCents: 100,
        totalCents: 100,
      },
    ]);
    expect(utf8ByteLength(multiByteItem)).toBeGreaterThan(32_768);
    expect(lineItemsJsonSchema.safeParse(multiByteItem).success).toBe(false);
    expect(lineItemsJsonSchema.safeParse('not-json').success).toBe(false);

    const stripped = stripReceiptLocalFields({
      id: receiptId,
      householdId,
      transactionId: txId,
      merchant: 'Corner Store',
      purchasedAtMs: 1_700_000_000_000,
      currencyCode: 'USD',
      totalCents: 500,
      taxCents: 0,
      lineItemsJson: '[]',
      storagePath: null,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
      deletedAtMs: null,
    });
    expect(stripped).not.toHaveProperty('localImageUri');
    expect(stripped).not.toHaveProperty('ocrRawText');

    const parsedFromDirty = syncedReceiptDocSchema.parse({
      ...stripped,
      localImageUri: 'file:///bad.jpg',
      ocrRawText: 'PRIVATE OCR',
    });
    expect(parsedFromDirty).not.toHaveProperty('localImageUri');
    expect(parsedFromDirty).not.toHaveProperty('ocrRawText');
  });

  // covers: AC-1, AC-3
  it('enforces budget deterministic IDs, transaction FK invariants, and serverUpdatedAt conversions', () => {
    expect(
      budgetDocSchema.safeParse({
        id: 'wrong-id',
        householdId,
        categoryId,
        monthKey: '2026-11',
        limitCents: 5000,
        createdAtMs: 1,
        updatedAtMs: 1,
        deletedAtMs: null,
      }).success,
    ).toBe(false);

    expect(
      transactionDocSchema.safeParse({
        id: txId,
        householdId,
        memberId,
        createdByMemberId: memberId,
        categoryId,
        loanId: null,
        type: 'loan_payment',
        amountCents: 500,
        title: 'Bad loan tx',
        note: null,
        occurredAtMs: 1000,
        hasReceipt: false,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        deletedAtMs: null,
      }).success,
    ).toBe(false);

    expect(extractServerUpdatedAtMs(1234.9)).toBe(1234);
    expect(extractServerUpdatedAtMs(new Date(5000))).toBe(5000);
    expect(extractServerUpdatedAtMs({ toMillis: () => 7777 })).toBe(7777);
    expect(extractServerUpdatedAtMs({ seconds: 10, nanoseconds: 5_000_000 })).toBe(10_005);
    expect(extractServerUpdatedAtMs(null)).toBeNull();
  });

  // covers: AC-2
  it('constructs typed Result values and maps SQLite constraint errors', () => {
    expect(ok(42)).toEqual({ ok: true, value: 42 });
    expect(err('boom')).toEqual({ ok: false, error: 'boom' });
    expect(storageErr('FORBIDDEN', 'Denied')).toEqual({
      ok: false,
      error: { code: 'FORBIDDEN', message: 'Denied', cause: undefined },
    });

    const uniqueFailure = toStorageFailure(
      new Error('UNIQUE constraint failed: categories.name'),
      'fallback',
    );
    expect(uniqueFailure).toMatchObject({ ok: false, error: { code: 'CONSTRAINT_ERROR' } });

    const genericFailure = toStorageFailure('raw error', 'Fallback message');
    expect(genericFailure).toMatchObject({
      ok: false,
      error: { code: 'SQLITE_ERROR', message: 'Fallback message' },
    });
  });
});

describe('createFirestoreSyncGatewayFromInstance', () => {
  const mockFirestore = {} as Firestore;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // covers: AC-4, AC-5
  it('commits partial updates for households/members, sets for subcollections, and stamps serverUpdatedAt and lastOutboxId', async () => {
    const batchUpdate = jest.fn();
    const batchSet = jest.fn();
    const batchCommit = jest.fn(async () => undefined);
    (writeBatch as jest.Mock).mockReturnValueOnce({
      update: batchUpdate,
      set: batchSet,
      commit: batchCommit,
    });

    const gateway = createFirestoreSyncGatewayFromInstance(mockFirestore);
    const householdId = generateUuid();
    const txId = generateUuid();

    await gateway.commitBatch([
      {
        entityType: 'household',
        entityId: householdId,
        householdId,
        outboxId: 'outbox-hh',
        mode: 'update',
        data: { name: 'Hearth' },
      },
      {
        entityType: 'transaction',
        entityId: txId,
        householdId,
        outboxId: 'outbox-tx',
        mode: 'set',
        data: { id: txId, amountCents: 1000 },
      },
    ]);

    expect(batchUpdate).toHaveBeenCalledWith(
      { path: `households/${householdId}` },
      {
        name: 'Hearth',
        serverUpdatedAt: { __serverTimestamp: true },
        lastOutboxId: 'outbox-hh',
      },
    );
    expect(batchSet).toHaveBeenCalledWith(
      { path: `households/${householdId}/transactions/${txId}` },
      {
        id: txId,
        amountCents: 1000,
        serverUpdatedAt: { __serverTimestamp: true },
        lastOutboxId: 'outbox-tx',
      },
    );
    expect(batchCommit).toHaveBeenCalledTimes(1);
  });

  // covers: AC-5
  it('queries full collections on bootstrap and incremental serverUpdatedAt cursors afterward', async () => {
    const gateway = createFirestoreSyncGatewayFromInstance(mockFirestore);
    const householdId = generateUuid();

    (getDoc as jest.Mock).mockResolvedValueOnce({ exists: () => false });
    expect(await gateway.getUserLookup('uid-missing')).toBeNull();

    (getDoc as jest.Mock).mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ householdId, memberId: 'm-1' }),
    });
    expect(await gateway.getUserLookup('uid-1')).toEqual({ householdId, memberId: 'm-1' });

    (getDocs as jest.Mock).mockResolvedValueOnce({ docs: [] });
    await gateway.queryCollection(householdId, 'transactions', null);
    expect(where).not.toHaveBeenCalled();

    (getDocs as jest.Mock).mockResolvedValueOnce({
      docs: [{ id: 'tx-1', data: () => ({ amountCents: 500 }) }],
    });
    const docs = await gateway.queryCollection(householdId, 'transactions', 5000);
    expect(where).toHaveBeenCalledWith('serverUpdatedAt', '>=', expect.any(Object));
    expect(orderBy).toHaveBeenCalledWith('serverUpdatedAt', 'asc');
    expect(docs).toEqual([{ id: 'tx-1', data: { amountCents: 500 } }]);
  });
});
