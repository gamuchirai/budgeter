/// <reference types="jest" />
import {
  budgets,
  categories,
  households,
  loans,
  members,
  transactions,
} from '../../../src/db/schema';
import { getBudgetProgressForPeriod } from '../../../src/features/budgets/queries';
import { dismissLoanReminder } from '../../../src/features/home/actions';
import { getHomeDashboardSnapshot } from '../../../src/features/home/queries';
import { useAppStore } from '../../../src/store/app-store';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

const H1_ID = '11111111-1111-4111-8111-111111111111';
const L_PAID_ID = '22222222-2222-4222-8222-222222222221';
const L_ACTIVE_ID = '22222222-2222-4222-8222-222222222222';
const M1_ID = '33333333-3333-4333-8333-333333333331';

describe('getHomeDashboardSnapshot & dismissLoanReminder', () => {
  beforeEach(() => {
    useAppStore.setState({ dataRevision: 0, selectedPeriodOffset: 0 });
  });

  it('returns ok(null) when no active household exists', () => {
    const testDb = createTestSqliteDb();
    try {
      const result = getHomeDashboardSnapshot(
        { currentDate: { year: 2026, month: 2, day: 15 }, selectedOffset: 0 },
        testDb.db,
      );
      expect(result).toEqual({ ok: true, value: null });
    } finally {
      testDb.close();
    }
  });

  it('returns VALIDATION_ERROR when persisted budgetResetDay is corrupt', () => {
    const testDb = createTestSqliteDb();
    try {
      const now = Date.now();
      testDb.db
        .insert(households)
        .values({
          id: 'h1',
          name: 'Corrupt',
          baseCurrency: 'USD',
          budgetResetDay: 35,
          inviteCode: 'ABCD23',
          inviteCodeUpdatedAtMs: now,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        })
        .run();

      const result = getHomeDashboardSnapshot(
        { currentDate: { year: 2026, month: 2, day: 15 }, selectedOffset: 0 },
        testDb.db,
      );
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('VALIDATION_ERROR');
      }
    } finally {
      testDb.close();
    }
  });

  it('computes budget basis, total outflow vs allocated budget spending, and soft-delete fallbacks', () => {
    const testDb = createTestSqliteDb();
    try {
      const now = new Date(2026, 1, 10, 12, 0, 0).getTime();
      testDb.db
        .insert(households)
        .values({
          id: 'h1',
          name: 'Miller Family',
          baseCurrency: 'USD',
          budgetResetDay: 1,
          inviteCode: 'ABCD23',
          inviteCodeUpdatedAtMs: now,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        })
        .run();

      testDb.db
        .insert(members)
        .values([
          {
            id: 'm1',
            householdId: 'h1',
            userId: 'u1',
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
            id: 'm2',
            householdId: 'h1',
            userId: 'u2',
            displayName: 'Former',
            avatarColor: '#F26D5B',
            role: 'member',
            alert80PctEnabled: true,
            billDueAlertsEnabled: true,
            createdAtMs: now,
            updatedAtMs: now,
            deletedAtMs: now, // soft-deleted member
          },
        ])
        .run();

      testDb.db
        .insert(categories)
        .values([
          {
            id: 'c1',
            householdId: 'h1',
            name: 'Groceries',
            kind: 'expense',
            icon: '🛒',
            colorToken: 'emerald',
            isDefault: true,
            sortOrder: 1,
            createdAtMs: now,
            updatedAtMs: now,
            deletedAtMs: null,
          },
          {
            id: 'c2',
            householdId: 'h1',
            name: 'Old Cat',
            kind: 'expense',
            icon: '🗑️',
            colorToken: 'coral',
            isDefault: false,
            sortOrder: 2,
            createdAtMs: now,
            updatedAtMs: now,
            deletedAtMs: now, // soft-deleted category
          },
        ])
        .run();

      testDb.db
        .insert(budgets)
        .values({
          id: 'h1_c1_2026-02',
          householdId: 'h1',
          categoryId: 'c1',
          monthKey: '2026-02',
          limitCents: 50000, // $500
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        })
        .run();

      testDb.db
        .insert(transactions)
        .values([
          {
            id: 't1',
            householdId: 'h1',
            memberId: 'm1',
            createdByMemberId: 'm1',
            categoryId: 'c1',
            loanId: null,
            type: 'expense',
            amountCents: 10000, // $100 budgeted
            title: 'Whole Foods',
            note: null,
            occurredAtMs: now,
            hasReceipt: false,
            createdAtMs: now,
            updatedAtMs: now,
            deletedAtMs: null,
          },
          {
            id: 't2',
            householdId: 'h1',
            memberId: 'm2',
            createdByMemberId: 'm1',
            categoryId: 'c2',
            loanId: null,
            type: 'expense',
            amountCents: 8000, // $80 unbudgeted / deleted cat
            title: 'Coffee',
            note: null,
            occurredAtMs: now + 1000,
            hasReceipt: true,
            createdAtMs: now + 1000,
            updatedAtMs: now + 1000,
            deletedAtMs: null,
          },
          {
            id: 't3',
            householdId: 'h1',
            memberId: 'm1',
            createdByMemberId: 'm1',
            categoryId: null,
            loanId: 'l1',
            type: 'loan_payment',
            amountCents: 6000, // $60 loan payment
            title: 'Auto Loan',
            note: null,
            occurredAtMs: now + 2000,
            hasReceipt: false,
            createdAtMs: now + 2000,
            updatedAtMs: now + 2000,
            deletedAtMs: null,
          },
        ])
        .run();

      const homeResult = getHomeDashboardSnapshot(
        { currentDate: { year: 2026, month: 2, day: 10 }, selectedOffset: 0 },
        testDb.db,
      );
      expect(homeResult.ok).toBe(true);
      if (homeResult.ok && homeResult.value) {
        // Home shows $240 total outflow and envelope-first hero summary
        expect(homeResult.value.totalBudgetedCents).toBe(0);
        expect(homeResult.value.totalOutflowCents).toBe(24000);
        expect(homeResult.value.safeToSpendCents).toBe(-10000);
        expect(homeResult.value.heroBasis).toBe('none');
        expect(homeResult.value.isOver).toBe(true);
        expect(homeResult.value.envelopeSummary).toEqual({
          readyToAssignCents: -14000,
          leftInEnvelopesCents: -10000,
          isEnvelopeModeActive: true,
        });

        const coffee = homeResult.value.recentTransactions.find((t) => t.id === 't2');
        expect(coffee?.categoryOrLoanLabel).toBe('Uncategorized');
        expect(coffee?.memberInitial).toBe('?');
        expect(coffee?.memberDisplayName).toBe('Former member');
      }

      // Budgets shows $100 allocated spending
      const budgetsResult = getBudgetProgressForPeriod(
        {
          householdId: 'h1',
          referenceDate: { year: 2026, month: 2, day: 10 },
          budgetResetDay: 1,
        },
        testDb.db,
      );
      expect(budgetsResult.ok).toBe(true);
      if (budgetsResult.ok) {
        expect(budgetsResult.value.items[0]?.spentCents).toBe(10000);
      }
    } finally {
      testDb.close();
    }
  });

  it('resolves month-end loan due dates, skips paid-off loans, and persists dismissal', () => {
    const testDb = createTestSqliteDb();
    try {
      const now = new Date(2026, 1, 25, 12, 0, 0).getTime();
      testDb.db
        .insert(households)
        .values({
          id: H1_ID,
          name: 'Miller Family',
          baseCurrency: 'USD',
          budgetResetDay: 1,
          inviteCode: 'ABCD23',
          inviteCodeUpdatedAtMs: now,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        })
        .run();

      testDb.db
        .insert(loans)
        .values([
          {
            id: L_PAID_ID,
            householdId: H1_ID,
            name: 'Paid Off',
            lender: null,
            icon: '✅',
            originalPrincipalCents: 10000,
            interestRateBps: null,
            minimumPaymentCents: 5000,
            dueDayOfMonth: 26,
            reminderDismissedMonth: null,
            createdAtMs: now,
            updatedAtMs: now,
            deletedAtMs: null,
          },
          {
            id: L_ACTIVE_ID,
            householdId: H1_ID,
            name: 'Car Note',
            lender: null,
            icon: '🚗',
            originalPrincipalCents: 500000,
            interestRateBps: null,
            minimumPaymentCents: null,
            dueDayOfMonth: 31, // clamps to Feb 28 in 2026
            reminderDismissedMonth: null,
            createdAtMs: now,
            updatedAtMs: now,
            deletedAtMs: null,
          },
        ])
        .run();

      // Pay off l-paid in an earlier month so it has 0 remaining principal
      testDb.db
        .insert(transactions)
        .values({
          id: '44444444-4444-4444-8444-444444444441',
          householdId: H1_ID,
          memberId: M1_ID,
          createdByMemberId: M1_ID,
          categoryId: null,
          loanId: L_PAID_ID,
          type: 'loan_payment',
          amountCents: 10000,
          title: 'Final payoff',
          note: null,
          occurredAtMs: new Date(2026, 0, 15, 12, 0, 0).getTime(),
          hasReceipt: false,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        })
        .run();

      const snap1 = getHomeDashboardSnapshot(
        { currentDate: { year: 2026, month: 2, day: 25 }, selectedOffset: 0 },
        testDb.db,
      );
      expect(snap1.ok).toBe(true);
      if (snap1.ok && snap1.value) {
        expect(snap1.value.loanReminder?.loanId).toBe(L_ACTIVE_ID);
        expect(snap1.value.loanReminder?.dueLabel).toBe('due Feb 28');
        expect(snap1.value.loanReminder?.minimumPaymentCents).toBeNull();
      }

      const dismissResult = dismissLoanReminder(
        { householdId: H1_ID, loanId: L_ACTIVE_ID, monthKey: '2026-02' },
        testDb.db,
      );
      expect(dismissResult.ok).toBe(true);
      expect(useAppStore.getState().dataRevision).toBe(1);

      const snap2 = getHomeDashboardSnapshot(
        { currentDate: { year: 2026, month: 2, day: 25 }, selectedOffset: 0 },
        testDb.db,
      );
      expect(snap2.ok).toBe(true);
      if (snap2.ok && snap2.value) {
        expect(snap2.value.loanReminder).toBeNull();
      }
    } finally {
      testDb.close();
    }
  });
});
