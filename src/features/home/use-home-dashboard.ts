import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { useAuthStore } from '@/features/auth/store';
import { syncEngine } from '@/features/sync/engine';
import { createLogger } from '@/lib/logger';
import { toLocalCalendarDate } from '@/lib/period';
import { type StorageError } from '@/lib/result';
import { useAppStore } from '@/store/app-store';
import { getHomeDashboardSnapshot, type HomeDashboardSnapshot } from './queries';

const log = createLogger('home');

export type HomeLoadState = 'loading' | 'ready' | 'error' | 'validation_error';

export interface UseHomeDashboardResult {
  readonly loadState: HomeLoadState;
  readonly snapshot: HomeDashboardSnapshot | null;
  readonly error: StorageError | null;
  readonly refreshing: boolean;
  readonly refresh: () => void;
  readonly retry: () => void;
}

function getCurrentFirebaseUid(): string | null {
  try {
    return getAuth(getApp()).currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

/**
 * Loads the Home dashboard snapshot from SQLite after Spec 0004 auth/DB
 * initialization completes, refreshing on `dataRevision`, `selectedPeriodOffset`,
 * screen focus, and manual pull-to-refresh.
 */
export function useHomeDashboard(): UseHomeDashboardResult {
  const authStatus = useAuthStore((s) => s.status);
  const selectedOffset = useAppStore((s) => s.selectedPeriodOffset);
  const dataRevision = useAppStore((s) => s.dataRevision);

  const [refreshRevision, setRefreshRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (authStatus === 'ready') {
        setRefreshRevision((prev) => prev + 1);
      }
    }, [authStatus]),
  );

  const queryResult = useMemo(() => {
    if (authStatus !== 'ready') {
      return null;
    }
    // Re-compute on focus, manual refresh, or synced/local dataRevision changes.
    void dataRevision;
    void refreshRevision;
    const currentDate = toLocalCalendarDate(new Date());
    const result = getHomeDashboardSnapshot({
      currentDate,
      selectedOffset,
      currentUserId: getCurrentFirebaseUid(),
    });
    log.debug('Home snapshot recomputed', {
      dataRevision,
      refreshRevision,
      selectedOffset,
      ok: result.ok,
      householdId: result.ok ? result.value?.household.id ?? null : null,
      recentCount: result.ok ? result.value?.recentTransactions.length ?? 0 : 0,
      topTxId: result.ok ? result.value?.recentTransactions[0]?.id ?? null : null,
      periodStartMs: result.ok ? result.value?.selectedPeriod.startMs ?? null : null,
      periodEndMs: result.ok ? result.value?.selectedPeriod.endMs ?? null : null,
    });
    return result;
  }, [authStatus, dataRevision, refreshRevision, selectedOffset]);

  const loadState: HomeLoadState =
    authStatus !== 'ready' || queryResult === null
      ? 'loading'
      : queryResult.ok
        ? 'ready'
        : queryResult.error.code === 'VALIDATION_ERROR'
          ? 'validation_error'
          : 'error';

  const snapshot = queryResult?.ok ? queryResult.value : null;
  const error = queryResult && !queryResult.ok ? queryResult.error : null;

  const retry = useCallback(() => {
    setRefreshRevision((prev) => prev + 1);
  }, []);

  const refresh = useCallback(() => {
    if (authStatus !== 'ready') {
      return;
    }

    setRefreshing(true);
    setRefreshRevision((prev) => prev + 1);

    const householdId = snapshot?.household.id;
    const uid = getCurrentFirebaseUid();
    if (householdId && uid) {
      void syncEngine.pullAndFlush(householdId, uid);
    }

    setRefreshing(false);
  }, [authStatus, snapshot?.household.id]);

  return {
    loadState,
    snapshot,
    error,
    refreshing,
    refresh,
    retry,
  };
}
