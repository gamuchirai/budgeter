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
import { dismissBudgetAlertBanner } from '../../../src/features/budgets/alerts';
import {
  getBudgetsScreenSnapshot,
  getCategoryPeriodTransactions,
} from '../../../src/features/budgets/queries';
import {
  copyBudgetsFromPreviousMonth,
  softDeleteBudget,
  upsertBudget,
} from '../../../src/features/budgets/repository';
import { createCategory } from '../../../src/features/categories/repository';
import { getHomeDashboardSnapshot } from '../../../src/features/home/queries';
import { createLoan } from '../../../src/features/loans/repository';
import { createSyncEngine } from '../../../src/features/sync/engine';
import type { SyncRemoteGateway } from '../../../src/features/sync/firestore-gateway';
import { createTransaction } from '../../../src/features/transactions/repository';
import {
  getBudgetPeriodWindow,
  getCycleDaysRemaining,
  getPreviousMonthKey,
} from '../../../src/lib/period';
import { generateUuid } from '../../../src/lib/uuid';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

describe('Monthly budgets & alerts', () => {
  let testDb: ReturnType<typeof createTestSqliteDb>;
  let householdId: string;
  let adminMemberId: string;
  const adminUserId = 'user-admin-1';

  beforeEach(() => {
    testDb = createTestSqliteDb();
    householdId = generateUuid();
    adminMemberId = generateUuid();
    const now = 1_700_000_000_000;

    testDb.db
      .insert(schema.households)
      .values({
        id: householdId,
        name: 'Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'ABC123',
        inviteCodeUpdatedAtMs: now,
        createdAtMs: now,
        updatedAtMs: now,
        deletedAtMs: null,
      })
      .run();

    testDb.db
      .insert(schema.members)
      .values({
        id: adminMemberId,
        householdId,
        userId: adminUserId,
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
  });

  afterEach(() => {
    testDb.close();
  });

  it('computes previous month key, cycle days remaining, and month-end period clamping', () => {
    expect(getPreviousMonthKey('2026-01')).toBe('2025-12');
    expect(getPreviousMonthKey('2026-12')).toBe('2026-11');

    const jan31Window = getBudgetPeriodWindow({ year: 2026, month: 2, day: 10 }, 31);
    expect(jan31Window.monthKey).toBe('2026-01');
    expect(jan31Window.startDate).toEqual({ year: 2026, month: 1, day: 31 });
    expect(jan31Window.endDateInclusive).toEqual({ year: 2026, month: 2, day: 27 });

    const daysLeft = getCycleDaysRemaining({ year: 2026, month: 2, day: 27 }, jan31Window.endMs);
    expect(daysLeft).toBe(1);
  });

  it('sorts budgeted categories, computes integer percentages, and isolates Home vs Budgets spending', () => {
    const groceries = createCategory(
      { householdId, name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853' },
      testDb.db,
    );
    const dining = createCategory(
      { householdId, name: 'Dining', kind: 'expense', icon: '🍽️', colorToken: '#F26D5B' },
      testDb.db,
    );
    const utilities = createCategory(
      { householdId, name: 'Utilities', kind: 'expense', icon: '💡', colorToken: '#F5A623' },
      testDb.db,
    );
    const transport = createCategory(
      { householdId, name: 'Transport', kind: 'expense', icon: '🚗', colorToken: '#3B82F6' },
      testDb.db,
    );
    const kids = createCategory(
      { householdId, name: 'Kids', kind: 'expense', icon: '🧸', colorToken: '#EC4899' },
      testDb.db,
    );
    const salary = createCategory(
      { householdId, name: 'Salary', kind: 'income', icon: '💼', colorToken: '#10B981' },
      testDb.db,
    );

    if (
      !groceries.ok ||
      !dining.ok ||
      !utilities.ok ||
      !transport.ok ||
      !kids.ok ||
      !salary.ok
    ) {
      throw new Error('Failed to create categories');
    }

    // Income categories cannot have budgets
    const invalidBudget = upsertBudget(
      { householdId, categoryId: salary.value.id, monthKey: '2026-12', limitCents: 10000 },
      testDb.db,
    );
    expect(invalidBudget).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });

    upsertBudget(
      { householdId, categoryId: groceries.value.id, monthKey: '2026-12', limitCents: 10000 },
      testDb.db,
    );
    upsertBudget(
      { householdId, categoryId: dining.value.id, monthKey: '2026-12', limitCents: 10000 },
      testDb.db,
    );
    upsertBudget(
      { householdId, categoryId: utilities.value.id, monthKey: '2026-12', limitCents: 10000 },
      testDb.db,
    );
    upsertBudget(
      { householdId, categoryId: transport.value.id, monthKey: '2026-12', limitCents: 10000 },
      testDb.db,
    );

    const dec5 = new Date(2026, 11, 5, 10, 0, 0).getTime();
    // 29% -> exact integer floor(2900 * 100 / 10000) === 29
    createTransaction(
      {
        householdId,
        actorMemberId: adminMemberId,
        type: 'expense',
        categoryId: transport.value.id,
        amountCents: 2900,
        title: 'Bus pass',
        occurredAtMs: dec5,
      },
      testDb.db,
    );
    // 95% warning
    createTransaction(
      {
        householdId,
        actorMemberId: adminMemberId,
        type: 'expense',
        categoryId: groceries.value.id,
        amountCents: 9500,
        title: 'Market',
        occurredAtMs: dec5,
      },
      testDb.db,
    );
    // 100% at_limit
    createTransaction(
      {
        householdId,
        actorMemberId: adminMemberId,
        type: 'expense',
        categoryId: utilities.value.id,
        amountCents: 10000,
        title: 'Electric',
        occurredAtMs: dec5,
      },
      testDb.db,
    );
    // 115% over
    createTransaction(
      {
        householdId,
        actorMemberId: adminMemberId,
        type: 'expense',
        categoryId: dining.value.id,
        amountCents: 11500,
        title: 'Dinner',
        occurredAtMs: dec5,
      },
      testDb.db,
    );
    // Unbudgeted Kids expense ($50.00)
    createTransaction(
      {
        householdId,
        actorMemberId: adminMemberId,
        type: 'expense',
        categoryId: kids.value.id,
        amountCents: 5000,
        title: 'Toys',
        occurredAtMs: dec5,
      },
      testDb.db,
    );
    // Loan payment ($60.00)
    const loan = createLoan(
      {
        householdId,
        name: 'Car Loan',
        originalPrincipalCents: 500000,
        dueDayOfMonth: 15,
      },
      testDb.db,
    );
    if (!loan.ok) throw new Error(loan.error.message);
    createTransaction(
      {
        householdId,
        actorMemberId: adminMemberId,
        type: 'loan_payment',
        loanId: loan.value.id,
        amountCents: 6000,
        title: 'Car payment',
        occurredAtMs: dec5,
      },
      testDb.db,
    );

    const currentDate = { year: 2026, month: 12, day: 6 };
    const snap = getBudgetsScreenSnapshot(
      { currentDate, selectedOffset: 0, householdId, currentUserId: adminUserId },
      testDb.db,
    );
    expect(snap.ok).toBe(true);
    if (!snap.ok || !snap.value) return;

    expect(snap.value.budgetItems.map((i) => i.category.name)).toEqual([
      'Dining',
      'Utilities',
      'Groceries',
      'Transport',
    ]);
    expect(snap.value.budgetItems.map((i) => i.status)).toEqual([
      'over',
      'at_limit',
      'warning',
      'healthy',
    ]);
    expect(snap.value.budgetItems[3].percentUsed).toBe(29);
    expect(snap.value.totalAllocatedCents).toBe(40000);
    // Budgeted spent = 11500 + 10000 + 9500 + 2900 = 33900 (excludes $50 unbudgeted & $60 loan)
    expect(snap.value.budgetedSpentCents).toBe(33900);
    expect(snap.value.unbudgetedItems).toHaveLength(1);
    expect(snap.value.unbudgetedItems[0].category.name).toBe('Kids');
    expect(snap.value.unbudgetedItems[0].spentCents).toBe(5000);

    // Home total outflow includes budgeted + unbudgeted + loan payment = 33900 + 5000 + 6000 = 44900
    const homeSnap = getHomeDashboardSnapshot({ currentDate }, testDb.db);
    expect(homeSnap.ok).toBe(true);
    if (homeSnap.ok && homeSnap.value) {
      expect(homeSnap.value.totalsByTimeframe.this_month.outflowCents).toBe(44900);
    }

    // Category period transactions with active member
    const txRes = getCategoryPeriodTransactions(
      {
        householdId,
        categoryId: dining.value.id,
        startMs: snap.value.selectedPeriod.startMs,
        endMs: snap.value.selectedPeriod.endMs,
      },
      testDb.db,
    );
    expect(txRes.ok && txRes.value).toHaveLength(1);
    if (txRes.ok) {
      expect(txRes.value[0].memberDisplayName).toBe('Alex');
    }
  });

  it('handles alert banner preference, monotonic dismissal, and escalation from warning to over', () => {
    const cat = createCategory(
      { householdId, name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853' },
      testDb.db,
    );
    if (!cat.ok) throw new Error(cat.error.message);

    upsertBudget(
      { householdId, categoryId: cat.value.id, monthKey: '2026-12', limitCents: 10000 },
      testDb.db,
    );
    const dec5 = new Date(2026, 11, 5, 10, 0, 0).getTime();
    createTransaction(
      {
        householdId,
        actorMemberId: adminMemberId,
        type: 'expense',
        categoryId: cat.value.id,
        amountCents: 8500,
        title: 'Market',
        occurredAtMs: dec5,
      },
      testDb.db,
    );

    const currentDate = { year: 2026, month: 12, day: 6 };
    const warnSnap = getBudgetsScreenSnapshot(
      { currentDate, selectedOffset: 0, householdId, currentUserId: adminUserId },
      testDb.db,
    );
    expect(warnSnap.ok && warnSnap.value?.alertBanner).toEqual({ tier: 'warning', affectedCount: 1 });

    // Hidden on historical period
    const pastSnap = getBudgetsScreenSnapshot(
      { currentDate, selectedOffset: -1, householdId, currentUserId: adminUserId },
      testDb.db,
    );
    expect(pastSnap.ok && pastSnap.value?.alertBanner).toBeNull();

    // Dismiss warning
    expect(
      dismissBudgetAlertBanner(
        { householdId, monthKey: '2026-12', tier: 'warning' },
        testDb.db,
      ).ok,
    ).toBe(true);

    const dismissedWarnSnap = getBudgetsScreenSnapshot(
      { currentDate, selectedOffset: 0, householdId, currentUserId: adminUserId },
      testDb.db,
    );
    expect(dismissedWarnSnap.ok && dismissedWarnSnap.value?.alertBanner).toBeNull();

    // Push to 100% -> over banner reappears!
    createTransaction(
      {
        householdId,
        actorMemberId: adminMemberId,
        type: 'expense',
        categoryId: cat.value.id,
        amountCents: 1500,
        title: 'Extra',
        occurredAtMs: dec5,
      },
      testDb.db,
    );
    const overSnap = getBudgetsScreenSnapshot(
      { currentDate, selectedOffset: 0, householdId, currentUserId: adminUserId },
      testDb.db,
    );
    expect(overSnap.ok && overSnap.value?.alertBanner).toEqual({ tier: 'over', affectedCount: 1 });

    // Dismiss over, then verify warning cannot overwrite over
    dismissBudgetAlertBanner({ householdId, monthKey: '2026-12', tier: 'over' }, testDb.db);
    dismissBudgetAlertBanner({ householdId, monthKey: '2026-12', tier: 'warning' }, testDb.db);
    const row = testDb.db
      .select()
      .from(schema.budgetAlertDismissals)
      .where(eq(schema.budgetAlertDismissals.id, `${householdId}_2026-12`))
      .get();
    expect(row?.dismissedTier).toBe('over');
  });

  it('copies missing budgets from previous month (restoring soft-deleted target rows) and enforces case-insensitive category uniqueness', () => {
    const catA = createCategory(
      { householdId, name: 'Pet Care', kind: 'expense', icon: '🐾', colorToken: '#3B82F6' },
      testDb.db,
    );
    const catB = createCategory(
      { householdId, name: 'Dining', kind: 'expense', icon: '🍽️', colorToken: '#F26D5B' },
      testDb.db,
    );
    expect(catA.ok && catB.ok).toBe(true);
    if (!catA.ok || !catB.ok) return;

    // Case-insensitive duplicate rejected
    const dup = createCategory(
      { householdId, name: 'pet care', kind: 'expense', icon: '🐾', colorToken: '#3B82F6' },
      testDb.db,
    );
    expect(dup).toMatchObject({ ok: false, error: { code: 'CONSTRAINT_ERROR' } });

    upsertBudget(
      { householdId, categoryId: catA.value.id, monthKey: '2026-11', limitCents: 20000 },
      testDb.db,
    );
    upsertBudget(
      { householdId, categoryId: catB.value.id, monthKey: '2026-11', limitCents: 30000 },
      testDb.db,
    );
    // Target month already has catB with custom limit, and catA was deleted in target month
    upsertBudget(
      { householdId, categoryId: catB.value.id, monthKey: '2026-12', limitCents: 45000 },
      testDb.db,
    );
    const targetA = upsertBudget(
      { householdId, categoryId: catA.value.id, monthKey: '2026-12', limitCents: 10000 },
      testDb.db,
    );
    if (!targetA.ok) throw new Error(targetA.error.message);
    softDeleteBudget({ householdId, budgetId: targetA.value.id }, testDb.db);

    const copied = copyBudgetsFromPreviousMonth(
      { householdId, sourceMonthKey: '2026-11', targetMonthKey: '2026-12' },
      testDb.db,
    );
    expect(copied).toEqual({ ok: true, value: { copiedCount: 1 } });

    const targetARow = testDb.db
      .select()
      .from(schema.budgets)
      .where(eq(schema.budgets.id, targetA.value.id))
      .get();
    expect(targetARow?.deletedAtMs).toBeNull();
    expect(targetARow?.limitCents).toBe(20000);
  });

  it('preserves Math.min(createdAtMs) on winning local outbox budget payload during offline LWW collision', async () => {
    const cat = createCategory(
      { householdId, name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853' },
      testDb.db,
    );
    if (!cat.ok) throw new Error(cat.error.message);

    const created = upsertBudget(
      { householdId, categoryId: cat.value.id, monthKey: '2026-12', limitCents: 50000 },
      testDb.db,
    );
    if (!created.ok) throw new Error(created.error.message);

    const earlierRemoteCreatedAt = created.value.createdAtMs - 50_000;
    const earlierRemoteUpdatedAt = created.value.updatedAtMs - 10_000;

    const gateway: SyncRemoteGateway = {
      getUserLookup: jest.fn(async () => ({
        householdId,
        memberId: adminMemberId,
      })),
      getHouseholdDoc: jest.fn(async () => ({
        id: householdId,
        name: 'Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'ABC123',
        inviteCodeUpdatedAtMs: 1_700_000_000_000,
        createdAtMs: 1_700_000_000_000,
        updatedAtMs: 1_700_000_000_000,
        deletedAtMs: null,
      })),
      queryCollection: jest.fn(async (_h, collectionName) => {
        if (collectionName === 'budgets') {
          return [
            {
              id: created.value.id,
              data: {
                id: created.value.id,
                householdId,
                categoryId: cat.value.id,
                monthKey: '2026-12',
                limitCents: 40000,
                createdAtMs: earlierRemoteCreatedAt,
                updatedAtMs: earlierRemoteUpdatedAt,
                deletedAtMs: null,
              },
            },
          ];
        }
        return [];
      }),
      commitBatch: jest.fn(async () => undefined),
      subscribeUserLookup: jest.fn(() => jest.fn()),
      subscribeHouseholdDoc: jest.fn(() => jest.fn()),
      subscribeCollection: jest.fn(() => jest.fn()),
    };

    const engine = createSyncEngine({ db: testDb.db, getGateway: async () => gateway });
    const pullRes = await engine.pullChanges(householdId, adminUserId);
    expect(pullRes).toEqual({ ok: true, value: undefined });

    const localBudget = testDb.db
      .select()
      .from(schema.budgets)
      .where(eq(schema.budgets.id, created.value.id))
      .get();
    expect(localBudget?.createdAtMs).toBe(earlierRemoteCreatedAt);
    expect(localBudget?.limitCents).toBe(50000);

    const outboxRow = testDb.db
      .select()
      .from(schema.syncOutbox)
      .where(eq(schema.syncOutbox.entityId, created.value.id))
      .get();
    expect(outboxRow).toBeDefined();
    const payload = JSON.parse(outboxRow!.payloadJson) as { createdAtMs: number };
    expect(payload.createdAtMs).toBe(earlierRemoteCreatedAt);
  });
});
