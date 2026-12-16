/// <reference types="jest" />
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ok, storageErr } from '../../../src/lib/result';
import { useAppStore } from '../../../src/store/app-store';

const mockResolveContext = jest.fn();
const mockGetTransactionDetail = jest.fn();
const mockSoftDeleteTransaction = jest.fn();
const mockRefreshCounts = jest.fn();

jest.mock('../../../src/features/transactions/context', () => ({
  resolveActiveHouseholdContext: (uid: unknown) => mockResolveContext(uid),
}));
jest.mock('../../../src/features/transactions/queries', () => ({
  getTransactionDetail: (params: unknown) => mockGetTransactionDetail(params),
}));
jest.mock('../../../src/features/transactions/repository', () => ({
  softDeleteTransaction: (params: unknown) => mockSoftDeleteTransaction(params),
}));
jest.mock('../../../src/features/sync/engine', () => ({
  syncEngine: {
    flushOutbox: jest.fn(async () => ({ ok: true, value: undefined })),
  },
}));
jest.mock('../../../src/features/sync/store', () => ({
  useSyncStore: {
    getState: () => ({
      refreshCountsFromDb: mockRefreshCounts,
    }),
  },
}));

import { TransactionDetailSheet } from '../../../src/features/transactions/components/TransactionDetailSheet';

