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
import {
  listActiveBudgetsForMonth,
  makeBudgetId,
  softDeleteBudget,
  upsertBudget,
} from '../../src/features/budgets/repository';
import {
  createCategory,
  listActiveCategories,
  softDeleteCategory,
  updateCategory,
} from '../../src/features/categories/repository';
import { getHousehold, updateHouseholdSettings } from '../../src/features/households/repository';
import { listLoansWithRemainingPrincipal } from '../../src/features/loans/queries';
import { createLoan, softDeleteLoan, updateLoan } from '../../src/features/loans/repository';
import {
  getActiveMemberByUserId,
  listActiveMembers,
  updateMemberPreferences,
} from '../../src/features/members/repository';
import {
  createReceipt,
  getReceiptByTransactionId,
  softDeleteReceipt,
  updateReceipt,
} from '../../src/features/receipts/repository';
import {
  createTransaction,
  listTransactions,
  softDeleteTransaction,
  updateTransaction,
} from '../../src/features/transactions/repository';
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
    expect(householdPayload).not.toHaveProperty('name');
    expect(householdPayload).toHaveProperty('baseCurrency', 'EUR');
    expect(householdPayload).toHaveProperty('budgetResetDay', 15);
    const memberPayload = JSON.parse(outboxRows[1].payloadJson) as Record<string, unknown>;
    expect(memberPayload).not.toHaveProperty('role');
    expect(memberPayload).not.toHaveProperty('displayName');
    expect(memberPayload).not.toHaveProperty('avatarColor');
    expect(memberPayload).toHaveProperty('alert80PctEnabled', false);
  });

  it('blocks currency changes after active or outbox financial history while allowing reset days', () => {
    const categoryId = generateUuid();
    testDb.db
      .insert(schema.categories)
      .values({
        id: categoryId,
        householdId,
        name: 'Food',
        kind: 'expense',
        icon: '🍽️',
        colorToken: '#34A853',
        isDefault: false,
        sortOrder: 0,
        createdAtMs: 1,
        updatedAtMs: 1,
        deletedAtMs: null,
      })
      .run();
    testDb.db
      .insert(schema.transactions)
      .values({
        id: generateUuid(),
        householdId,
        memberId: adminId,
        createdByMemberId: adminId,
        categoryId,
        loanId: null,
        type: 'expense',
        amountCents: 1000,
        title: 'Dinner',
        note: null,
        occurredAtMs: Date.now(),
        hasReceipt: false,
        createdAtMs: 1,
        updatedAtMs: 1,
        deletedAtMs: null,
      })
      .run();

    const currencyResult = updateHouseholdSettings(
      { householdId, actorMemberId: adminId, baseCurrency: 'EUR' },
      testDb.db,
    );
    expect(currencyResult).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });

    const resetResult = updateHouseholdSettings(
      { householdId, actorMemberId: adminId, budgetResetDay: 10 },
      testDb.db,
    );
    expect(resetResult).toMatchObject({ ok: true, value: { budgetResetDay: 10 } });

    testDb.db
      .update(schema.transactions)
      .set({ deletedAtMs: Date.now() })
      .run();
    testDb.db
      .insert(schema.syncOutbox)
      .values({
        id: generateUuid(),
        entityType: 'transaction',
        entityId: generateUuid(),
        householdId,
        op: 'delete',
        payloadJson: JSON.stringify({ deletedAtMs: Date.now() }),
        clientUpdatedAtMs: Date.now(),
        attempts: 0,
        status: 'failed',
        lastError: 'offline',
        nextRetryAtMs: null,
        createdAtMs: Date.now(),
      })
      .run();

    const outboxCurrencyResult = updateHouseholdSettings(
      { householdId, actorMemberId: adminId, baseCurrency: 'GBP' },
      testDb.db,
    );
    expect(outboxCurrencyResult).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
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

    // Invalid loan_payment with non-expense categoryId fails validation.
    const badTx = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'loan_payment',
        categoryId: salary.value.id,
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

  // covers: AC-2, AC-4
  it('advances updatedAtMs monotonically across rapid repeated local edits', () => {
    const futureNow = Date.now() + 60_000;
    testDb.db
      .update(schema.households)
      .set({ updatedAtMs: futureNow })
      .where(eq(schema.households.id, householdId))
      .run();

    const first = updateHouseholdSettings(
      { householdId, actorMemberId: adminId, name: 'Edit One' },
      testDb.db,
    );
    const second = updateHouseholdSettings(
      { householdId, actorMemberId: adminId, name: 'Edit Two' },
      testDb.db,
    );

    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.value.updatedAtMs).toBe(futureNow + 1);
      expect(second.value.updatedAtMs).toBe(futureNow + 2);
    }
    const loaded = getHousehold(householdId, testDb.db);
    expect(loaded).toMatchObject({ ok: true, value: { name: 'Edit Two' } });
  });

  // covers: AC-1, AC-2, AC-7
  it('uses deterministic budget IDs, restores deleted budgets, and excludes soft deleted categories from period progress', () => {
    const activeCat = createCategory(
      { householdId, name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853', sortOrder: 0 },
      testDb.db,
    );
    const removedCat = createCategory(
      { householdId, name: 'Legacy', kind: 'expense', icon: '📦', colorToken: '#64748B', sortOrder: 1 },
      testDb.db,
    );
    expect(activeCat.ok && removedCat.ok).toBe(true);
    if (!activeCat.ok || !removedCat.ok) return;

    const updatedCat = updateCategory(
      { householdId, categoryId: activeCat.value.id, name: 'Food & Groceries', sortOrder: 2 },
      testDb.db,
    );
    expect(updatedCat).toMatchObject({ ok: true, value: { name: 'Food & Groceries', sortOrder: 2 } });

    const initialBudget = upsertBudget(
      { householdId, categoryId: activeCat.value.id, monthKey: '2026-11', limitCents: 40_000 },
      testDb.db,
    );
    const updatedBudget = upsertBudget(
      { householdId, categoryId: activeCat.value.id, monthKey: '2026-11', limitCents: 55_000 },
      testDb.db,
    );
    const removedCatBudget = upsertBudget(
      { householdId, categoryId: removedCat.value.id, monthKey: '2026-11', limitCents: 20_000 },
      testDb.db,
    );
    expect(initialBudget.ok && updatedBudget.ok && removedCatBudget.ok).toBe(true);
    if (!updatedBudget.ok || !removedCatBudget.ok) return;

    expect(updatedBudget.value.id).toBe(makeBudgetId(householdId, activeCat.value.id, '2026-11'));
    expect(updatedBudget.value.limitCents).toBe(55_000);

    const activeList = listActiveBudgetsForMonth(householdId, '2026-11', testDb.db);
    expect(activeList.ok && activeList.value).toHaveLength(2);

    const nov26 = new Date(2026, 10, 26, 9, 0, 0).getTime();
    createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'expense',
        categoryId: removedCat.value.id,
        amountCents: 7_500,
        title: 'Legacy item',
        occurredAtMs: nov26,
      },
      testDb.db,
    );
    softDeleteCategory({ householdId, categoryId: removedCat.value.id }, testDb.db);

    const progress = getBudgetProgressForPeriod(
      { householdId, referenceDate: { year: 2026, month: 11, day: 26 }, budgetResetDay: 25 },
      testDb.db,
    );
    expect(progress.ok).toBe(true);
    if (progress.ok) {
      expect(progress.value.items).toHaveLength(1);
      expect(progress.value.items[0].category.id).toBe(activeCat.value.id);
    }

    expect(softDeleteBudget({ householdId, budgetId: updatedBudget.value.id }, testDb.db)).toMatchObject({
      ok: true,
    });
    const restoredBudget = upsertBudget(
      { householdId, categoryId: activeCat.value.id, monthKey: '2026-11', limitCents: 60_000 },
      testDb.db,
    );
    expect(restoredBudget).toMatchObject({
      ok: true,
      value: {
        id: updatedBudget.value.id,
        limitCents: 60_000,
        deletedAtMs: null,
      },
    });
    expect(listActiveCategories(householdId, 'expense', testDb.db)).toMatchObject({
      ok: true,
      value: [expect.objectContaining({ id: activeCat.value.id })],
    });
  });

  // covers: AC-2, AC-7
  it('supports loan updates, clamps paid principal at zero, and excludes soft deleted loans and payments', () => {
    const loan = createLoan(
      { householdId, name: 'Auto Loan', originalPrincipalCents: 10_000, dueDayOfMonth: 15 },
      testDb.db,
    );
    const secondLoan = createLoan(
      { householdId, name: 'Phone Plan', originalPrincipalCents: 5_000, dueDayOfMonth: 20 },
      testDb.db,
    );
    expect(loan.ok && secondLoan.ok).toBe(true);
    if (!loan.ok || !secondLoan.ok) return;

    const updatedLoan = updateLoan(
      { householdId, loanId: loan.value.id, lender: 'Credit Union', reminderDismissedMonth: '2026-11' },
      testDb.db,
    );
    expect(updatedLoan).toMatchObject({
      ok: true,
      value: { lender: 'Credit Union', reminderDismissedMonth: '2026-11' },
    });

    const nov26 = new Date(2026, 10, 26, 10, 0, 0).getTime();
    const pay1 = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'loan_payment',
        loanId: loan.value.id,
        amountCents: 12_000,
        title: 'Payoff overpayment',
        occurredAtMs: nov26,
      },
      testDb.db,
    );
    const pay2 = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'loan_payment',
        loanId: loan.value.id,
        amountCents: 3_000,
        title: 'Deleted payment',
        occurredAtMs: nov26,
      },
      testDb.db,
    );
    expect(pay1.ok && pay2.ok).toBe(true);
    if (pay2.ok) {
      softDeleteTransaction({ householdId, transactionId: pay2.value.id }, testDb.db);
    }
    softDeleteLoan({ householdId, loanId: secondLoan.value.id }, testDb.db);

    const listed = listLoansWithRemainingPrincipal(householdId, testDb.db);
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.value).toHaveLength(1);
      expect(listed.value[0].paidPrincipalCents).toBe(12_000);
      expect(listed.value[0].remainingPrincipalCents).toBe(0);
    }
  });

  // covers: AC-1, AC-2, AC-3
  it('filters transactions, cascades soft delete to linked receipts, and enforces receipt byte and uniqueness constraints', () => {
    const groceries = createCategory(
      { householdId, name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853', sortOrder: 0 },
      testDb.db,
    );
    expect(groceries.ok).toBe(true);
    if (!groceries.ok) return;

    const nov26 = new Date(2026, 10, 26, 12, 0, 0).getTime();
    const wrongKind = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        type: 'income',
        categoryId: groceries.value.id,
        amountCents: 1_000,
        title: 'Mismatch',
        occurredAtMs: nov26,
      },
      testDb.db,
    );
    expect(wrongKind).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });

    const tx = createTransaction(
      {
        householdId,
        actorMemberId: adminId,
        memberId,
        type: 'expense',
        categoryId: groceries.value.id,
        amountCents: 3_200,
        title: 'Market Run',
        occurredAtMs: nov26,
      },
      testDb.db,
    );
    expect(tx.ok).toBe(true);
    if (!tx.ok) return;

    const oversizedReceipt = createReceipt(
      {
        householdId,
        transactionId: tx.value.id,
        merchant: 'MegaMart',
        currencyCode: 'USD',
        totalCents: 3_200,
        lineItems: [
          {
            description: 'x'.repeat(32_769),
            quantity: 1,
            unitPriceCents: 3_200,
            totalCents: 3_200,
          },
        ],
      },
      testDb.db,
    );
    expect(oversizedReceipt).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });

    const receipt = createReceipt(
      {
        householdId,
        transactionId: tx.value.id,
        merchant: 'MegaMart',
        currencyCode: 'usd',
        totalCents: 3_200,
        lineItems: [],
        localImageUri: 'file:///local/one.jpg',
        ocrRawText: 'PRIVATE OCR',
      },
      testDb.db,
    );
    expect(receipt.ok).toBe(true);
    if (!receipt.ok) return;

    // Partial unique index rejects a second active receipt on the same transaction.
    const dupReceipt = createReceipt(
      {
        householdId,
        transactionId: tx.value.id,
        merchant: 'Duplicate',
        currencyCode: 'USD',
        totalCents: 3_200,
        lineItems: [],
      },
      testDb.db,
    );
    expect(dupReceipt).toMatchObject({ ok: false, error: { code: 'CONSTRAINT_ERROR' } });

    const updatedReceipt = updateReceipt(
      {
        householdId,
        receiptId: receipt.value.id,
        merchant: 'MegaMart Express',
        ocrRawText: 'UPDATED OCR',
      },
      testDb.db,
    );
    expect(updatedReceipt).toMatchObject({
      ok: true,
      value: { merchant: 'MegaMart Express', ocrRawText: 'UPDATED OCR' },
    });
    expect(getReceiptByTransactionId({ householdId, transactionId: tx.value.id }, testDb.db)).toMatchObject({
      ok: true,
      value: { id: receipt.value.id, merchant: 'MegaMart Express' },
    });

    const filtered = listTransactions(
      { householdId, memberId, type: 'expense', hasReceipt: true },
      testDb.db,
    );
    expect(filtered.ok && filtered.value).toHaveLength(1);

    const txUpdated = updateTransaction(
      { householdId, transactionId: tx.value.id, title: 'Market Run Edited', amountCents: 3_500 },
      testDb.db,
    );
    expect(txUpdated).toMatchObject({ ok: true, value: { title: 'Market Run Edited', amountCents: 3_500 } });

    // Soft-deleting the transaction cascades to the active linked receipt.
    const txDeleted = softDeleteTransaction({ householdId, transactionId: tx.value.id }, testDb.db);
    expect(txDeleted).toMatchObject({ ok: true, value: { hasReceipt: false } });
    expect(getReceiptByTransactionId({ householdId, transactionId: tx.value.id }, testDb.db)).toMatchObject({
      ok: true,
      value: null,
    });
    expect(listActiveMembers(householdId, testDb.db).ok).toBe(true);
    expect(getActiveMemberByUserId('uid-admin', testDb.db)).toMatchObject({
      ok: true,
      value: { id: adminId },
    });
  });
});
