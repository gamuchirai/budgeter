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
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(() => ({ currentUser: null })),
}));
jest.mock('../../../src/features/sync/store', () => ({
  useSyncStore: { getState: () => ({ refreshCountsFromDb: jest.fn() }) },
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
import { createCategory } from '../../../src/features/categories/repository';
import { getHouseholdFinancialHistory } from '../../../src/features/households/repository';
import { dismissBudgetAlertBanner } from '../../../src/features/budgets/alerts';
import { getCategoryPeriodTransactions } from '../../../src/features/budgets/queries';
import { computeSalarySplitAllocations } from '../../../src/features/envelopes/math';
import { getEnvelopeAlertBanner, getEnvelopeSnapshot } from '../../../src/features/envelopes/queries';
import {
  applySalarySplit,
  createEnvelopeTransfer,
  makeLoanEnvelopeCategoryId,
  setLoanPaymentEnvelope,
  softDeleteEnvelopeTransfer,
  updateCategorySplitRules,
} from '../../../src/features/envelopes/repository';
import { logLoanPayment } from '../../../src/features/loans/actions';
import { createLoan } from '../../../src/features/loans/repository';
import {
  createTransaction,
  createTransactionWithShortfallTransfer,
  updateTransaction,
} from '../../../src/features/transactions/repository';
import { generateUuid } from '../../../src/lib/uuid';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

type TestSqliteDb = ReturnType<typeof createTestSqliteDb>;

describe('Envelope budgeting & salary splitting', () => {
  let testDb: TestSqliteDb;
  let householdId: string;
  let adminId: string;
  let memberId: string;
  let incomeCategoryId: string;
  let groceriesId: string;
  let transportId: string;

  beforeEach(() => {
    testDb = createTestSqliteDb();
    householdId = generateUuid();
    adminId = generateUuid();
    memberId = generateUuid();
    const now = Date.now();

    testDb.db
      .insert(schema.households)
      .values({
        id: householdId,
        name: 'Envelope Household',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'ENV123',
        inviteCodeUpdatedAtMs: now,
        envelopeModeEnabledAtMs: new Date(2026, 9, 1, 0, 0, 0, 0).getTime(),
        loanEnvelopeCategoryId: null,
        createdAtMs: now,
        updatedAtMs: now,
        deletedAtMs: null,
      })
      .run();

    testDb.db
      .insert(schema.members)
      .values([
        {
          id: adminId,
          householdId,
          userId: 'uid-admin',
          displayName: 'Alex',
          avatarColor: '#3B28CC',
          role: 'admin',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        },
        {
          id: memberId,
          householdId,
          userId: 'uid-member',
          displayName: 'Sam',
          avatarColor: '#F26D5B',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now + 1,
          updatedAtMs: now + 1,
          deletedAtMs: null,
        },
      ])
      .run();

    const incRes = createCategory(
      {
        householdId,
        name: 'Salary',
        kind: 'income',
        icon: '💼',
        colorToken: '#10B981',
        sortOrder: 0,
      },
      testDb.db,
    );
    if (!incRes.ok) throw new Error(incRes.error.message);
    incomeCategoryId = incRes.value.id;

    const grocRes = createCategory(
      {
        householdId,
        name: 'Groceries',
        kind: 'expense',
        icon: '🛒',
        colorToken: '#3B28CC',
        sortOrder: 0,
      },
      testDb.db,
    );
    if (!grocRes.ok) throw new Error(grocRes.error.message);
    groceriesId = grocRes.value.id;

    const transRes = createCategory(
      {
        householdId,
        name: 'Transport',
        kind: 'expense',
        icon: '🚌',
        colorToken: '#F59E0B',
        sortOrder: 1,
      },
      testDb.db,
    );
    if (!transRes.ok) throw new Error(transRes.error.message);
    transportId = transRes.value.id;
  });

  afterEach(() => {
    testDb.close();
  });

  it('distributes salary split rounding remainder cents deterministically by sortOrder, name, id (AC-3)', () => {
    const allocations = computeSalarySplitAllocations(100, [
      { category: { id: 'b', name: 'B', sortOrder: 1 }, splitBasisPoints: 3333 },
      { category: { id: 'a', name: 'A', sortOrder: 0 }, splitBasisPoints: 3333 },
      { category: { id: 'c', name: 'C', sortOrder: 1 }, splitBasisPoints: 3334 },
    ]);

    // Raw floor: a=33, b=33, c=33 -> sum=99, remainder=1 goes to sortOrder 0 ('a')
    expect(allocations).toEqual([
      { categoryId: 'a', amountCents: 34 },
      { categoryId: 'b', amountCents: 33 },
      { categoryId: 'c', amountCents: 33 },
    ]);
  });

  it('computes cumulative rollover across periods, transfers, and reconciliation invariant (AC-2, AC-5)', () => {
    const oct10 = new Date(2026, 9, 10, 12, 0, 0, 0).getTime();
    const nov10 = new Date(2026, 10, 10, 12, 0, 0, 0).getTime();

    const inc = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'income',
        categoryId: incomeCategoryId,
        amountCents: 50_000, // $500.00
        title: 'Paycheck 1',
        occurredAtMs: oct10,
      },
      testDb.db,
    );
    expect(inc.ok).toBe(true);

    // Fund $200 to Groceries and $150 to Transport in October
    const split = applySalarySplit(
      {
        householdId,
        actorMemberId: adminId,
        allocations: [
          { categoryId: groceriesId, amountCents: 20_000 },
          { categoryId: transportId, amountCents: 15_000 },
        ],
        occurredAtMs: oct10,
      },
      testDb.db,
    );
    expect(split.ok).toBe(true);

    // Spend $180 from Groceries in October
    const exp = createTransactionWithShortfallTransfer(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: groceriesId,
        amountCents: 18_000,
        title: 'October Groceries',
        occurredAtMs: oct10,
        shortfallCover: { kind: 'none' },
      },
      testDb.db,
    );
    expect(exp.ok).toBe(true);

    // Transfer $50 from Transport to Groceries in November
    const transfer = createEnvelopeTransfer(
      {
        householdId,
        actorMemberId: memberId,
        fromCategoryId: transportId,
        toCategoryId: groceriesId,
        amountCents: 5_000,
        occurredAtMs: nov10,
      },
      testDb.db,
    );
    expect(transfer.ok).toBe(true);

    const novSnap = getEnvelopeSnapshot(
      {
        householdId,
        currentDate: { year: 2026, month: 11, day: 15 },
        selectedOffset: 0,
      },
      testDb.db,
    );
    expect(novSnap.ok).toBe(true);
    if (!novSnap.ok) return;

    const groceries = novSnap.value.envelopes.find((e) => e.category.id === groceriesId)!;
    const transport = novSnap.value.envelopes.find((e) => e.category.id === transportId)!;

    expect(groceries.carriedOverCents).toBe(2_000); // $20 carried over
    expect(groceries.transfersInCents).toBe(5_000);
    expect(groceries.availableCents).toBe(7_000); // $70 available
    expect(transport.carriedOverCents).toBe(15_000);
    expect(transport.transfersOutCents).toBe(5_000);
    expect(transport.availableCents).toBe(10_000);

    // Invariant: Ready to Assign + Left in Envelopes === Total Cash Remaining ($500 - $180 = $320)
    expect(novSnap.value.readyToAssignCents).toBe(15_000);
    expect(novSnap.value.leftInEnvelopesCents).toBe(17_000);
    expect(novSnap.value.readyToAssignCents + novSnap.value.leftInEnvelopesCents).toBe(
      novSnap.value.totalCashRemainingCents,
    );
  });

  it('supports multiple paychecks in the same month without LWW overwrite (AC-3)', () => {
    const nov1 = new Date(2026, 10, 1, 12, 0, 0, 0).getTime();
    const nov15 = new Date(2026, 10, 15, 12, 0, 0, 0).getTime();

    createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'income',
        categoryId: incomeCategoryId,
        amountCents: 300_000,
        title: 'Paycheck A',
        occurredAtMs: nov1,
      },
      testDb.db,
    );
    applySalarySplit(
      {
        householdId,
        actorMemberId: adminId,
        allocations: [{ categoryId: groceriesId, amountCents: 100_000 }],
        occurredAtMs: nov1,
      },
      testDb.db,
    );

    createTransaction(
      {
        householdId,
        actorMemberId: memberId,
        type: 'income',
        categoryId: incomeCategoryId,
        amountCents: 300_000,
        title: 'Paycheck B',
        occurredAtMs: nov15,
      },
      testDb.db,
    );
    applySalarySplit(
      {
        householdId,
        actorMemberId: memberId,
        allocations: [{ categoryId: groceriesId, amountCents: 100_000 }],
        occurredAtMs: nov15,
      },
      testDb.db,
    );

    const snap = getEnvelopeSnapshot(
      { householdId, currentDate: { year: 2026, month: 11, day: 20 }, selectedOffset: 0 },
      testDb.db,
    );
    expect(snap.ok).toBe(true);
    if (!snap.ok) return;

    const groceries = snap.value.envelopes.find((e) => e.category.id === groceriesId)!;
    expect(groceries.fundedCents).toBe(200_000);
    expect(snap.value.readyToAssignCents).toBe(400_000);
  });

  it('prevents negative envelopes via atomic shortfallCover and guards updates & transfer deletes (AC-4, AC-5)', () => {
    const nov10 = new Date(2026, 10, 10, 12, 0, 0, 0).getTime();

    createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'income',
        categoryId: incomeCategoryId,
        amountCents: 20_000,
        title: 'Income',
        occurredAtMs: nov10,
      },
      testDb.db,
    );
    applySalarySplit(
      {
        householdId,
        actorMemberId: adminId,
        allocations: [
          { categoryId: groceriesId, amountCents: 9_000 },
          { categoryId: transportId, amountCents: 10_000 },
        ],
        occurredAtMs: nov10,
      },
      testDb.db,
    );

    // Attempt $120 expense in $90 envelope without cover -> fails
    const blocked = createTransactionWithShortfallTransfer(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: groceriesId,
        amountCents: 12_000,
        title: 'Big shop',
        occurredAtMs: nov10,
        shortfallCover: { kind: 'none' },
      },
      testDb.db,
    );
    expect(blocked.ok).toBe(false);

    // Atomic cover from Transport ($30) -> succeeds and leaves Groceries at $0
    const covered = createTransactionWithShortfallTransfer(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: groceriesId,
        amountCents: 12_000,
        title: 'Big shop',
        occurredAtMs: nov10,
        shortfallCover: { kind: 'category', sourceCategoryId: transportId },
      },
      testDb.db,
    );
    expect(covered.ok).toBe(true);
    if (!covered.ok) return;
    expect(covered.value.transfer?.amountCents).toBe(3_000);

    // Soft-deleting that transfer would leave Groceries at -$30 -> blocked
    const delTransfer = softDeleteEnvelopeTransfer(
      {
        householdId,
        actorMemberId: adminId,
        transferId: covered.value.transfer!.id,
      },
      testDb.db,
    );
    expect(delTransfer.ok).toBe(false);

    // Updating the expense from $120 to $130 -> blocked
    const updTx = updateTransaction(
      {
        householdId,
        transactionId: covered.value.transaction.id,
        amountCents: 13_000,
      },
      testDb.db,
    );
    expect(updTx.ok).toBe(false);
  });

  it('enforces admin-only split rules and routes loan_payment to configurable loan envelope (AC-6, AC-7)', () => {
    // Non-admin member cannot update split rules
    const memberAttempt = updateCategorySplitRules(
      {
        householdId,
        actorMemberId: memberId,
        splits: [
          { categoryId: groceriesId, splitBasisPoints: 5000 },
          { categoryId: transportId, splitBasisPoints: 5000 },
        ],
      },
      testDb.db,
    );
    expect(memberAttempt.ok).toBe(false);
    if (!memberAttempt.ok) {
      expect(memberAttempt.error.code).toBe('FORBIDDEN');
    }

    // Admin cannot exceed 10000 bps
    const overBps = updateCategorySplitRules(
      {
        householdId,
        actorMemberId: adminId,
        splits: [
          { categoryId: groceriesId, splitBasisPoints: 6000 },
          { categoryId: transportId, splitBasisPoints: 5000 },
        ],
      },
      testDb.db,
    );
    expect(overBps.ok).toBe(false);

    // Admin valid update succeeds
    const validRules = updateCategorySplitRules(
      {
        householdId,
        actorMemberId: adminId,
        splits: [
          { categoryId: groceriesId, splitBasisPoints: 6000 },
          { categoryId: transportId, splitBasisPoints: 4000 },
        ],
      },
      testDb.db,
    );
    expect(validRules.ok).toBe(true);

    // Loan payment provisions ${householdId}_loan_envelope by default
    const loanRes = createLoan(
      {
        householdId,
        name: 'Car Loan',
        originalPrincipalCents: 500_000,
        dueDayOfMonth: 15,
      },
      testDb.db,
    );
    expect(loanRes.ok).toBe(true);
    if (!loanRes.ok) return;

    const nov10 = new Date(2026, 10, 10, 12, 0, 0, 0).getTime();
    const pay1 = logLoanPayment(
      {
        householdId,
        loanId: loanRes.value.id,
        loanName: loanRes.value.name,
        amountCents: 10_000,
        memberId: adminId,
        isExtraPrincipal: false,
        occurredAtMs: nov10,
        uid: null,
      },
      testDb.db,
    );
    expect(pay1.ok).toBe(true);
    if (!pay1.ok) return;
    expect(pay1.value.categoryId).toBe(makeLoanEnvelopeCategoryId(householdId));

    // Change loan payment envelope to Transport and verify new payment stamps Transport
    const setRes = setLoanPaymentEnvelope(
      {
        householdId,
        actorMemberId: adminId,
        categoryId: transportId,
      },
      testDb.db,
    );
    expect(setRes.ok).toBe(true);

    const pay2 = logLoanPayment(
      {
        householdId,
        loanId: loanRes.value.id,
        loanName: loanRes.value.name,
        amountCents: 5_000,
        memberId: adminId,
        isExtraPrincipal: false,
        occurredAtMs: nov10 + 1000,
        uid: null,
      },
      testDb.db,
    );
    expect(pay2.ok).toBe(true);
    if (!pay2.ok) return;
    expect(pay2.value.categoryId).toBe(transportId);

    // Historical payment1 remains stamped with original loan envelope
    const reloadedPay1 = testDb.db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, pay1.value.id))
      .get();
    expect(reloadedPay1?.categoryId).toBe(makeLoanEnvelopeCategoryId(householdId));
  });

  it('rejects salary split exceeding Ready to Assign and flags envelope_transfers in hasFinancialHistory (AC-1, AC-3)', () => {
    const historyBefore = getHouseholdFinancialHistory(householdId, testDb.db);
    expect(historyBefore.ok).toBe(true);
    if (historyBefore.ok) {
      expect(historyBefore.value.hasFinancialHistory).toBe(false);
    }

    const nov10 = new Date(2026, 10, 10, 12, 0, 0, 0).getTime();
    const overSplit = applySalarySplit(
      {
        householdId,
        actorMemberId: adminId,
        allocations: [{ categoryId: groceriesId, amountCents: 10_000 }],
        occurredAtMs: nov10,
      },
      testDb.db,
    );
    expect(overSplit.ok).toBe(false);

    createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'income',
        categoryId: incomeCategoryId,
        amountCents: 10_000,
        title: 'Bonus',
        occurredAtMs: nov10,
      },
      testDb.db,
    );
    const validSplit = applySalarySplit(
      {
        householdId,
        actorMemberId: adminId,
        allocations: [{ categoryId: groceriesId, amountCents: 10_000 }],
        occurredAtMs: nov10,
      },
      testDb.db,
    );
    expect(validSplit.ok).toBe(true);

    const historyAfter = getHouseholdFinancialHistory(householdId, testDb.db);
    expect(historyAfter.ok).toBe(true);
    if (historyAfter.ok) {
      expect(historyAfter.value.hasFinancialHistory).toBe(true);
    }
  });

  it('computes 80% warning and over envelope alert banners without budget rows and respects dismissals (AC-3)', () => {
    const now = Date.now();
    const category = testDb.db.select().from(schema.categories).where(eq(schema.categories.id, groceriesId)).get()!;

    const makeEnvelope = (spentCents: number, availableCents: number) => ({
      category,
      splitBasisPoints: 0,
      carriedOverCents: 0,
      fundedCents: availableCents + spentCents,
      transfersInCents: 0,
      transfersOutCents: 0,
      transfersNetCents: 0,
      spentCents,
      availableCents,
      needsCover: availableCents < 0,
      isLoanEnvelope: false,
    });

    // Zero total funds should not trigger a warning
    expect(
      getEnvelopeAlertBanner(
        {
          householdId,
          monthKey: '2026-12',
          selectedOffset: 0,
          envelopes: [makeEnvelope(0, 0)],
          currentUserId: 'uid-admin',
        },
        testDb.db,
      ),
    ).toBeNull();

    // 80% spent triggers warning without any budgets row
    expect(
      getEnvelopeAlertBanner(
        {
          householdId,
          monthKey: '2026-12',
          selectedOffset: 0,
          envelopes: [makeEnvelope(8_000, 2_000)],
          currentUserId: 'uid-admin',
        },
        testDb.db,
      ),
    ).toEqual({ tier: 'warning', affectedCount: 1 });

    // Non-current period returns null even when over
    expect(
      getEnvelopeAlertBanner(
        {
          householdId,
          monthKey: '2026-11',
          selectedOffset: -1,
          envelopes: [makeEnvelope(12_000, -2_000)],
          currentUserId: 'uid-admin',
        },
        testDb.db,
      ),
    ).toBeNull();

    // Disabling 80% alerts suppresses warning but still allows over
    testDb.db
      .update(schema.members)
      .set({ alert80PctEnabled: false, updatedAtMs: now + 10 })
      .where(eq(schema.members.id, adminId))
      .run();

    expect(
      getEnvelopeAlertBanner(
        {
          householdId,
          monthKey: '2026-12',
          selectedOffset: 0,
          envelopes: [makeEnvelope(8_000, 2_000)],
          currentUserId: 'uid-admin',
        },
        testDb.db,
      ),
    ).toBeNull();

    expect(
      getEnvelopeAlertBanner(
        {
          householdId,
          monthKey: '2026-12',
          selectedOffset: 0,
          envelopes: [makeEnvelope(12_000, -2_000)],
          currentUserId: 'uid-admin',
        },
        testDb.db,
      ),
    ).toEqual({ tier: 'over', affectedCount: 1 });

    // Re-enable 80% alerts and test dismissal persistence
    testDb.db
      .update(schema.members)
      .set({ alert80PctEnabled: true, updatedAtMs: now + 20 })
      .where(eq(schema.members.id, adminId))
      .run();

    const dismissWarn = dismissBudgetAlertBanner(
      { householdId, monthKey: '2026-12', tier: 'warning' },
      testDb.db,
    );
    expect(dismissWarn.ok).toBe(true);

    expect(
      getEnvelopeAlertBanner(
        {
          householdId,
          monthKey: '2026-12',
          selectedOffset: 0,
          envelopes: [makeEnvelope(8_500, 1_500)],
          currentUserId: 'uid-admin',
        },
        testDb.db,
      ),
    ).toBeNull();

    // Escalating to over still shows even if warning was dismissed
    expect(
      getEnvelopeAlertBanner(
        {
          householdId,
          monthKey: '2026-12',
          selectedOffset: 0,
          envelopes: [makeEnvelope(12_000, -2_000)],
          currentUserId: 'uid-admin',
        },
        testDb.db,
      ),
    ).toEqual({ tier: 'over', affectedCount: 1 });

    const dismissOver = dismissBudgetAlertBanner(
      { householdId, monthKey: '2026-12', tier: 'over' },
      testDb.db,
    );
    expect(dismissOver.ok).toBe(true);

    expect(
      getEnvelopeAlertBanner(
        {
          householdId,
          monthKey: '2026-12',
          selectedOffset: 0,
          envelopes: [makeEnvelope(12_000, -2_000)],
          currentUserId: 'uid-admin',
        },
        testDb.db,
      ),
    ).toBeNull();
  });

  it('includes loan_payment transactions in getCategoryPeriodTransactions when includeLoanPayments is true (AC-4)', () => {
    const dec1 = new Date(2026, 11, 1, 0, 0, 0, 0).getTime();
    const dec10 = new Date(2026, 11, 10, 12, 0, 0, 0).getTime();
    const jan1 = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();

    const loanEnvelopeRes = setLoanPaymentEnvelope(
      { householdId, actorMemberId: adminId, categoryId: transportId },
      testDb.db,
    );
    if (!loanEnvelopeRes.ok) throw new Error(loanEnvelopeRes.error.message);
    const loanCategoryId = transportId;

    const loanRes = createLoan(
      {
        householdId,
        name: 'Car Loan',
        originalPrincipalCents: 100_000,
        dueDayOfMonth: 15,
      },
      testDb.db,
    );
    if (!loanRes.ok) throw new Error(loanRes.error.message);

    const paymentRes = logLoanPayment(
      {
        householdId,
        loanId: loanRes.value.id,
        loanName: loanRes.value.name,
        amountCents: 25_000,
        memberId: adminId,
        isExtraPrincipal: false,
        occurredAtMs: dec10,
        uid: null,
      },
      testDb.db,
    );
    expect(paymentRes.ok).toBe(true);

    const excluded = getCategoryPeriodTransactions(
      {
        householdId,
        categoryId: loanCategoryId,
        startMs: dec1,
        endMs: jan1,
      },
      testDb.db,
    );
    expect(excluded.ok).toBe(true);
    if (excluded.ok) {
      expect(excluded.value).toHaveLength(0);
    }

    const included = getCategoryPeriodTransactions(
      {
        householdId,
        categoryId: loanCategoryId,
        startMs: dec1,
        endMs: jan1,
        includeLoanPayments: true,
      },
      testDb.db,
    );
    expect(included.ok).toBe(true);
    if (included.ok) {
      expect(included.value).toHaveLength(1);
      expect(included.value[0]?.amountCents).toBe(25_000);
    }
  });
});
