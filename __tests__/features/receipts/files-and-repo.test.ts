/// <reference types="jest" />
jest.mock('expo-sqlite', () => ({
  openDatabaseSync: jest.fn(() => ({ execSync: jest.fn() })),
}));
jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({
  migrate: jest.fn(async () => undefined),
}));

import * as FileSystem from 'expo-file-system/legacy';
import { eq } from 'drizzle-orm';

import * as schema from '@/db/schema';
import {
  commitDraftReceiptImage,
  normalizeLocalImageUri,
  resolveReceiptFileUri,
  saveDraftReceiptImage,
  sweepStaleDrafts,
} from '@/features/receipts/files';
import {
  attachOrReplaceReceipt,
  getReceiptByTransactionId,
} from '@/features/receipts/repository';
import { createSyncEngine } from '@/features/sync/engine';
import type { SyncRemoteGateway } from '@/features/sync/firestore-gateway';
import { createTransaction } from '@/features/transactions/repository';
import { generateUuid } from '@/lib/uuid';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

function seedFixture(db: ReturnType<typeof createTestSqliteDb>['db']) {
  const householdId = generateUuid();
  const memberId = generateUuid();
  const expenseCategoryId = generateUuid();
  const now = 1_700_000_000_000;

  db.insert(schema.households)
    .values({
      id: householdId,
      name: 'Test Family',
      baseCurrency: 'USD',
      budgetResetDay: 1,
      inviteCode: 'ABC234',
      inviteCodeUpdatedAtMs: now,
      createdAtMs: now,
      updatedAtMs: now,
      deletedAtMs: null,
    })
    .run();

  db.insert(schema.members)
    .values({
      id: memberId,
      householdId,
      userId: 'uid-1',
      displayName: 'Alex',
      avatarColor: '#3B28CC',
      role: 'admin',
      alert80PctEnabled: true,
      billDueAlertsEnabled: true,
      createdAtMs: now,
      updatedAtMs: now,
      deletedAtMs: null,
    })
    .run();

  db.insert(schema.categories)
    .values({
      id: expenseCategoryId,
      householdId,
      name: 'Groceries',
      kind: 'expense',
      icon: '🛒',
      colorToken: 'emerald',
      isDefault: true,
      sortOrder: 0,
      createdAtMs: now,
      updatedAtMs: now,
      deletedAtMs: null,
    })
    .run();

  return { householdId, memberId, expenseCategoryId };
}

