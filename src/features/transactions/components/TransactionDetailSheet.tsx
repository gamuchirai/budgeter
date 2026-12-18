import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  useBottomSheetTimingConfigs,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  IconButton,
  useOverlayInsets,
} from '@/components/ui';
import {
  ReceiptScannerModal,
  type ReceiptScanCompletion,
} from '@/features/receipts/components/ReceiptScannerModal';
import { ReceiptViewerSheet } from '@/features/receipts/components/ReceiptViewerSheet';
import {
  commitDraftReceiptImage,
  deleteReceiptFile,
} from '@/features/receipts/files';
import {
  attachOrReplaceReceipt,
  getReceiptByTransactionId,
} from '@/features/receipts/repository';
import { listActiveCategories } from '@/features/categories/repository';
import { syncEngine } from '@/features/sync/engine';
import { useSyncStore } from '@/features/sync/store';
import { generateUuid } from '@/lib/uuid';
import { formatCurrencyCents } from '@/lib/currency';
import { clearInteractionMark, markInteractionStage } from '@/lib/interaction-perf';
import { createLogger } from '@/lib/logger';
import { formatShortCalendarDate, toLocalCalendarDate } from '@/lib/period';
import { queryAtRevision, useAppStore } from '@/store/app-store';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { resolveActiveHouseholdContext } from '../context';
import { formatActivityDayHeader } from '../date-labels';
import { getTransactionDetail } from '../queries';
import { softDeleteTransaction } from '../repository';

const log = createLogger('transactions');

