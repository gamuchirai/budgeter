/// <reference types="jest" />
import { act, renderHook } from '@testing-library/react-native';

import { ok } from '../../../src/lib/result';
import { useAppStore } from '../../../src/store/app-store';

const mockResolveContext = jest.fn();
const mockListActivity = jest.fn();

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
}));
jest.mock('../../../src/features/transactions/context', () => ({
  resolveActiveHouseholdContext: (uid: unknown) => mockResolveContext(uid),
}));
jest.mock('../../../src/features/transactions/queries', () => ({
  listActivityTransactions: (params: unknown) => mockListActivity(params),
}));

import { useActivityFeed } from '../../../src/features/activity/use-activity-feed';

describe('activity/useActivityFeed', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    useAppStore.getState().resetSessionUi();

    mockResolveContext.mockReturnValue(
      ok({
        household: { id: 'h1', baseCurrency: 'USD' },
        actorMember: { id: 'm1', displayName: 'Alex' },
        members: [],
      }),
    );
    mockListActivity.mockReturnValue(ok({ items: [], hasMore: true }));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('debounces search by 150ms, paginates by 50, and resets limit on filter changes (AC-5, AC-6)', async () => {
    const { result } = await renderHook(() => useActivityFeed());

    expect(mockListActivity).toHaveBeenLastCalledWith(
      expect.objectContaining({ searchQuery: '', filter: 'all', limit: 50, offset: 0 }),
    );

    await act(async () => {
      result.current.loadMore();
    });
    expect(mockListActivity).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 100, offset: 0 }),
    );

    await act(async () => {
      result.current.setSearchInput('groceries');
    });
    // Not debounced yet before 150ms
    expect(mockListActivity).not.toHaveBeenLastCalledWith(
      expect.objectContaining({ searchQuery: 'groceries' }),
    );

    await act(async () => {
      jest.advanceTimersByTime(150);
    });
    expect(mockListActivity).toHaveBeenLastCalledWith(
      expect.objectContaining({ searchQuery: 'groceries', limit: 50 }),
    );
  });
});
