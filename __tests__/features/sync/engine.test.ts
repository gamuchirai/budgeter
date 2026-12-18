/// <reference types="jest" />
jest.mock('expo-sqlite', () => ({
  openDatabaseSync: jest.fn(() => ({ execSync: jest.fn() })),
}));
jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({
  migrate: jest.fn(async () => undefined),
}));
jest.mock('@react-native-firebase/app', () => ({
  getApp: jest.fn(() => ({})),
}));
jest.mock('@react-native-firebase/firestore', () => ({
  getFirestore: jest.fn(() => ({})),
  connectFirestoreEmulator: jest.fn(),
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  onSnapshot: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  serverTimestamp: jest.fn(),
  Timestamp: { fromMillis: jest.fn((ms: number) => ({ toMillis: () => ms })) },
  where: jest.fn(),
  writeBatch: jest.fn(),
}));

import { eq } from 'drizzle-orm';
import * as schema from '../../../src/db/schema';
import { upsertBudget } from '../../../src/features/budgets/repository';
import { createCategory } from '../../../src/features/categories/repository';
import { updateHouseholdSettings } from '../../../src/features/households/repository';
import { createLoan } from '../../../src/features/loans/repository';
import { createReceipt } from '../../../src/features/receipts/repository';
import {
  computeNextRetryAtMs,
  createSyncEngine,
} from '../../../src/features/sync/engine';
import type {
  RemoteBatchOperation,
  RemoteDocumentRecord,
  SyncCollectionName,
  SyncRemoteGateway,
  UserLookupRecord,
} from '../../../src/features/sync/firestore-gateway';
import { useSyncStore } from '../../../src/features/sync/store';
import {
  createTransaction,
  softDeleteTransaction,
  updateTransaction,
} from '../../../src/features/transactions/repository';
import { generateUuid } from '../../../src/lib/uuid';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

function createMockGateway(overrides: Partial<SyncRemoteGateway> = {}): SyncRemoteGateway {
  return {
    getUserLookup: jest.fn(async () => null),
    getHouseholdDoc: jest.fn(async () => null),
    queryCollection: jest.fn(async () => []),
    commitBatch: jest.fn(async () => undefined),
    subscribeUserLookup: jest.fn(() => jest.fn()),
    subscribeHouseholdDoc: jest.fn(() => jest.fn()),
    subscribeCollection: jest.fn(() => jest.fn()),
    ...overrides,
  };
}

