/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockDismissLoanReminder = jest.fn((_input: unknown) => ({ ok: true, value: {} }));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, navigate: mockNavigate, replace: mockReplace }),
  useFocusEffect: jest.fn(),
}));

const mockUseHomeDashboard = jest.fn();
jest.mock('../../src/features/home/use-home-dashboard', () => ({
  useHomeDashboard: () => mockUseHomeDashboard(),
}));

jest.mock('../../src/features/home/actions', () => ({
  dismissLoanReminder: (input: unknown) => mockDismissLoanReminder(input),
}));

import HomeDashboardScreen from '../../src/app/(tabs)/index';
import { useAppStore } from '../../src/store/app-store';

const basePeriod = {
  offset: 0,
  monthKey: '2026-02',
  startMs: new Date(2026, 1, 1, 0, 0, 0, 0).getTime(),
  endMs: new Date(2026, 2, 1, 0, 0, 0, 0).getTime(),
  startDate: { year: 2026, month: 2, day: 1 },
  endDateInclusive: { year: 2026, month: 2, day: 28 },
  label: 'February 2026',
  rangeLabel: 'Feb 1 to Feb 28',
};

describe('HomeDashboardScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.setState({
      isQuickAddOpen: false,
      quickAddStubContext: 'default',
      selectedPeriodOffset: 0,
      dataRevision: 0,
    });
  });

  it('renders loading skeleton while loading', async () => {
    mockUseHomeDashboard.mockReturnValue({
      loadState: 'loading',
      snapshot: null,
      error: null,
      refreshing: false,
      refresh: jest.fn(),
      retry: jest.fn(),
    });

    await render(<HomeDashboardScreen />);
    expect(screen.getByTestId('home-loading-skeleton')).toBeOnTheScreen();
  });

  it('renders explicit validation error when reset day is corrupt', async () => {
    mockUseHomeDashboard.mockReturnValue({
      loadState: 'validation_error',
      snapshot: null,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid reset day 99' },
      refreshing: false,
      refresh: jest.fn(),
      retry: jest.fn(),
    });

    await render(<HomeDashboardScreen />);
    expect(screen.getByTestId('home-validation-error')).toBeOnTheScreen();
    expect(screen.getByText('Invalid household settings')).toBeOnTheScreen();
  });

  it('renders SQLite retry card on error', async () => {
    const retry = jest.fn();
    mockUseHomeDashboard.mockReturnValue({
      loadState: 'error',
      snapshot: null,
      error: { code: 'SQLITE_ERROR', message: 'Disk read error' },
      refreshing: false,
      refresh: jest.fn(),
      retry,
    });

    await render(<HomeDashboardScreen />);
    expect(screen.getByTestId('home-sqlite-error')).toBeOnTheScreen();
    fireEvent.press(screen.getByText('Retry'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('renders populated Home dashboard, opens period picker, dismisses loan banner, and previews transaction', async () => {
    mockUseHomeDashboard.mockReturnValue({
      loadState: 'ready',
      error: null,
      refreshing: false,
      refresh: jest.fn(),
      retry: jest.fn(),
      snapshot: {
        household: {
          id: 'h1',
          name: 'Miller Family',
          baseCurrency: 'USD',
          budgetResetDay: 15,
          inviteCode: 'ABCD23',
        },
        members: [
          { id: 'm1', displayName: 'Alex', avatarColor: '#3B28CC' },
        ],
        periods: [
          basePeriod,
          { ...basePeriod, offset: -1, monthKey: '2026-01', label: 'January 2026' },
        ],
        selectedPeriod: basePeriod,
        totalBudgetedCents: 0,
        periodIncomeCents: 680000,
        totalOutflowCents: 345000,
        heroBasis: 'income',
        budgetTargetCents: 680000,
        safeToSpendCents: 155000,
        isOver: false,
        progressRatio: 0.69,
        envelopeSummary: {
          leftInEnvelopesCents: 155000,
          readyToAssignCents: 180000,
          isEnvelopeModeActive: true,
        },
        loanReminder: {
          loanId: 'l1',
          name: 'Car Loan',
          icon: '🚗',
          minimumPaymentCents: 35000,
          dueLabel: 'due Today',
          dueMs: Date.now(),
        },
        alerts: [
          {
            id: 'loan-l1',
            kind: 'loan_due',
            title: 'Car Loan',
            subtitle: 'due Today',
            icon: '🚗',
            loanId: 'l1',
          },
        ],
        recentTransactions: [
          {
            id: 'tx1',
            type: 'expense',
            amountCents: 4525,
            title: 'Trader Joes',
            note: 'Weekly groceries',
            occurredAtMs: Date.now(),
            dateLabel: 'Today',
            hasReceipt: true,
            icon: '🛒',
            categoryOrLoanLabel: 'Groceries',
            memberInitial: 'A',
            memberDisplayName: 'Alex',
            memberColor: '#3B28CC',
          },
        ],
      },
    });

    await render(<HomeDashboardScreen />);

    expect(screen.getByTestId('home-safe-to-spend-value')).toHaveTextContent('$1,550.00');
    expect(screen.getByTestId('home-income-pill-value')).toHaveTextContent('+$6,800.00');
    expect(screen.getByTestId('home-expenses-pill-value')).toHaveTextContent('-$3,450.00');
    expect(screen.getByTestId('home-period-range-caption')).toHaveTextContent('Feb 1 to Feb 28');
    expect(screen.getByTestId('home-loan-reminder-banner')).toBeOnTheScreen();
    expect(screen.getByTestId('home-alerts-button-dot')).toBeOnTheScreen();

    // Hamburger opens Family Hub
    await fireEvent.press(screen.getByTestId('home-menu-button'));
    expect(mockPush).toHaveBeenCalledWith('/family-hub');

    // Bell opens HomeAlertsSheet
    await fireEvent.press(screen.getByTestId('home-alerts-button'));
    expect(screen.getByTestId('home-alerts-sheet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('home-alerts-close'));

    // Open period picker and select previous period
    await fireEvent.press(screen.getByTestId('home-period-pill'));
    const janOption = await screen.findByText('January 2026');
    await fireEvent.press(janOption);
    expect(useAppStore.getState().selectedPeriodOffset).toBe(-1);

    // Dismiss loan reminder
    await fireEvent.press(screen.getByText('Dismiss'));
    expect(mockDismissLoanReminder).toHaveBeenCalledWith({
      householdId: 'h1',
      loanId: 'l1',
      monthKey: '2026-02',
    });

    // Pay loan opens QuickAdd in loan_banner mode
    await fireEvent.press(screen.getByText('Pay'));
    expect(useAppStore.getState().isQuickAddOpen).toBe(true);
    expect(useAppStore.getState().quickAddStubContext).toBe('loan_banner');

    // Tap transaction to open global TransactionDetailSheet
    await fireEvent.press(screen.getByTestId('recent-tx-tx1'));
    expect(useAppStore.getState().activeDetailTransactionId).toBe('tx1');
  });
});
