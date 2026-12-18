/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
}));

const mockUseBudgetsDashboard = jest.fn();
jest.mock('../../src/features/budgets/use-budgets-dashboard', () => ({
  useBudgetsDashboard: () => mockUseBudgetsDashboard(),
}));

import BudgetsScreen from '../../src/app/(tabs)/budgets';
import { type BudgetsScreenSnapshot } from '../../src/features/budgets/queries';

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

function makeSnapshot(overrides: Partial<BudgetsScreenSnapshot> = {}): BudgetsScreenSnapshot {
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
    periods: [basePeriod],
    selectedPeriod: basePeriod,
    selectedOffset: 0,
    cycleDaysRemaining: 25,
    budgetedSpentCents: 0,
    totalAllocatedCents: 0,
    summaryProgressRatio: 0,
    budgetItems: [],
    unbudgetedItems: [],
    expenseCategories: [
      {
        id: 'cat-1',
        householdId: 'hh-1',
        name: 'Groceries',
        kind: 'expense',
        icon: '🛒',
        colorToken: '#34A853',
        isDefault: true,
        isLoanEnvelope: false,
        sortOrder: 0,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        deletedAtMs: null,
      },
    ],
    copyableFromPrevCount: 0,
    sourceMonthKey: '2026-11',
    alertBanner: null,
    ...overrides,
  };
}

function makeHookValue(overrides: Record<string, unknown> = {}) {
  return {
    loadState: 'ready',
    snapshot: makeSnapshot(),
    error: null,
    refreshing: false,
    currentDate: { year: 2026, month: 12, day: 6 },
    modalState: { type: 'closed' },
    detailTransactions: [],
    detailBudget: null,
    formError: null,
    categoryFormError: null,
    isSubmitting: false,
    refresh: jest.fn(),
    retry: jest.fn(),
    setSelectedPeriodOffset: jest.fn(),
    openPeriodPicker: jest.fn(),
    openDetail: jest.fn(),
    openCreateForm: jest.fn(),
    openEditForm: jest.fn(),
    openCategoryForm: jest.fn(),
    closeCategoryForm: jest.fn(),
    closeModal: jest.fn(),
    saveBudget: jest.fn(() => true),
    deleteBudget: jest.fn(() => true),
    copyFromLastMonth: jest.fn(),
    dismissAlertBanner: jest.fn(),
    saveCategory: jest.fn(() => true),
    ...overrides,
  };
}

describe('BudgetsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders loading state', async () => {
    mockUseBudgetsDashboard.mockReturnValue(makeHookValue({ loadState: 'loading', snapshot: null }));
    await render(<BudgetsScreen />);
    expect(screen.getByText('Loading category spending caps...')).toBeOnTheScreen();
  });

  it('renders retry error state', async () => {
    const retry = jest.fn();
    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        loadState: 'error',
        snapshot: null,
        error: { code: 'SQLITE_ERROR', message: 'Disk full' },
        retry,
      }),
    );
    await render(<BudgetsScreen />);
    expect(screen.getByText('Disk full')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Retry'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('renders zero-budget empty state with Copy from last month and unbudgeted spending', async () => {
    const copyFromLastMonth = jest.fn();
    const openCreateForm = jest.fn();

    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        snapshot: makeSnapshot({
          copyableFromPrevCount: 2,
          unbudgetedItems: [
            {
              category: {
                id: 'cat-2',
                householdId: 'hh-1',
                name: 'Kids',
                kind: 'expense',
                icon: '🧸',
                colorToken: '#EC4899',
                isDefault: true,
                isLoanEnvelope: false,
                sortOrder: 1,
                createdAtMs: 1000,
                updatedAtMs: 1000,
                deletedAtMs: null,
              },
              spentCents: 5000,
            },
          ],
        }),
        copyFromLastMonth,
        openCreateForm,
      }),
    );

    await render(<BudgetsScreen />);
    expect(screen.getByText('$0.00 of $0.00 allocated')).toBeOnTheScreen();
    expect(screen.getByText('Unbudgeted spending')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Copy from last month'));
    expect(copyFromLastMonth).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText('Set budget'));
    expect(openCreateForm).toHaveBeenCalledWith('cat-2');
  });

  it('renders populated budgets, alert banner dismissal, and category press', async () => {
    const dismissAlertBanner = jest.fn();
    const openDetail = jest.fn();
    const budgetItem = {
      budget: {
        id: 'hh-1_cat-1_2026-12',
        householdId: 'hh-1',
        categoryId: 'cat-1',
        monthKey: '2026-12',
        limitCents: 10000,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        deletedAtMs: null,
      },
      category: {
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
      },
      spentCents: 11500,
      limitCents: 10000,
      remainingCents: -1500,
      ratio: 1.15,
      percentUsed: 115,
      status: 'over' as const,
    };

    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        snapshot: makeSnapshot({
          budgetedSpentCents: 11500,
          totalAllocatedCents: 10000,
          summaryProgressRatio: 1,
          budgetItems: [budgetItem],
          alertBanner: { tier: 'over', affectedCount: 1 },
        }),
        dismissAlertBanner,
        openDetail,
      }),
    );

    await render(<BudgetsScreen />);
    expect(screen.getByText('Budget alert: 1 at or over limit')).toBeOnTheScreen();
    expect(screen.getByText('Over budget')).toBeOnTheScreen();
    expect(screen.getByText('$15.00 over')).toBeOnTheScreen();
    expect(screen.getByText('115% used')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Dismiss budget alert'));
    expect(dismissAlertBanner).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText('Groceries'));
    expect(openDetail).toHaveBeenCalledWith('hh-1_cat-1_2026-12');
  });

  it('supports inline Delete confirmation in BudgetDetailSheet', async () => {
    const deleteBudget = jest.fn(() => true);
    const detailBudget = {
      budget: {
        id: 'hh-1_cat-1_2026-12',
        householdId: 'hh-1',
        categoryId: 'cat-1',
        monthKey: '2026-12',
        limitCents: 10000,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        deletedAtMs: null,
      },
      category: {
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
      },
      spentCents: 0,
      limitCents: 10000,
      remainingCents: 10000,
      ratio: 0,
      percentUsed: 0,
      status: 'healthy' as const,
    };

    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        snapshot: makeSnapshot({ budgetItems: [detailBudget] }),
        modalState: { type: 'detail', budgetId: 'hh-1_cat-1_2026-12' },
        detailBudget,
        detailTransactions: [],
        deleteBudget,
      }),
    );

    await render(<BudgetsScreen />);
    expect(screen.getByText('No expenses in this category yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Delete budget'));
    await fireEvent.press(screen.getByLabelText('Confirm Delete'));
    expect(deleteBudget).toHaveBeenCalledWith('hh-1_cat-1_2026-12');
  });

  it('preserves draft amount across CategoryFormModal handoff', async () => {
    const saveCategory = jest.fn(() => true);
    mockUseBudgetsDashboard.mockReturnValue(
      makeHookValue({
        modalState: {
          type: 'category_form',
          returnDraftAmountText: '250.00',
          previousCategoryId: 'cat-1',
        },
        saveCategory,
      }),
    );

    await render(<BudgetsScreen />);
    await fireEvent.changeText(screen.getByLabelText('Category name'), 'Pet Care');
    await fireEvent.press(screen.getByText('Save Category'));
    expect(saveCategory).toHaveBeenCalledWith({
      name: 'Pet Care',
      icon: '🛍️',
      colorToken: '#3B82F6',
      returnDraftAmountText: '250.00',
    });
  });
});