describe('TransactionDetailSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.getState().resetSessionUi();
    mockResolveContext.mockReturnValue(
      ok({
        household: { id: 'h1', baseCurrency: 'USD' },
        actorMember: { id: 'm1', displayName: 'Alex' },
        members: [],
      }),
    );
  });

  it('hides Edit on loan_payment rows and shows syncing receipt fallback', async () => {
    mockGetTransactionDetail.mockReturnValue(
      ok({
        id: 'tx-loan',
        householdId: 'h1',
        type: 'loan_payment',
        amountCents: 35000,
        title: 'Car Loan Payment',
        note: null,
        occurredAtMs: Date.now(),
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        hasReceipt: true,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
        loanId: 'l1',
        loanName: 'Car Loan',
        loanIcon: '🚗',
        memberId: 'm1',
        memberDisplayName: 'Alex',
        memberInitial: 'A',
        memberColor: '#3B28CC',
        createdByMemberId: 'm1',
        creatorDisplayName: 'Alex',
        receipt: null,
      }),
    );

    useAppStore.getState().openTransactionDetail('tx-loan');
    await render(<TransactionDetailSheet />);

    expect(await screen.findByText('Car Loan Payment')).toBeOnTheScreen();
    expect(screen.getByText('Receipt attached (details syncing)')).toBeOnTheScreen();
    expect(screen.queryByText('Edit')).toBeNull();
  });

  it('hands off Edit to QuickAddSheet and supports inline Confirm Delete', async () => {
    mockGetTransactionDetail.mockReturnValue(
      ok({
        id: 'tx-1',
        householdId: 'h1',
        type: 'expense',
        amountCents: 4525,
        title: 'Trader Joes',
        note: 'Weekly groceries',
        occurredAtMs: Date.now(),
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        hasReceipt: false,
        categoryId: 'c1',
        categoryName: 'Groceries',
        categoryIcon: '🛒',
        loanId: null,
        loanName: null,
        loanIcon: null,
        memberId: 'm2',
        memberDisplayName: 'Sam',
        memberInitial: 'S',
        memberColor: '#F26D5B',
        createdByMemberId: 'm1',
        creatorDisplayName: 'Alex',
        receipt: null,
      }),
    );
    mockSoftDeleteTransaction.mockReturnValue(ok({ id: 'tx-1' }));

    useAppStore.getState().openTransactionDetail('tx-1');
    await render(<TransactionDetailSheet />);

    expect(await screen.findByText('Trader Joes')).toBeOnTheScreen();
    expect(screen.getByText('Logged by Alex')).toBeOnTheScreen();

    // Edit handoff
    await fireEvent.press(screen.getByText('Edit'));
    expect(useAppStore.getState().activeDetailTransactionId).toBeNull();
    expect(useAppStore.getState().isQuickAddOpen).toBe(true);
    expect(useAppStore.getState().quickAddEditingTransactionId).toBe('tx-1');

    // Reopen and delete
    await act(async () => {
      useAppStore.getState().closeQuickAdd();
      useAppStore.getState().openTransactionDetail('tx-1');
    });
    await fireEvent.press(await screen.findByText('Delete'));
    await fireEvent.press(screen.getByText('Confirm Delete'));

    expect(mockSoftDeleteTransaction).toHaveBeenCalledWith({
      householdId: 'h1',
      transactionId: 'tx-1',
    });
    expect(useAppStore.getState().toastMessage).toBe('Transaction deleted');
  });

  it('renders receipt summary merchant, item count, total, and tax in receipt currency (AC-7)', async () => {
    mockGetTransactionDetail.mockReturnValue(
      ok({
        id: 'tx-rec',
        householdId: 'h1',
        type: 'expense',
        amountCents: 4525,
        title: 'Trader Joes',
        note: null,
        occurredAtMs: Date.now(),
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        hasReceipt: true,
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
        receipt: {
          id: 'r1',
          merchant: 'Trader Joes #12',
          purchasedAtMs: Date.now(),
          currencyCode: 'USD',
          totalCents: 4525,
          taxCents: 325,
          lineItemCount: 3,
        },
      }),
    );

    useAppStore.getState().openTransactionDetail('tx-rec');
    await render(<TransactionDetailSheet />);

    expect(await screen.findByText('Trader Joes #12')).toBeOnTheScreen();
    expect(screen.getByText('3 items · Total $45.25 · Tax $3.25')).toBeOnTheScreen();
  });

  it('auto-closes with toast when transaction is already deleted', async () => {
    mockGetTransactionDetail.mockReturnValue(storageErr('NOT_FOUND', 'Transaction not found.'));
    useAppStore.getState().openTransactionDetail('tx-gone');

    await render(<TransactionDetailSheet />);
    expect(useAppStore.getState().activeDetailTransactionId).toBeNull();
    expect(useAppStore.getState().toastMessage).toBe('This transaction was already deleted');
  });

  it('opens after mounting closed, closes via Close button, and reopens cleanly', async () => {
    mockGetTransactionDetail.mockReturnValue(
      ok({
        id: 'tx-open',
        householdId: 'h1',
        type: 'expense',
        amountCents: 1850,
        title: 'Bakery',
        note: null,
        occurredAtMs: Date.now(),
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

    await render(<TransactionDetailSheet />);
    expect(screen.queryByText('Transaction Details')).toBeNull();

    await act(async () => {
      useAppStore.getState().openTransactionDetail('tx-open');
    });
    expect(await screen.findByText('Bakery')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Close transaction details'));
    });
    expect(screen.queryByText('Bakery')).toBeNull();
    expect(useAppStore.getState().activeDetailTransactionId).toBeNull();

    await act(async () => {
      useAppStore.getState().openTransactionDetail('tx-open');
    });
    expect(await screen.findByText('Bakery')).toBeOnTheScreen();
  });

  it('shows Attach receipt when expense has no receipt and Replace receipt when one exists', async () => {
    mockGetTransactionDetail.mockReturnValue(
      ok({
        id: 'tx-no-rec',
        householdId: 'h1',
        type: 'expense',
        amountCents: 1200,
        title: 'Cafe',
        note: null,
        occurredAtMs: Date.now(),
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        hasReceipt: false,
        categoryId: 'c1',
        categoryName: 'Food',
        categoryIcon: '☕',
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

    useAppStore.getState().openTransactionDetail('tx-no-rec');
    const { rerender } = await render(<TransactionDetailSheet />);
    expect(await screen.findByText('Attach receipt')).toBeOnTheScreen();

    mockGetTransactionDetail.mockReturnValue(
      ok({
        id: 'tx-has-rec',
        householdId: 'h1',
        type: 'expense',
        amountCents: 1200,
        title: 'Cafe',
        note: null,
        occurredAtMs: Date.now(),
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        hasReceipt: true,
        categoryId: 'c1',
        categoryName: 'Food',
        categoryIcon: '☕',
        loanId: null,
        loanName: null,
        loanIcon: null,
        memberId: 'm1',
        memberDisplayName: 'Alex',
        memberInitial: 'A',
        memberColor: '#3B28CC',
        createdByMemberId: 'm1',
        creatorDisplayName: 'Alex',
        receipt: {
          id: 'r1',
          merchant: 'Cafe',
          purchasedAtMs: Date.now(),
          currencyCode: 'USD',
          totalCents: 1200,
          taxCents: null,
          lineItemCount: 1,
        },
      }),
    );

    await act(async () => {
      useAppStore.getState().openTransactionDetail('tx-has-rec');
    });
    await rerender(<TransactionDetailSheet />);
    expect(await screen.findByText('Replace receipt')).toBeOnTheScreen();
  });
});
