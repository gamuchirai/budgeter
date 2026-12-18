import {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetTextInput,
  useBottomSheetTimingConfigs,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
} from '@gorhom/bottom-sheet';
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  Chip,
  ChipGroup,
  Icon,
  IconButton,
  SegmentedControl,
  ToggleSwitch,
  useOverlayInsets,
} from '@/components/ui';
import type { CategoryRow, HouseholdRow, MemberRow } from '@/db/schema';
import { listActiveCategories } from '@/features/categories/repository';
import { getEnvelopeSnapshot } from '@/features/envelopes/queries';
import { logLoanPayment } from '@/features/loans/actions';
import { formatCentsForInput } from '@/features/loans/form-parsers';
import { getLoansDashboardSnapshot, type LoanCardItem } from '@/features/loans/queries';
import { ReceiptLineItemsEditor } from '@/features/receipts/components/ReceiptLineItemsEditor';
import {
  ReceiptScannerModal,
  type ReceiptScanCompletion,
} from '@/features/receipts/components/ReceiptScannerModal';
import {
  commitDraftReceiptImage,
  deleteReceiptFile,
} from '@/features/receipts/files';
import { attachOrReplaceReceipt } from '@/features/receipts/repository';
import { formatCurrencyCents } from '@/lib/currency';
import { generateUuid } from '@/lib/uuid';
import { syncEngine } from '@/features/sync/engine';
import { useSyncStore } from '@/features/sync/store';
import { clearInteractionMark, markInteractionStage } from '@/lib/interaction-perf';
import { createLogger } from '@/lib/logger';
import { toLocalCalendarDate, type LocalCalendarDate } from '@/lib/period';
import {
  queryAtRevision,
  useAppStore,
  type QuickAddInitialAction,
  type QuickAddMode,
} from '@/store/app-store';
import { useThemeFont } from '@/theme/font-context';
import { colors, radii, shadows, spacing, typography } from '@/theme/tokens';
import { resolveActiveHouseholdContext } from '../context';
import { formatQuickAddDateChip, resolveTransactionOccurredAtMs } from '../date-labels';
import {
  addQuickChipAmount,
  applyKeypadKey,
  formatLiveKeypadDisplay,
  formatMinorUnitsToRawInput,
  getCurrencyDecimals,
  getQuickAddChips,
  parseRawInputToMinorUnits,
  type KeypadKey,
} from '../keypad';
import { getLatestCategoryForType, getTransactionDetail } from '../queries';
import {
  createTransaction,
  createTransactionWithShortfallTransfer,
  updateTransaction,
  type ShortfallCoverOption,
} from '../repository';
import { DatePickerSheet } from './DatePickerSheet';

const log = createLogger('transactions');

const KEYPAD_ROWS_DECIMAL: readonly (readonly KeypadKey[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'backspace'],
];

const KEYPAD_ROWS_ZERO_DECIMAL: readonly (readonly KeypadKey[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'backspace'],
];

