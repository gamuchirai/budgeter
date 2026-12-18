import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { resolveActiveHouseholdContext } from '@/features/transactions/context';
import { formatActivityDayHeader } from '@/features/transactions/date-labels';
import {
  listActivityTransactions,
  type ActivityFilterType,
  type ActivityTransactionItem,
} from '@/features/transactions/queries';
import { toLocalCalendarDate } from '@/lib/period';
import { createLogger } from '@/lib/logger';
import { useAppStore } from '@/store/app-store';

const log = createLogger('activity');

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 150;

export type ActivityListItem =
  | { readonly kind: 'header'; readonly id: string; readonly label: string }
  | { readonly kind: 'row'; readonly id: string; readonly transaction: ActivityTransactionItem };

function readCurrentUid(): string | null {
  try {
    return getAuth(getApp()).currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

/** Reactive Activity ledger controller with 150ms debounced search, filters, and pagination. */
export function useActivityFeed() {
  const dataRevision = useAppStore((s) => s.dataRevision);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filter, setFilter] = useState<ActivityFilterType>('all');
  const [hasReceiptOnly, setHasReceiptOnly] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [loadedLimit, setLoadedLimit] = useState(PAGE_SIZE);
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setLoadedLimit(PAGE_SIZE);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useFocusEffect(
    useCallback(() => {
      setRefreshRevision((prev) => prev + 1);
    }, []),
  );

  const snapshot = useMemo(() => {
    void dataRevision;
    void refreshRevision;

    const ctxRes = resolveActiveHouseholdContext(readCurrentUid());
    if (!ctxRes.ok) {
      return {
        loadState: 'error' as const,
        error: ctxRes.error,
        currencyCode: 'USD',
        members: [] as const,
        items: [] as readonly ActivityTransactionItem[],
        hasMore: false,
      };
    }

    if (!ctxRes.value) {
      return {
        loadState: 'ready' as const,
        error: null,
        currencyCode: 'USD',
        members: [] as const,
        items: [] as readonly ActivityTransactionItem[],
        hasMore: false,
      };
    }

    const ctx = ctxRes.value;
    const pageRes = listActivityTransactions({
      householdId: ctx.household.id,
      searchQuery: debouncedSearch,
      filter,
      hasReceiptOnly,
      memberId: selectedMemberId,
      limit: loadedLimit,
      offset: 0,
    });

    if (!pageRes.ok) {
      return {
        loadState: 'error' as const,
        error: pageRes.error,
        currencyCode: ctx.household.baseCurrency,
        members: ctx.members,
        items: [] as readonly ActivityTransactionItem[],
        hasMore: false,
      };
    }

    log.debug('Activity snapshot recomputed', {
      dataRevision,
      refreshRevision,
      householdId: ctx.household.id,
      itemCount: pageRes.value.items.length,
      topTxId: pageRes.value.items[0]?.id ?? null,
      topTxOccurredAtMs: pageRes.value.items[0]?.occurredAtMs ?? null,
    });

    return {
      loadState: 'ready' as const,
      error: null,
      currencyCode: ctx.household.baseCurrency,
      members: ctx.members,
      items: pageRes.value.items,
      hasMore: pageRes.value.hasMore,
    };
  }, [dataRevision, refreshRevision, debouncedSearch, filter, hasReceiptOnly, selectedMemberId, loadedLimit]);

  const handleSetFilter = useCallback((nextFilter: ActivityFilterType) => {
    setFilter(nextFilter);
    setLoadedLimit(PAGE_SIZE);
  }, []);

  const handleSetHasReceiptOnly = useCallback((next: boolean) => {
    setHasReceiptOnly(next);
    setLoadedLimit(PAGE_SIZE);
  }, []);

  const handleSetSelectedMemberId = useCallback((memberId: string | null) => {
    setSelectedMemberId(memberId);
    setLoadedLimit(PAGE_SIZE);
  }, []);

  const loadMore = useCallback(() => {
    if (!snapshot.hasMore || snapshot.loadState !== 'ready') {
      return;
    }
    setLoadedLimit((prev) => prev + PAGE_SIZE);
  }, [snapshot.hasMore, snapshot.loadState]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    setLoadedLimit(PAGE_SIZE);
    setRefreshRevision((prev) => prev + 1);
    setRefreshing(false);
  }, []);

  const retry = useCallback(() => {
    setRefreshRevision((prev) => prev + 1);
  }, []);

  const clearFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setFilter('all');
    setHasReceiptOnly(false);
    setSelectedMemberId(null);
    setLoadedLimit(PAGE_SIZE);
  }, []);

  const hasActiveFilters =
    Boolean(debouncedSearch.trim()) ||
    filter !== 'all' ||
    hasReceiptOnly ||
    selectedMemberId !== null;

  const listItems = useMemo<readonly ActivityListItem[]>(() => {
    const today = toLocalCalendarDate();
    const grouped: ActivityListItem[] = [];
    let lastHeader: string | null = null;

    for (const tx of snapshot.items) {
      const label = formatActivityDayHeader(tx.occurredAtMs, today);
      if (label !== lastHeader) {
        grouped.push({ kind: 'header', id: `header-${label}`, label });
        lastHeader = label;
      }
      grouped.push({ kind: 'row', id: tx.id, transaction: tx });
    }
    return grouped;
  }, [snapshot.items]);

  return {
    searchInput,
    setSearchInput,
    filter,
    setFilter: handleSetFilter,
    hasReceiptOnly,
    setHasReceiptOnly: handleSetHasReceiptOnly,
    selectedMemberId,
    setSelectedMemberId: handleSetSelectedMemberId,
    members: snapshot.members,
    currencyCode: snapshot.currencyCode,
    listItems,
    hasMore: snapshot.hasMore,
    loadState: snapshot.loadState as 'loading' | 'ready' | 'error',
    loadingMore: false,
    refreshing,
    error: snapshot.error,
    hasActiveFilters,
    loadMore,
    refresh,
    retry,
    clearFilters,
  };
}
