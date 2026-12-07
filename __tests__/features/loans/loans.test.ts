/// <reference types="jest" />
import * as schema from '../../../src/db/schema';
import {
  computePayoffPercent,
  formatLoanDueDate,
  resolveLoanCycleDueInfo,
} from '../../../src/features/loans/calculations';
import {
  formatAprLabel,
  formatBpsForInput,
  formatCentsForInput,
  parseAprPercentToBps,
  parseCurrencyInputToCents,
  parseOptionalCurrencyInputToCents,
} from '../../../src/features/loans/form-parsers';
import {
  deleteLoanAndRefresh,
  logLoanPayment,
  resolveActorMemberId,
  saveLoanFromForm,
} from '../../../src/features/loans/actions';
import {
  getLoanDetailSnapshot,
  getLoansDashboardSnapshot,
} from '../../../src/features/loans/queries';
import { createLoan, softDeleteLoan, updateLoan } from '../../../src/features/loans/repository';
import { createTransaction } from '../../../src/features/transactions/repository';
import { getBudgetPeriodWindow } from '../../../src/lib/period';
import { generateUuid } from '../../../src/lib/uuid';
import { useAppStore } from '../../../src/store/app-store';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

function seedTestHousehold(dbInstance: ReturnType<typeof createTestSqliteDb>['db']) {
  const householdId = generateUuid();
  const memberId = generateUuid();
  const now = 1_700_000_000_000;

  dbInstance
    .insert(schema.households)
    .values({
      id: householdId,
      name: 'Smith Family',
      baseCurrency: 'USD',
      budgetResetDay: 1,
      inviteCode: 'ABC123',
      inviteCodeUpdatedAtMs: now,
      createdAtMs: now,
      updatedAtMs: now,
      deletedAtMs: null,
    })
    .run();

  dbInstance
    .insert(schema.members)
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

  return { householdId, memberId };
}

describe('Loans calculations & form parsers', () => {
  test('computePayoffPercent enforces 99% cap while remaining > 0 and 100% when 0', () => {
    // $10,000 loan with $9,960 paid -> 99% capped, $40 remaining
    expect(computePayoffPercent(1_000_000, 996_000)).toEqual({
      remainingPrincipalCents: 4_000,
      payoffPercent: 99,
    });
    // Exact payoff
    expect(computePayoffPercent(1_000_000, 1_000_000)).toEqual({
      remainingPrincipalCents: 0,
      payoffPercent: 100,
    });
    // Overpayment clamps remaining at 0
    expect(computePayoffPercent(1_000_000, 1_010_000)).toEqual({
      remainingPrincipalCents: 0,
      payoffPercent: 100,
    });
  });

  test('resolveLoanCycleDueInfo clamps month-end due days and handles cross-year & 7-day window', () => {
    // Feb 2026 (non-leap) with dueDayOfMonth = 31 -> clamps to Feb 28
    const febWindow = getBudgetPeriodWindow({ year: 2026, month: 2, day: 21 }, 1);
    const dueSoon = resolveLoanCycleDueInfo({
      dueDayOfMonth: 31,
      window: febWindow,
      currentDate: { year: 2026, month: 2, day: 21 },
      originalPrincipalCents: 1_200_000,
      paidPrincipalCents: 0,
      paidThisCycleCents: 0,
    });
    expect(dueSoon.cycleDueDate).toEqual({ year: 2026, month: 2, day: 28 });
    expect(dueSoon.dueStatus).toBe('due_soon');

    // Leap year Feb 2028 -> clamps to Feb 29
    const leapFebWindow = getBudgetPeriodWindow({ year: 2028, month: 2, day: 20 }, 1);
    const leapDue = resolveLoanCycleDueInfo({
      dueDayOfMonth: 31,
      window: leapFebWindow,
      currentDate: { year: 2028, month: 2, day: 20 },
      originalPrincipalCents: 1_200_000,
      paidPrincipalCents: 0,
      paidThisCycleCents: 0,
    });
    expect(leapDue.cycleDueDate).toEqual({ year: 2028, month: 2, day: 29 });

    // Cross-year billing window: budgetResetDay = 15 in Dec 2026 -> Jan 5, 2027 due date
    const decWindow = getBudgetPeriodWindow({ year: 2026, month: 12, day: 20 }, 15);
    const crossYear = resolveLoanCycleDueInfo({
      dueDayOfMonth: 5,
      window: decWindow,
      currentDate: { year: 2026, month: 12, day: 20 },
      originalPrincipalCents: 500_000,
      paidPrincipalCents: 0,
      paidThisCycleCents: 0,
    });
    expect(crossYear.cycleDueDate).toEqual({ year: 2027, month: 1, day: 5 });
    expect(formatLoanDueDate(crossYear.cycleDueDate, { year: 2026, month: 12, day: 20 })).toBe(
      'Jan 5, 2027',
    );
    expect(formatLoanDueDate({ year: 2026, month: 12, day: 28 }, { year: 2026, month: 12, day: 20 })).toBe(
      'Dec 28',
    );
  });

  test('form-parsers parse currency, JPY, and APR bps cleanly without float drift', () => {
    expect(parseCurrencyInputToCents('$12,000.50', 'USD')).toEqual({ ok: true, value: 1_200_050 });
    expect(parseCurrencyInputToCents('19.99', 'USD')).toEqual({ ok: true, value: 1_999 });
    expect(parseCurrencyInputToCents('42000', 'JPY')).toEqual({ ok: true, value: 42_000 });
    expect(parseCurrencyInputToCents('420.5', 'JPY').ok).toBe(false);
    expect(parseOptionalCurrencyInputToCents('   ', 'USD')).toEqual({ ok: true, value: null });

    expect(formatCentsForInput(42_000, 'USD')).toBe('420');
    expect(formatCentsForInput(42_050, 'USD')).toBe('420.50');
    expect(formatCentsForInput(420, 'JPY')).toBe('420');
    expect(formatCentsForInput(null, 'USD')).toBe('');

    expect(parseAprPercentToBps('5.49%')).toEqual({ ok: true, value: 549 });
    expect(parseAprPercentToBps('0')).toEqual({ ok: true, value: 0 });
    expect(parseAprPercentToBps('100')).toEqual({ ok: true, value: 10_000 });
    expect(parseAprPercentToBps('')).toEqual({ ok: true, value: null });
    expect(parseAprPercentToBps('5.499').ok).toBe(false);
    expect(parseAprPercentToBps('100.01').ok).toBe(false);

    expect(formatBpsForInput(650)).toBe('6.5');
    expect(formatAprLabel(0)).toBe('0%');
    expect(formatAprLabel(null)).toBe('Not set');
  });
});

