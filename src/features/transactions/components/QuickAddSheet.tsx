import {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetTextInput,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
} from '@gorhom/bottom-sheet';
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';

import {
  AppText,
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
import { logLoanPayment } from '@/features/loans/actions';
import { formatCentsForInput } from '@/features/loans/form-parsers';
import { getLoansDashboardSnapshot, type LoanCardItem } from '@/features/loans/queries';
import { syncEngine } from '@/features/sync/engine';
import { useSyncStore } from '@/features/sync/store';
import { createLogger } from '@/lib/logger';
import { toLocalCalendarDate, type LocalCalendarDate } from '@/lib/period';
import { useAppStore, type QuickAddMode } from '@/store/app-store';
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
import { createTransaction, updateTransaction } from '../repository';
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

/** Global Quick Add bottom sheet for creating and editing Expense, Income, and Loan Payment entries. */
export function QuickAddSheet() {
  const sheetRef = useRef<BottomSheetModal>(null);
  const submitLockRef = useRef(false);
  const { topInset, bottomPadding } = useOverlayInsets();
  const { fontFallback } = useThemeFont();

  const isQuickAddOpen = useAppStore((s) => s.isQuickAddOpen);
  const quickAddMode = useAppStore((s) => s.quickAddMode);
  const quickAddLoanId = useAppStore((s) => s.quickAddLoanId);
  const quickAddEditingTransactionId = useAppStore((s) => s.quickAddEditingTransactionId);
  const closeQuickAdd = useAppStore((s) => s.closeQuickAdd);
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const showToast = useAppStore((s) => s.showToast);

  const initialData = useMemo<QuickAddInitialData>(() => {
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

    const ctxRes = resolveActiveHouseholdContext(readCurrentUid());
    if (!ctxRes.ok || !ctxRes.value) {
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
    const loansRes = getLoansDashboardSnapshot({
      currentDate: todayDate,
      householdId: ctx.household.id,
    });
    const unpaidLoans =
      loansRes.ok && loansRes.value
        ? loansRes.value.loans.filter((item) => item.remainingPrincipalCents > 0)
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
  }, [isQuickAddOpen, quickAddEditingTransactionId, quickAddMode, quickAddLoanId]);

  const [lastSessionKey, setLastSessionKey] = useState<string>('closed');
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

  // Sync form draft state when the sheet opens for a new create/edit session
  const currentSessionKey = isQuickAddOpen
    ? `open:${quickAddEditingTransactionId ?? 'create'}:${quickAddMode}:${quickAddLoanId ?? ''}`
    : 'closed';
  if (lastSessionKey !== currentSessionKey) {
    setLastSessionKey(currentSessionKey);
    if (initialData.status === 'ready') {
      setMode(initialData.mode);
      setRawInput(initialData.rawInput);
      setSelectedCategoryId(initialData.selectedCategoryId);
      setSelectedLoanId(initialData.selectedLoanId);
      setIsExtraPrincipal(false);
      setHasManualAmountEdit(false);
      setSelectedMemberId(initialData.selectedMemberId);
      setSelectedDate(initialData.selectedDate);
      setTitleInput(initialData.titleInput);
      setNoteInput(initialData.noteInput);
      setIsNoteExpanded(initialData.isNoteExpanded);
      setIsTextInputFocused(false);
      setIsDatePickerOpen(false);
    }
  }

  const isEditing = Boolean(quickAddEditingTransactionId);
  const today = useMemo(() => toLocalCalendarDate(), []);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      setIsTextInputFocused(false);
    });
    return () => {
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (initialData.status === 'closed') {
      sheetRef.current?.dismiss();
      return;
    }
    if (initialData.status === 'not_found') {
      log.warn('QuickAdd target transaction not found', {
        transactionId: quickAddEditingTransactionId,
      });
      closeQuickAdd();
      bumpDataRevision();
      showToast('This transaction was already deleted');
      return;
    }
    log.action('QuickAddSheet opened', {
      mode: initialData.mode,
      isEditing: Boolean(quickAddEditingTransactionId),
    });
    sheetRef.current?.present();
  }, [initialData.status, initialData.mode, quickAddEditingTransactionId, closeQuickAdd, bumpDataRevision, showToast]);

  const handleDismiss = useCallback(() => {
    setIsDatePickerOpen(false);
    setIsTextInputFocused(false);
    closeQuickAdd();
  }, [closeQuickAdd]);

  const { household, actorMember, members, allCategories, unpaidLoans } = initialData;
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

  const handleModeChange = useCallback(
    (nextMode: string) => {
      if (nextMode !== 'expense' && nextMode !== 'income' && nextMode !== 'loan_payment') return;
      if (isEditing && nextMode === 'loan_payment') return;
      if (nextMode === mode) return;

      const prevMode = mode;
      log.action('QuickAdd mode changed', { from: prevMode, to: nextMode });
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
    },
    [decimals],
  );

  const handleQuickChip = useCallback(
    (minorUnits: number) => {
      setHasManualAmountEdit(true);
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

  const handleSave = useCallback(() => {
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

        const loanPayRes = logLoanPayment({
          householdId: household.id,
          loanId: selectedLoan.loan.id,
          loanName: selectedLoan.loan.name,
          amountCents,
          memberId: selectedMemberId ?? actorMember.id,
          isExtraPrincipal,
          occurredAtMs,
          uid: readCurrentUid(),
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

      const mutationRes = quickAddEditingTransactionId
        ? updateTransaction({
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
          })
        : createTransaction({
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

      if (!mutationRes.ok) {
        log.warn('Transaction save failed', {
          code: mutationRes.error.code,
          isEditing: Boolean(quickAddEditingTransactionId),
        });
        if (mutationRes.error.code === 'NOT_FOUND' && quickAddEditingTransactionId) {
          closeQuickAdd();
          bumpDataRevision();
          showToast('This transaction was already deleted');
          return;
        }
        showToast(mutationRes.error.message);
        return;
      }

      log.action(quickAddEditingTransactionId ? 'Transaction updated' : 'Transaction created', {
        transactionId: mutationRes.value.id,
        mode,
        amountCents,
        categoryId: selectedCategory.id,
        note: resolvedNote,
      });
      bumpDataRevision();
      useSyncStore.getState().refreshCountsFromDb();
      if (readCurrentUid()) {
        void syncEngine.flushOutbox(household.id);
      }
      closeQuickAdd();
      showToast(quickAddEditingTransactionId ? 'Transaction updated' : 'Saved to Activity');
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
            disabled={submitting || isMissingCatalog}
            onPress={handleSave}
          />
        </View>
      </BottomSheetFooter>
    ),
    [bottomPadding, isEditing, mode, submitting, isMissingCatalog, handleSave],
  );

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
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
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
              onPress={handleDismiss}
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
                        style={({ pressed }) => ({
                          flex: 1,
                          minHeight: 48,
                          minWidth: spacing.minTouch,
                          borderRadius: radii.input,
                          backgroundColor: pressed ? colors.borderSubtle : colors.surfaceSubtle,
                          alignItems: 'center',
                          justifyContent: 'center',
                        })}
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
    </>
  );
}
