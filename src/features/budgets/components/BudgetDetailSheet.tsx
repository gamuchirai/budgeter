import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Icon,
  ProgressBar,
  useOverlayInsets,
} from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { type EnvelopeCategoryComputation } from '@/features/envelopes/math';
import { type EnvelopeTransferDetail } from '@/features/envelopes/queries';
import { formatRelativeCalendarDate, type LocalCalendarDate } from '@/lib/period';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { type BudgetCategoryItem, type CategoryPeriodTransaction } from '../queries';

export interface BudgetDetailSheetProps {
  readonly visible: boolean;
  readonly item: BudgetCategoryItem | null;
  readonly transactions: readonly CategoryPeriodTransaction[];
  readonly currentDate: LocalCalendarDate;
  readonly currencyCode: string;
  readonly isSubmitting: boolean;
  readonly onEditLimit: (item: BudgetCategoryItem) => void;
  readonly onDelete: (budgetId: string) => void;
  readonly onClose: () => void;
  readonly envelopeItem?: EnvelopeCategoryComputation | null;
  readonly envelopeTransfers?: readonly EnvelopeTransferDetail[];
  readonly onSoftDeleteTransfer?: (transferId: string) => void;
  readonly onOpenTransfer?: (categoryId: string) => void;
}

/**
 * Sequential detail modal for a category budget: shows progress, `Edit Limit`,
 * inline `Delete` -> `Confirm Delete` / `Cancel`, and up to 100 period expenses.
 */
