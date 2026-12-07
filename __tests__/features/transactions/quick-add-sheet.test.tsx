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
});
