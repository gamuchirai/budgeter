/// <reference types="jest" />
jest.mock('expo-sqlite', () => ({
  openDatabaseSync: jest.fn(() => ({ execSync: jest.fn() })),
}));
jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({
  migrate: jest.fn(async () => undefined),
}));

import { eq } from 'drizzle-orm';
import * as schema from '../../src/db/schema';
import { getBudgetProgressForPeriod, getHouseholdPeriodSummary } from '../../src/features/budgets/queries';
import { upsertBudget } from '../../src/features/budgets/repository';
import { createCategory, softDeleteCategory } from '../../src/features/categories/repository';
import { updateHouseholdSettings } from '../../src/features/households/repository';
import { listLoansWithRemainingPrincipal } from '../../src/features/loans/queries';
import { createLoan } from '../../src/features/loans/repository';
import { updateMemberPreferences } from '../../src/features/members/repository';
import { createReceipt, softDeleteReceipt } from '../../src/features/receipts/repository';
import { createTransaction } from '../../src/features/transactions/repository';
import { generateUuid } from '../../src/lib/uuid';
import { createTestSqliteDb } from '../helpers/sqlite-test-db';

describe('repositories and rollup queries (real SQLite)', () => {
  let testDb: ReturnType<typeof createTestSqliteDb>;
  let householdId: string;
  let adminId: string;
  let memberId: string;

  beforeEach(() => {
    testDb = createTestSqliteDb();
    householdId = generateUuid();
    adminId = generateUuid();
    memberId = generateUuid();
    const now = 1_700_000_000_000;

    testDb.db
      .insert(schema.households)
      .values({
        id: householdId,
        name: 'Smith Family',
        baseCurrency: 'USD',
        budgetResetDay: 25,
        inviteCode: 'ABC234',
        inviteCodeUpdatedAtMs: now,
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
          avatarColor: '#34A853',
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
          avatarColor: '#3B82F6',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        },
      ])
      .run();
  });

  afterEach(() => {
    testDb.close();
  });

  it('enforces local admin and self checks while queueing partial outbox updates', () => {
    const forbiddenHousehold = updateHouseholdSettings(
      { householdId, actorMemberId: memberId, name: 'Hacked' },
      testDb.db,
    );
    expect(forbiddenHousehold.ok).toBe(false);
    if (!forbiddenHousehold.ok) {
      expect(forbiddenHousehold.error.code).toBe('FORBIDDEN');
    }

    const allowedHousehold = updateHouseholdSettings(
      { householdId, actorMemberId: adminId, budgetResetDay: 15, baseCurrency: 'eur' },
      testDb.db,
    );
    expect(allowedHousehold.ok).toBe(true);
    if (allowedHousehold.ok) {
      expect(allowedHousehold.value.budgetResetDay).toBe(15);
      expect(allowedHousehold.value.baseCurrency).toBe('EUR');
    }

    const forbiddenMember = updateMemberPreferences(
      { householdId, actorMemberId: memberId, targetMemberId: adminId, displayName: 'Other' },
      testDb.db,
    );
    expect(forbiddenMember.ok).toBe(false);

    const selfMember = updateMemberPreferences(
      {
        householdId,
        actorMemberId: memberId,
        targetMemberId: memberId,
        alert80PctEnabled: false,
      },
      testDb.db,
    );
    expect(selfMember.ok).toBe(true);

    const outboxRows = testDb.db.select().from(schema.syncOutbox).all();
    expect(outboxRows).toHaveLength(2);
    const householdPayload = JSON.parse(outboxRows[0].payloadJson) as Record<string, unknown>;
    expect(householdPayload).not.toHaveProperty('inviteCode');
    const memberPayload = JSON.parse(outboxRows[1].payloadJson) as Record<string, unknown>;
    expect(memberPayload).not.toHaveProperty('role');
  });

  it('enforces partial unique indexes while allowing recreation after soft delete', () => {
    const first = createCategory(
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
    expect(first.ok).toBe(true);

    const duplicate = createCategory(
      {
        householdId,
        name: 'Groceries',
        kind: 'expense',
        icon: '🛒',
        colorToken: '#34A853',
        sortOrder: 1,
      },
      testDb.db,
    );
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error.code).toBe('CONSTRAINT_ERROR');
    }

    if (first.ok) {
      const deleted = softDeleteCategory({ householdId, categoryId: first.value.id }, testDb.db);
      expect(deleted.ok).toBe(true);
    }

    const recreated = createCategory(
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
    expect(recreated.ok).toBe(true);
  });

  it('couples receipt create/delete with transactions.hasReceipt and strips local-only fields from outbox', () => {
    const cat = createCategory(
      {
        householdId,
        name: 'Dining',
        kind: 'expense',
        icon: '🍽️',
        colorToken: '#F26D5B',
        sortOrder: 0,
      },
      testDb.db,
    );
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;

    const tx = createTransaction(
      {
        householdId,
        actorMemberId: memberId,
        type: 'expense',
        categoryId: cat.value.id,
        amountCents: 2450,
        title: 'Cafe Lunch',
        occurredAtMs: new Date(2026, 10, 26, 12, 0, 0).getTime(),
      },
      testDb.db,
    );
    expect(tx.ok).toBe(true);
    if (!tx.ok) return;
    expect(tx.value.hasReceipt).toBe(false);

    const receipt = createReceipt(
      {
        householdId,
        transactionId: tx.value.id,
        merchant: 'Corner Cafe',
        currencyCode: 'USD',
        totalCents: 2450,
        taxCents: 200,
        lineItems: [{ description: 'Sandwich', quantity: 2, unitPriceCents: 1125, totalCents: 2250 }],
        localImageUri: 'file:///local/receipt-1.jpg',
        ocrRawText: 'CARD **** 1234 TOTAL 24.50',
      },
      testDb.db,
    );
    expect(receipt.ok).toBe(true);
    if (!receipt.ok) return;
    expect(receipt.value.localImageUri).toBe('file:///local/receipt-1.jpg');

    const txAfterCreate = testDb.db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, tx.value.id))
      .get();
    expect(txAfterCreate?.hasReceipt).toBe(true);

    const receiptOutbox = testDb.db
      .select()
      .from(schema.syncOutbox)
      .where(eq(schema.syncOutbox.entityType, 'receipt'))
      .all();
    expect(receiptOutbox).toHaveLength(1);
    const outboxPayload = JSON.parse(receiptOutbox[0].payloadJson) as Record<string, unknown>;
    expect(outboxPayload).not.toHaveProperty('localImageUri');
    expect(outboxPayload).not.toHaveProperty('ocrRawText');

    const deleted = softDeleteReceipt({ householdId, receiptId: receipt.value.id }, testDb.db);
    expect(deleted.ok).toBe(true);

    const txAfterDelete = testDb.db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, tx.value.id))
      .get();
    expect(txAfterDelete?.hasReceipt).toBe(false);
  });

  it('computes budget progress, household/member period totals (including removed members), and all-time loan remaining principal', () => {
    const groceries = createCategory(
      { householdId, name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853', sortOrder: 0 },
      testDb.db,
    );
    const salary = createCategory(
      { householdId, name: 'Salary', kind: 'income', icon: '💼', colorToken: '#10B981', sortOrder: 0 },
      testDb.db,
    );
    const loan = createLoan(
      { householdId, name: 'Car Loan', originalPrincipalCents: 100_000, dueDayOfMonth: 10 },
      testDb.db,
    );
    expect(groceries.ok && salary.ok && loan.ok).toBe(true);
    if (!groceries.ok || !salary.ok || !loan.ok) return;

    const budget = upsertBudget(
      { householdId, categoryId: groceries.value.id, monthKey: '2026-11', limitCents: 50_000 },
      testDb.db,
    );
    expect(budget.ok).toBe(true);

    const nov25Start = new Date(2026, 10, 25, 0, 0, 0).getTime();
    const nov26 = new Date(2026, 10, 26, 10, 0, 0).getTime();
    const dec25Boundary = new Date(2026, 11, 25, 0, 0, 0).getTime();
    const priorMonth = new Date(2026, 9, 28, 10, 0, 0).getTime();

    // Invalid loan_payment with categoryId fails validation.
    const badTx = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'loan_payment',
        categoryId: groceries.value.id,
        loanId: loan.value.id,
        amountCents: 5000,
        title: 'Bad',
        occurredAtMs: nov26,
      },
      testDb.db,
    );
    expect(badTx.ok).toBe(false);

    // Period income + expense + loan_payment + prior month loan_payment + boundary exclusion.
    expect(
      createTransaction(
        {
          householdId,
          actorMemberId: adminId,
          type: 'income',
          categoryId: salary.value.id,
          amountCents: 200_000,
          title: 'Paycheck',
          occurredAtMs: nov25Start,
        },
        testDb.db,
      ),
    ).toMatchObject({ ok: true });
    expect(
      createTransaction(
        {
          householdId,
          actorMemberId: memberId,
          type: 'expense',
          categoryId: groceries.value.id,
          amountCents: 12_500,
          title: 'Weekly Shop',
          occurredAtMs: nov26,
        },
        testDb.db,
      ),
    ).toMatchObject({ ok: true });
    expect(
      createTransaction(
        {
          householdId,
          actorMemberId: adminId,
          type: 'expense',
          categoryId: groceries.value.id,
          amountCents: 99_999,
          title: 'Next Period Boundary',
          occurredAtMs: dec25Boundary,
        },
        testDb.db,
      ),
    ).toMatchObject({ ok: true });
    expect(
      createTransaction(
        {
          householdId,
          actorMemberId: adminId,
          type: 'loan_payment',
          loanId: loan.value.id,
          amountCents: 15_000,
          title: 'Nov Loan Payment',
          occurredAtMs: nov26,
        },
        testDb.db,
      ),
    ).toMatchObject({ ok: true });
    expect(
      createTransaction(
        {
          householdId,
          actorMemberId: adminId,
          type: 'loan_payment',
          loanId: loan.value.id,
          amountCents: 20_000,
          title: 'Oct Loan Payment',
          occurredAtMs: priorMonth,
        },
        testDb.db,
      ),
    ).toMatchObject({ ok: true });

    // Simulate Sam being removed later: historical transactions must still count!
    testDb.db
      .update(schema.members)
      .set({ deletedAtMs: nov26 + 1000 })
      .where(eq(schema.members.id, memberId))
      .run();

    const progress = getBudgetProgressForPeriod(
      { householdId, referenceDate: { year: 2026, month: 11, day: 26 }, budgetResetDay: 25 },
      testDb.db,
    );
    expect(progress.ok).toBe(true);
    if (progress.ok) {
      expect(progress.value.monthKey).toBe('2026-11');
      expect(progress.value.items).toHaveLength(1);
      expect(progress.value.items[0].spentCents).toBe(12_500);
      expect(progress.value.items[0].remainingCents).toBe(37_500);
    }

    const summary = getHouseholdPeriodSummary(
      { householdId, referenceDate: { year: 2026, month: 11, day: 26 }, budgetResetDay: 25 },
      testDb.db,
    );
    expect(summary.ok).toBe(true);
    if (summary.ok) {
      expect(summary.value.periodIncomeCents).toBe(200_000);
      expect(summary.value.periodSpentCents).toBe(27_500);
      expect(summary.value.safeToSpendCents).toBe(172_500);
      const removedMemberTotal = summary.value.memberTotals.find((m) => m.memberId === memberId);
      expect(removedMemberTotal?.spentCents).toBe(12_500);
      expect(removedMemberTotal?.isActiveMember).toBe(false);
    }

    const loansResult = listLoansWithRemainingPrincipal(householdId, testDb.db);
    expect(loansResult.ok).toBe(true);
    if (loansResult.ok) {
      expect(loansResult.value).toHaveLength(1);
      expect(loansResult.value[0].paidPrincipalCents).toBe(35_000);
      expect(loansResult.value[0].remainingPrincipalCents).toBe(65_000);
    }
  });
});
