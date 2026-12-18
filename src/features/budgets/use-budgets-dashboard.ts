import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { eq } from 'drizzle-orm';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { db } from '@/db/client';
import { authSessionState } from '@/db/schema';
import { useAuthStore } from '@/features/auth/store';
import { createCategory } from '@/features/categories/repository';
import {
  getEnvelopeSnapshot,
  type EnvelopeSnapshot,
} from '@/features/envelopes/queries';
import { softDeleteEnvelopeTransfer } from '@/features/envelopes/repository';
import { syncEngine } from '@/features/sync/engine';
import { resolveActiveHouseholdContext } from '@/features/transactions/context';
import { formatCurrencyCents, parseCurrencyInputToCents } from '@/lib/currency';
import { createLogger } from '@/lib/logger';
import { toLocalCalendarDate, type LocalCalendarDate } from '@/lib/period';
import { type StorageError } from '@/lib/result';
import { useAppStore } from '@/store/app-store';
import { dismissBudgetAlertBanner } from './alerts';
import {
  getBudgetsScreenSnapshot,
  getCategoryPeriodTransactions,
  type BudgetCategoryItem,
  type BudgetsScreenSnapshot,
  type CategoryPeriodTransaction,
} from './queries';
import {
  copyBudgetsFromPreviousMonth,
  softDeleteBudget,
  upsertBudget,
} from './repository';

const log = createLogger('budgets');

export type BudgetsLoadState = 'loading' | 'ready' | 'error' | 'validation_error';

