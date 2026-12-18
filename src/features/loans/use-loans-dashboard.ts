import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { eq } from 'drizzle-orm';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { db } from '@/db/client';
import { authSessionState } from '@/db/schema';
import { useAuthStore } from '@/features/auth/store';
import { syncEngine } from '@/features/sync/engine';
import { createLogger } from '@/lib/logger';
import { toLocalCalendarDate, type LocalCalendarDate } from '@/lib/period';
import { type StorageError } from '@/lib/result';
import { queryAtRevision, useAppStore } from '@/store/app-store';
import {
  deleteLoanAndRefresh,
  saveLoanFromForm,
} from './actions';
import {
  parseAprPercentToBps,
  parseCurrencyInputToCents,
  parseOptionalCurrencyInputToCents,
} from './form-parsers';
import {
  getLoanDetailSnapshot,
  getLoansDashboardSnapshot,
  type LoanCardItem,
  type LoanDetailSnapshot,
  type LoansDashboardSnapshot,
} from './queries';

const log = createLogger('loans');

export type LoansLoadState = 'loading' | 'ready' | 'error';

export type LoansModalState =
  | { readonly type: 'closed' }
  | { readonly type: 'detail'; readonly loanId: string }
  | {
      readonly type: 'form';
      readonly mode: 'create' | 'edit';
      readonly loanId: string | null;
    };

export interface LoanFormSubmission {
  readonly loanId?: string | null;
  readonly name: string;
  readonly lender: string;
  readonly icon: string;
  readonly originalPrincipalText: string;
  readonly minimumPaymentText: string;
  readonly aprText: string;
  readonly dueDayOfMonth: number;
}

