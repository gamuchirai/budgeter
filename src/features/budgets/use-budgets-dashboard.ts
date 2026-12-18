import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { eq } from 'drizzle-orm';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { db } from '@/db/client';
import { authSessionState, type CategoryRow } from '@/db/schema';
import { useAuthStore } from '@/features/auth/store';
import { createCategory, updateCategory } from '@/features/categories/repository';
import { type EnvelopeCategoryComputation } from '@/features/envelopes/math';
import {
  getEnvelopeAlertBanner,
  getEnvelopeSnapshot,
  type EnvelopeSnapshot,
} from '@/features/envelopes/queries';
import { softDeleteEnvelopeTransfer } from '@/features/envelopes/repository';
import { syncEngine } from '@/features/sync/engine';
import { resolveActiveHouseholdContext } from '@/features/transactions/context';
import { createLogger } from '@/lib/logger';
import { toLocalCalendarDate, type LocalCalendarDate } from '@/lib/period';
import { type StorageError } from '@/lib/result';
import { queryAtRevision, useAppStore } from '@/store/app-store';
import { dismissBudgetAlertBanner } from './alerts';
import {
  getCategoryPeriodTransactions,
  type BudgetAlertBannerState,
  type CategoryPeriodTransaction,
} from './queries';

const log = createLogger('budgets');

export type BudgetsLoadState = 'loading' | 'ready' | 'error' | 'validation_error';

export type BudgetsModalState =
  | { readonly type: 'closed' }
  | { readonly type: 'period_picker' }
  | { readonly type: 'detail'; readonly categoryId: string }
  | {
      readonly type: 'category_form';
      readonly mode: 'create' | 'edit';
      readonly categoryId: string | null;
      readonly initialName: string;
      readonly initialIcon: string;
      readonly initialColorToken: string;
    }
  | { readonly type: 'salary_split' }
  | {
      readonly type: 'envelope_transfer';
      readonly initialFromCategoryId?: string | null;
      readonly initialToCategoryId?: string | null;
    }
  | { readonly type: 'split_rules' };

export interface UseBudgetsDashboardResult {
  readonly loadState: BudgetsLoadState;
  readonly envelopeSnapshot: EnvelopeSnapshot | null;
  readonly alertBanner: BudgetAlertBannerState | null;
  readonly actorMember: { readonly id: string; readonly role: 'admin' | 'member' } | null;
  readonly error: StorageError | null;
  readonly refreshing: boolean;
  readonly currentDate: LocalCalendarDate;
  readonly modalState: BudgetsModalState;
  readonly detailEnvelope: EnvelopeCategoryComputation | null;
  readonly detailTransactions: readonly CategoryPeriodTransaction[];
  readonly categoryFormError: string | null;
  readonly isSubmitting: boolean;
  readonly refresh: () => void;
  readonly retry: () => void;
  readonly setSelectedPeriodOffset: (offset: number) => void;
  readonly openPeriodPicker: () => void;
  readonly openDetail: (categoryId: string) => void;
  readonly openCategoryForm: () => void;
  readonly openEditCategoryForm: (category: CategoryRow) => void;
  readonly openSalarySplit: () => void;
  readonly openEnvelopeTransfer: (
    fromCategoryId?: string | null,
    toCategoryId?: string | null,
  ) => void;
  readonly openSplitRules: () => void;
  readonly softDeleteTransfer: (transferId: string) => void;
  readonly closeModal: () => void;
  readonly dismissAlertBanner: () => void;
  readonly saveCategory: (input: {
    readonly name: string;
    readonly icon: string;
    readonly colorToken: string;
  }) => boolean;
}