describe('syncEngine and useSyncStore', () => {
  let testDb: ReturnType<typeof createTestSqliteDb>;
  let householdId: string;
  let adminId: string;
  const uid = 'uid-admin';
  const baseNow = 1_700_000_000_000;

  beforeEach(() => {
    useSyncStore.getState().reset();
    testDb = createTestSqliteDb();
    householdId = generateUuid();
    adminId = generateUuid();

    testDb.db
      .insert(schema.households)
      .values({
        id: householdId,
        name: 'Home',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'XYZ789',
        inviteCodeUpdatedAtMs: baseNow,
        createdAtMs: baseNow,
        updatedAtMs: baseNow,
        deletedAtMs: null,
      })
      .run();

    testDb.db
      .insert(schema.members)
      .values({
        id: adminId,
        householdId,
        userId: uid,
        displayName: 'Alex',
        avatarColor: '#34A853',
        role: 'admin',
        alert80PctEnabled: true,
        billDueAlertsEnabled: true,
        createdAtMs: baseNow,
        updatedAtMs: baseNow,
        deletedAtMs: null,
      })
      .run();
  });

  afterEach(() => {
    testDb.close();
  });

  it('recovers stale in_flight rows, coalesces edits, and flushes parent-before-child in 500-op chunks', async () => {
    const cat = createCategory(
      {
        householdId,
        name: 'Groceries',
        kind: 'expense',
        icon: '🛒',
        colorToken: '#34A853',
        sortOrder: 0,
      },
      testDb.db,
    );
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;

    const tx = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: cat.value.id,
        amountCents: 1500,
        title: 'Initial',
        occurredAtMs: baseNow,
      },
      testDb.db,
    );
    expect(tx.ok).toBe(true);
    if (!tx.ok) return;

    // Simulate a second rapid edit to the same transaction (should coalesce).
    const txEdit = updateTransaction(
      {
        householdId,
        transactionId: tx.value.id,
        title: 'Updated',
        amountCents: 1800,
      },
      testDb.db,
    );
    expect(txEdit.ok).toBe(true);

    // Simulate a crash leaving an outbox row stuck in_flight.
    const catOutbox = testDb.db
      .select()
      .from(schema.syncOutbox)
      .where(eq(schema.syncOutbox.entityId, cat.value.id))
      .get();
    expect(catOutbox).toBeDefined();
    testDb.db
      .update(schema.syncOutbox)
      .set({ status: 'in_flight' })
      .where(eq(schema.syncOutbox.id, catOutbox!.id))
      .run();

    updateHouseholdSettings({ householdId, actorMemberId: adminId, name: 'Family Home' }, testDb.db);

    const committedBatches: RemoteBatchOperation[][] = [];
    const gateway = createMockGateway({
      commitBatch: jest.fn(async (ops) => {
        committedBatches.push([...ops]);
      }),
    });

    const engine = createSyncEngine({
      db: testDb.db,
      getGateway: async () => gateway,
      now: () => baseNow + 5000,
    });

    const result = await engine.flushOutbox(householdId);
    expect(result.ok).toBe(true);
    expect(committedBatches).toHaveLength(1);
    const ops = committedBatches[0];
    expect(ops.map((o) => o.entityType)).toEqual(['household', 'category', 'transaction']);
    expect(ops[0].mode).toBe('update');
    expect(ops[0].data).not.toHaveProperty('inviteCode');
    expect(ops[0].data).toHaveProperty('name', 'Family Home');
    expect(ops[0].data).not.toHaveProperty('baseCurrency');
    expect(ops[0].data).not.toHaveProperty('budgetResetDay');
    expect(ops[2].data.title).toBe('Updated');
    expect(testDb.db.select().from(schema.syncOutbox).all()).toHaveLength(0);
    expect(useSyncStore.getState().syncStatus).toBe('idle');
    expect(useSyncStore.getState().pendingCount).toBe(0);
  });

  it('chunks large flushes at 500 operations per WriteBatch', async () => {
    for (let i = 0; i < 505; i += 1) {
      createCategory(
        {
          householdId,
          name: `Cat-${i}`,
          kind: 'expense',
          icon: '🛒',
          colorToken: '#34A853',
          sortOrder: i,
        },
        testDb.db,
      );
    }

    const batchSizes: number[] = [];
    const gateway = createMockGateway({
      commitBatch: jest.fn(async (ops) => {
        batchSizes.push(ops.length);
      }),
    });

    const engine = createSyncEngine({
      db: testDb.db,
      getGateway: async () => gateway,
      now: () => baseNow + 1000,
    });

    const result = await engine.flushOutbox(householdId);
    expect(result.ok).toBe(true);
    expect(batchSizes).toEqual([500, 5]);
    expect(testDb.db.select().from(schema.syncOutbox).all()).toHaveLength(0);
  });

  it('isolates poison-pill rows via per-row fallback and withholds queued children of failed parents', async () => {
    const cat = createCategory(
      {
        householdId,
        name: 'Food',
        kind: 'expense',
        icon: '🍔',
        colorToken: '#34A853',
        sortOrder: 0,
      },
      testDb.db,
    );
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;

    const badTx = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: cat.value.id,
        amountCents: 1000,
        title: 'Bad Tx',
        occurredAtMs: baseNow,
      },
      testDb.db,
    );
    const goodTx = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: cat.value.id,
        amountCents: 2000,
        title: 'Good Tx',
        occurredAtMs: baseNow,
      },
      testDb.db,
    );
    expect(badTx.ok && goodTx.ok).toBe(true);
    if (!badTx.ok || !goodTx.ok) return;

    const childReceipt = createReceipt(
      {
        householdId,
        transactionId: badTx.value.id,
        merchant: 'Bad Store',
        currencyCode: 'USD',
        totalCents: 1000,
        lineItems: [],
      },
      testDb.db,
    );
    expect(childReceipt.ok).toBe(true);
    if (!childReceipt.ok) return;

    const gateway = createMockGateway({
      commitBatch: jest.fn(async (ops) => {
        if (ops.some((op) => op.entityId === badTx.value.id)) {
          throw Object.assign(new Error('Permission denied'), { code: 'firestore/permission-denied' });
        }
      }),
    });

    const engine = createSyncEngine({
      db: testDb.db,
      getGateway: async () => gateway,
      now: () => baseNow + 1000,
    });

    const result = await engine.flushOutbox(householdId);
    expect(result.ok).toBe(true);

    const remainingOutbox = testDb.db.select().from(schema.syncOutbox).all();
    const badRow = remainingOutbox.find((r) => r.entityId === badTx.value.id);
    const childRow = remainingOutbox.find((r) => r.entityId === childReceipt.value.id);
    const goodRow = remainingOutbox.find((r) => r.entityId === goodTx.value.id);

    expect(goodRow).toBeUndefined();
    expect(badRow?.status).toBe('failed');
    expect(childRow?.status).toBe('pending'); // withheld, NOT failed
    expect(useSyncStore.getState().failedCount).toBe(1);
    expect(useSyncStore.getState().pendingCount).toBe(1);
    expect(useSyncStore.getState().syncStatus).toBe('error');
  });

  it('pauses on unauthenticated and schedules capped exponential backoff on offline/transient errors', async () => {
    expect(computeNextRetryAtMs(0, 1000)).toBe(3000);
    expect(computeNextRetryAtMs(1, 1000)).toBe(5000);
    expect(computeNextRetryAtMs(10, 1000)).toBe(301_000);

    const cat = createCategory(
      { householdId, name: 'Travel', kind: 'expense', icon: '✈️', colorToken: '#3B82F6', sortOrder: 0 },
      testDb.db,
    );
    expect(cat.ok).toBe(true);

    const offlineGateway = createMockGateway({
      commitBatch: jest.fn(async () => {
        throw Object.assign(new Error('Network unavailable'), { code: 'firestore/unavailable' });
      }),
    });

    const engineOffline = createSyncEngine({
      db: testDb.db,
      getGateway: async () => offlineGateway,
      now: () => baseNow,
    });

    const offlineRes = await engineOffline.flushOutbox(householdId);
    expect(offlineRes.ok).toBe(false);
    expect(useSyncStore.getState().syncStatus).toBe('offline');
    const pendingRow = testDb.db.select().from(schema.syncOutbox).get();
    expect(pendingRow?.status).toBe('pending');
    expect(pendingRow?.attempts).toBe(1);
    expect(pendingRow?.nextRetryAtMs).toBe(baseNow + 2000);

    // Advance clock past retry window and hit unauthenticated.
    const authGateway = createMockGateway({
      commitBatch: jest.fn(async () => {
        throw Object.assign(new Error('Unauthenticated'), { code: 'firestore/unauthenticated' });
      }),
    });
    const engineAuth = createSyncEngine({
      db: testDb.db,
      getGateway: async () => authGateway,
      now: () => baseNow + 5000,
    });
    const authRes = await engineAuth.flushOutbox(householdId);
    expect(authRes.ok).toBe(false);
    expect(useSyncStore.getState().syncStatus).toBe('paused_auth');
    const afterAuthRow = testDb.db.select().from(schema.syncOutbox).get();
    expect(afterAuthRow?.status).toBe('pending');
  });

  it('bootstraps, resolves LWW conflicts discarding obsolete outbox items, and preserves receipt local fields', async () => {
    const catId = generateUuid();
    const txId = generateUuid();
    const receiptId = generateUuid();

    // Seed local receipt with localImageUri & ocrRawText + pending local budget edit.
    testDb.db
      .insert(schema.categories)
      .values({
        id: catId,
        householdId,
        name: 'Groceries',
        kind: 'expense',
        icon: '🛒',
        colorToken: '#34A853',
        isDefault: true,
        sortOrder: 0,
        createdAtMs: baseNow,
        updatedAtMs: baseNow,
        deletedAtMs: null,
      })
      .run();

    const localBudget = upsertBudget(
      { householdId, categoryId: catId, monthKey: '2026-11', limitCents: 30_000 },
      testDb.db,
    );
    expect(localBudget.ok).toBe(true);
    if (!localBudget.ok) return;

    testDb.db
      .insert(schema.transactions)
      .values({
        id: txId,
        householdId,
        memberId: adminId,
        createdByMemberId: adminId,
        categoryId: catId,
        loanId: null,
        type: 'expense',
        amountCents: 4000,
        title: 'Market',
        note: null,
        occurredAtMs: baseNow,
        hasReceipt: true,
        createdAtMs: baseNow,
        updatedAtMs: baseNow,
        deletedAtMs: null,
      })
      .run();

    testDb.db
      .insert(schema.receipts)
      .values({
        id: receiptId,
        householdId,
        transactionId: txId,
        merchant: 'Old Market',
        purchasedAtMs: baseNow,
        currencyCode: 'USD',
        totalCents: 4000,
        taxCents: null,
        lineItemsJson: '[]',
        storagePath: null,
        localImageUri: 'file:///local/keep-me.jpg',
        ocrRawText: 'KEEP LOCAL OCR',
        createdAtMs: baseNow,
        updatedAtMs: baseNow,
        deletedAtMs: null,
      })
      .run();

    const remoteCollections: Record<SyncCollectionName, RemoteDocumentRecord[]> = {
      members: [],
      categories: [],
      budgets: [
        {
          id: localBudget.value.id,
          data: {
            id: localBudget.value.id,
            householdId,
            categoryId: catId,
            monthKey: '2026-11',
            limitCents: 45_000,
            createdAtMs: localBudget.value.createdAtMs,
            updatedAtMs: localBudget.value.updatedAtMs + 10_000,
            deletedAtMs: null,
            serverUpdatedAt: baseNow + 20_000,
          },
        },
      ],
      loans: [],
      transactions: [],
      receipts: [
        {
          id: receiptId,
          data: {
            id: receiptId,
            householdId,
            transactionId: txId,
            merchant: 'Updated Market Name',
            purchasedAtMs: baseNow,
            currencyCode: 'USD',
            totalCents: 4000,
            taxCents: 300,
            lineItemsJson: '[]',
            storagePath: 'households/h1/receipts/r1.jpg',
            createdAtMs: baseNow,
            updatedAtMs: baseNow + 10_000,
            deletedAtMs: null,
            serverUpdatedAt: baseNow + 20_000,
          },
        },
      ],
      envelope_transfers: [],
      envelope_split_rules: [],
    };

    const gateway = createMockGateway({
      getUserLookup: jest.fn(async () => ({ householdId, memberId: adminId })),
      queryCollection: jest.fn(async (_hid, col) => remoteCollections[col]),
    });

    const engine = createSyncEngine({
      db: testDb.db,
      getGateway: async () => gateway,
      now: () => baseNow + 25_000,
    });

    const bootRes = await engine.bootstrap(householdId, uid);
    expect(bootRes.ok).toBe(true);

    const mergedBudget = testDb.db
      .select()
      .from(schema.budgets)
      .where(eq(schema.budgets.id, localBudget.value.id))
      .get();
    expect(mergedBudget?.limitCents).toBe(45_000);

    // Obsolete pending outbox row for the budget was discarded when remote won LWW.
    const budgetOutbox = testDb.db
      .select()
      .from(schema.syncOutbox)
      .where(eq(schema.syncOutbox.entityId, localBudget.value.id))
      .all();
    expect(budgetOutbox).toHaveLength(0);

    // Local-only receipt fields survived remote merge.
    const mergedReceipt = testDb.db
      .select()
      .from(schema.receipts)
      .where(eq(schema.receipts.id, receiptId))
      .get();
    expect(mergedReceipt?.merchant).toBe('Updated Market Name');
    expect(mergedReceipt?.localImageUri).toBe('file:///local/keep-me.jpg');
    expect(mergedReceipt?.ocrRawText).toBe('KEEP LOCAL OCR');

    const bootstrapRow = testDb.db
      .select()
      .from(schema.syncState)
      .where(eq(schema.syncState.key, 'bootstrap'))
      .get();
    expect(bootstrapRow?.bootstrapComplete).toBe(true);
  });

  it('detaches listeners, drains active sync lock, and wipes all 9 tables on users/{uid} removal', async () => {
    let userListenerCallback: ((user: UserLookupRecord | null) => void) | null = null;
    const unsubMock = jest.fn();

    const gateway = createMockGateway({
      subscribeUserLookup: jest.fn((_uid, onChange) => {
        userListenerCallback = onChange;
        return unsubMock;
      }),
      subscribeHouseholdDoc: jest.fn(() => unsubMock),
      subscribeCollection: jest.fn(() => unsubMock),
    });

    const engine = createSyncEngine({
      db: testDb.db,
      getGateway: async () => gateway,
      now: () => baseNow,
    });

    await engine.startListeners(householdId, uid);
    expect(userListenerCallback).not.toBeNull();

    // Trigger user eviction via listener, then run explicit fenced wipe to await completion.
    userListenerCallback!(null);
    const wipeRes = await engine.wipeLocalData();
    expect(wipeRes.ok).toBe(true);
    expect(unsubMock).toHaveBeenCalled();
    expect(testDb.db.select().from(schema.households).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.members).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.syncState).all()).toHaveLength(0);
    expect(useSyncStore.getState().syncStatus).toBe('idle');
    expect(useSyncStore.getState().pendingCount).toBe(0);
  });

  // covers: AC-5
  it('pulls incrementally from per-collection cursors and keeps newer local edits under LWW', async () => {
    const cat = createCategory(
      { householdId, name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853', sortOrder: 0 },
      testDb.db,
    );
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;

    // Newer local budget edit must win LWW against stale remote budget.
    const localBudget = upsertBudget(
      { householdId, categoryId: cat.value.id, monthKey: '2026-11', limitCents: 60_000 },
      testDb.db,
    );
    expect(localBudget.ok).toBe(true);
    if (!localBudget.ok) return;

    testDb.db
      .insert(schema.syncState)
      .values({
        key: 'cursor:budgets',
        cursorMs: baseNow + 1000,
        lastSyncedAtMs: baseNow + 1000,
        bootstrapComplete: true,
        schemaVersion: 1,
      })
      .run();

    const queriedCursors: Array<{ col: SyncCollectionName; since: number | null }> = [];
    const gateway = createMockGateway({
      getUserLookup: jest.fn(async () => ({ householdId, memberId: adminId })),
      queryCollection: jest.fn(async (_hid, col, since) => {
        queriedCursors.push({ col, since });
        if (col === 'budgets') {
          return [
            {
              id: localBudget.value.id,
              data: {
                id: localBudget.value.id,
                householdId,
                categoryId: cat.value.id,
                monthKey: '2026-11',
                limitCents: 25_000,
                createdAtMs: localBudget.value.createdAtMs,
                updatedAtMs: localBudget.value.updatedAtMs - 1000,
                deletedAtMs: null,
                serverUpdatedAt: baseNow + 9000,
              },
            },
          ];
        }
        return [];
      }),
    });

    const engine = createSyncEngine({
      db: testDb.db,
      getGateway: async () => gateway,
      now: () => baseNow + 12_000,
    });

    const res = await engine.pullChanges(householdId, uid);
    expect(res.ok).toBe(true);
    expect(queriedCursors.find((q) => q.col === 'budgets')?.since).toBe(baseNow + 1000);

    const keptBudget = testDb.db
      .select()
      .from(schema.budgets)
      .where(eq(schema.budgets.id, localBudget.value.id))
      .get();
    expect(keptBudget?.limitCents).toBe(60_000);

    // Pending local outbox row remains queued because local won LWW.
    const pendingBudgetOutbox = testDb.db
      .select()
      .from(schema.syncOutbox)
      .where(eq(schema.syncOutbox.entityId, localBudget.value.id))
      .all();
    expect(pendingBudgetOutbox).toHaveLength(1);
    expect(useSyncStore.getState().lastSyncedAtMs).toBe(baseNow + 12_000);
  });

  // covers: AC-3, AC-4, AC-6
  it('isolates invalid outbox payloads, withholds children, and flushes soft deletes as tombstone updates', async () => {
    const cat = createCategory(
      { householdId, name: 'Dining', kind: 'expense', icon: '🍽️', colorToken: '#F26D5B', sortOrder: 0 },
      testDb.db,
    );
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;

    const tx = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: cat.value.id,
        amountCents: 1800,
        title: 'Cafe',
        occurredAtMs: baseNow,
      },
      testDb.db,
    );
    expect(tx.ok).toBe(true);
    if (!tx.ok) return;

    softDeleteTransaction({ householdId, transactionId: tx.value.id }, testDb.db);

    const badLoanId = generateUuid();
    testDb.db
      .insert(schema.syncOutbox)
      .values({
        id: generateUuid(),
        entityType: 'loan',
        entityId: badLoanId,
        householdId,
        op: 'upsert',
        payloadJson: '{invalid-json',
        clientUpdatedAtMs: baseNow,
        attempts: 0,
        status: 'pending',
        lastError: null,
        nextRetryAtMs: null,
        createdAtMs: baseNow,
      })
      .run();

    const committedBatches: RemoteBatchOperation[][] = [];
    const gateway = createMockGateway({
      commitBatch: jest.fn(async (ops) => {
        committedBatches.push([...ops]);
      }),
    });

    const engine = createSyncEngine({
      db: testDb.db,
      getGateway: async () => gateway,
      now: () => baseNow + 2000,
    });

    const res = await engine.flushOutbox(householdId);
    expect(res.ok).toBe(true);
    expect(committedBatches).toHaveLength(1);
    const txOp = committedBatches[0].find((op) => op.entityId === tx.value.id);
    expect(txOp?.data.deletedAtMs).not.toBeNull();

    const failedLoanRow = testDb.db
      .select()
      .from(schema.syncOutbox)
      .where(eq(schema.syncOutbox.entityId, badLoanId))
      .get();
    expect(failedLoanRow?.status).toBe('failed');
    expect(useSyncStore.getState().failedCount).toBe(1);
    expect(useSyncStore.getState().syncStatus).toBe('error');
  });

  // covers: AC-8
  it('drains an active sync lock before truncating all 9 tables during wipeLocalData', async () => {
    const cat = createCategory(
      { householdId, name: 'Health', kind: 'expense', icon: '🩺', colorToken: '#10B981', sortOrder: 0 },
      testDb.db,
    );
    const loan = createLoan(
      { householdId, name: 'Student', originalPrincipalCents: 50_000, dueDayOfMonth: 5 },
      testDb.db,
    );
    expect(cat.ok && loan.ok).toBe(true);
    if (!cat.ok || !loan.ok) return;

    upsertBudget({ householdId, categoryId: cat.value.id, monthKey: '2026-11', limitCents: 10_000 }, testDb.db);
    const tx = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: cat.value.id,
        amountCents: 900,
        title: 'Pharmacy',
        occurredAtMs: baseNow,
      },
      testDb.db,
    );
    expect(tx.ok).toBe(true);
    if (tx.ok) {
      createReceipt(
        {
          householdId,
          transactionId: tx.value.id,
          merchant: 'CVS',
          currencyCode: 'USD',
          totalCents: 900,
          lineItems: [],
        },
        testDb.db,
      );
    }
    testDb.db
      .insert(schema.syncState)
      .values({ key: 'bootstrap', cursorMs: 1, lastSyncedAtMs: 1, bootstrapComplete: true, schemaVersion: 1 })
      .run();

    const events: string[] = [];
    let releasePull!: () => void;
    const pullGate = new Promise<void>((resolve) => {
      releasePull = resolve;
    });
    const unsub = jest.fn(() => {
      events.push('detached');
    });

    const gateway = createMockGateway({
      getUserLookup: jest.fn(async () => {
        events.push('pull_started');
        await pullGate;
        events.push('pull_finished');
        return { householdId, memberId: adminId };
      }),
      subscribeUserLookup: jest.fn(() => unsub),
      subscribeHouseholdDoc: jest.fn(() => unsub),
      subscribeCollection: jest.fn(() => unsub),
    });

    const engine = createSyncEngine({ db: testDb.db, getGateway: async () => gateway });
    await engine.startListeners(householdId, uid);
    const activePull = engine.pullChanges(householdId, uid);
    await new Promise((resolve) => setTimeout(resolve, 15));

    const wipePromise = engine.wipeLocalData().then((res) => {
      events.push('wiped');
      return res;
    });
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(events).toEqual(['pull_started', ...Array(10).fill('detached')]);

    releasePull();
    await activePull;
    const wipeRes = await wipePromise;
    expect(wipeRes.ok).toBe(true);
    expect(events).toEqual([
      'pull_started',
      ...Array(10).fill('detached'),
      'pull_finished',
      'wiped',
    ]);

    expect(testDb.db.select().from(schema.households).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.members).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.categories).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.budgets).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.loans).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.transactions).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.receipts).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.syncOutbox).all()).toHaveLength(0);
    expect(testDb.db.select().from(schema.syncState).all()).toHaveLength(0);
    expect(useSyncStore.getState()).toMatchObject({
      syncStatus: 'idle',
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAtMs: null,
    });
  });
});
