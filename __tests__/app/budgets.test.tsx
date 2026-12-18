/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useRouter: () => ({ push: mockPush, navigate: jest.fn() }),
}));

const mockUseBudgetsDashboard = jest.fn();
jest.mock('../../src/features/budgets/use-budgets-dashboard', () => ({
  useBudgetsDashboard: () => mockUseBudgetsDashboard(),
}));

import BudgetsScreen from '../../src/app/(tabs)/budgets';
import { type EnvelopeSnapshot } from '../../src/features/envelopes/queries';

const basePeriod = {
  offset: 0,
  monthKey: '2026-12',
  startMs: new Date(2026, 11, 1, 0, 0, 0, 0).getTime(),
  endMs: new Date(2027, 0, 1, 0, 0, 0, 0).getTime(),
  startDate: { year: 2026, month: 12, day: 1 },
  endDateInclusive: { year: 2026, month: 12, day: 31 },
  label: 'December 2026',
  rangeLabel: 'Dec 1 to Dec 31',
};

const groceriesCat = {
  id: 'cat-1',
  householdId: 'hh-1',
  name: 'Groceries',
  kind: 'expense' as const,
  icon: '🛒',
  colorToken: '#34A853',
  isDefault: true,
  isLoanEnvelope: false,
  sortOrder: 0,
  createdAtMs: 1000,
  updatedAtMs: 1000,
  deletedAtMs: null,
};

function makeEnvelopeSnapshot(overrides: Partial<EnvelopeSnapshot> = {}): EnvelopeSnapshot {
  return {
    household: {
      id: 'hh-1',
      name: 'Family',
      baseCurrency: 'USD',
      budgetResetDay: 1,
      inviteCode: 'ABC123',
      inviteCodeUpdatedAtMs: 1000,
      envelopeModeEnabledAtMs: 1000,
      loanEnvelopeCategoryId: null,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    },
    periods: [basePeriod],
    selectedPeriod: basePeriod,
    selectedOffset: 0,
    cycleDaysRemaining: 25,
    envelopeModeEnabledAtMs: 1000,
    activeLoanEnvelopeCategoryId: null,
    readyToAssignCents: 50_000,
    leftInEnvelopesCents: 35_000,
    totalCashRemainingCents: 85_000,
    periodIncomeCents: 100_000,
    periodSpentCents: 15_000,
    unassignedSpentCents: 0,
    envelopes: [
      {
        category: groceriesCat,
        splitBasisPoints: 5000,
        carriedOverCents: 0,
        fundedCents: 50_000,
        transfersInCents: 0,
        transfersOutCents: 0,
        transfersNetCents: 0,
        spentCents: 15_000,
        availableCents: 35_000,
        needsCover: false,
        isLoanEnvelope: false,
      },
    ],
    recentTransfers: [],
    ...overrides,
  };
}

function makeHookValue(overrides: Record<string, unknown> = {}) {
  return {
    loadState: 'ready',
    envelopeSnapshot: makeEnvelopeSnapshot(),
    alertBanner: null,
    actorMember: { id: 'mem-1', role: 'admin' },
    error: null,
    refreshing: false,
    currentDate: { year: 2026, month: 12, day: 6 },
    modalState: { type: 'closed' },
    detailEnvelope: null,
    detailTransactions: [],
    categoryFormError: null,
    isSubmitting: false,
    refresh: jest.fn(),
    retry: jest.fn(),
    setSelectedPeriodOffset: jest.fn(),
    openPeriodPicker: jest.fn(),
    openDetail: jest.fn(),
    openCategoryForm: jest.fn(),
    openEditCategoryForm: jest.fn(),
    openSalarySplit: jest.fn(),
    openEnvelopeTransfer: jest.fn(),
    openSplitRules: jest.fn(),
    softDeleteTransfer: jest.fn(),
    closeModal: jest.fn(),
    dismissAlertBanner: jest.fn(),
    saveCategory: jest.fn(() => true),
    ...overrides,
  };
}