export type BudgetsModalState =
  | { readonly type: 'closed' }
  | { readonly type: 'period_picker' }
  | { readonly type: 'detail'; readonly budgetId: string }
  | {
      readonly type: 'form';
      readonly mode: 'create' | 'edit';
      readonly budgetId: string | null;
      readonly draftCategoryId: string | null;
      readonly draftAmountText: string;
    }
  | {
      readonly type: 'category_form';
      readonly returnDraftAmountText: string;
      readonly previousCategoryId: string | null;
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
  readonly snapshot: BudgetsScreenSnapshot | null;
  readonly envelopeSnapshot?: EnvelopeSnapshot | null;
  readonly actorMember?: { readonly id: string; readonly role: 'admin' | 'member' } | null;
  readonly error: StorageError | null;
  readonly refreshing: boolean;
  readonly currentDate: LocalCalendarDate;
  readonly modalState: BudgetsModalState;
  readonly detailTransactions: readonly CategoryPeriodTransaction[];
  readonly detailBudget: BudgetCategoryItem | null;
  readonly formError: string | null;
  readonly categoryFormError: string | null;
  readonly isSubmitting: boolean;
  readonly refresh: () => void;
  readonly retry: () => void;
  readonly setSelectedPeriodOffset: (offset: number) => void;
  readonly openPeriodPicker: () => void;
  readonly openDetail: (budgetId: string) => void;
  readonly openCreateForm: (preselectedCategoryId?: string | null) => void;
  readonly openEditForm: (item: BudgetCategoryItem) => void;
  readonly openCategoryForm: (draftAmountText: string, currentCategoryId: string | null) => void;
  readonly closeCategoryForm: () => void;
  readonly openSalarySplit?: () => void;
  readonly openEnvelopeTransfer?: (fromCategoryId?: string | null, toCategoryId?: string | null) => void;
  readonly openSplitRules?: () => void;
  readonly softDeleteTransfer?: (transferId: string) => void;
  readonly closeModal: () => void;
  readonly saveBudget: (categoryId: string | null, amountText: string) => boolean;
  readonly deleteBudget: (budgetId: string) => boolean;
  readonly copyFromLastMonth: () => void;
  readonly dismissAlertBanner: () => void;
  readonly saveCategory: (input: {
    readonly name: string;
    readonly icon: string;
    readonly colorToken: string;
    readonly returnDraftAmountText: string;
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

function formatPrefillLimit(limitCents: number, currencyCode: string): string {
  const normalized = (currencyCode || 'USD').trim().toUpperCase();
  if (normalized === 'JPY') {
    return String(limitCents);
  }
  return (limitCents / 100).toFixed(2);
}

/**
 * Controller hook for the `Budgets` tab screen: loads the SQLite snapshot,
 * refreshes on focus / `dataRevision` / pull-to-refresh, and manages
 * sequential modals without ever presenting two RN `<Modal>`s simultaneously.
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
  const [formError, setFormError] = useState<string | null>(null);
  const [categoryFormError, setCategoryFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (authStatus === 'ready') {
        setRefreshRevision((prev) => prev + 1);
      }
    }, [authStatus]),
  );

  const currentDate = useMemo(() => {
    void dataRevision;
    void refreshRevision;
    return toLocalCalendarDate(new Date());
  }, [dataRevision, refreshRevision]);

  const queryResult = useMemo(() => {
    if (authStatus !== 'ready') {
      return null;
    }
    void dataRevision;
    void refreshRevision;
    const currentUserId = resolveCurrentUserId();
    return getBudgetsScreenSnapshot({
      currentDate,
      selectedOffset,
      currentUserId,
    });
  }, [authStatus, currentDate, dataRevision, refreshRevision, selectedOffset]);

  const loadState: BudgetsLoadState =
    authStatus !== 'ready' || queryResult === null
      ? 'loading'
      : queryResult.ok
        ? 'ready'
        : queryResult.error.code === 'VALIDATION_ERROR'
          ? 'validation_error'
          : 'error';

  const snapshot = queryResult?.ok ? queryResult.value : null;
  const error = queryResult && !queryResult.ok ? queryResult.error : null;

  const envelopeSnapshot = useMemo(() => {
    if (!snapshot) {
      return null;
    }
    const envRes = getEnvelopeSnapshot({
      householdId: snapshot.household.id,
      currentDate,
      selectedOffset,
    });
    return envRes.ok ? envRes.value : null;
  }, [snapshot, currentDate, selectedOffset]);

  const actorMember = useMemo(() => {
    if (!snapshot) {
      return null;
    }
    const ctx = resolveActiveHouseholdContext();
    if (!ctx.ok || !ctx.value || !ctx.value.actorMember) {
      return null;
    }
    return {
      id: ctx.value.actorMember.id,
      role: ctx.value.actorMember.role,
    };
  }, [snapshot]);

  const detailBudget = useMemo(() => {
    if (modalState.type !== 'detail' || !snapshot) {
      return null;
    }
    return snapshot.budgetItems.find((item) => item.budget.id === modalState.budgetId) ?? null;
  }, [modalState, snapshot]);

  const detailTransactions = useMemo(() => {
    if (modalState.type !== 'detail' || !snapshot || !detailBudget) {
      return [];
    }
    const txRes = getCategoryPeriodTransactions({
      householdId: snapshot.household.id,
      categoryId: detailBudget.category.id,
      startMs: snapshot.selectedPeriod.startMs,
      endMs: snapshot.selectedPeriod.endMs,
      limit: 100,
    });
    return txRes.ok ? txRes.value : [];
  }, [detailBudget, modalState, snapshot]);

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
    const uid = getLiveFirebaseUid();
    if (householdId && uid) {
      void syncEngine.pullAndFlush(householdId, uid);
    }
    setRefreshing(false);
  }, [authStatus, snapshot?.household.id]);

  const closeModal = useCallback(() => {
    setFormError(null);
    setCategoryFormError(null);
    setModalState({ type: 'closed' });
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
      if (!snapshot || !actorMember) {
        return;
      }
      const res = softDeleteEnvelopeTransfer({
        householdId: snapshot.household.id,
        actorMemberId: actorMember.id,
        transferId,
      });
      if (!res.ok) {
        showToast(res.error.message);
        return;
      }
      bumpDataRevision();
      void syncEngine.flushOutbox(snapshot.household.id);
      showToast('Transfer deleted');
    },
    [actorMember, bumpDataRevision, showToast, snapshot],
  );

  const openPeriodPicker = useCallback(() => {
    setModalState({ type: 'period_picker' });
  }, []);

  const openDetail = useCallback((budgetId: string) => {
    setFormError(null);
    setModalState({ type: 'detail', budgetId });
  }, []);

  const openCreateForm = useCallback(
    (preselectedCategoryId?: string | null) => {
      if (!snapshot) return;
      log.action('Open create budget form', { preselectedCategoryId: preselectedCategoryId ?? null });
      setFormError(null);
      const budgetedIds = new Set(snapshot.budgetItems.map((item) => item.category.id));
      const defaultCategoryId =
        preselectedCategoryId ??
        snapshot.expenseCategories.find((cat) => !budgetedIds.has(cat.id))?.id ??
        null;

      setModalState({
        type: 'form',
        mode: 'create',
        budgetId: null,
        draftCategoryId: defaultCategoryId,
        draftAmountText: '',
      });
    },
    [snapshot],
  );

  const openEditForm = useCallback(
    (item: BudgetCategoryItem) => {
      if (!snapshot) return;
      log.action('Open edit budget form', { budgetId: item.budget.id, categoryId: item.category.id });
      setFormError(null);
      setModalState({
        type: 'form',
        mode: 'edit',
        budgetId: item.budget.id,
        draftCategoryId: item.category.id,
        draftAmountText: formatPrefillLimit(item.limitCents, snapshot.household.baseCurrency),
      });
    },
    [snapshot],
  );

  const openCategoryForm = useCallback(
    (draftAmountText: string, currentCategoryId: string | null) => {
      setCategoryFormError(null);
      setModalState({
        type: 'category_form',
        returnDraftAmountText: draftAmountText,
        previousCategoryId: currentCategoryId,
      });
    },
    [],
  );

  const closeCategoryForm = useCallback(() => {
    setCategoryFormError(null);
    setModalState((prev) => {
      if (prev.type !== 'category_form') {
        return { type: 'closed' };
      }
      return {
        type: 'form',
        mode: 'create',
        budgetId: null,
        draftCategoryId: prev.previousCategoryId,
        draftAmountText: prev.returnDraftAmountText,
      };
    });
  }, []);

  const saveBudget = useCallback(
    (categoryId: string | null, amountText: string): boolean => {
      if (!snapshot) return false;
      log.action('Save budget pressed', { categoryId, monthKey: snapshot.selectedPeriod.monthKey });
      if (!categoryId) {
        log.feedback('Showing budget category validation error', { level: 'warn' });
        setFormError('Select an expense category.');
        return false;
      }

      const parsed = parseCurrencyInputToCents(amountText, snapshot.household.baseCurrency);
      if (!parsed.ok) {
        log.feedback('Showing budget amount validation error', {
          level: 'warn',
          message: parsed.error,
        });
        setFormError(parsed.error);
        return false;
      }

      setIsSubmitting(true);
      const result = upsertBudget({
        householdId: snapshot.household.id,
        categoryId,
        monthKey: snapshot.selectedPeriod.monthKey,
        limitCents: parsed.value,
      });
      setIsSubmitting(false);

      if (!result.ok) {
        log.warn('Save budget failed', { code: result.error.code, categoryId });
        log.feedback('Showing save budget error', {
          level: 'error',
          message: result.error.message,
        });
        setFormError(result.error.message);
        return false;
      }

      log.action('Budget saved', {
        budgetId: result.value.id,
        categoryId,
        amountCents: parsed.value,
      });
      setFormError(null);
      setModalState({ type: 'closed' });
      bumpDataRevision();
      void syncEngine.flushOutbox(snapshot.household.id);
      showToast('Budget saved');
      return true;
    },
    [bumpDataRevision, showToast, snapshot],
  );

  const deleteBudget = useCallback(
    (budgetId: string): boolean => {
      if (!snapshot) return false;
      log.action('Delete budget pressed', { budgetId });
      setIsSubmitting(true);
      const result = softDeleteBudget({
        householdId: snapshot.household.id,
        budgetId,
      });
      setIsSubmitting(false);

      if (!result.ok) {
        log.warn('Delete budget failed', { budgetId, code: result.error.code });
        setModalState({ type: 'closed' });
        bumpDataRevision();
        if (result.error.code === 'NOT_FOUND') {
          showToast('This budget was removed');
        } else {
          showToast(result.error.message);
        }
        return false;
      }

      log.action('Budget deleted', { budgetId });
      setModalState({ type: 'closed' });
      bumpDataRevision();
      void syncEngine.flushOutbox(snapshot.household.id);
      showToast('Budget deleted');
      return true;
    },
    [bumpDataRevision, showToast, snapshot],
  );

  const copyFromLastMonth = useCallback(() => {
    if (!snapshot) return;
    log.action('Copy budgets from last month pressed', {
      sourceMonthKey: snapshot.sourceMonthKey,
      targetMonthKey: snapshot.selectedPeriod.monthKey,
    });
    const result = copyBudgetsFromPreviousMonth({
      householdId: snapshot.household.id,
      sourceMonthKey: snapshot.sourceMonthKey,
      targetMonthKey: snapshot.selectedPeriod.monthKey,
    });

    if (!result.ok) {
      log.warn('Copy budgets from last month failed', { code: result.error.code });
      showToast(result.error.message);
      return;
    }

    bumpDataRevision();
    if (result.value.copiedCount === 0) {
      log.feedback('No new budgets copied from previous month');
      showToast('All previous budgets already exist');
      return;
    }

    log.action('Copied budgets from previous month', { copiedCount: result.value.copiedCount });
    void syncEngine.flushOutbox(snapshot.household.id);
    const count = result.value.copiedCount;
    showToast(count === 1 ? 'Copied 1 budget' : `Copied ${count} budgets`);
  }, [bumpDataRevision, showToast, snapshot]);

  const dismissAlertBanner = useCallback(() => {
    if (!snapshot || !snapshot.alertBanner) return;
    log.action('Dismiss budget alert banner pressed', {
      monthKey: snapshot.selectedPeriod.monthKey,
      tier: snapshot.alertBanner.tier,
    });
    const result = dismissBudgetAlertBanner({
      householdId: snapshot.household.id,
      monthKey: snapshot.selectedPeriod.monthKey,
      tier: snapshot.alertBanner.tier,
    });

    if (!result.ok) {
      log.warn('Dismiss budget alert banner failed', { code: result.error.code });
      showToast(result.error.message);
      return;
    }
    bumpDataRevision();
  }, [bumpDataRevision, showToast, snapshot]);

  const saveCategory = useCallback(
    (input: {
      readonly name: string;
      readonly icon: string;
      readonly colorToken: string;
      readonly returnDraftAmountText: string;
    }): boolean => {
      if (!snapshot) return false;
      log.action('Create expense category pressed', { name: input.name });

      setIsSubmitting(true);
      const result = createCategory({
        householdId: snapshot.household.id,
        name: input.name,
        kind: 'expense',
        icon: input.icon,
        colorToken: input.colorToken,
      });
      setIsSubmitting(false);

      if (!result.ok) {
        log.warn('Create category failed', { code: result.error.code });
        log.feedback('Showing create category error', {
          level: 'error',
          message: result.error.message,
        });
        setCategoryFormError(result.error.message);
        return false;
      }

      log.action('Category created', { categoryId: result.value.id });
      setCategoryFormError(null);
      bumpDataRevision();
      void syncEngine.flushOutbox(snapshot.household.id);
      showToast('Category added');
      setModalState({
        type: 'form',
        mode: 'create',
        budgetId: null,
        draftCategoryId: result.value.id,
        draftAmountText: input.returnDraftAmountText,
      });
      return true;
    },
    [bumpDataRevision, showToast, snapshot],
  );

  // Unused import guard for formatCurrencyCents if not needed directly here
  void formatCurrencyCents;

  return {
    loadState,
    snapshot,
    envelopeSnapshot,
    actorMember,
    error,
    refreshing,
    currentDate,
    modalState,
    detailTransactions,
    detailBudget,
    formError,
    categoryFormError,
    isSubmitting,
    refresh,
    retry,
    setSelectedPeriodOffset,
    openPeriodPicker,
    openDetail,
    openCreateForm,
    openEditForm,
    openCategoryForm,
    closeCategoryForm,
    openSalarySplit,
    openEnvelopeTransfer,
    openSplitRules,
    softDeleteTransfer,
    closeModal,
    saveBudget,
    deleteBudget,
    copyFromLastMonth,
    dismissAlertBanner,
    saveCategory,
  };
}