describe('Loans repository, queries, and actions (SQLite)', () => {
  let handle: ReturnType<typeof createTestSqliteDb>;

  beforeEach(() => {
    useAppStore.getState().resetSessionUi();
    handle = createTestSqliteDb();
  });

  afterEach(() => {
    handle.close();
  });

  test('repository normalizes blank lender to null and enforces bounds', () => {
    const { householdId } = seedTestHousehold(handle.db);

    const blankLenderLoan = createLoan(
      {
        householdId,
        name: 'Car Loan',
        lender: '   ',
        originalPrincipalCents: 1_200_000,
        dueDayOfMonth: 15,
      },
      handle.db,
    );
    expect(blankLenderLoan.ok).toBe(true);
    if (!blankLenderLoan.ok) return;
    expect(blankLenderLoan.value.lender).toBeNull();

    const tooLongLender = createLoan(
      {
        householdId,
        name: 'Car Loan',
        lender: 'a'.repeat(121),
        originalPrincipalCents: 1_200_000,
        dueDayOfMonth: 15,
      },
      handle.db,
    );
    expect(tooLongLender.ok).toBe(false);

    const tooHighApr = updateLoan(
      {
        householdId,
        loanId: blankLenderLoan.value.id,
        interestRateBps: 10_001,
      },
      handle.db,
    );
    expect(tooHighApr.ok).toBe(false);
  });

  test('dashboard snapshot sorts 3 tiers, includes soft-deleted loan payments in Paid this month, and handles former members', () => {
    const { householdId: hhId, memberId } = seedTestHousehold(handle.db);

    // 1. Overdue loan (due day 5, current date Dec 10)
    const overdueRes = createLoan(
      {
        householdId: hhId,
        name: 'Student Loan',
        originalPrincipalCents: 500_000,
        dueDayOfMonth: 5,
      },
      handle.db,
    );
    // 2. Due soon & paid this cycle loan (due day 12)
    const paidCycleRes = createLoan(
      {
        householdId: hhId,
        name: 'Car Loan',
        originalPrincipalCents: 1_200_000,
        minimumPaymentCents: 42_000,
        dueDayOfMonth: 12,
      },
      handle.db,
    );
    // 3. Paid off loan
    const paidOffRes = createLoan(
      {
        householdId: hhId,
        name: 'Couch',
        originalPrincipalCents: 100_000,
        dueDayOfMonth: 20,
      },
      handle.db,
    );
    // 4. Soft-deleted loan with payment in current period
    const deletedRes = createLoan(
      {
        householdId: hhId,
        name: 'Old Loan',
        originalPrincipalCents: 200_000,
        dueDayOfMonth: 8,
      },
      handle.db,
    );

    if (!overdueRes.ok || !paidCycleRes.ok || !paidOffRes.ok || !deletedRes.ok) {
      throw new Error('Failed to seed loans');
    }

    const dec10Ms = new Date(2026, 11, 10, 12, 0, 0, 0).getTime();

    logLoanPayment(
      {
        householdId: hhId,
        loanId: paidCycleRes.value.id,
        loanName: paidCycleRes.value.name,
        amountCents: 42_000,
        memberId,
        isExtraPrincipal: false,
        occurredAtMs: dec10Ms,
        uid: 'uid-1',
      },
      handle.db,
    );
    logLoanPayment(
      {
        householdId: hhId,
        loanId: paidOffRes.value.id,
        loanName: paidOffRes.value.name,
        amountCents: 100_000,
        memberId,
        isExtraPrincipal: false,
        occurredAtMs: dec10Ms,
        uid: 'uid-1',
      },
      handle.db,
    );
    createTransaction(
      {
        householdId: hhId,
        actorMemberId: memberId,
        memberId,
        type: 'loan_payment',
        categoryId: null,
        loanId: deletedRes.value.id,
        amountCents: 25_000,
        title: 'Old Loan',
        note: null,
        occurredAtMs: dec10Ms,
      },
      handle.db,
    );
    softDeleteLoan({ householdId: hhId, loanId: deletedRes.value.id }, handle.db);

    const snapRes = getLoansDashboardSnapshot(
      { currentDate: { year: 2026, month: 12, day: 10 }, householdId: hhId },
      handle.db,
    );
    expect(snapRes.ok).toBe(true);
    if (!snapRes.ok || !snapRes.value) return;

    expect(snapRes.value.loans.map((l) => l.loan.name)).toEqual([
      'Student Loan',
      'Car Loan',
      'Couch',
    ]);
    expect(snapRes.value.loans.map((l) => l.dueStatus)).toEqual([
      'overdue',
      'paid_this_cycle',
      'paid_off',
    ]);
    // Paid this month includes 42_000 + 100_000 + 25_000 (from soft-deleted loan) = 167_000
    expect(snapRes.value.summary.paidThisMonthCents).toBe(167_000);
    // Total remaining excludes soft-deleted loan: 500_000 + (1_200_000 - 42_000) + 0 = 1_658_000
    expect(snapRes.value.summary.totalRemainingCents).toBe(1_658_000);

    // Detail snapshot
    const detailRes = getLoanDetailSnapshot(
      {
        householdId: hhId,
        loanId: paidCycleRes.value.id,
        currentDate: { year: 2026, month: 12, day: 10 },
      },
      handle.db,
    );
    expect(detailRes.ok).toBe(true);
    if (!detailRes.ok || !detailRes.value) return;
    expect(detailRes.value.recentPayments).toHaveLength(1);
    expect(detailRes.value.recentPayments[0]?.memberName).toBe('Alex');
  });

  test('resolveActorMemberId never falls back when signed-in uid is not a household member', () => {
    const { householdId } = seedTestHousehold(handle.db);

    // Null uid (pre-auth local dev) falls back to first member
    const devRes = resolveActorMemberId(
      { householdId, uid: null },
      handle.db,
    );
    expect(devRes.ok).toBe(true);

    // Unknown signed-in uid -> FORBIDDEN
    const unknownRes = resolveActorMemberId(
      { householdId, uid: 'uid-intruder' },
      handle.db,
    );
    expect(unknownRes.ok).toBe(false);
    if (!unknownRes.ok) {
      expect(unknownRes.error.code).toBe('FORBIDDEN');
    }

    // saveLoanFromForm & deleteLoanAndRefresh return NOT_FOUND for missing loanId
    const missingEdit = saveLoanFromForm(
      {
        householdId,
        loanId: 'non-existent',
        name: 'Car Loan',
        lender: null,
        icon: '🚗',
        originalPrincipalCents: 100_000,
        minimumPaymentCents: null,
        interestRateBps: null,
        dueDayOfMonth: 10,
        uid: 'uid-1',
      },
      handle.db,
    );
    expect(missingEdit.ok).toBe(false);
    if (!missingEdit.ok) {
      expect(missingEdit.error.code).toBe('NOT_FOUND');
    }

    const missingDelete = deleteLoanAndRefresh(
      {
        householdId,
        loanId: 'non-existent',
        uid: 'uid-1',
      },
      handle.db,
    );
    expect(missingDelete.ok).toBe(false);
    if (!missingDelete.ok) {
      expect(missingDelete.error.code).toBe('NOT_FOUND');
    }
  });
});
