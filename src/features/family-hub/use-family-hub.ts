import { useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useMemo, useState } from 'react';
import { Share } from 'react-native';

import { useAuthStore } from '@/features/auth/store';
import { syncEngine } from '@/features/sync/engine';
import { toLocalCalendarDate } from '@/lib/period';
import type { StorageError } from '@/lib/result';
import { queryAtRevision, useAppStore } from '@/store/app-store';
import {
  getHouseholdFinancialHistory,
  updateHouseholdSettings,
} from '../households/repository';
import { updateMemberPreferences } from '../members/repository';
import { getAdminInvite, getFamilyHubSnapshot } from './queries';

export type FamilyHubLoadState = 'loading' | 'ready' | 'empty' | 'error';
export type PreferenceKey = 'alert80PctEnabled' | 'billDueAlertsEnabled';

export function useFamilyHub() {
  const authStatus = useAuthStore((s) => s.status);
  const uid = useAuthStore((s) => s.uid);
  const wipeAndSignOut = useAuthStore((s) => s.wipeAndSignOut);
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const resetSessionUi = useAppStore((s) => s.resetSessionUi);
  const showToast = useAppStore((s) => s.showToast);

  const [refreshRevision, setRefreshRevision] = useState(0);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [isCheckingCurrency, setIsCheckingCurrency] = useState(false);
  const [freshPullSucceeded, setFreshPullSucceeded] = useState(false);
  const [hasFinancialHistory, setHasFinancialHistory] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [savingPreference, setSavingPreference] = useState<PreferenceKey | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (authStatus === 'ready') {
        setRefreshRevision((revision) => revision + 1);
      }
    }, [authStatus]),
  );

  const revisionKey = `${dataRevision}:${refreshRevision}`;

  const queryResult = useMemo(() => {
    if (authStatus !== 'ready' || !uid) {
      return null;
    }
    return queryAtRevision(revisionKey, () =>
      getFamilyHubSnapshot({
        currentUserId: uid,
        currentDate: toLocalCalendarDate(new Date()),
      }),
    );
  }, [authStatus, revisionKey, uid]);

  const loadState: FamilyHubLoadState =
    authStatus !== 'ready' || queryResult === null
      ? 'loading'
      : !queryResult.ok
        ? 'error'
        : queryResult.value === null
          ? 'empty'
          : 'ready';
  const snapshot = queryResult?.ok ? queryResult.value : null;
  const error: StorageError | null = queryResult && !queryResult.ok ? queryResult.error : null;

  const retry = useCallback(() => {
    setRefreshRevision((revision) => revision + 1);
  }, []);

  const copyInvite = useCallback(async () => {
    if (!snapshot) return;
    const invite = getAdminInvite({
      householdId: snapshot.household.id,
      actorMemberId: snapshot.actor.id,
    });
    if (!invite.ok) {
      showToast(invite.error.message);
      return;
    }
    try {
      await Clipboard.setStringAsync(invite.value.inviteCode);
      showToast('Invite code copied');
    } catch {
      showToast('Could not copy the invite code.');
    }
  }, [showToast, snapshot]);

  const shareInvite = useCallback(async () => {
    if (!snapshot) return;
    const invite = getAdminInvite({
      householdId: snapshot.household.id,
      actorMemberId: snapshot.actor.id,
    });
    if (!invite.ok) {
      showToast(invite.error.message);
      return;
    }
    try {
      const result = await Share.share({
        message: `Join our family on Hearth. Use invite code ${invite.value.inviteCode} or open ${invite.value.joinUrl}.`,
      });
      if (result.action === Share.dismissedAction) {
        return;
      }
    } catch {
      showToast('Could not share the invite.');
    }
  }, [showToast, snapshot]);

  const openSettings = useCallback(() => {
    if (!snapshot || snapshot.actor.role !== 'admin') return;
    setSettingsVisible(true);
    setSettingsError(null);
    setFreshPullSucceeded(false);
    setHasFinancialHistory(true);
    setIsCheckingCurrency(true);

    if (!uid) {
      setIsCheckingCurrency(false);
      setSettingsError('Currency is unavailable until your session is active.');
      return;
    }

    void syncEngine.pullAndFlush(snapshot.household.id, uid).then((pullResult) => {
      if (!pullResult.ok) {
        setIsCheckingCurrency(false);
        setSettingsError(
          'Currency is unavailable until sync succeeds. You can still change the reset day.',
        );
        return;
      }

      const history = getHouseholdFinancialHistory(snapshot.household.id);
      setIsCheckingCurrency(false);
      if (!history.ok) {
        setSettingsError(history.error.message);
        return;
      }
      setFreshPullSucceeded(true);
      setHasFinancialHistory(history.value.hasFinancialHistory);
    });
  }, [snapshot, uid]);

  const closeSettings = useCallback(() => {
    if (isSavingSettings) return;
    setSettingsVisible(false);
    setSettingsError(null);
  }, [isSavingSettings]);

  const saveSettings = useCallback(
    (draft: { readonly baseCurrency: string; readonly budgetResetDay: number }) => {
      if (!snapshot || isSavingSettings) return;
      const baseCurrencyChanged = draft.baseCurrency !== snapshot.household.baseCurrency;
      if (baseCurrencyChanged && !freshPullSucceeded) {
        setSettingsError('Sync successfully before changing the base currency.');
        return;
      }
      if (baseCurrencyChanged && hasFinancialHistory) {
        setSettingsError('Base currency cannot change after financial history exists.');
        return;
      }

      setIsSavingSettings(true);
      const result = updateHouseholdSettings({
        householdId: snapshot.household.id,
        actorMemberId: snapshot.actor.id,
        baseCurrency: baseCurrencyChanged ? draft.baseCurrency : undefined,
        budgetResetDay:
          draft.budgetResetDay !== snapshot.household.budgetResetDay
            ? draft.budgetResetDay
            : undefined,
      });
      setIsSavingSettings(false);

      if (!result.ok) {
        setSettingsError(result.error.message);
        return;
      }

      setSettingsVisible(false);
      setSettingsError(null);
      bumpDataRevision();
      void syncEngine.flushOutbox(snapshot.household.id);
      showToast('Household settings saved');
    },
    [
      bumpDataRevision,
      freshPullSucceeded,
      hasFinancialHistory,
      isSavingSettings,
      showToast,
      snapshot,
    ],
  );

  const savePreference = useCallback(
    (key: PreferenceKey, value: boolean) => {
      if (!snapshot || savingPreference) return;
      setSavingPreference(key);
      const result = updateMemberPreferences({
        householdId: snapshot.household.id,
        actorMemberId: snapshot.actor.id,
        targetMemberId: snapshot.actor.id,
        [key]: value,
      });
      setSavingPreference(null);

      if (!result.ok) {
        showToast(result.error.message);
        return;
      }

      bumpDataRevision();
      void syncEngine.flushOutbox(snapshot.household.id);
      showToast('Alert preferences saved');
    },
    [bumpDataRevision, savingPreference, showToast, snapshot],
  );

  const retrySync = useCallback(async () => {
    if (!snapshot || !uid || isRetryingSync) return;
    setIsRetryingSync(true);
    const result = await syncEngine.pullAndFlush(snapshot.household.id, uid);
    setIsRetryingSync(false);
    if (!result.ok) {
      showToast(result.error.message);
      return;
    }
    bumpDataRevision();
  }, [bumpDataRevision, isRetryingSync, showToast, snapshot, uid]);

  const signOut = useCallback(async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    resetSessionUi();
    await wipeAndSignOut();
    setIsSigningOut(false);
  }, [isSigningOut, resetSessionUi, wipeAndSignOut]);

  return {
    loadState,
    snapshot,
    error,
    retry,
    copyInvite,
    shareInvite,
    openSettings,
    closeSettings,
    saveSettings,
    settingsVisible,
    settingsError,
    isCheckingCurrency,
    freshPullSucceeded,
    hasFinancialHistory,
    isSavingSettings,
    savePreference,
    savingPreference,
    retrySync,
    isRetryingSync,
    signOut,
    isSigningOut,
  };
}