function getLiveFirebaseUid(): string | null {
  try {
    return getAuth(getApp()).currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

function resolveCurrentUserId(): string | null {
  const liveUid = getLiveFirebaseUid();
  if (liveUid) {
    return liveUid;
  }
  try {
    const row = db
      .select({ lastSignedInUid: authSessionState.lastSignedInUid })
      .from(authSessionState)
      .where(eq(authSessionState.id, 1))
      .get();
    return row?.lastSignedInUid ?? null;
  } catch {
    return null;
  }
}

/**
 * Controller hook for the `Envelopes` tab screen: loads the SQLite envelope snapshot,
 * refreshes on focus / `dataRevision` / pull-to-refresh, computes `80%` / `Needs Cover`
 * alerts, and manages sequential modals without ever presenting two RN `<Modal>`s at once.
 */
export function useBudgetsDashboard(): UseBudgetsDashboardResult {
  const authStatus = useAuthStore((s) => s.status);
  const selectedOffset = useAppStore((s) => s.selectedPeriodOffset);
  const setSelectedPeriodOffset = useAppStore((s) => s.setSelectedPeriodOffset);
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const showToast = useAppStore((s) => s.showToast);

  const [refreshRevision, setRefreshRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [modalState, setModalState] = useState<BudgetsModalState>({ type: 'closed' });
  const [categoryFormError, setCategoryFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (authStatus === 'ready') {
        setRefreshRevision((prev) => prev + 1);
      }
    }, [authStatus]),
  );

  const revisionKey = `${dataRevision}:${refreshRevision}`;

  const currentDate = useMemo(
    () => queryAtRevision(revisionKey, () => toLocalCalendarDate(new Date())),
    [revisionKey],
  );

  const contextResult = useMemo(() => {
    if (authStatus !== 'ready') {
      return null;
    }
    return queryAtRevision(revisionKey, () => resolveActiveHouseholdContext());
  }, [authStatus, revisionKey]);

  const queryResult = useMemo(() => {
    if (authStatus !== 'ready' || contextResult === null) {
      return null;
    }
    if (!contextResult.ok) {
      return contextResult;
    }
    if (!contextResult.value) {
      return { ok: true as const, value: null };
    }
    return getEnvelopeSnapshot({
      householdId: contextResult.value.household.id,
      currentDate,
      selectedOffset,
    });
  }, [authStatus, contextResult, currentDate, selectedOffset]);

  const loadState: BudgetsLoadState =
    authStatus !== 'ready' || queryResult === null
      ? 'loading'
      : queryResult.ok
        ? 'ready'
        : queryResult.error.code === 'VALIDATION_ERROR'
          ? 'validation_error'
          : 'error';

  const envelopeSnapshot = queryResult?.ok ? queryResult.value : null;
  const error = queryResult && !queryResult.ok ? queryResult.error : null;

  const actorMember = useMemo(() => {
    if (!contextResult || !contextResult.ok || !contextResult.value?.actorMember) {
      return null;
    }
    return {
      id: contextResult.value.actorMember.id,
      role: contextResult.value.actorMember.role,
    };
  }, [contextResult]);

  const alertBanner = useMemo(() => {
    if (!envelopeSnapshot) {
      return null;
    }
    const currentUserId = resolveCurrentUserId();
    return queryAtRevision(revisionKey, () =>
      getEnvelopeAlertBanner({
        householdId: envelopeSnapshot.household.id,
        monthKey: envelopeSnapshot.selectedPeriod.monthKey,
        selectedOffset: envelopeSnapshot.selectedOffset,
        envelopes: envelopeSnapshot.envelopes,
        currentUserId,
      }),
    );
  }, [envelopeSnapshot, revisionKey]);

  const detailEnvelope = useMemo(() => {
    if (modalState.type !== 'detail' || !envelopeSnapshot) {
      return null;
    }
    return (
      envelopeSnapshot.envelopes.find((item) => item.category.id === modalState.categoryId) ?? null
    );
  }, [envelopeSnapshot, modalState]);

  const detailTransactions = useMemo(() => {
    if (modalState.type !== 'detail' || !envelopeSnapshot || !detailEnvelope) {
      return [];
    }
    const txRes = getCategoryPeriodTransactions({
      householdId: envelopeSnapshot.household.id,
      categoryId: detailEnvelope.category.id,
      startMs: envelopeSnapshot.selectedPeriod.startMs,
      endMs: envelopeSnapshot.selectedPeriod.endMs,
      limit: 100,
      includeLoanPayments: detailEnvelope.isLoanEnvelope,
    });
    return txRes.ok ? txRes.value : [];
  }, [detailEnvelope, envelopeSnapshot, modalState]);

  const retry = useCallback(() => {
    setRefreshRevision((prev) => prev + 1);
  }, []);

  const refresh = useCallback(() => {
    if (authStatus !== 'ready') {
      return;
    }
    setRefreshing(true);
    setRefreshRevision((prev) => prev + 1);

    const householdId = envelopeSnapshot?.household.id;
    const uid = getLiveFirebaseUid();
    if (householdId && uid) {
      void syncEngine.pullAndFlush(householdId, uid);
    }
    setRefreshing(false);
  }, [authStatus, envelopeSnapshot?.household.id]);

  const closeModal = useCallback(() => {
    setCategoryFormError(null);
    setModalState({ type: 'closed' });
  }, []);

  const openPeriodPicker = useCallback(() => {
    setModalState({ type: 'period_picker' });
  }, []);

  const openDetail = useCallback((categoryId: string) => {
    setModalState({ type: 'detail', categoryId });
  }, []);

  const openCategoryForm = useCallback(() => {
    setCategoryFormError(null);
    setModalState({
      type: 'category_form',
      mode: 'create',
      categoryId: null,
      initialName: '',
      initialIcon: '🛍️',
      initialColorToken: '#3B82F6',
    });
  }, []);

  const openEditCategoryForm = useCallback((category: CategoryRow) => {
    setCategoryFormError(null);
    setModalState({
      type: 'category_form',
      mode: 'edit',
      categoryId: category.id,
      initialName: category.name,
      initialIcon: category.icon,
      initialColorToken: category.colorToken,
    });
  }, []);

  const openSalarySplit = useCallback(() => {
    setModalState({ type: 'salary_split' });
  }, []);

  const openEnvelopeTransfer = useCallback(
    (initialFromCategoryId?: string | null, initialToCategoryId?: string | null) => {
      setModalState({
        type: 'envelope_transfer',
        initialFromCategoryId,
        initialToCategoryId,
      });
    },
    [],
  );

  const openSplitRules = useCallback(() => {
    setModalState({ type: 'split_rules' });
  }, []);

  const softDeleteTransfer = useCallback(
    (transferId: string) => {
      if (!envelopeSnapshot || !actorMember) {
        return;
      }
      const res = softDeleteEnvelopeTransfer({
        householdId: envelopeSnapshot.household.id,
        actorMemberId: actorMember.id,
        transferId,
      });
      if (!res.ok) {
        showToast(res.error.message);
        return;
      }
      bumpDataRevision();
      void syncEngine.flushOutbox(envelopeSnapshot.household.id);
      showToast('Transfer deleted');
    },
    [actorMember, bumpDataRevision, envelopeSnapshot, showToast],
  );

  const dismissAlertBanner = useCallback(() => {
    if (!envelopeSnapshot || !alertBanner) return;
    log.action('Dismiss envelope alert banner pressed', {
      monthKey: envelopeSnapshot.selectedPeriod.monthKey,
      tier: alertBanner.tier,
    });
    const result = dismissBudgetAlertBanner({
      householdId: envelopeSnapshot.household.id,
      monthKey: envelopeSnapshot.selectedPeriod.monthKey,
      tier: alertBanner.tier,
    });

    if (!result.ok) {
      log.warn('Dismiss envelope alert banner failed', { code: result.error.code });
      showToast(result.error.message);
      return;
    }
    bumpDataRevision();
  }, [alertBanner, bumpDataRevision, envelopeSnapshot, showToast]);

  const saveCategory = useCallback(
    (input: {
      readonly name: string;
      readonly icon: string;
      readonly colorToken: string;
    }): boolean => {
      if (!envelopeSnapshot) return false;
      const isEdit =
        modalState.type === 'category_form' &&
        modalState.mode === 'edit' &&
        modalState.categoryId !== null;
      log.action(isEdit ? 'Update envelope category pressed' : 'Create envelope category pressed', {
        name: input.name,
      });

      setIsSubmitting(true);
      const result = isEdit
        ? updateCategory({
            householdId: envelopeSnapshot.household.id,
            categoryId: modalState.categoryId!,
            name: input.name,
            icon: input.icon,
            colorToken: input.colorToken,
          })
        : createCategory({
            householdId: envelopeSnapshot.household.id,
            name: input.name,
            kind: 'expense',
            icon: input.icon,
            colorToken: input.colorToken,
          });
      setIsSubmitting(false);

      if (!result.ok) {
        log.warn(isEdit ? 'Update category failed' : 'Create category failed', {
          code: result.error.code,
        });
        log.feedback('Showing category form error', {
          level: 'error',
          message: result.error.message,
        });
        setCategoryFormError(result.error.message);
        return false;
      }

      log.action(isEdit ? 'Envelope category updated' : 'Envelope category created', {
        categoryId: result.value.id,
      });
      setCategoryFormError(null);
      setModalState({ type: 'closed' });
      bumpDataRevision();
      void syncEngine.flushOutbox(envelopeSnapshot.household.id);
      showToast(isEdit ? 'Envelope updated' : 'Envelope added');
      return true;
    },
    [bumpDataRevision, envelopeSnapshot, modalState, showToast],
  );

  return {
    loadState,
    envelopeSnapshot,
    alertBanner,
    actorMember,
    error,
    refreshing,
    currentDate,
    modalState,
    detailEnvelope,
    detailTransactions,
    categoryFormError,
    isSubmitting,
    refresh,
    retry,
    setSelectedPeriodOffset,
    openPeriodPicker,
    openDetail,
    openCategoryForm,
    openEditCategoryForm,
    openSalarySplit,
    openEnvelopeTransfer,
    openSplitRules,
    softDeleteTransfer,
    closeModal,
    dismissAlertBanner,
    saveCategory,
  };
}
