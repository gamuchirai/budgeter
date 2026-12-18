/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
}));

const mockUseLoansDashboard = jest.fn();
jest.mock('../../src/features/loans/use-loans-dashboard', () => ({
  useLoansDashboard: () => mockUseLoansDashboard(),
}));

import LoansScreen from '../../src/app/(tabs)/loans';
import { LoanDetailSheet } from '../../src/features/loans/components/LoanDetailSheet';
import { LoanFormModal } from '../../src/features/loans/components/LoanFormModal';
import type {
  LoanCardItem,
  LoanDetailSnapshot,
  LoansDashboardSnapshot,
} from '../../src/features/loans/queries';

const baseWindow = {
  startMs: new Date(2026, 11, 1, 0, 0, 0, 0).getTime(),
  endMs: new Date(2027, 0, 1, 0, 0, 0, 0).getTime(),
  monthKey: '2026-12',
  startDate: { year: 2026, month: 12, day: 1 },
  endDateInclusive: { year: 2026, month: 12, day: 31 },
  label: 'December 2026',
  rangeLabel: 'Dec 1 to Dec 31',
};

function makeLoanItem(overrides: Partial<LoanCardItem> = {}): LoanCardItem {
  return {
    loan: {
      id: 'loan-1',
      householdId: 'hh-1',
      name: 'Car Loan',
      lender: 'Chase Auto',
      icon: '🚗',
      originalPrincipalCents: 1_200_000,
      interestRateBps: 549,
      minimumPaymentCents: 42_000,
      dueDayOfMonth: 15,
      reminderDismissedMonth: null,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    },
    paidPrincipalCents: 300_000,
    remainingPrincipalCents: 900_000,
    paidThisCycleCents: 0,
    payoffPercent: 25,
    cycleDueDate: { year: 2026, month: 12, day: 15 },
    nextCycleDueDate: { year: 2027, month: 1, day: 15 },
    dueDateMs: new Date(2026, 11, 15, 0, 0, 0, 0).getTime(),
    dueStatus: 'due_soon',
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<LoansDashboardSnapshot> = {}): LoansDashboardSnapshot {
  return {
    household: {
      id: 'hh-1',
      name: 'Family',
      baseCurrency: 'USD',
      budgetResetDay: 1,
      inviteCode: 'ABC123',
      inviteCodeUpdatedAtMs: 1000,
      envelopeModeEnabledAtMs: null,
      loanEnvelopeCategoryId: null,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    },
    members: [],
    window: baseWindow,
    summary: {
      totalRemainingCents: 900_000,
      totalOriginalCents: 1_200_000,
      paidThisMonthCents: 42_000,
      summaryProgressRatio: 0.25,
    },
    loans: [makeLoanItem()],
    ...overrides,
  };
}

function makeHookValue(overrides: Record<string, unknown> = {}) {
  return {
    loadState: 'ready',
    snapshot: makeSnapshot(),
    error: null,
    refreshing: false,
    currentDate: { year: 2026, month: 12, day: 10 },
    modalState: { type: 'closed' },
    detailSnapshot: null,
    editingLoanItem: null,
    formError: null,
    isSubmitting: false,
    refresh: jest.fn(),
    retry: jest.fn(),
    openCreateForm: jest.fn(),
    openDetail: jest.fn(),
    openEditFromDetail: jest.fn(),
    openLogPayment: jest.fn(),
    closeModal: jest.fn(),
    saveLoan: jest.fn(() => true),
    deleteLoan: jest.fn(() => true),
    ...overrides,
  };
}

describe('LoansScreen & Loan modals', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders no household state and hides add loan button', async () => {
    mockUseLoansDashboard.mockReturnValue(makeHookValue({ snapshot: null }));
    await render(<LoansScreen />);
    expect(screen.getByText('No household set up yet')).toBeTruthy();
    expect(screen.queryByTestId('loans-add-button')).toBeNull();
  });

  test('renders SQLite error card with Retry button', async () => {
    const retry = jest.fn();
    mockUseLoansDashboard.mockReturnValue(
      makeHookValue({
        loadState: 'error',
        snapshot: null,
        error: { code: 'SQLITE_ERROR', message: 'Disk read failed' },
        retry,
      }),
    );
    await render(<LoansScreen />);
    expect(screen.getByText('Unable to load loans')).toBeTruthy();
    await fireEvent.press(screen.getByText('Retry'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test('renders empty loans state with Add your first loan', async () => {
    const openCreateForm = jest.fn();
    mockUseLoansDashboard.mockReturnValue(
      makeHookValue({
        snapshot: makeSnapshot({
          loans: [],
          summary: {
            totalRemainingCents: 0,
            totalOriginalCents: 0,
            paidThisMonthCents: 0,
            summaryProgressRatio: 0,
          },
        }),
        openCreateForm,
      }),
    );
    await render(<LoansScreen />);
    expect(screen.getByText('No loans tracked yet')).toBeTruthy();
    await fireEvent.press(screen.getByText('Add your first loan'));
    expect(openCreateForm).toHaveBeenCalledTimes(1);
  });

  test('renders loan cards with Due soon, Overdue, Paid Off states and triggers Log Payment', async () => {
    const openLogPayment = jest.fn();
    const openDetail = jest.fn();
    const overdueItem = makeLoanItem({
      loan: { ...makeLoanItem().loan, id: 'loan-2', name: 'Student Loan', lender: null },
      dueStatus: 'overdue',
    });
    const paidOffItem = makeLoanItem({
      loan: { ...makeLoanItem().loan, id: 'loan-3', name: 'Couch', lender: null },
      remainingPrincipalCents: 0,
      payoffPercent: 100,
      dueStatus: 'paid_off',
    });

    mockUseLoansDashboard.mockReturnValue(
      makeHookValue({
        snapshot: makeSnapshot({
          loans: [makeLoanItem(), overdueItem, paidOffItem],
        }),
        openLogPayment,
        openDetail,
      }),
    );

    await render(<LoansScreen />);
    expect(screen.getByText('Loans')).toBeTruthy();
    expect(screen.getByText('Due soon')).toBeTruthy();
    expect(screen.getByText('Overdue')).toBeTruthy();
    expect(screen.getByText('Paid Off')).toBeTruthy();
    expect(screen.getByText('Paid in full')).toBeTruthy();
    expect(screen.getAllByText('25% paid off').length).toBeGreaterThanOrEqual(1);

    await fireEvent.press(screen.getAllByText('Log Payment')[0]);
    expect(openLogPayment).toHaveBeenCalledWith('loan-1');

    await fireEvent.press(screen.getByLabelText('Car Loan loan details'));
    expect(openDetail).toHaveBeenCalledWith('loan-1');
  });

  test('LoanFormModal submits loan fields and due day stepper', async () => {
    const onSave = jest.fn(() => true);
    await render(
      <LoanFormModal
        visible
        mode="create"
        editingItem={null}
        currencyCode="USD"
        error={null}
        isSubmitting={false}
        onSave={onSave}
        onClose={jest.fn()}
      />,
    );

    await fireEvent.changeText(screen.getByLabelText('Loan Name'), 'Auto Loan');
    await fireEvent.changeText(screen.getByLabelText('Lender'), 'Credit Union');
    await fireEvent.changeText(screen.getByLabelText('Original Principal'), '15000');
    await fireEvent.changeText(screen.getByLabelText('Minimum Monthly Payment'), '350');
    await fireEvent.changeText(screen.getByLabelText('APR percent'), '4.25');
    await fireEvent.press(screen.getByLabelText('Increase due day'));
    await fireEvent.press(screen.getByLabelText('Add Loan'));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Auto Loan',
        lender: 'Credit Union',
        originalPrincipalText: '15000',
        minimumPaymentText: '350',
        aprText: '4.25',
        dueDayOfMonth: 2,
      }),
    );
  });

  test('LoanDetailSheet shows terms, recent payments, and inline delete confirmation', async () => {
    const onDelete = jest.fn();
    const onEdit = jest.fn();
    const detail: LoanDetailSnapshot = {
      household: makeSnapshot().household,
      window: baseWindow,
      item: makeLoanItem({
        loan: { ...makeLoanItem().loan, interestRateBps: 0 },
      }),
      recentPayments: [
        {
          id: 'tx-1',
          title: 'Car Loan (Extra)',
          amountCents: 50_000,
          occurredAtMs: 1000,
          dateLabel: 'Today',
          memberInitial: '?',
          memberColor: '#6B7280',
          memberName: 'Former member',
        },
      ],
    };

    await render(
      <LoanDetailSheet
        visible
        detail={detail}
        currentDate={{ year: 2026, month: 12, day: 10 }}
        isSubmitting={false}
        onLogPayment={jest.fn()}
        onEdit={onEdit}
        onDelete={onDelete}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('0%')).toBeTruthy();
    expect(screen.getByText('Car Loan (Extra)')).toBeTruthy();
    expect(screen.getByText('Today · Former member')).toBeTruthy();

    await fireEvent.press(screen.getByText('Edit Loan'));
    expect(onEdit).toHaveBeenCalledWith('loan-1');

    await fireEvent.press(screen.getByText('Delete Loan'));
    await fireEvent.press(screen.getByText('Confirm Delete'));
    expect(onDelete).toHaveBeenCalledWith('loan-1');
  });

  // covers: AC-6
  it('renders LoanCard status badges, press feedback with plain style object, and hides Log Payment when paid off', async () => {
    const { LoanCard } = require('../../src/features/loans/components/LoanCard');
    const { StyleSheet } = require('react-native');
    const onPressCard = jest.fn();
    const onLogPayment = jest.fn();

    await render(
      <LoanCard
        item={makeLoanItem({ dueStatus: 'overdue' })}
        currencyCode="USD"
        currentDate={{ year: 2026, month: 12, day: 10 }}
        onPressCard={onPressCard}
        onLogPayment={onLogPayment}
      />,
    );

    expect(screen.getByText('Overdue')).toBeOnTheScreen();
    const cardButton = screen.getByRole('button', { name: 'Car Loan loan details' });
    expect(typeof cardButton.props.style).not.toBe('function');
    expect((StyleSheet.flatten(cardButton.props.style) as Record<string, unknown>).opacity).toBe(1);

    await fireEvent(cardButton, 'pressIn');
    expect((StyleSheet.flatten(cardButton.props.style) as Record<string, unknown>).opacity).toBe(0.85);
    await fireEvent(cardButton, 'pressOut');
    expect((StyleSheet.flatten(cardButton.props.style) as Record<string, unknown>).opacity).toBe(1);

    await fireEvent.press(cardButton);
    expect(onPressCard).toHaveBeenCalledWith('loan-1');

    await fireEvent.press(screen.getByRole('button', { name: 'Log Payment' }));
    expect(onLogPayment).toHaveBeenCalledWith('loan-1');

    await render(
      <LoanCard
        item={makeLoanItem({
          remainingPrincipalCents: 0,
          payoffPercent: 100,
          dueStatus: 'paid_off',
        })}
        currencyCode="USD"
        currentDate={{ year: 2026, month: 12, day: 10 }}
        onPressCard={onPressCard}
        onLogPayment={onLogPayment}
      />,
    );

    expect(screen.getByText('Paid Off')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Log Payment' })).toBeNull();
  });
});
