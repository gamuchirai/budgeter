/// <reference types="jest" />
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard } from 'react-native';

import { ok, storageErr } from '../../../src/lib/result';
import { useAppStore } from '../../../src/store/app-store';

const mockResolveContext = jest.fn();
const mockListActiveCategories = jest.fn();
const mockGetLatestCategory = jest.fn();
const mockGetTransactionDetail = jest.fn();
const mockCreateTransaction = jest.fn();
const mockUpdateTransaction = jest.fn();
const mockGetLoansDashboardSnapshot = jest.fn();
const mockLogLoanPayment = jest.fn();
const mockFlushOutbox = jest.fn(async (_householdId: string) => ok(undefined));
const mockRefreshCounts = jest.fn();

jest.mock('../../../src/features/transactions/context', () => ({
  resolveActiveHouseholdContext: (uid: unknown) => mockResolveContext(uid),
}));
jest.mock('../../../src/features/categories/repository', () => ({
  listActiveCategories: (householdId: unknown) => mockListActiveCategories(householdId),
}));
jest.mock('../../../src/features/transactions/queries', () => ({
  getLatestCategoryForType: (params: unknown) => mockGetLatestCategory(params),
  getTransactionDetail: (params: unknown) => mockGetTransactionDetail(params),
}));
jest.mock('../../../src/features/transactions/repository', () => ({
  createTransaction: (input: unknown) => mockCreateTransaction(input),
  updateTransaction: (input: unknown) => mockUpdateTransaction(input),
}));
jest.mock('../../../src/features/loans/queries', () => ({
  getLoansDashboardSnapshot: (params: unknown) => mockGetLoansDashboardSnapshot(params),
}));
jest.mock('../../../src/features/loans/actions', () => ({
  logLoanPayment: (params: unknown) => mockLogLoanPayment(params),
}));
jest.mock('../../../src/features/sync/engine', () => ({
  syncEngine: {
    flushOutbox: (householdId: string) => mockFlushOutbox(householdId),
  },
}));
jest.mock('../../../src/features/sync/store', () => ({
  useSyncStore: {
    getState: () => ({
      refreshCountsFromDb: mockRefreshCounts,
    }),
  },
}));

import { QuickAddSheet } from '../../../src/features/transactions/components/QuickAddSheet';

const usdHousehold = {
  id: 'h1',
  name: 'Miller Family',
  baseCurrency: 'USD',
  budgetResetDay: 1,
};

const memberAlex = {
  id: 'm1',
  householdId: 'h1',
  userId: 'u1',
  displayName: 'Alex',
  avatarColor: '#3B28CC',
  role: 'admin',
};

const expenseCat = {
  id: 'c1',
  householdId: 'h1',
  name: 'Groceries',
  kind: 'expense',
  icon: '🛒',
  colorToken: 'emerald',
  sortOrder: 1,
};