export interface UseLoansDashboardResult {
  readonly loadState: LoansLoadState;
  readonly snapshot: LoansDashboardSnapshot | null;
  readonly error: StorageError | null;
  readonly refreshing: boolean;
  readonly currentDate: LocalCalendarDate;
  readonly modalState: LoansModalState;
  readonly detailSnapshot: LoanDetailSnapshot | null;
  readonly editingLoanItem: LoanCardItem | null;
  readonly formError: string | null;
  readonly isSubmitting: boolean;
  readonly refresh: () => void;
  readonly retry: () => void;
  readonly openCreateForm: () => void;
  readonly openDetail: (loanId: string) => void;
  readonly openEditFromDetail: (loanId: string) => void;
  readonly openLogPayment: (loanId?: string | null) => void;
  readonly closeModal: () => void;
  readonly saveLoan: (input: LoanFormSubmission) => boolean;
  readonly deleteLoan: (loanId: string) => boolean;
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
 * Controller hook for the `Loans & Debt` tab screen: loads the SQLite snapshot,
 * refreshes on focus / `dataRevision` / pull-to-refresh, and manages sequential
 * modals (`LoanDetailSheet`, `LoanFormModal`) without overlapping RN `<Modal>`s.
 */
export function useLoansDashboard(): UseLoansDashboardResult {
  const authStatus = useAuthStore((s) => s.status);
  const dataRevision = useAppStore((s) => s.dataRevision);
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const showToast = useAppStore((s) => s.showToast);
  const openQuickAddLoan = useAppStore((s) => s.openQuickAddLoan);

  const [refreshRevision, setRefreshRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [modalState, setModalState] = useState<LoansModalState>({ type: 'closed' });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setRefreshRevision((prev) => prev + 1);
    }, []),
  );

  const revisionKey = `${refreshRevision}:${dataRevision}`;

  const currentDate = useMemo(
    () => queryAtRevision(revisionKey, () => toLocalCalendarDate()),
    [revisionKey],
  );

  const queryState = useMemo<{
    readonly loadState: LoansLoadState;
    readonly snapshot: LoansDashboardSnapshot | null;
    readonly error: StorageError | null;
  }>(() => {
    if (authStatus !== 'ready') {
      return { loadState: 'loading', snapshot: null, error: null };
    }

    const res = queryAtRevision(revisionKey, () => getLoansDashboardSnapshot({ currentDate }));
    if (!res.ok) {
      return { loadState: 'error', snapshot: null, error: res.error };
    }

    return { loadState: 'ready', snapshot: res.value, error: null };
  }, [authStatus, currentDate, revisionKey]);

  const detailSnapshot = useMemo<LoanDetailSnapshot | null>(() => {
    if (modalState.type !== 'detail' || !queryState.snapshot) {
      return null;
    }
    const res = getLoanDetailSnapshot({
      householdId: queryState.snapshot.household.id,
      loanId: modalState.loanId,
      currentDate,
      limit: 20,
    });
    if (!res.ok || !res.value) {
      return null;
    }
    return res.value;
  }, [modalState, queryState.snapshot, currentDate]);

  const editingLoanItem = useMemo<LoanCardItem | null>(() => {
    if (modalState.type !== 'form' || modalState.mode !== 'edit' || !modalState.loanId || !queryState.snapshot) {
      return null;
    }
    return queryState.snapshot.loans.find((item) => item.loan.id === modalState.loanId) ?? null;
  }, [modalState, queryState.snapshot]);

  const refresh = useCallback(() => {
    const householdId = queryState.snapshot?.household.id;
    const uid = resolveCurrentUserId();
    setRefreshRevision((prev) => prev + 1);

    if (householdId && uid) {
      setRefreshing(true);
      void syncEngine
        .pullAndFlush(householdId, uid)
        .finally(() => {
          setRefreshRevision((prev) => prev + 1);
          setRefreshing(false);
        });
    }
  }, [queryState.snapshot?.household.id]);

  const retry = useCallback(() => {
    setRefreshRevision((prev) => prev + 1);
  }, []);

  const openCreateForm = useCallback(() => {
    log.action('Open create loan form');
    setFormError(null);
    setModalState({ type: 'form', mode: 'create', loanId: null });
  }, []);

  const openDetail = useCallback(
    (loanId: string) => {
      if (!queryState.snapshot) {
        return;
      }
      log.action('Open loan detail', { loanId });
      const checkRes = getLoanDetailSnapshot({
        householdId: queryState.snapshot.household.id,
        loanId,
        currentDate,
        limit: 1,
      });
      if (!checkRes.ok) {
        log.warn('Load loan detail failed', { loanId, code: checkRes.error.code });
        showToast(checkRes.error.message);
        return;
      }
      if (!checkRes.value) {
        log.warn('Loan detail target not found', { loanId });
        showToast('This loan was already deleted');
        bumpDataRevision();
        return;
      }
      setModalState({ type: 'detail', loanId });
    },
    [queryState.snapshot, currentDate, showToast, bumpDataRevision],
  );

  const openEditFromDetail = useCallback((loanId: string) => {
    log.action('Open edit loan form', { loanId });
    setFormError(null);
    // Single discriminated state closes LoanDetailSheet before presenting LoanFormModal
    setModalState({ type: 'closed' });
    setModalState({ type: 'form', mode: 'edit', loanId });
  }, []);

  const openLogPayment = useCallback(
    (loanId?: string | null) => {
      log.action('Log loan payment pressed', { loanId: loanId ?? null });
      setModalState({ type: 'closed' });
      openQuickAddLoan(loanId ?? null);
    },
    [openQuickAddLoan],
  );

  const closeModal = useCallback(() => {
    setFormError(null);
    setModalState({ type: 'closed' });
  }, []);

  const saveLoan = useCallback(
    (input: LoanFormSubmission): boolean => {
      log.action('Save loan pressed', { isEditing: Boolean(input.loanId) });
      const household = queryState.snapshot?.household;
      if (!household) {
        log.feedback('Showing save loan error: no active household', { level: 'error' });
        setFormError('No active household found.');
        return false;
      }

      const trimmedName = input.name.trim();
      if (trimmedName.length === 0 || trimmedName.length > 60) {
        log.feedback('Showing loan name validation error', { level: 'warn' });
        setFormError('Loan name must be 1 to 60 characters.');
        return false;
      }

      const trimmedLender = input.lender.trim();
      if (trimmedLender.length > 120) {
        log.feedback('Showing loan lender validation error', { level: 'warn' });
        setFormError('Lender must be 120 characters or fewer.');
        return false;
      }

      const principalRes = parseCurrencyInputToCents(
        input.originalPrincipalText,
        household.baseCurrency,
      );
      if (!principalRes.ok) {
        log.feedback('Showing loan principal validation error', {
          level: 'warn',
          message: principalRes.error,
        });
        setFormError(principalRes.error);
        return false;
      }

      const minPayRes = parseOptionalCurrencyInputToCents(
        input.minimumPaymentText,
        household.baseCurrency,
      );
      if (!minPayRes.ok) {
        log.feedback('Showing loan minimum payment validation error', {
          level: 'warn',
          message: minPayRes.error,
        });
        setFormError(minPayRes.error);
        return false;
      }

      const aprRes = parseAprPercentToBps(input.aprText);
      if (!aprRes.ok) {
        log.feedback('Showing loan APR validation error', {
          level: 'warn',
          message: aprRes.error,
        });
        setFormError(aprRes.error);
        return false;
      }

      setIsSubmitting(true);
      setFormError(null);

      try {
        const res = saveLoanFromForm({
          householdId: household.id,
          loanId: input.loanId,
          name: trimmedName,
          lender: trimmedLender.length > 0 ? trimmedLender : null,
          icon: input.icon.trim() || '💳',
          originalPrincipalCents: principalRes.value,
          minimumPaymentCents: minPayRes.value,
          interestRateBps: aprRes.value,
          dueDayOfMonth: input.dueDayOfMonth,
          uid: getLiveFirebaseUid(),
        });

        if (!res.ok) {
          log.warn('Save loan failed', { code: res.error.code, loanId: input.loanId ?? null });
          if (res.error.code === 'NOT_FOUND') {
            setModalState({ type: 'closed' });
            bumpDataRevision();
            showToast('This loan was already deleted');
            return false;
          }
          log.feedback('Showing save loan error', { level: 'error', message: res.error.message });
          setFormError(res.error.message);
          return false;
        }

        log.action(input.loanId ? 'Loan updated' : 'Loan created', {
          loanId: res.value.id,
          amountCents: principalRes.value,
        });
        setModalState({ type: 'closed' });
        showToast(input.loanId ? 'Loan updated' : 'Loan added');
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [queryState.snapshot?.household, bumpDataRevision, showToast],
  );

  const deleteLoan = useCallback(
    (loanId: string): boolean => {
      const household = queryState.snapshot?.household;
      if (!household) {
        return false;
      }

      log.action('Delete loan pressed', { loanId });
      setIsSubmitting(true);
      try {
        const res = deleteLoanAndRefresh({
          householdId: household.id,
          loanId,
          uid: getLiveFirebaseUid(),
        });

        if (!res.ok) {
          log.warn('Delete loan failed', { loanId, code: res.error.code });
          if (res.error.code === 'NOT_FOUND') {
            setModalState({ type: 'closed' });
            bumpDataRevision();
            showToast('This loan was already deleted');
            return false;
          }
          showToast(res.error.message);
          return false;
        }

        log.action('Loan deleted', { loanId });
        setModalState({ type: 'closed' });
        showToast('Loan deleted');
        return true;
      } finally {
        setIsSubmitting(false);
      }
    },
    [queryState.snapshot?.household, bumpDataRevision, showToast],
  );

  return {
    loadState: queryState.loadState,
    snapshot: queryState.snapshot,
    error: queryState.error,
    refreshing,
    currentDate,
    modalState,
    detailSnapshot,
    editingLoanItem,
    formError,
    isSubmitting,
    refresh,
    retry,
    openCreateForm,
    openDetail,
    openEditFromDetail,
    openLogPayment,
    closeModal,
    saveLoan,
    deleteLoan,
  };
}