export function BudgetDetailSheet({
  visible,
  item,
  transactions,
  currentDate,
  currencyCode,
  isSubmitting,
  onEditLimit,
  onDelete,
  onClose,
  envelopeItem,
  envelopeTransfers = [],
  onSoftDeleteTransfer,
  onOpenTransfer,
}: BudgetDetailSheetProps) {
  const [confirmingBudgetId, setConfirmingBudgetId] = useState<string | null>(null);
  const { topInset, bottomPadding } = useOverlayInsets();

  if (!item) {
    return null;
  }

  const confirmingDelete = visible && confirmingBudgetId === item.budget.id;
  const handleClose = () => {
    setConfirmingBudgetId(null);
    onClose();
  };

  const spentFormatted = formatCurrencyCents(item.spentCents, currencyCode);
  const limitFormatted = formatCurrencyCents(item.limitCents, currencyCode);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <View
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          backgroundColor: colors.scrim,
          paddingTop: topInset,
        }}
      >
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss budget details"
          onPress={handleClose}
        />
        <View
          style={{
            backgroundColor: colors.bgCard,
            borderTopLeftRadius: radii.sheet,
            borderTopRightRadius: radii.sheet,
            paddingTop: spacing.md,
            paddingBottom: bottomPadding,
            paddingHorizontal: spacing.lg,
            maxHeight: '84%',
            gap: spacing.md,
            boxShadow: shadows.sheet,
          }}
        >
          <View style={{ alignItems: 'center' }}>
            <View
              style={{
                width: 40,
                height: 4,
                borderRadius: radii.track,
                backgroundColor: colors.grabber,
              }}
            />
          </View>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.md,
            }}
          >
            <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: radii.pillCard,
                  backgroundColor: colors.surfaceMuted,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AppText variant="sectionHeading">{item.category.icon}</AppText>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <AppText variant="title" numberOfLines={1}>
                  {item.category.name}
                </AppText>
                <AppText variant="meta" tone="secondary" tabular numberOfLines={1}>
                  {spentFormatted} / {limitFormatted} ({item.percentUsed}% used)
                </AppText>
              </View>
            </View>

            <Pressable
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Close budget details"
              style={{
                minWidth: spacing.minTouch,
                minHeight: spacing.minTouch,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radii.full,
              }}
            >
              <Icon name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ProgressBar
            progress={item.ratio}
            tone="auto"
            accessibilityLabel={`${item.category.name} budget progress`}
          />

          {confirmingDelete ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: spacing.sm,
                padding: spacing.md,
                borderRadius: radii.pillCard,
                backgroundColor: colors.badgeDangerBg,
                borderWidth: 1,
                borderColor: colors.badgeDangerBorder,
              }}
            >
              <AppText variant="meta" weight="semibold" tone="expense" style={{ flex: 1 }}>
                Remove this monthly budget?
              </AppText>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Pressable
                  onPress={() => setConfirmingBudgetId(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel delete"
                  style={{
                    minHeight: spacing.minTouch,
                    minWidth: spacing.minTouch,
                    paddingHorizontal: spacing.md,
                    borderRadius: radii.full,
                    backgroundColor: colors.bgCard,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AppText variant="caption" weight="semibold">
                    Cancel
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => onDelete(item.budget.id)}
                  disabled={isSubmitting}
                  accessibilityRole="button"
                  accessibilityLabel="Confirm Delete"
                  style={{
                    minHeight: spacing.minTouch,
                    minWidth: spacing.minTouch,
                    paddingHorizontal: spacing.md,
                    borderRadius: radii.full,
                    backgroundColor: colors.coral,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AppText variant="caption" weight="bold" tone="inverse">
                    Confirm Delete
                  </AppText>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button
                label="Edit Limit"
                variant="secondary"
                onPress={() => {
                  setConfirmingBudgetId(null);
                  onEditLimit(item);
                }}
                style={{ flex: 1 }}
              />
              <Pressable
                onPress={() => setConfirmingBudgetId(item.budget.id)}
                accessibilityRole="button"
                accessibilityLabel="Delete budget"
                style={{
                  minHeight: spacing.minTouch,
                  minWidth: 88,
                  paddingHorizontal: spacing.lg,
                  borderRadius: radii.cta,
                  backgroundColor: colors.badgeDangerBg,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppText variant="cta" tone="expense">
                  Delete
                </AppText>
              </Pressable>
            </View>
          )}

          {envelopeItem ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: colors.surfaceMuted,
                borderRadius: radii.input,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
                gap: spacing.sm,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="caption" weight="semibold" tabular>
                  Envelope Available: {formatCurrencyCents(envelopeItem.availableCents, currencyCode)}
                </AppText>
                <AppText variant="micro" tone="secondary" tabular>
                  Carried over {formatCurrencyCents(envelopeItem.carriedOverCents, currencyCode)} · Funded{' '}
                  {formatCurrencyCents(envelopeItem.fundedCents, currencyCode)}
                </AppText>
              </View>
              {onOpenTransfer ? (
                <Button
                  label="Transfer"
                  variant="secondary"
                  onPress={() => onOpenTransfer(item.category.id)}
                />
              ) : null}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText variant="sectionHeading">Expenses this period</AppText>
            <Badge label={`${transactions.length}`} tone="neutral" />
          </View>

          <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
            {transactions.length === 0 ? (
              <View
                style={{
                  paddingVertical: spacing.xl,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppText variant="body" tone="secondary">
                  No expenses in this category yet
                </AppText>
              </View>
            ) : (
              <View style={{ gap: spacing.xs }}>
                {transactions.map((tx, index) => (
                  <View
                    key={tx.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: spacing.sm,
                      paddingVertical: spacing.sm,
                      borderTopWidth: index > 0 ? 1 : 0,
                      borderTopColor: colors.borderSubtle,
                    }}
                  >
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: radii.full,
                        backgroundColor: tx.memberColor,
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <AppText variant="caption" weight="bold" tone="inverse">
                        {tx.memberInitial}
                      </AppText>
                    </View>

                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                        <AppText variant="body" weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>
                          {tx.title}
                        </AppText>
                        {tx.hasReceipt ? (
                          <Icon name="receipt" size={14} color={colors.textSecondary} />
                        ) : null}
                      </View>
                      <AppText variant="caption" tone="secondary" numberOfLines={1}>
                        {formatRelativeCalendarDate(tx.occurredAtMs, currentDate)} · {tx.memberDisplayName}
                      </AppText>
                    </View>

                    <AppText variant="meta" weight="semibold" tone="expense" tabular style={{ flexShrink: 0 }}>
                      -{formatCurrencyCents(tx.amountCents, currencyCode)}
                    </AppText>
                  </View>
                ))}
              </View>
            )}

            {envelopeTransfers.length > 0 ? (
              <View style={{ marginTop: spacing.md, gap: spacing.xs }}>
                <AppText variant="sectionHeading">Envelope transfers</AppText>
                {envelopeTransfers.map((tr) => {
                  const isInbound = tr.transfer.toCategoryId === item.category.id;
                  const counterparty = isInbound
                    ? tr.fromCategoryName ?? 'Ready to Assign'
                    : tr.toCategoryName ?? 'Ready to Assign';
                  return (
                    <View
                      key={tr.transfer.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: spacing.sm,
                        paddingVertical: spacing.xs,
                        borderTopWidth: 1,
                        borderTopColor: colors.borderSubtle,
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <AppText variant="body" weight="medium" numberOfLines={1}>
                          {isInbound ? `From ${counterparty}` : `To ${counterparty}`}
                        </AppText>
                        <AppText variant="caption" tone="secondary" numberOfLines={1}>
                          {formatRelativeCalendarDate(tr.transfer.occurredAtMs, currentDate)}
                          {tr.transfer.note ? ` · ${tr.transfer.note}` : ''}
                        </AppText>
                      </View>
                      <AppText
                        variant="meta"
                        weight="semibold"
                        tone={isInbound ? 'income' : 'expense'}
                        tabular
                      >
                        {isInbound ? '+' : '-'}
                        {formatCurrencyCents(tr.transfer.amountCents, currencyCode)}
                      </AppText>
                      {onSoftDeleteTransfer ? (
                        <Pressable
                          onPress={() => onSoftDeleteTransfer(tr.transfer.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete transfer ${tr.transfer.id}`}
                          style={{
                            minHeight: spacing.minTouch,
                            minWidth: spacing.minTouch,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon name="trash" size={16} color={colors.coral} />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