describe('Receipt file lifecycle, atomic repository, and sync conflict handling', () => {
  // covers: AC-2
  it('normalizes local URIs, saves compressed drafts, commits relative URIs, and sweeps stale 24h drafts', async () => {
    expect(normalizeLocalImageUri('/var/mobile/photo.jpg')).toBe(
      'file:///var/mobile/photo.jpg',
    );
    expect(normalizeLocalImageUri('file:///var/mobile/photo.jpg')).toBe(
      'file:///var/mobile/photo.jpg',
    );

    const draftRes = await saveDraftReceiptImage('/tmp/raw.jpg');
    expect(draftRes.ok).toBe(true);
    if (!draftRes.ok) return;
    expect(draftRes.value).toMatch(/^receipts\/draft_.*\.jpg$/);

    const committedRes = await commitDraftReceiptImage(draftRes.value, 'rcpt-1');
    expect(committedRes.ok).toBe(true);
    if (!committedRes.ok) return;
    expect(committedRes.value).toBe('receipts/rcpt-1.jpg');
    expect(resolveReceiptFileUri(committedRes.value)).toBe(
      'file:///mock-document/receipts/rcpt-1.jpg',
    );

    (FileSystem.getInfoAsync as jest.Mock).mockImplementation(async (uri: string) => {
      if (uri.endsWith('draft_old.jpg')) {
        return { exists: true, modificationTime: 100 };
      }
      return { exists: true, modificationTime: 9_999_999 };
    });
    (FileSystem.readDirectoryAsync as jest.Mock).mockResolvedValueOnce([
      'draft_old.jpg',
      'rcpt-1.jpg',
    ]);

    const swept = await sweepStaleDrafts(100_000_000_000);
    expect(swept).toBe(1);
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(
      'file:///mock-document/receipts/draft_old.jpg',
      { idempotent: true },
    );
  });

  // covers: AC-2, AC-7
  it('attaches and replaces receipts atomically without leaking localImageUri or ocrRawText to sync_outbox', () => {
    const testDb = createTestSqliteDb();
    const { householdId, memberId, expenseCategoryId } = seedFixture(testDb.db);

    const txRes = createTransaction(
      {
        householdId,
        actorMemberId: memberId,
        memberId,
        type: 'expense',
        categoryId: expenseCategoryId,
        amountCents: 1500,
        title: 'Coffee Shop',
        occurredAtMs: 1_700_000_000_000,
      },
      testDb.db,
    );
    expect(txRes.ok).toBe(true);
    if (!txRes.ok) return;

    const firstReceiptId = generateUuid();
    const secondReceiptId = generateUuid();

    const first = attachOrReplaceReceipt(
      {
        householdId,
        transactionId: txRes.value.id,
        receiptId: firstReceiptId,
        merchant: 'Coffee Shop',
        currencyCode: 'USD',
        totalCents: 1500,
        taxCents: 120,
        lineItems: [
          { description: 'Latte', quantity: 1, unitPriceCents: 1380, totalCents: 1380 },
        ],
        localImageUri: `receipts/${firstReceiptId}.jpg`,
      },
      testDb.db,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.receipt.ocrRawText).toBeNull();
    expect(first.value.receipt.storagePath).toBeNull();
    expect(first.value.replacedRelativeUri).toBeNull();

    const replaced = attachOrReplaceReceipt(
      {
        householdId,
        transactionId: txRes.value.id,
        receiptId: secondReceiptId,
        merchant: 'Coffee Shop Updated',
        currencyCode: 'USD',
        totalCents: 1600,
        taxCents: null,
        lineItems: [],
        localImageUri: `receipts/${secondReceiptId}.jpg`,
      },
      testDb.db,
    );
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    expect(replaced.value.replacedRelativeUri).toBe(`receipts/${firstReceiptId}.jpg`);

    const activeRes = getReceiptByTransactionId(
      { householdId, transactionId: txRes.value.id },
      testDb.db,
    );
    expect(activeRes.ok).toBe(true);
    if (activeRes.ok) {
      expect(activeRes.value?.id).toBe(secondReceiptId);
    }

    const outboxRows = testDb.db
      .select()
      .from(schema.syncOutbox)
      .where(eq(schema.syncOutbox.entityType, 'receipt'))
      .all();
    expect(outboxRows.length).toBeGreaterThanOrEqual(2);
    for (const row of outboxRows) {
      const payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
      expect(payload).not.toHaveProperty('localImageUri');
      expect(payload).not.toHaveProperty('ocrRawText');
    }

    testDb.close();
  });

  // covers: AC-2, AC-7
  it('resolves competing active receipts on sync pull deterministically without UNIQUE crashes', async () => {
    const testDb = createTestSqliteDb();
    const { householdId, memberId, expenseCategoryId } = seedFixture(testDb.db);

    const txRes = createTransaction(
      {
        householdId,
        actorMemberId: memberId,
        memberId,
        type: 'expense',
        categoryId: expenseCategoryId,
        amountCents: 2200,
        title: 'Market',
        occurredAtMs: 1_700_000_000_000,
      },
      testDb.db,
    );
    if (!txRes.ok) return;

    const localReceiptId = generateUuid();
    const remoteWinnerId = generateUuid();

    const localAttach = attachOrReplaceReceipt(
      {
        householdId,
        transactionId: txRes.value.id,
        receiptId: localReceiptId,
        merchant: 'Local Market',
        currencyCode: 'USD',
        totalCents: 2200,
        lineItems: [],
        localImageUri: `receipts/${localReceiptId}.jpg`,
      },
      testDb.db,
    );
    if (!localAttach.ok) return;

    const newerUpdatedAtMs = localAttach.value.receipt.updatedAtMs + 5000;
    const gateway: SyncRemoteGateway = {
      getUserLookup: jest.fn(async () => ({
        householdId,
        memberId,
        updatedAtMs: 1_700_000_000_000,
      })),
      getHouseholdDoc: jest.fn(async () => ({
        id: householdId,
        name: 'Test Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'ABC234',
        inviteCodeUpdatedAtMs: 1_700_000_000_000,
        createdAtMs: 1_700_000_000_000,
        updatedAtMs: 1_700_000_000_000,
        deletedAtMs: null,
      })),
      queryCollection: jest.fn(async (_hid, collectionName) => {
        if (collectionName === 'receipts') {
          return [
            {
              id: remoteWinnerId,
              data: {
                id: remoteWinnerId,
                householdId,
                transactionId: txRes.value.id,
                merchant: 'Remote Winner',
                purchasedAtMs: null,
                currencyCode: 'USD',
                totalCents: 2200,
                taxCents: null,
                lineItemsJson: '[]',
                storagePath: null,
                createdAtMs: newerUpdatedAtMs,
                updatedAtMs: newerUpdatedAtMs,
                deletedAtMs: null,
                serverUpdatedAt: { toMillis: () => newerUpdatedAtMs },
              },
            },
          ];
        }
        return [];
      }),
      commitBatch: jest.fn(async () => {}),
      subscribeUserLookup: jest.fn(() => () => {}),
      subscribeHouseholdDoc: jest.fn(() => () => {}),
      subscribeCollection: jest.fn(() => () => {}),
    };

    const engine = createSyncEngine({
      db: testDb.db,
      getGateway: async () => gateway,
    });

    const pullRes = await engine.pullChanges(householdId, 'receipts');
    expect(pullRes.ok).toBe(true);

    const active = getReceiptByTransactionId(
      { householdId, transactionId: txRes.value.id },
      testDb.db,
    );
    expect(active.ok).toBe(true);
    if (active.ok) {
      expect(active.value?.id).toBe(remoteWinnerId);
    }
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(
      `file:///mock-document/receipts/${localReceiptId}.jpg`,
      { idempotent: true },
    );

    testDb.close();
  });
});