describe('BudgetsScreen (Envelopes)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders Envelopes loading state', async () => {
    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({ loadState: 'loading', envelopeSnapshot: null }),
    );
    await render(<BudgetsScreen />);
    expect(screen.getAllByText('Envelopes').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Loading envelope balances...')).toBeOnTheScreen();
  });

  it('opens Family Hub from menu button and Split Rules / Period Picker from overflow menu', async () => {
    const openPeriodPicker = jest.fn();
    const openSplitRules = jest.fn();
    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({ openPeriodPicker, openSplitRules }),
    );
    await render(<BudgetsScreen />);

    await fireEvent.press(screen.getByTestId('envelopes-menu-button'));
    expect(mockPush).toHaveBeenCalledWith('/family-hub');

    await fireEvent.press(screen.getByTestId('envelopes-overflow-button'));
    expect(screen.getByTestId('envelopes-overflow-menu')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('envelopes-menu-period-picker'));
    expect(openPeriodPicker).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('envelopes-overflow-button'));
    await fireEvent.press(screen.getByTestId('envelopes-menu-split-rules'));
    expect(openSplitRules).toHaveBeenCalledTimes(1);
  });

  it('renders retry error state', async () => {
    const retry = jest.fn();
    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        loadState: 'error',
        envelopeSnapshot: null,
        error: { code: 'SQLITE_ERROR', message: 'Disk full' },
        retry,
      }),
    );
    await render(<BudgetsScreen />);
    expect(screen.getByText('Unable to load envelopes')).toBeOnTheScreen();
    expect(screen.getByText('Disk full')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Retry'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('renders unified EnvelopeSummaryCard, EnvelopeCategoryCard list, and + New Envelope CTA without legacy budget copy', async () => {
    const openCategoryForm = jest.fn();
    const openDetail = jest.fn();
    const openEnvelopeTransfer = jest.fn();

    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        envelopeSnapshot: makeEnvelopeSnapshot({
          unassignedSpentCents: 2_500,
          envelopes: [
            {
              category: groceriesCat,
              splitBasisPoints: 5000,
              carriedOverCents: 5_000,
              fundedCents: 10_000,
              transfersInCents: 0,
              transfersOutCents: 0,
              transfersNetCents: 0,
              spentCents: 20_000,
              availableCents: -5_000,
              needsCover: true,
              isLoanEnvelope: false,
            },
          ],
        }),
        openCategoryForm,
        openDetail,
        openEnvelopeTransfer,
      }),
    );

    await render(<BudgetsScreen />);

    expect(screen.getAllByText('Envelopes').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Left in Envelopes')).toBeOnTheScreen();
    expect(screen.getByText('Ready to Assign')).toBeOnTheScreen();
    expect(screen.getByText('$350.00')).toBeOnTheScreen();
    expect(screen.getByText('$500.00')).toBeOnTheScreen();
    expect(screen.getByText('Needs Cover')).toBeOnTheScreen();
    expect(screen.getByText('$50.00 over')).toBeOnTheScreen();
    expect(screen.getByText('Unassigned Spending')).toBeOnTheScreen();

    expect(screen.queryByText('Monthly Budgets')).toBeNull();
    expect(screen.queryByText('No budgets')).toBeNull();
    expect(screen.queryByText('Unbudgeted spending')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'New Envelope' }));
    expect(openCategoryForm).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Cover Groceries' }));
    expect(openEnvelopeTransfer).toHaveBeenCalledWith(null, 'cat-1');
  });

  it('renders and dismisses envelope alert banner', async () => {
    const dismissAlertBanner = jest.fn();
    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        alertBanner: { tier: 'warning', affectedCount: 2 },
        dismissAlertBanner,
      }),
    );

    await render(<BudgetsScreen />);
    expect(screen.getByText('Envelope warning: 2 near limit (80%+)')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Dismiss envelope alert' }));
    expect(dismissAlertBanner).toHaveBeenCalledTimes(1);
  });

  it('renders envelope detail sheet with edit trigger and without Edit Limit or Delete budget', async () => {
    const detailEnvelope = makeEnvelopeSnapshot().envelopes[0];
    const openEditCategoryForm = jest.fn();
    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        modalState: { type: 'detail', categoryId: 'cat-1' },
        detailEnvelope,
        openEditCategoryForm,
        detailTransactions: [
          {
            id: 'tx-1',
            title: 'Fresh Market',
            occurredAtMs: new Date(2026, 11, 6, 12, 0, 0, 0).getTime(),
            amountCents: 15_000,
            hasReceipt: false,
            memberInitial: 'A',
            memberColor: '#3B28CC',
            memberDisplayName: 'Alex',
          },
        ],
      }),
    );

    await render(<BudgetsScreen />);
    expect(screen.getByText('Envelope details')).toBeOnTheScreen();
    expect(screen.getByText('Fresh Market')).toBeOnTheScreen();
    expect(screen.queryByText('Edit Limit')).toBeNull();
    expect(screen.queryByText('Delete budget')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Edit Groceries envelope' }));
    expect(openEditCategoryForm).toHaveBeenCalledWith(detailEnvelope.category);
  });

  it('renders CategoryFormModal in edit mode prefilled with envelope name and saves changes', async () => {
    const saveCategory = jest.fn(() => true);
    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        modalState: {
          type: 'category_form',
          mode: 'edit',
          categoryId: 'cat-1',
          initialName: 'Groceries',
          initialIcon: '🛒',
          initialColorToken: '#34A853',
        },
        saveCategory,
      }),
    );

    await render(<BudgetsScreen />);
    expect(screen.getByText('Edit Envelope')).toBeOnTheScreen();
    const input = screen.getByLabelText('Envelope name');
    expect(input.props.value).toBe('Groceries');

    await fireEvent.changeText(input, 'Food & Market');
    await fireEvent.press(screen.getByRole('button', { name: 'Save Changes' }));
    expect(saveCategory).toHaveBeenCalledWith({
      name: 'Food & Market',
      icon: '🛒',
      colorToken: '#34A853',
    });
  });
});