function readCurrentUid(): string | null {
  try {
    return getAuth(getApp()).currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

interface QuickAddInitialData {
  readonly status: 'closed' | 'ready' | 'not_found';
  readonly household: HouseholdRow | null;
  readonly actorMember: MemberRow | null;
  readonly members: readonly MemberRow[];
  readonly allCategories: readonly CategoryRow[];
  readonly unpaidLoans: readonly LoanCardItem[];
  readonly mode: QuickAddMode;
  readonly rawInput: string;
  readonly selectedCategoryId: string | null;
  readonly selectedLoanId: string | null;
  readonly selectedMemberId: string | null;
  readonly selectedDate: LocalCalendarDate;
  readonly existingOccurredAtMs: number | null;
  readonly titleInput: string;
  readonly noteInput: string;
  readonly isNoteExpanded: boolean;
}

function resolveDefaultUnpaidLoan(
  unpaidLoans: readonly LoanCardItem[],
  preferredLoanId: string | null,
): LoanCardItem | null {
  if (unpaidLoans.length === 0) {
    return null;
  }
  if (preferredLoanId) {
    const matched = unpaidLoans.find((item) => item.loan.id === preferredLoanId);
    if (matched) {
      return matched;
    }
  }
  return (
    unpaidLoans.find(
      (item) => item.dueStatus === 'overdue' || item.dueStatus === 'due_soon',
    ) ?? unpaidLoans[0]
  );
}

function loadQuickAddInitialData(params: {
  readonly isQuickAddOpen: boolean;
  readonly quickAddMode: QuickAddMode;
  readonly quickAddLoanId: string | null;
  readonly quickAddEditingTransactionId: string | null;
}): QuickAddInitialData {
  const { isQuickAddOpen, quickAddMode, quickAddLoanId, quickAddEditingTransactionId } = params;
  const todayDate = toLocalCalendarDate();
  if (!isQuickAddOpen) {
    return {
      status: 'closed',
      household: null,
      actorMember: null,
      members: [],
      allCategories: [],
      unpaidLoans: [],
      mode: quickAddMode,
      rawInput: '',
      selectedCategoryId: null,
      selectedLoanId: null,
      selectedMemberId: null,
      selectedDate: todayDate,
      existingOccurredAtMs: null,
      titleInput: '',
      noteInput: '',
      isNoteExpanded: false,
    };
  }

  const startedAtMs = Date.now();
  const ctxRes = resolveActiveHouseholdContext(readCurrentUid());
  if (!ctxRes.ok || !ctxRes.value) {
    markInteractionStage('quick_add_open', 'queries_ready', {
      queryDurationMs: Date.now() - startedAtMs,
      hasHousehold: false,
    });
    return {
      status: 'ready',
      household: null,
      actorMember: null,
      members: [],
      allCategories: [],
      unpaidLoans: [],
      mode: quickAddMode,
      rawInput: '',
      selectedCategoryId: null,
      selectedLoanId: null,
      selectedMemberId: null,
      selectedDate: todayDate,
      existingOccurredAtMs: null,
      titleInput: '',
      noteInput: '',
      isNoteExpanded: false,
    };
  }

  const ctx = ctxRes.value;
  const catRes = listActiveCategories(ctx.household.id);
  const activeCats = catRes.ok ? catRes.value : [];
  const unpaidLoans =
    !quickAddEditingTransactionId && quickAddMode === 'loan_payment'
      ? (() => {
          const loansRes = getLoansDashboardSnapshot({
            currentDate: todayDate,
            householdId: ctx.household.id,
          });
          return loansRes.ok && loansRes.value
            ? loansRes.value.loans.filter((item) => item.remainingPrincipalCents > 0)
            : [];
        })()
      : [];
  const decimals = getCurrencyDecimals(ctx.household.baseCurrency);

  if (quickAddEditingTransactionId) {
    const detailRes = getTransactionDetail({
      householdId: ctx.household.id,
      transactionId: quickAddEditingTransactionId,
    });
    if (!detailRes.ok) {
      return {
        status: 'not_found',
        household: ctx.household,
        actorMember: ctx.actorMember,
        members: ctx.members,
        allCategories: activeCats,
        unpaidLoans,
        mode: quickAddMode,
        rawInput: '',
        selectedCategoryId: null,
        selectedLoanId: null,
        selectedMemberId: null,
        selectedDate: todayDate,
        existingOccurredAtMs: null,
        titleInput: '',
        noteInput: '',
        isNoteExpanded: false,
      };
    }
    const detail = detailRes.value;
    const editMode: QuickAddMode = detail.type === 'income' ? 'income' : 'expense';
    const matchingCat = activeCats.find(
      (c) => c.id === detail.categoryId && c.kind === editMode,
    );
    markInteractionStage('quick_add_open', 'queries_ready', {
      queryDurationMs: Date.now() - startedAtMs,
      mode: editMode,
      isEditing: true,
    });
    return {
      status: 'ready',
      household: ctx.household,
      actorMember: ctx.actorMember,
      members: ctx.members,
      allCategories: activeCats,
      unpaidLoans,
      mode: editMode,
      rawInput: formatMinorUnitsToRawInput(detail.amountCents, decimals),
      selectedCategoryId: matchingCat ? matchingCat.id : null,
      selectedLoanId: null,
      selectedMemberId: detail.memberId,
      selectedDate: toLocalCalendarDate(new Date(detail.occurredAtMs)),
      existingOccurredAtMs: detail.occurredAtMs,
      titleInput: detail.title,
      noteInput: detail.note ?? '',
      isNoteExpanded: detail.note !== null,
    };
  }

  const defaultLoan = resolveDefaultUnpaidLoan(unpaidLoans, quickAddLoanId);
  const initialRawInput =
    quickAddMode === 'loan_payment' && defaultLoan?.loan.minimumPaymentCents
      ? formatCentsForInput(defaultLoan.loan.minimumPaymentCents, ctx.household.baseCurrency)
      : '';

  const latestRes =
    quickAddMode === 'expense' || quickAddMode === 'income'
      ? getLatestCategoryForType({
          householdId: ctx.household.id,
          kind: quickAddMode,
        })
      : null;

  markInteractionStage('quick_add_open', 'queries_ready', {
    queryDurationMs: Date.now() - startedAtMs,
    mode: quickAddMode,
    isEditing: false,
  });

  return {
    status: 'ready',
    household: ctx.household,
    actorMember: ctx.actorMember,
    members: ctx.members,
    allCategories: activeCats,
    unpaidLoans,
    mode: quickAddMode,
    rawInput: initialRawInput,
    selectedCategoryId: latestRes && latestRes.ok ? latestRes.value : null,
    selectedLoanId: defaultLoan ? defaultLoan.loan.id : null,
    selectedMemberId: ctx.actorMember.id,
    selectedDate: todayDate,
    existingOccurredAtMs: null,
    titleInput: '',
    noteInput: '',
    isNoteExpanded: false,
  };
}

/** Global Quick Add bottom sheet for creating and editing Expense, Income, and Loan Payment entries. */
export function QuickAddSheet() {
  const isQuickAddOpen = useAppStore((s) => s.isQuickAddOpen);
  const quickAddMode = useAppStore((s) => s.quickAddMode);
  const quickAddLoanId = useAppStore((s) => s.quickAddLoanId);
  const quickAddEditingTransactionId = useAppStore((s) => s.quickAddEditingTransactionId);
  const quickAddInitialAction = useAppStore((s) => s.quickAddInitialAction);
  const closeQuickAdd = useAppStore((s) => s.closeQuickAdd);
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const showToast = useAppStore((s) => s.showToast);

  const initialData = useMemo<QuickAddInitialData>(
    () =>
      loadQuickAddInitialData({
        isQuickAddOpen,
        quickAddMode,
        quickAddLoanId,
        quickAddEditingTransactionId,
      }),
    [isQuickAddOpen, quickAddEditingTransactionId, quickAddMode, quickAddLoanId],
  );

  useEffect(() => {
    if (isQuickAddOpen && initialData.status === 'not_found') {
      log.warn('QuickAdd target transaction not found', {
        transactionId: quickAddEditingTransactionId,
      });
      closeQuickAdd();
      bumpDataRevision();
      showToast('This transaction was already deleted');
    }
  }, [
    isQuickAddOpen,
    initialData.status,
    quickAddEditingTransactionId,
    closeQuickAdd,
    bumpDataRevision,
    showToast,
  ]);

  if (!isQuickAddOpen || initialData.status !== 'ready') {
    return null;
  }

  const sessionKey = `${quickAddEditingTransactionId ?? 'create'}:${quickAddMode}:${quickAddLoanId ?? ''}:${quickAddInitialAction ?? ''}`;

  return (
    <QuickAddSheetContent
      key={sessionKey}
      initialData={initialData}
      quickAddLoanId={quickAddLoanId}
      quickAddEditingTransactionId={quickAddEditingTransactionId}
      quickAddInitialAction={quickAddInitialAction}
      closeQuickAdd={closeQuickAdd}
      bumpDataRevision={bumpDataRevision}
      showToast={showToast}
    />
  );
}

interface QuickAddSheetContentProps {
  readonly initialData: QuickAddInitialData;
  readonly quickAddLoanId: string | null;
  readonly quickAddEditingTransactionId: string | null;
  readonly quickAddInitialAction: QuickAddInitialAction;
  readonly closeQuickAdd: () => void;
  readonly bumpDataRevision: () => void;
  readonly showToast: (message: string) => void;
}

function QuickAddSheetContent({
  initialData,
  quickAddLoanId,
  quickAddEditingTransactionId,
  quickAddInitialAction,
  closeQuickAdd,
  bumpDataRevision,
  showToast,
}: QuickAddSheetContentProps) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  const submitLockRef = useRef(false);
  const { topInset, bottomPadding } = useOverlayInsets();
  const { fontFallback } = useThemeFont();

  const [mode, setMode] = useState<QuickAddMode>(initialData.mode);
  const [rawInput, setRawInput] = useState(initialData.rawInput);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    initialData.selectedCategoryId,
  );
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(
    initialData.selectedLoanId,
  );
  const [isExtraPrincipal, setIsExtraPrincipal] = useState(false);
  const [hasManualAmountEdit, setHasManualAmountEdit] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(
    initialData.selectedMemberId,
  );
  const [selectedDate, setSelectedDate] = useState<LocalCalendarDate>(initialData.selectedDate);
  const [titleInput, setTitleInput] = useState(initialData.titleInput);
  const [noteInput, setNoteInput] = useState(initialData.noteInput);
  const [isNoteExpanded, setIsNoteExpanded] = useState(initialData.isNoteExpanded);
  const [isTextInputFocused, setIsTextInputFocused] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(
    () =>
      quickAddInitialAction === 'scan' &&
      Boolean(initialData.household && initialData.actorMember && initialData.allCategories.length > 0),
  );
  const [receiptDraft, setReceiptDraft] = useState<ReceiptScanCompletion | null>(null);
  const [receiptPillExpanded, setReceiptPillExpanded] = useState(false);
  const [foreignAmountConfirmed, setForeignAmountConfirmed] = useState(true);
  const [zeroTotalDismissed, setZeroTotalDismissed] = useState(false);
  const [shortfallCover, setShortfallCover] = useState<ShortfallCoverOption>({ kind: 'none' });
  const isOnline = useSyncStore.getState?.()?.syncStatus !== 'offline';
  const receiptDraftRef = useRef<ReceiptScanCompletion | null>(null);
  const openSalarySplit = useAppStore((s) => s.openSalarySplit);
  const dataRevision = useAppStore((s) => s.dataRevision);

  const isEditing = Boolean(quickAddEditingTransactionId);
  const today = useMemo(() => toLocalCalendarDate(), []);

  useEffect(() => {
    receiptDraftRef.current = receiptDraft;
  }, [receiptDraft]);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      setIsTextInputFocused(false);
    });
    return () => {
      sub.remove();
    };
  }, []);

  useEffect(() => {
    log.action('QuickAddSheet opened', {
      mode: initialData.mode,
      isEditing: Boolean(quickAddEditingTransactionId),
    });
    markInteractionStage('quick_add_open', 'present_called', {
      mode: initialData.mode,
      isEditing: Boolean(quickAddEditingTransactionId),
    });
    isPresentedRef.current = true;
    const sheet = sheetRef.current;
    sheet?.present();
    return () => {
      if (isPresentedRef.current) {
        isPresentedRef.current = false;
        sheet?.dismiss();
      }
    };
  }, [initialData.mode, quickAddEditingTransactionId]);

  const handleDismiss = useCallback(() => {
    isPresentedRef.current = false;
    setIsDatePickerOpen(false);
    setIsTextInputFocused(false);
    setScannerOpen(false);
    if (receiptDraftRef.current) {
      void deleteReceiptFile(receiptDraftRef.current.draftRelativeUri);
      receiptDraftRef.current = null;
      setReceiptDraft(null);
    }
    setReceiptPillExpanded(false);
    setForeignAmountConfirmed(true);
    setZeroTotalDismissed(false);
    closeQuickAdd();
  }, [closeQuickAdd]);

  const {
    household,
    actorMember,
    members,
    allCategories,
    unpaidLoans: initialUnpaidLoans,
  } = initialData;
  const unpaidLoans = useMemo(() => {
    if (initialUnpaidLoans.length > 0 || !household || mode !== 'loan_payment') {
      return initialUnpaidLoans;
    }
    const loansRes = getLoansDashboardSnapshot({
      currentDate: today,
      householdId: household.id,
    });
    return loansRes.ok && loansRes.value
      ? loansRes.value.loans.filter((item) => item.remainingPrincipalCents > 0)
      : [];
  }, [initialUnpaidLoans, household, mode, today]);
  const currencyCode = household?.baseCurrency ?? 'USD';
  const decimals = getCurrencyDecimals(currencyCode);
  const quickChips = useMemo(() => getQuickAddChips(currencyCode), [currencyCode]);
  const modeCategories = useMemo(
    () =>
      mode === 'expense' || mode === 'income'
        ? allCategories.filter((c) => c.kind === mode)
        : [],
    [allCategories, mode],
  );
  const isMissingCatalog =
    !household ||
    !actorMember ||
    members.length === 0 ||
    (mode === 'loan_payment' ? unpaidLoans.length === 0 : modeCategories.length === 0);

  const envelopeSnapshot = useMemo(() => {
    if (!household) {
      return null;
    }
    const res = queryAtRevision(dataRevision, () =>
      getEnvelopeSnapshot({
        householdId: household.id,
        currentDate: today,
        selectedOffset: 0,
      }),
    );
    return res.ok ? res.value : null;
  }, [household, today, dataRevision]);

  const isEnvelopeModeActive = useMemo(() => {
    if (!household || !envelopeSnapshot) {
      return false;
    }
    return (
      household.envelopeModeEnabledAtMs !== null ||
      envelopeSnapshot.readyToAssignCents > 0 ||
      envelopeSnapshot.envelopes.some(
        (e) =>
          e.fundedCents > 0 ||
          e.carriedOverCents !== 0 ||
          e.transfersInCents > 0 ||
          e.transfersOutCents > 0,
      )
    );
  }, [household, envelopeSnapshot]);

  const targetEnvelope = useMemo(() => {
    if (!envelopeSnapshot) {
      return null;
    }
    if (mode === 'loan_payment') {
      if (!envelopeSnapshot.activeLoanEnvelopeCategoryId) {
        return null;
      }
      return (
        envelopeSnapshot.envelopes.find(
          (e) => e.category.id === envelopeSnapshot.activeLoanEnvelopeCategoryId,
        ) ?? null
      );
    }
    if (mode === 'expense' && selectedCategoryId) {
      return envelopeSnapshot.envelopes.find((e) => e.category.id === selectedCategoryId) ?? null;
    }
    return null;
  }, [envelopeSnapshot, mode, selectedCategoryId]);

  const currentAmountCents = parseRawInputToMinorUnits(rawInput, decimals);
  const shortfallCents = useMemo(() => {
    if (!isEnvelopeModeActive || isEditing || currentAmountCents <= 0) {
      return 0;
    }
    if (mode !== 'expense' && mode !== 'loan_payment') {
      return 0;
    }
    return Math.max(0, currentAmountCents - (targetEnvelope?.availableCents ?? 0));
  }, [isEnvelopeModeActive, isEditing, currentAmountCents, mode, targetEnvelope]);

  const handleModeChange = useCallback(
    (nextMode: string) => {
      if (nextMode !== 'expense' && nextMode !== 'income' && nextMode !== 'loan_payment') return;
      if (isEditing && nextMode === 'loan_payment') return;
      if (nextMode === mode) return;

      const prevMode = mode;
      log.action('QuickAdd mode changed', { from: prevMode, to: nextMode });
      if (prevMode === 'expense' && nextMode !== 'expense' && receiptDraftRef.current) {
        void deleteReceiptFile(receiptDraftRef.current.draftRelativeUri);
        receiptDraftRef.current = null;
        setReceiptDraft(null);
        setReceiptPillExpanded(false);
        setForeignAmountConfirmed(true);
        setZeroTotalDismissed(false);
      }
      setMode(nextMode);

      if (nextMode === 'loan_payment') {
        const targetLoan =
          unpaidLoans.find((item) => item.loan.id === selectedLoanId) ??
          resolveDefaultUnpaidLoan(unpaidLoans, quickAddLoanId);
        setSelectedLoanId(targetLoan ? targetLoan.loan.id : null);
        if (!hasManualAmountEdit) {
          setRawInput(
            targetLoan?.loan.minimumPaymentCents
              ? formatCentsForInput(targetLoan.loan.minimumPaymentCents, currencyCode)
              : '',
          );
        }
        return;
      }

      if (prevMode === 'loan_payment' && !hasManualAmountEdit) {
        setRawInput('');
      }

      if (household) {
        const latestRes = getLatestCategoryForType({
          householdId: household.id,
          kind: nextMode,
        });
        setSelectedCategoryId(latestRes.ok ? latestRes.value : null);
      } else {
        setSelectedCategoryId(null);
      }
    },
    [
      isEditing,
      mode,
      household,
      unpaidLoans,
      selectedLoanId,
      quickAddLoanId,
      hasManualAmountEdit,
      currencyCode,
    ],
  );

  const handleSelectLoan = useCallback(
    (loanItem: LoanCardItem) => {
      setSelectedLoanId(loanItem.loan.id);
      if (!hasManualAmountEdit) {
        setRawInput(
          loanItem.loan.minimumPaymentCents
            ? formatCentsForInput(loanItem.loan.minimumPaymentCents, currencyCode)
            : '',
        );
      }
    },
    [hasManualAmountEdit, currencyCode],
  );

  const handleKeyPress = useCallback(
    (key: KeypadKey) => {
      setHasManualAmountEdit(true);
      setRawInput((prev) => applyKeypadKey(prev, key, decimals));
      setForeignAmountConfirmed(true);
    },
    [decimals],
  );

  const handleQuickChip = useCallback(
    (minorUnits: number) => {
      setHasManualAmountEdit(true);
      setForeignAmountConfirmed(true);
      setRawInput((prev) => {
        const res = addQuickChipAmount(prev, minorUnits, decimals);
        if (res.capped) {
          showToast('Maximum amount reached');
        }
        return res.nextRawInput;
      });
    },
    [decimals, showToast],
  );

  const handleGetIdToken = useCallback(async (forceRefresh?: boolean) => {
    try {
      const user = getAuth(getApp()).currentUser;
      if (!user) return null;
      return await user.getIdToken(Boolean(forceRefresh));
    } catch {
      return null;
    }
  }, []);

  const handleScanComplete = useCallback(
    (completion: ReceiptScanCompletion) => {
      if (
        receiptDraftRef.current &&
        receiptDraftRef.current.draftRelativeUri !== completion.draftRelativeUri
      ) {
        void deleteReceiptFile(receiptDraftRef.current.draftRelativeUri);
      }

      setScannerOpen(false);
      receiptDraftRef.current = completion;
      setReceiptDraft(completion);
      setReceiptPillExpanded(false);
      setZeroTotalDismissed(false);

      const nextMerchant = completion.parsed.merchant.trim().slice(0, 120);
      if (nextMerchant && nextMerchant !== 'Unknown merchant') {
        setTitleInput(nextMerchant);
      } else if (!titleInput.trim()) {
        setTitleInput('Unknown merchant');
      }

      if (completion.parsed.purchasedAtIso) {
        const match = completion.parsed.purchasedAtIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (match) {
          const parsedDate: LocalCalendarDate = {
            year: Number(match[1]),
            month: Number(match[2]),
            day: Number(match[3]),
          };
          const parsedKey =
            parsedDate.year * 10000 + parsedDate.month * 100 + parsedDate.day;
          const todayKey = today.year * 10000 + today.month * 100 + today.day;
          if (parsedKey <= todayKey) {
            setSelectedDate(parsedDate);
          }
        }
      }

      if (completion.parsed.suggestedCategory) {
        const matchedCat = modeCategories.find(
          (c) =>
            c.name.toLowerCase() ===
            completion.parsed.suggestedCategory!.trim().toLowerCase(),
        );
        if (matchedCat) {
          setSelectedCategoryId(matchedCat.id);
        }
      }

      if (completion.parsed.currencyCode !== currencyCode) {
        setForeignAmountConfirmed(false);
      } else {
        setForeignAmountConfirmed(true);
        if (completion.parsed.totalCents > 0) {
          setRawInput(
            formatCentsForInput(completion.parsed.totalCents, currencyCode),
          );
        }
      }
    },
    [currencyCode, modeCategories, titleInput, today],
  );

  const handleSave = useCallback(async () => {
    if (submitLockRef.current || submitting) {
      return;
    }
    if (!household || !actorMember) {
      showToast('Household context unavailable');
      return;
    }
    if (members.length === 0) {
      return;
    }
    if (mode !== 'loan_payment' && modeCategories.length === 0) {
      return;
    }

    log.action('QuickAdd save pressed', {
      mode,
      isEditing: Boolean(quickAddEditingTransactionId),
    });
    submitLockRef.current = true;
    setSubmitting(true);

    try {
      const amountCents = parseRawInputToMinorUnits(rawInput, decimals);
      if (amountCents <= 0) {
        log.feedback('QuickAdd validation failed: missing amount', { level: 'warn', mode });
        showToast('Enter an amount first');
        return;
      }

      const occurredAtMs = resolveTransactionOccurredAtMs(
        selectedDate,
        today,
        initialData.existingOccurredAtMs,
      );

      if (mode === 'loan_payment') {
        const selectedLoan = unpaidLoans.find((item) => item.loan.id === selectedLoanId);
        if (!selectedLoan) {
          log.feedback('QuickAdd validation failed: no active loan selected', { level: 'warn' });
          showToast('Add an active loan in Loans first');
          return;
        }

        if (isEnvelopeModeActive && !isEditing && shortfallCents > 0 && shortfallCover.kind === 'none') {
          showToast(
            `Short by ${formatCurrencyCents(shortfallCents, currencyCode)} — choose a cover source`,
          );
          return;
        }

        const loanPayRes = logLoanPayment({
          householdId: household.id,
          loanId: selectedLoan.loan.id,
          loanName: selectedLoan.loan.name,
          amountCents,
          memberId: selectedMemberId ?? actorMember.id,
          isExtraPrincipal,
          occurredAtMs,
          uid: readCurrentUid(),
          shortfallCover: isEnvelopeModeActive && !isEditing ? shortfallCover : undefined,
        });

        if (!loanPayRes.ok) {
          log.warn('Loan payment save failed', {
            code: loanPayRes.error.code,
            loanId: selectedLoan.loan.id,
          });
          if (loanPayRes.error.code === 'NOT_FOUND') {
            closeQuickAdd();
            bumpDataRevision();
            showToast('This loan was already deleted');
            return;
          }
          showToast(loanPayRes.error.message);
          return;
        }

        log.action('Loan payment saved', {
          loanId: selectedLoan.loan.id,
          amountCents,
          isExtraPrincipal,
        });
        closeQuickAdd();
        showToast('Payment logged');
        return;
      }

      const selectedCategory = modeCategories.find((c) => c.id === selectedCategoryId);
      if (!selectedCategory) {
        log.feedback('QuickAdd validation failed: missing category', { level: 'warn', mode });
        showToast('Select a category first');
        return;
      }

      const resolvedTitle = titleInput.trim() || selectedCategory.name;
      const resolvedNote = noteInput.trim() || null;

      if (
        mode === 'expense' &&
        isEnvelopeModeActive &&
        !isEditing &&
        shortfallCents > 0 &&
        shortfallCover.kind === 'none'
      ) {
        showToast(
          `Short by ${formatCurrencyCents(shortfallCents, currencyCode)} — choose a cover source`,
        );
        return;
      }

      let savedTransaction: { id: string; householdId: string; occurredAtMs: number; updatedAtMs: number } | null =
        null;

      if (quickAddEditingTransactionId) {
        const updateRes = updateTransaction({
          householdId: household.id,
          transactionId: quickAddEditingTransactionId,
          memberId: selectedMemberId ?? undefined,
          type: mode,
          categoryId: selectedCategory.id,
          loanId: null,
          amountCents,
          title: resolvedTitle,
          note: resolvedNote,
          occurredAtMs,
        });
        if (!updateRes.ok) {
          log.warn('Transaction save failed', {
            code: updateRes.error.code,
            isEditing: true,
          });
          if (updateRes.error.code === 'NOT_FOUND') {
            closeQuickAdd();
            bumpDataRevision();
            showToast('This transaction was already deleted');
            return;
          }
          showToast(updateRes.error.message);
          return;
        }
        savedTransaction = updateRes.value;
      } else if (mode === 'expense' && isEnvelopeModeActive) {
        const createRes = createTransactionWithShortfallTransfer({
          householdId: household.id,
          actorMemberId: actorMember.id,
          memberId: selectedMemberId ?? actorMember.id,
          type: mode,
          categoryId: selectedCategory.id,
          loanId: null,
          amountCents,
          title: resolvedTitle,
          note: resolvedNote,
          occurredAtMs,
          shortfallCover,
        });
        if (!createRes.ok) {
          log.warn('Transaction save failed', {
            code: createRes.error.code,
            isEditing: false,
          });
          showToast(createRes.error.message);
          return;
        }
        savedTransaction = createRes.value.transaction;
      } else {
        const createRes = createTransaction({
          householdId: household.id,
          actorMemberId: actorMember.id,
          memberId: selectedMemberId ?? actorMember.id,
          type: mode,
          categoryId: selectedCategory.id,
          loanId: null,
          amountCents,
          title: resolvedTitle,
          note: resolvedNote,
          occurredAtMs,
        });
        if (!createRes.ok) {
          log.warn('Transaction save failed', {
            code: createRes.error.code,
            isEditing: false,
          });
          showToast(createRes.error.message);
          return;
        }
        savedTransaction = createRes.value;
      }

      const mutationRes = { ok: true as const, value: savedTransaction };

      if (mode === 'expense' && receiptDraftRef.current) {
        const draft = receiptDraftRef.current;
        const receiptId = generateUuid();
        const committed = await commitDraftReceiptImage(
          draft.draftRelativeUri,
          receiptId,
        );
        if (committed.ok) {
          let purchasedAtMs: number | null = null;
          if (draft.parsed.purchasedAtIso) {
            const match = draft.parsed.purchasedAtIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (match) {
              purchasedAtMs = new Date(
                Number(match[1]),
                Number(match[2]) - 1,
                Number(match[3]),
                12,
                0,
                0,
                0,
              ).getTime();
            }
          }
          const attachRes = attachOrReplaceReceipt({
            householdId: household.id,
            transactionId: mutationRes.value.id,
            receiptId,
            merchant: draft.parsed.merchant.trim().slice(0, 120) || resolvedTitle,
            purchasedAtMs,
            currencyCode: draft.parsed.currencyCode,
            totalCents: draft.parsed.totalCents,
            taxCents: draft.parsed.taxCents,
            lineItems: draft.parsed.lineItems,
            localImageUri: committed.value,
          });
          if (attachRes.ok) {
            if (attachRes.value.replacedRelativeUri) {
              void deleteReceiptFile(attachRes.value.replacedRelativeUri);
            }
            receiptDraftRef.current = null;
            setReceiptDraft(null);
          } else {
            await deleteReceiptFile(committed.value);
            showToast(attachRes.error.message);
          }
        } else {
          await deleteReceiptFile(draft.draftRelativeUri);
          showToast(committed.error.message);
        }
      }

      log.action(quickAddEditingTransactionId ? 'Transaction updated' : 'Transaction created', {
        transactionId: mutationRes.value.id,
        mode,
        amountCents,
        categoryId: selectedCategory.id,
        note: resolvedNote,
        householdId: mutationRes.value.householdId,
        occurredAtMs: mutationRes.value.occurredAtMs,
        updatedAtMs: mutationRes.value.updatedAtMs,
        dataRevisionBeforeBump: useAppStore.getState().dataRevision,
      });
      bumpDataRevision();
      log.debug('QuickAdd post-bumpDataRevision', {
        transactionId: mutationRes.value.id,
        dataRevisionAfterBump: useAppStore.getState().dataRevision,
      });
      useSyncStore.getState().refreshCountsFromDb();
      if (readCurrentUid()) {
        void syncEngine.flushOutbox(household.id);
      }
      closeQuickAdd();
      showToast(quickAddEditingTransactionId ? 'Transaction updated' : 'Saved to Activity');
      if (!quickAddEditingTransactionId && mode === 'income') {
        openSalarySplit({
          amountCents,
          occurredAtMs,
          sourceTitle: resolvedTitle,
        });
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }, [
    submitting,
    household,
    actorMember,
    modeCategories,
    unpaidLoans,
    members.length,
    rawInput,
    decimals,
    selectedCategoryId,
    selectedLoanId,
    isExtraPrincipal,
    titleInput,
    noteInput,
    selectedDate,
    today,
    initialData.existingOccurredAtMs,
    quickAddEditingTransactionId,
    selectedMemberId,
    mode,
    currencyCode,
    isEditing,
    isEnvelopeModeActive,
    shortfallCents,
    shortfallCover,
    openSalarySplit,
    showToast,
    closeQuickAdd,
    bumpDataRevision,
  ]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
      />
    ),
    [],
  );

  const parsedAmountCents = parseRawInputToMinorUnits(rawInput, decimals);
  const isCurrencyMismatchBlocked =
    mode === 'expense' &&
    receiptDraft !== null &&
    receiptDraft.parsed.currencyCode !== currencyCode &&
    (!foreignAmountConfirmed || parsedAmountCents <= 0);

  const renderFooter = useCallback(
    (footerProps: BottomSheetFooterProps) => (
      <BottomSheetFooter
        {...footerProps}
        bottomInset={bottomPadding}
      >
        <View
          style={{
            backgroundColor: colors.bgCard,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.sm,
            paddingBottom: spacing.xs,
            borderTopWidth: 1,
            borderTopColor: colors.borderSubtle,
          }}
        >
          <Button
            variant="primary"
            label={
              isEditing
                ? 'Save Changes'
                : mode === 'expense'
                  ? 'Save Expense'
                  : mode === 'income'
                    ? 'Save Income'
                    : 'Save Payment'
            }
            loading={submitting}
            disabled={submitting || isMissingCatalog || isCurrencyMismatchBlocked}
            onPress={() => void handleSave()}
          />
        </View>
      </BottomSheetFooter>
    ),
    [
      bottomPadding,
      isEditing,
      mode,
      submitting,
      isMissingCatalog,
      isCurrencyMismatchBlocked,
      handleSave,
    ],
  );

  const sheetAnimationConfigs = useBottomSheetTimingConfigs({
    duration: 200,
  });
  const keypadRows = decimals === 0 ? KEYPAD_ROWS_ZERO_DECIMAL : KEYPAD_ROWS_DECIMAL;
  const bodyType = typography.body;
  const inputFontFamily = fontFallback ? undefined : bodyType.fontFamily;

  return (
    <>
      <BottomSheetModal
        ref={sheetRef}
        snapPoints={['90%']}
        topInset={topInset}
        enableDynamicSizing={false}
        enablePanDownToClose
        animationConfigs={sheetAnimationConfigs}
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
        onAnimate={(_fromIndex, toIndex) => {
          if (toIndex >= 0) {
            markInteractionStage('quick_add_open', 'sheet_animating');
          }
        }}
        onChange={(index) => {
          if (index >= 0) {
            markInteractionStage('quick_add_open', 'sheet_visible');
            clearInteractionMark('quick_add_open');
          }
        }}
        onDismiss={handleDismiss}
        backdropComponent={renderBackdrop}
        footerComponent={renderFooter}
        handleIndicatorStyle={{ backgroundColor: colors.grabber, width: 40, height: 4 }}
        backgroundStyle={{
          backgroundColor: colors.bgCard,
          borderTopLeftRadius: radii.sheet,
          borderTopRightRadius: radii.sheet,
          boxShadow: shadows.sheet,
        }}
      >
        <BottomSheetScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: spacing.lg,
            paddingBottom: spacing.navBase + bottomPadding,
            gap: spacing.md,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <AppText variant="sectionHeading" weight="extrabold">
              {isEditing ? 'Edit Transaction' : 'Quick Add'}
            </AppText>
            <IconButton
              icon="close"
              accessibilityLabel="Close Quick Add"
              onPress={() => sheetRef.current?.dismiss()}
            />
          </View>

          <SegmentedControl
            options={
              isEditing
                ? [
                    { key: 'expense', label: 'Expense' },
                    { key: 'income', label: 'Income' },
                  ]
                : [
                    { key: 'expense', label: 'Expense' },
                    { key: 'income', label: 'Income' },
                    { key: 'loan_payment', label: 'Loan Payment' },
                  ]
            }
            value={mode}
            onChange={handleModeChange}
          />

          {mode === 'expense' ? (
            <View style={{ gap: spacing.sm }}>
              <Pressable
                onPress={() => setScannerOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Scan receipt"
                style={{
                  minHeight: spacing.minTouch,
                  backgroundColor: colors.brandTint,
                  borderColor: colors.brandDashedBorder,
                  borderStyle: 'dashed',
                  borderWidth: 1.5,
                  borderRadius: radii.input,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: spacing.xs,
                }}
              >
                <Icon name="camera" size={18} color={colors.brand} />
                <AppText variant="caption" weight="semibold" tone="brand">
                  {receiptDraft ? 'Rescan receipt' : 'Scan receipt'}
                </AppText>
              </Pressable>

              {receiptDraft?.fallbackNotice ? (
                <Card
                  padding="default"
                  style={{
                    backgroundColor: colors.badgeWarnBg,
                    borderColor: colors.badgeWarnBorder,
                    borderWidth: 1,
                  }}
                >
                  <AppText variant="caption" style={{ color: colors.badgeWarnText }}>
                    {receiptDraft.fallbackNotice}
                  </AppText>
                </Card>
              ) : null}

              {receiptDraft &&
              receiptDraft.parsed.totalCents <= 0 &&
              !receiptDraft.isManualEmpty &&
              !zeroTotalDismissed ? (
                <Card
                  padding="default"
                  style={{
                    backgroundColor: colors.badgeWarnBg,
                    borderColor: colors.badgeWarnBorder,
                    borderWidth: 1,
                    gap: spacing.xs,
                  }}
                >
                  <AppText variant="caption" style={{ color: colors.badgeWarnText }}>
                    No total amount was found on this receipt. Retake or enter the amount manually.
                  </AppText>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        variant="secondary"
                        label="Retake"
                        onPress={() => setScannerOpen(true)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        variant="primary"
                        label="Continue manually"
                        onPress={() => setZeroTotalDismissed(true)}
                      />
                    </View>
                  </View>
                </Card>
              ) : null}

              {receiptDraft && receiptDraft.parsed.currencyCode !== currencyCode ? (
                <Card
                  padding="default"
                  style={{
                    backgroundColor: colors.badgeWarnBg,
                    borderColor: colors.badgeWarnBorder,
                    borderWidth: 1,
                    gap: spacing.xs,
                  }}
                >
                  <AppText variant="caption" style={{ color: colors.badgeWarnText }}>
                    Receipt is in {receiptDraft.parsed.currencyCode}, while your household uses {currencyCode}. Enter or confirm the {currencyCode} amount before saving.
                  </AppText>
                  {!foreignAmountConfirmed && parsedAmountCents > 0 ? (
                    <Button
                      variant="secondary"
                      label={`Confirm ${currencyCode} amount`}
                      onPress={() => setForeignAmountConfirmed(true)}
                    />
                  ) : null}
                </Card>
              ) : null}

              {receiptDraft ? (
                <Card padding="default" style={{ gap: spacing.sm }}>
                  <Pressable
                    onPress={() => setReceiptPillExpanded((prev) => !prev)}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle scanned receipt line items"
                    style={{
                      minHeight: spacing.minTouch,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: spacing.sm,
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText variant="caption" weight="semibold" numberOfLines={1}>
                        {receiptDraft.parsed.merchant}
                      </AppText>
                      <AppText variant="meta" tone="secondary" tabular>
                        {receiptDraft.parsed.lineItems.length}{' '}
                        {receiptDraft.parsed.lineItems.length === 1 ? 'item' : 'items'}
                      </AppText>
                    </View>
                    <Badge
                      label={
                        receiptDraft.parseMeta.parseSource === 'gemini'
                          ? 'Auto-filled'
                          : receiptDraft.parseMeta.parseSource === 'fallback_regex'
                            ? 'Offline match'
                            : 'Manual photo'
                      }
                      tone={
                        receiptDraft.parseMeta.parseSource === 'gemini'
                          ? 'income'
                          : 'neutral'
                      }
                    />
                    <Icon
                      name="chevronDown"
                      size={18}
                      color={colors.textSecondary}
                    />
                  </Pressable>

                  {receiptPillExpanded ? (
                    <ReceiptLineItemsEditor
                      items={receiptDraft.parsed.lineItems}
                      currencyCode={receiptDraft.parsed.currencyCode}
                      truncated={receiptDraft.lineItemsTruncated}
                      onChangeItems={(nextItems) => {
                        setReceiptDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                parsed: { ...prev.parsed, lineItems: nextItems },
                              }
                            : null,
                        );
                      }}
                    />
                  ) : null}
                </Card>
              ) : null}
            </View>
          ) : null}

          <View style={{ alignItems: 'center', paddingVertical: spacing.xs }}>
            <AppText
              variant="amountInput"
              tabular
              tone={mode === 'income' ? 'income' : 'primary'}
              accessibilityLabel={`Amount ${formatLiveKeypadDisplay(rawInput, currencyCode)}`}
            >
              {formatLiveKeypadDisplay(rawInput, currencyCode)}
            </AppText>
          </View>

          <ChipGroup>
            {quickChips.map((chip) => (
              <Chip
                key={chip.label}
                label={chip.label}
                onPress={() => handleQuickChip(chip.minorUnits)}
              />
            ))}
          </ChipGroup>

          {!isTextInputFocused ? (
            <View style={{ gap: spacing.xs }}>
              {keypadRows.map((row, rowIndex) => (
                <View key={`row-${rowIndex}`} style={{ flexDirection: 'row', gap: spacing.xs }}>
                  {row.map((key) => {
                    const isBackspace = key === 'backspace';
                    const isClear = key === 'clear';
                    const label = isBackspace ? 'Backspace' : isClear ? 'Clear' : key;
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        onPress={() => handleKeyPress(key)}
                        style={{
                          flex: 1,
                          minHeight: 48,
                          minWidth: spacing.minTouch,
                          borderRadius: radii.input,
                          backgroundColor: colors.surfaceSubtle,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {isBackspace ? (
                          <Icon name="backspace" size={20} color={colors.textPrimary} />
                        ) : (
                          <AppText variant="keypad" tabular>
                            {isClear ? 'C' : key}
                          </AppText>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          ) : null}

          {isEnvelopeModeActive && !isEditing && shortfallCents > 0 && envelopeSnapshot ? (
            <Card
              padding="default"
              style={{
                backgroundColor: colors.badgeWarnBg,
                borderColor: colors.badgeWarnBorder,
                borderWidth: 1,
                gap: spacing.xs,
              }}
            >
              <AppText variant="caption" weight="semibold" style={{ color: colors.badgeWarnText }}>
                Short by {formatCurrencyCents(shortfallCents, currencyCode)} in{' '}
                {targetEnvelope?.category.name ?? 'envelope'}. Cover from:
              </AppText>
              <ChipGroup>
                {envelopeSnapshot.readyToAssignCents >= shortfallCents ? (
                  <Chip
                    label={`Ready to Assign (${formatCurrencyCents(envelopeSnapshot.readyToAssignCents, currencyCode)})`}
                    selected={shortfallCover.kind === 'ready_to_assign'}
                    onPress={() => setShortfallCover({ kind: 'ready_to_assign' })}
                  />
                ) : null}
                {envelopeSnapshot.envelopes
                  .filter(
                    (env) =>
                      env.category.id !== targetEnvelope?.category.id &&
                      env.availableCents >= shortfallCents,
                  )
                  .map((env) => (
                    <Chip
                      key={env.category.id}
                      label={`${env.category.icon} ${env.category.name} (${formatCurrencyCents(env.availableCents, currencyCode)})`}
                      selected={
                        shortfallCover.kind === 'category' &&
                        shortfallCover.sourceCategoryId === env.category.id
                      }
                      onPress={() =>
                        setShortfallCover({
                          kind: 'category',
                          sourceCategoryId: env.category.id,
                        })
                      }
                    />
                  ))}
              </ChipGroup>
              {envelopeSnapshot.readyToAssignCents < shortfallCents &&
              envelopeSnapshot.envelopes.every(
                (env) =>
                  env.category.id === targetEnvelope?.category.id ||
                  env.availableCents < shortfallCents,
              ) ? (
                <AppText variant="caption" style={{ color: colors.badgeWarnText }}>
                  No envelope or Ready to Assign has enough to cover this shortfall.
                </AppText>
              ) : null}
            </Card>
          ) : null}

          {mode === 'loan_payment' ? (
            unpaidLoans.length === 0 ? (
              <Card padding="default">
                <AppText variant="body" tone="secondary">
                  Add an active loan in Loans first
                </AppText>
              </Card>
            ) : (
              <>
                <View style={{ gap: spacing.xs }}>
                  <AppText variant="caption" tone="secondary">
                    Loan
                  </AppText>
                  <ChipGroup>
                    {unpaidLoans.map((item) => (
                      <Chip
                        key={item.loan.id}
                        emoji={item.loan.icon}
                        label={item.loan.name}
                        selected={selectedLoanId === item.loan.id}
                        onPress={() => handleSelectLoan(item)}
                      />
                    ))}
                  </ChipGroup>
                </View>

                <ToggleSwitch
                  label="Extra Principal Payment"
                  value={isExtraPrincipal}
                  onValueChange={setIsExtraPrincipal}
                />
              </>
            )
          ) : isMissingCatalog ? (
            <Card padding="default">
              <AppText variant="body" tone="secondary">
                No active {mode} categories or household members are available right now.
              </AppText>
            </Card>
          ) : (
            <View style={{ gap: spacing.xs }}>
              <AppText variant="caption" tone="secondary">
                Category
              </AppText>
              <ChipGroup>
                {modeCategories.map((cat) => (
                  <Chip
                    key={cat.id}
                    emoji={cat.icon}
                    label={cat.name}
                    selected={selectedCategoryId === cat.id}
                    onPress={() => setSelectedCategoryId(cat.id)}
                  />
                ))}
              </ChipGroup>
            </View>
          )}

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" tone="secondary">
              Date & Member
            </AppText>
            <ChipGroup>
              <Chip
                emoji="📅"
                label={formatQuickAddDateChip(selectedDate, today)}
                selected
                onPress={() => setIsDatePickerOpen(true)}
                accessibilityLabel={`Date ${formatQuickAddDateChip(selectedDate, today)}`}
              />
              {members.map((member) => (
                <Chip
                  key={member.id}
                  label={member.displayName}
                  avatar={{
                    initial: member.displayName.trim().charAt(0).toUpperCase() || '?',
                    color: member.avatarColor,
                  }}
                  selected={selectedMemberId === member.id}
                  onPress={() => setSelectedMemberId(member.id)}
                />
              ))}
            </ChipGroup>
          </View>

          {mode !== 'loan_payment' ? (
            <>
              <View style={{ gap: spacing.xs }}>
                <AppText variant="caption" tone="secondary">
                  Merchant or source
                </AppText>
                <BottomSheetTextInput
                  value={titleInput}
                  onChangeText={setTitleInput}
                  maxLength={120}
                  placeholder="Merchant or source"
                  placeholderTextColor={colors.textSecondary}
                  accessibilityLabel="Merchant or source"
                  onFocus={() => setIsTextInputFocused(true)}
                  onBlur={() => setIsTextInputFocused(false)}
                  style={{
                    minHeight: 48,
                    backgroundColor: colors.bgCard,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                    borderRadius: radii.input,
                    paddingHorizontal: spacing.cardCompactX,
                    fontSize: bodyType.fontSize,
                    lineHeight: bodyType.lineHeight,
                    color: colors.textPrimary,
                    fontFamily: inputFontFamily,
                  }}
                />
              </View>

              {!isNoteExpanded ? (
                <Button
                  variant="soft"
                  label="Add note"
                  onPress={() => setIsNoteExpanded(true)}
                  style={{ alignSelf: 'flex-start' }}
                />
              ) : (
                <View style={{ gap: spacing.xs }}>
                  <AppText variant="caption" tone="secondary">
                    Note
                  </AppText>
                  <BottomSheetTextInput
                    value={noteInput}
                    onChangeText={setNoteInput}
                    maxLength={1000}
                    multiline
                    placeholder="Add note"
                    placeholderTextColor={colors.textSecondary}
                    accessibilityLabel="Add note"
                    onFocus={() => setIsTextInputFocused(true)}
                    onBlur={() => setIsTextInputFocused(false)}
                    style={{
                      minHeight: 72,
                      backgroundColor: colors.bgCard,
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                      borderRadius: radii.input,
                      paddingHorizontal: spacing.cardCompactX,
                      paddingVertical: spacing.sm,
                      fontSize: bodyType.fontSize,
                      lineHeight: bodyType.lineHeight,
                      color: colors.textPrimary,
                      fontFamily: inputFontFamily,
                      textAlignVertical: 'top',
                    }}
                  />
                </View>
              )}
            </>
          ) : null}
        </BottomSheetScrollView>
      </BottomSheetModal>

      <DatePickerSheet
        visible={isDatePickerOpen}
        selectedDate={selectedDate}
        maxDate={today}
        onSelectDate={setSelectedDate}
        onDismiss={() => setIsDatePickerOpen(false)}
      />

      <ReceiptScannerModal
        visible={scannerOpen}
        launchSource="quick_add"
        householdCurrency={currencyCode}
        expenseCategories={allCategories
          .filter((c) => c.kind === 'expense')
          .map((c) => c.name)}
        isOnline={isOnline}
        getIdToken={handleGetIdToken}
        onClose={() => setScannerOpen(false)}
        onComplete={handleScanComplete}
      />
    </>
  );
}