describe('QuickAddSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.getState().resetSessionUi();
    mockResolveContext.mockReturnValue(
      ok({
        household: usdHousehold,
        actorMember: memberAlex,
        members: [memberAlex],
      }),
    );
    mockListActiveCategories.mockReturnValue(ok([expenseCat]));
    mockGetLatestCategory.mockReturnValue(ok('c1'));
    mockGetLoansDashboardSnapshot.mockReturnValue(
      ok({
        household: usdHousehold,
        members: [memberAlex],
        window: {
          startMs: 0,
          endMs: 9999999999999,
          monthKey: '2026-12',
          startDate: { year: 2026, month: 12, day: 1 },
          endDateInclusive: { year: 2026, month: 12, day: 31 },
          label: 'December 2026',
          rangeLabel: 'Dec 1 to Dec 31',
        },
        summary: {
          totalRemainingCents: 1_200_000,
          totalOriginalCents: 1_200_000,
          paidThisMonthCents: 0,
          summaryProgressRatio: 0,
        },
        loans: [
          {
            loan: {
              id: 'loan-1',
              householdId: 'h1',
              name: 'Car Loan',
              lender: 'Chase',
              icon: '🚗',
              originalPrincipalCents: 1_200_000,
              interestRateBps: 500,
              minimumPaymentCents: 42_000,
              dueDayOfMonth: 15,
              reminderDismissedMonth: null,
              createdAtMs: 1000,
              updatedAtMs: 1000,
              deletedAtMs: null,
            },
            paidPrincipalCents: 0,
            remainingPrincipalCents: 1_200_000,
            paidThisCycleCents: 0,
            payoffPercent: 0,
            cycleDueDate: { year: 2026, month: 12, day: 15 },
            nextCycleDueDate: { year: 2027, month: 1, day: 15 },
            dueDateMs: 1000,
            dueStatus: 'due_soon',
          },
        ],
      }),
    );
    mockLogLoanPayment.mockReturnValue(ok({ id: 'tx-loan-1' }));
    mockCreateTransaction.mockReturnValue(ok({ id: 'tx-new' }));
    mockUpdateTransaction.mockReturnValue(ok({ id: 'tx-edit' }));
  });

  it('logs an expense in under 5s using +25 and Save Expense with category fallback title', async () => {
    useAppStore.getState().openQuickAddCreate('expense');
    await render(<QuickAddSheet />);

    expect(await screen.findByText('Quick Add')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('+25'));
    expect(screen.getByLabelText('Amount $25')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Save Expense'));
    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: 'h1',
        actorMemberId: 'm1',
        memberId: 'm1',
        type: 'expense',
        categoryId: 'c1',
        amountCents: 2500,
        title: 'Groceries',
        note: null,
      }),
    );
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
    expect(useAppStore.getState().toastMessage).toBe('Saved to Activity');
  });

  it('switches to income and creates the transaction with an income category', async () => {
    const incomeCat = {
      ...expenseCat,
      id: 'c-income',
      name: 'Salary',
      kind: 'income',
      icon: '💰',
    };
    mockListActiveCategories.mockReturnValue(ok([expenseCat, incomeCat]));
    mockGetLatestCategory.mockReturnValue(ok('c-income'));
    useAppStore.getState().openQuickAddCreate('expense');

    await render(<QuickAddSheet />);

    await fireEvent.press(await screen.findByText('Income'));
    await fireEvent.press(screen.getByText('+25'));
    await fireEvent.press(screen.getByText('Save Income'));

    expect(mockCreateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: 'h1',
        actorMemberId: 'm1',
        memberId: 'm1',
        type: 'income',
        categoryId: 'c-income',
        amountCents: 2500,
        title: 'Salary',
        note: null,
      }),
    );
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
    expect(useAppStore.getState().toastMessage).toBe('Saved to Activity');
  });

  it('shows Enter an amount first on $0 Save without closing', async () => {
    useAppStore.getState().openQuickAddCreate('expense');
    await render(<QuickAddSheet />);

    await fireEvent.press(await screen.findByText('Save Expense'));
    expect(mockCreateTransaction).not.toHaveBeenCalled();
    expect(useAppStore.getState().isQuickAddOpen).toBe(true);
    expect(useAppStore.getState().toastMessage).toBe('Enter an amount first');
  });

  it('supports JPY zero-decimal chips and clamps at 999,999,999 with toast', async () => {
    mockResolveContext.mockReturnValue(
      ok({
        household: { ...usdHousehold, baseCurrency: 'JPY' },
        actorMember: memberAlex,
        members: [memberAlex],
      }),
    );

    useAppStore.getState().openQuickAddCreate('expense');
    await render(<QuickAddSheet />);

    expect(await screen.findByText('+10000')).toBeOnTheScreen();
    expect(screen.queryByText('.')).toBeNull();

    // Enter 999999999 via digits
    for (let i = 0; i < 9; i += 1) {
      await fireEvent.press(screen.getByLabelText('9'));
    }
    await fireEvent.press(screen.getByText('+500'));
    expect(useAppStore.getState().toastMessage).toBe('Maximum amount reached');
  });

  it('auto-closes and shows toast if edited transaction was deleted in background', async () => {
    mockGetTransactionDetail.mockReturnValue(storageErr('NOT_FOUND', 'Transaction not found.'));
    useAppStore.getState().openQuickAddEdit('tx-missing');

    await render(<QuickAddSheet />);

    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
    expect(useAppStore.getState().toastMessage).toBe('This transaction was already deleted');
  });

  it('prefills edit mode with auto-expanded note, switches mode, and calls updateTransaction (AC-1, AC-3, AC-4)', async () => {
    const incomeCat = {
      id: 'c-inc',
      householdId: 'h1',
      name: 'Salary',
      kind: 'income',
      icon: '💰',
      colorToken: 'emerald',
      sortOrder: 1,
    };
    mockListActiveCategories.mockReturnValue(ok([expenseCat, incomeCat]));
    mockGetLatestCategory.mockReturnValue(ok('c-inc'));
    mockGetTransactionDetail.mockReturnValue(
      ok({
        id: 'tx-edit',
        householdId: 'h1',
        type: 'expense',
        amountCents: 2500,
        title: 'Market',
        note: 'Weekly run',
        occurredAtMs: new Date(2026, 11, 5, 12, 0, 0, 0).getTime(),
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        hasReceipt: false,
        categoryId: 'c1',
        categoryName: 'Groceries',
        categoryIcon: '🛒',
        loanId: null,
        loanName: null,
        loanIcon: null,
        memberId: 'm1',
        memberDisplayName: 'Alex',
        memberInitial: 'A',
        memberColor: '#3B28CC',
        createdByMemberId: 'm1',
        creatorDisplayName: 'Alex',
        receipt: null,
      }),
    );

    useAppStore.getState().openQuickAddEdit('tx-edit');
    await render(<QuickAddSheet />);

    expect(await screen.findByText('Edit Transaction')).toBeOnTheScreen();
    expect(screen.getByLabelText('Amount $25')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Market')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Weekly run')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Income'));
    await fireEvent.press(screen.getByText('Save Changes'));

    expect(mockUpdateTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: 'h1',
        transactionId: 'tx-edit',
        type: 'income',
        categoryId: 'c-inc',
        amountCents: 2500,
        title: 'Market',
        note: 'Weekly run',
      }),
    );
    expect(useAppStore.getState().toastMessage).toBe('Transaction updated');
  });

  it('collapses custom keypad on TextInput focus and restores on keyboardDidHide (AC-2)', async () => {
    let hideHandler: (() => void) | undefined;
    const addListenerSpy = jest
      .spyOn(Keyboard, 'addListener')
      .mockImplementation((event, cb) => {
        if (event === 'keyboardDidHide') {
          hideHandler = cb as () => void;
        }
        return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
      });

    useAppStore.getState().openQuickAddCreate('expense');
    await render(<QuickAddSheet />);

    expect(await screen.findByLabelText('Backspace')).toBeOnTheScreen();
    await fireEvent(screen.getByLabelText('Merchant or source'), 'focus');
    expect(screen.queryByLabelText('Backspace')).toBeNull();

    await act(async () => {
      hideHandler?.();
    });
    expect(await screen.findByLabelText('Backspace')).toBeOnTheScreen();
    addListenerSpy.mockRestore();
  });

  it('disables Save and shows notice when active categories are empty (AC-3)', async () => {
    mockListActiveCategories.mockReturnValue(ok([]));
    mockGetLatestCategory.mockReturnValue(ok(null));
    useAppStore.getState().openQuickAddCreate('expense');

    await render(<QuickAddSheet />);
    expect(
      await screen.findByText('No active expense categories or household members are available right now.'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Save Expense')).toBeDisabled();
  });

  it('prefills minimumPaymentCents in Loan Payment mode and logs Extra Principal payment', async () => {
    useAppStore.getState().openQuickAddLoan('loan-1');
    await render(<QuickAddSheet />);

    expect(await screen.findByLabelText('Amount $420')).toBeOnTheScreen();
    expect(screen.getByText('Car Loan')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Extra Principal Payment'));
    await fireEvent.press(screen.getByText('Save Payment'));

    expect(mockLogLoanPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: 'h1',
        loanId: 'loan-1',
        loanName: 'Car Loan',
        amountCents: 42_000,
        memberId: 'm1',
        isExtraPrincipal: true,
      }),
    );
    expect(useAppStore.getState().toastMessage).toBe('Payment logged');
  });

  it('shows empty loan notice and disables Save Payment when no unpaid loans exist', async () => {
    mockGetLoansDashboardSnapshot.mockReturnValue(
      ok({
        household: usdHousehold,
        members: [memberAlex],
        window: {
          startMs: 0,
          endMs: 9999999999999,
          monthKey: '2026-12',
          startDate: { year: 2026, month: 12, day: 1 },
          endDateInclusive: { year: 2026, month: 12, day: 31 },
          label: 'December 2026',
          rangeLabel: 'Dec 1 to Dec 31',
        },
        summary: {
          totalRemainingCents: 0,
          totalOriginalCents: 0,
          paidThisMonthCents: 0,
          summaryProgressRatio: 0,
        },
        loans: [],
      }),
    );

    useAppStore.getState().openQuickAdd('loan_banner');
    await render(<QuickAddSheet />);

    expect(await screen.findByText('Add an active loan in Loans first')).toBeOnTheScreen();
    expect(screen.getByLabelText('Save Payment')).toBeDisabled();
  });

  // covers: AC-5, AC-6
  it('renders keypad buttons with plain style objects and >= 44pt touch targets', async () => {
    const { StyleSheet } = require('react-native');
    useAppStore.getState().openQuickAdd();
    await render(<QuickAddSheet />);

    const digitBtn = await screen.findByRole('button', { name: '5' });
    const backspaceBtn = screen.getByRole('button', { name: 'Backspace' });

    for (const btn of [digitBtn, backspaceBtn]) {
      expect(typeof btn.props.style).not.toBe('function');
      const style = StyleSheet.flatten(btn.props.style) as Record<string, unknown>;
      expect(Number(style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(Number(style.minWidth)).toBeGreaterThanOrEqual(44);
    }
  });

  it('opens after mounting closed, closes via Close button, and reopens cleanly', async () => {
    await render(<QuickAddSheet />);
    expect(screen.queryByText('Quick Add')).toBeNull();

    await act(async () => {
      useAppStore.getState().openQuickAdd('default');
    });
    expect(await screen.findByText('Quick Add')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Close Quick Add'));
    });
    expect(screen.queryByText('Quick Add')).toBeNull();
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);

    await act(async () => {
      useAppStore.getState().openQuickAdd('default');
    });
    expect(await screen.findByText('Quick Add')).toBeOnTheScreen();
  });

  it('shows Scan receipt button in expense mode and hides it in income and loan_payment modes', async () => {
    useAppStore.getState().openQuickAdd('default');
    await render(<QuickAddSheet />);

    expect(await screen.findByLabelText('Scan receipt')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(screen.getByText('Income'));
    });
    expect(screen.queryByLabelText('Scan receipt')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByText('Loan Payment'));
    });
    expect(screen.queryByLabelText('Scan receipt')).toBeNull();
  });

  it('opens DatePickerSheet from the date chip, picks a past calendar day, and saves local noon (AC-3)', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 17, 12, 0, 0, 0));
    try {
      useAppStore.getState().openQuickAdd('default');
      await render(<QuickAddSheet />);

      expect(await screen.findByLabelText('Date Today')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(screen.getByLabelText('Date Today'));
      });

      expect(await screen.findByText('Select Date')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(screen.getByLabelText('2026-12-3'));
      });

      expect(await screen.findByLabelText('Date Dec 3')).toBeOnTheScreen();

      await act(async () => {
        fireEvent.press(screen.getByText('+25'));
      });
      await act(async () => {
        fireEvent.press(screen.getByText('Save Expense'));
      });

      expect(mockCreateTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          occurredAtMs: new Date(2026, 11, 3, 12, 0, 0, 0).getTime(),
        }),
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