function readCurrentUid(): string | null {
  try {
    return getAuth(getApp()).currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

/** Shared bottom sheet for viewing, editing, and soft-deleting any household transaction. */
export function TransactionDetailSheet() {
  const sheetRef = useRef<BottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  const { topInset, bottomPadding } = useOverlayInsets();

  const activeDetailTransactionId = useAppStore((s) => s.activeDetailTransactionId);
  const dataRevision = useAppStore((s) => s.dataRevision);
  const closeTransactionDetail = useAppStore((s) => s.closeTransactionDetail);
  const openQuickAddEdit = useAppStore((s) => s.openQuickAddEdit);
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const showToast = useAppStore((s) => s.showToast);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [viewerExpanded, setViewerExpanded] = useState(false);
  const isOnline = useSyncStore.getState?.()?.syncStatus !== 'offline';

  const queryState = useMemo(() => {
    if (!activeDetailTransactionId) {
      return { status: 'closed' as const, detail: null, currencyCode: 'USD' };
    }
    const ctxRes = queryAtRevision(dataRevision, () =>
      resolveActiveHouseholdContext(readCurrentUid()),
    );
    if (!ctxRes.ok || !ctxRes.value) {
      return { status: 'no_context' as const, detail: null, currencyCode: 'USD' };
    }
    const res = getTransactionDetail({
      householdId: ctxRes.value.household.id,
      transactionId: activeDetailTransactionId,
    });
    if (!res.ok) {
      return {
        status: 'not_found' as const,
        detail: null,
        fullReceipt: null,
        expenseCategories: [] as string[],
        currencyCode: ctxRes.value.household.baseCurrency,
      };
    }
    const receiptRes = res.value.receipt
      ? getReceiptByTransactionId({
          householdId: ctxRes.value.household.id,
          transactionId: res.value.id,
        })
      : null;
    const catRes = listActiveCategories(ctxRes.value.household.id);
    const expenseCategories = catRes.ok
      ? catRes.value.filter((c) => c.kind === 'expense').map((c) => c.name)
      : [];
    return {
      status: 'ready' as const,
      detail: res.value,
      fullReceipt: receiptRes?.ok ? receiptRes.value : null,
      expenseCategories,
      currencyCode: ctxRes.value.household.baseCurrency,
    };
  }, [activeDetailTransactionId, dataRevision]);

  const detail = queryState.detail;
  const fullReceipt = queryState.fullReceipt ?? null;
  const expenseCategories = queryState.expenseCategories ?? [];
  const currencyCode = queryState.currencyCode;

  useEffect(() => {
    if (queryState.status === 'closed') {
      if (isPresentedRef.current) {
        isPresentedRef.current = false;
        sheetRef.current?.dismiss();
      }
      return;
    }
    if (queryState.status === 'no_context') {
      closeTransactionDetail();
      return;
    }
    if (queryState.status === 'not_found') {
      log.warn('Transaction detail target not found', {
        transactionId: activeDetailTransactionId,
      });
      closeTransactionDetail();
      bumpDataRevision();
      showToast('This transaction was already deleted');
      return;
    }
    log.action('TransactionDetailSheet opened', {
      transactionId: activeDetailTransactionId,
    });
    markInteractionStage('transaction_detail_open', 'present_called');
    isPresentedRef.current = true;
    sheetRef.current?.present();
  }, [queryState.status, activeDetailTransactionId, closeTransactionDetail, bumpDataRevision, showToast]);

  const handleDismiss = useCallback(() => {
    isPresentedRef.current = false;
    setConfirmingDelete(false);
    setDeleting(false);
    setScannerOpen(false);
    setViewerExpanded(false);
    closeTransactionDetail();
  }, [closeTransactionDetail]);

  const handleGetIdToken = useCallback(async (forceRefresh?: boolean) => {
    try {
      const user = getAuth(getApp()).currentUser;
      if (!user) return null;
      return await user.getIdToken(Boolean(forceRefresh));
    } catch {
      return null;
    }
  }, []);

  const handleAttachComplete = useCallback(
    async (completion: ReceiptScanCompletion) => {
      if (!detail) return;
      const receiptId = generateUuid();
      const committed = await commitDraftReceiptImage(
        completion.draftRelativeUri,
        receiptId,
      );
      if (!committed.ok) {
        await deleteReceiptFile(completion.draftRelativeUri);
        showToast(committed.error.message);
        return;
      }

      let purchasedAtMs: number | null = null;
      if (completion.parsed.purchasedAtIso) {
        const match = completion.parsed.purchasedAtIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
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
        householdId: detail.householdId,
        transactionId: detail.id,
        receiptId,
        merchant:
          completion.parsed.merchant.trim().slice(0, 120) || detail.title,
        purchasedAtMs,
        currencyCode: completion.parsed.currencyCode,
        totalCents: completion.parsed.totalCents,
        taxCents: completion.parsed.taxCents,
        lineItems: completion.parsed.lineItems,
        localImageUri: committed.value,
      });

      if (!attachRes.ok) {
        await deleteReceiptFile(committed.value);
        showToast(attachRes.error.message);
        return;
      }

      if (attachRes.value.replacedRelativeUri) {
        void deleteReceiptFile(attachRes.value.replacedRelativeUri);
      }

      setScannerOpen(false);
      setViewerExpanded(true);
      bumpDataRevision();
      useSyncStore.getState().refreshCountsFromDb();
      if (readCurrentUid()) {
        void syncEngine.flushOutbox(detail.householdId);
      }
      showToast(detail.receipt ? 'Receipt replaced' : 'Receipt attached');
    },
    [detail, bumpDataRevision, showToast],
  );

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

  const handleEdit = useCallback(() => {
    if (!detail || detail.type === 'loan_payment') return;
    const txId = detail.id;
    log.action('Edit transaction pressed', { transactionId: txId, type: detail.type });
    closeTransactionDetail();
    openQuickAddEdit(txId);
  }, [detail, closeTransactionDetail, openQuickAddEdit]);

  const handleConfirmDelete = useCallback(() => {
    if (!detail || deleting) return;
    log.action('Confirm delete transaction pressed', {
      transactionId: detail.id,
      type: detail.type,
    });
    setDeleting(true);
    try {
      const res = softDeleteTransaction({
        householdId: detail.householdId,
        transactionId: detail.id,
      });

      if (!res.ok) {
        log.warn('Delete transaction failed', {
          transactionId: detail.id,
          code: res.error.code,
        });
        if (res.error.code === 'NOT_FOUND') {
          closeTransactionDetail();
          bumpDataRevision();
          showToast('This transaction was already deleted');
          return;
        }
        showToast(res.error.message);
        return;
      }

      log.action('Transaction deleted', { transactionId: detail.id });
      bumpDataRevision();
      useSyncStore.getState().refreshCountsFromDb();
      if (readCurrentUid()) {
        void syncEngine.flushOutbox(detail.householdId);
      }
      closeTransactionDetail();
      showToast('Transaction deleted');
    } finally {
      setDeleting(false);
    }
  }, [detail, deleting, closeTransactionDetail, bumpDataRevision, showToast]);

  const formattedAmount = detail
    ? `${detail.type === 'income' ? '+' : '-'}${formatCurrencyCents(detail.amountCents, currencyCode)}`
    : '';

  const categoryOrLoanBadge = detail
    ? detail.type === 'loan_payment'
      ? `${detail.loanIcon ?? '💳'} ${detail.loanName ?? 'Loan'}`
      : `${detail.categoryIcon ?? '🧾'} ${detail.categoryName ?? 'Uncategorized'}`
    : '';

  const dayLabel = detail ? formatActivityDayHeader(detail.occurredAtMs) : '';
  const calendarLabel = detail
    ? formatShortCalendarDate(toLocalCalendarDate(new Date(detail.occurredAtMs)), true)
    : '';

  const sheetAnimationConfigs = useBottomSheetTimingConfigs({
    duration: 200,
  });

  return (
    <BottomSheetModal
      ref={sheetRef}
      topInset={topInset}
      enableDynamicSizing
      enablePanDownToClose
      animationConfigs={sheetAnimationConfigs}
      onAnimate={(_fromIndex, toIndex) => {
        if (toIndex >= 0) {
          markInteractionStage('transaction_detail_open', 'sheet_animating');
        }
      }}
      onChange={(index) => {
        if (index >= 0) {
          markInteractionStage('transaction_detail_open', 'sheet_visible');
          clearInteractionMark('transaction_detail_open');
        }
      }}
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      handleIndicatorStyle={{ backgroundColor: colors.grabber, width: 40, height: 4 }}
      backgroundStyle={{
        backgroundColor: colors.bgCard,
        borderTopLeftRadius: radii.sheet,
        borderTopRightRadius: radii.sheet,
        boxShadow: shadows.sheet,
      }}
    >
      <BottomSheetScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingBottom: bottomPadding,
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
            Transaction Details
          </AppText>
          <IconButton
            icon="close"
            accessibilityLabel="Close transaction details"
            onPress={() => sheetRef.current?.dismiss()}
          />
        </View>

        {detail ? (
          <>
            <View style={{ gap: spacing.xs }}>
              <AppText
                variant="hero"
                tabular
                tone={detail.type === 'income' ? 'income' : 'primary'}
              >
                {formattedAmount}
              </AppText>
              <AppText variant="title" weight="extrabold">
                {detail.title}
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs }}>
                <Badge
                  label={categoryOrLoanBadge}
                  tone={detail.type === 'income' ? 'income' : 'neutral'}
                />
                <Badge label={`${dayLabel} · ${calendarLabel}`} tone="neutral" />
              </View>
            </View>

            <Card padding="default" style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Avatar
                  initial={detail.memberInitial}
                  color={detail.memberColor}
                  size="sm"
                />
                <View style={{ flex: 1 }}>
                  <AppText variant="caption" tone="secondary">
                    Attributed to
                  </AppText>
                  <AppText variant="body" weight="semibold">
                    {detail.memberDisplayName}
                  </AppText>
                </View>
              </View>

              {detail.createdByMemberId !== detail.memberId ? (
                <AppText variant="meta" tone="secondary">
                  Logged by {detail.creatorDisplayName}
                </AppText>
              ) : null}
            </Card>

            {detail.note !== null ? (
              <Card padding="default" style={{ gap: spacing.xs }}>
                <AppText variant="caption" tone="secondary">
                  Note
                </AppText>
                <AppText variant="body">{detail.note}</AppText>
              </Card>
            ) : null}

            {detail.receipt ? (
              <Card padding="default" style={{ gap: spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    <Icon name="receipt" size={18} color={colors.brand} />
                    <AppText variant="caption" tone="brand">
                      Receipt Summary
                    </AppText>
                  </View>
                  <Button
                    variant="soft"
                    label={viewerExpanded ? 'Hide receipt' : 'View receipt'}
                    onPress={() => setViewerExpanded((prev) => !prev)}
                  />
                </View>
                <AppText variant="body" weight="semibold">
                  {detail.receipt.merchant ?? detail.title}
                </AppText>
                <AppText variant="meta" tone="secondary" tabular>
                  {detail.receipt.lineItemCount} {detail.receipt.lineItemCount === 1 ? 'item' : 'items'}
                  {detail.receipt.totalCents !== null
                    ? ` · Total ${formatCurrencyCents(detail.receipt.totalCents, detail.receipt.currencyCode)}`
                    : ''}
                  {detail.receipt.taxCents !== null
                    ? ` · Tax ${formatCurrencyCents(detail.receipt.taxCents, detail.receipt.currencyCode)}`
                    : ''}
                </AppText>
                {viewerExpanded && fullReceipt ? (
                  <ReceiptViewerSheet receipt={fullReceipt} />
                ) : null}
              </Card>
            ) : detail.hasReceipt ? (
              <Card padding="default" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Icon name="receipt" size={18} color={colors.textSecondary} />
                <AppText variant="meta" tone="secondary">
                  Receipt attached (details syncing)
                </AppText>
              </Card>
            ) : null}

            {detail.type === 'expense' ? (
              <Button
                variant="secondary"
                label={detail.receipt ? 'Replace receipt' : 'Attach receipt'}
                onPress={() => setScannerOpen(true)}
              />
            ) : null}

            {confirmingDelete ? (
              <Card padding="default" style={{ gap: spacing.sm }}>
                <AppText variant="body" weight="semibold">
                  Delete this transaction?
                </AppText>
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Button
                    variant="secondary"
                    label="Cancel"
                    onPress={() => setConfirmingDelete(false)}
                    disabled={deleting}
                    style={{ flex: 1 }}
                  />
                  <Button
                    variant="primary"
                    label="Confirm Delete"
                    loading={deleting}
                    disabled={deleting}
                    onPress={handleConfirmDelete}
                    style={{ flex: 1, backgroundColor: colors.expenseText }}
                  />
                </View>
              </Card>
            ) : (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                {detail.type !== 'loan_payment' ? (
                  <Button
                    variant="secondary"
                    label="Edit"
                    onPress={handleEdit}
                    style={{ flex: 1 }}
                  />
                ) : null}
                <Button
                  variant="soft"
                  label="Delete"
                  onPress={() => setConfirmingDelete(true)}
                  style={{ flex: 1 }}
                />
              </View>
            )}
          </>
        ) : null}
      </BottomSheetScrollView>

      <ReceiptScannerModal
        visible={Boolean(activeDetailTransactionId) && scannerOpen}
        launchSource="detail"
        householdCurrency={currencyCode}
        expenseCategories={expenseCategories}
        isOnline={isOnline}
        getIdToken={handleGetIdToken}
        onClose={() => setScannerOpen(false)}
        onComplete={handleAttachComplete}
      />
    </BottomSheetModal>
  );
}
