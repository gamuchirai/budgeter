/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppStore } from '../../src/store/app-store';

const mockUseActivityFeed = jest.fn();

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useRouter: () => ({ navigate: mockNavigate, push: jest.fn() }),
}));
jest.mock('../../src/features/activity/use-activity-feed', () => ({
  useActivityFeed: () => mockUseActivityFeed(),
}));

import ActivityScreen from '../../src/app/(tabs)/activity';

describe('ActivityScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.getState().resetSessionUi();
  });

  it('renders empty state when no transactions exist and opens Quick Add on CTA', async () => {
    mockUseActivityFeed.mockReturnValue({
      searchInput: '',
      setSearchInput: jest.fn(),
      filter: 'all',
      setFilter: jest.fn(),
      hasReceiptOnly: false,
      setHasReceiptOnly: jest.fn(),
      selectedMemberId: null,
      setSelectedMemberId: jest.fn(),
      members: [],
      currencyCode: 'USD',
      listItems: [],
      hasMore: false,
      loadState: 'ready',
      loadingMore: false,
      refreshing: false,
      error: null,
      hasActiveFilters: false,
      loadMore: jest.fn(),
      refresh: jest.fn(),
      retry: jest.fn(),
      clearFilters: jest.fn(),
    });

    await render(<ActivityScreen />);
    expect(screen.getByText('No transactions yet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Add transaction'));
    expect(useAppStore.getState().isQuickAddOpen).toBe(true);
  });

  it('renders filtered empty state and calls clearFilters', async () => {
    const clearFilters = jest.fn();
    mockUseActivityFeed.mockReturnValue({
      searchInput: 'xyz',
      setSearchInput: jest.fn(),
      filter: 'expense',
      setFilter: jest.fn(),
      hasReceiptOnly: false,
      setHasReceiptOnly: jest.fn(),
      selectedMemberId: null,
      setSelectedMemberId: jest.fn(),
      members: [],
      currencyCode: 'USD',
      listItems: [],
      hasMore: false,
      loadState: 'ready',
      loadingMore: false,
      refreshing: false,
      error: null,
      hasActiveFilters: true,
      loadMore: jest.fn(),
      refresh: jest.fn(),
      retry: jest.fn(),
      clearFilters,
    });

    await render(<ActivityScreen />);
    expect(screen.getByText('No matching transactions')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Clear filters'));
    expect(clearFilters).toHaveBeenCalledTimes(1);
  });

  it('renders grouped day headers and rows, opens detail sheet, and opens member filter', async () => {
    const setSelectedMemberId = jest.fn();
    const setFilter = jest.fn();
    mockUseActivityFeed.mockReturnValue({
      searchInput: '',
      setSearchInput: jest.fn(),
      filter: 'all',
      setFilter,
      hasReceiptOnly: false,
      setHasReceiptOnly: jest.fn(),
      selectedMemberId: null,
      setSelectedMemberId,
      members: [
        {
          id: 'm1',
          householdId: 'h1',
          userId: 'u1',
          displayName: 'Alex',
          avatarColor: '#3B28CC',
          role: 'admin',
        },
      ],
      currencyCode: 'USD',
      listItems: [
        { kind: 'header', id: 'header-Today', label: 'Today' },
        {
          kind: 'row',
          id: 'tx1',
          transaction: {
            id: 'tx1',
            type: 'expense',
            amountCents: 2500,
            title: 'Trader Joes',
            note: 'Apples',
            occurredAtMs: Date.now(),
            createdAtMs: Date.now(),
            hasReceipt: true,
            categoryId: 'c1',
            loanId: null,
            memberId: 'm1',
            createdByMemberId: 'm1',
            icon: '🛒',
            categoryOrLoanLabel: 'Groceries',
            memberDisplayName: 'Alex',
            memberInitial: 'A',
            memberColor: '#3B28CC',
          },
        },
      ],
      hasMore: false,
      loadState: 'ready',
      loadingMore: false,
      refreshing: false,
      error: null,
      hasActiveFilters: false,
      loadMore: jest.fn(),
      refresh: jest.fn(),
      retry: jest.fn(),
      clearFilters: jest.fn(),
    });

    await render(<ActivityScreen />);
    expect(screen.getByText('Today')).toBeOnTheScreen();
    expect(screen.getByText('Trader Joes')).toBeOnTheScreen();
    expect(screen.getByText('-$25.00')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Trader Joes, -$25.00'));
    expect(useAppStore.getState().activeDetailTransactionId).toBe('tx1');

    await fireEvent.press(screen.getByRole('tab', { name: 'Income' }));
    expect(setFilter).toHaveBeenCalledWith('income');

    await fireEvent.press(screen.getByTestId('activity-back-button'));
    expect(mockNavigate).toHaveBeenCalledWith('/');

    await fireEvent.press(screen.getByTestId('activity-filter-button'));
    expect(screen.getByTestId('activity-filter-sheet')).toBeOnTheScreen();
    const alexOption = await screen.findByLabelText('Alex');
    await fireEvent.press(alexOption);
    expect(setSelectedMemberId).toHaveBeenCalledWith('m1');
  });

  // covers: AC-1, AC-6
  it('renders transaction rows with plain style objects and >= 44pt touch targets', async () => {
    jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 44, bottom: 0, left: 0, right: 0 });
    mockUseActivityFeed.mockReturnValue({
      searchInput: '',
      setSearchInput: jest.fn(),
      filter: 'all',
      setFilter: jest.fn(),
      selectedMemberId: null,
      setSelectedMemberId: jest.fn(),
      members: [],
      currencyCode: 'USD',
      listItems: [
        { kind: 'header', id: 'header-Today', label: 'Today' },
        {
          kind: 'row',
          id: 'tx1',
          transaction: {
            id: 'tx1',
            type: 'expense',
            amountCents: 1200,
            title: 'Coffee',
            note: null,
            occurredAtMs: Date.now(),
            createdAtMs: Date.now(),
            hasReceipt: false,
            categoryId: 'c1',
            loanId: null,
            memberId: 'm1',
            createdByMemberId: 'm1',
            icon: '☕',
            categoryOrLoanLabel: 'Dining',
            memberDisplayName: 'Alex',
            memberInitial: 'A',
            memberColor: '#3B28CC',
          },
        },
      ],
      hasMore: false,
      loadState: 'ready',
      loadingMore: false,
      refreshing: false,
      error: null,
      hasActiveFilters: false,
      loadMore: jest.fn(),
      refresh: jest.fn(),
      retry: jest.fn(),
      clearFilters: jest.fn(),
    });

    await render(<ActivityScreen />);

    const row = screen.getByRole('button', { name: 'Coffee, -$12.00' });
    expect(typeof row.props.style).not.toBe('function');
    const rowStyle = StyleSheet.flatten(row.props.style) as Record<string, unknown>;
    expect(Number(rowStyle.minHeight)).toBeGreaterThanOrEqual(44);
  });
});
