import { Modal, Pressable, ScrollView, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Icon,
  ProgressBar,
  useOverlayInsets,
} from '@/components/ui';
import { type CategoryRow } from '@/db/schema';
import { type EnvelopeCategoryComputation } from '@/features/envelopes/math';
import { type EnvelopeTransferDetail } from '@/features/envelopes/queries';
import { formatCurrencyCents } from '@/lib/currency';
import { formatRelativeCalendarDate, type LocalCalendarDate } from '@/lib/period';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { type CategoryPeriodTransaction } from '../queries';

export interface BudgetDetailSheetProps {
  readonly visible: boolean;
  readonly envelopeItem: EnvelopeCategoryComputation | null;
  readonly transactions: readonly CategoryPeriodTransaction[];
  readonly currentDate: LocalCalendarDate;
  readonly currencyCode: string;
  readonly onClose: () => void;
  readonly onEditEnvelope?: (category: CategoryRow) => void;
  readonly envelopeTransfers?: readonly EnvelopeTransferDetail[];
  readonly onSoftDeleteTransfer?: (transferId: string) => void;
  readonly onOpenTransfer?: (categoryId: string) => void;
}

/**
 * Sequential detail modal for an envelope: displays `Available`, `Carried over`,
 * `Funded`, `Transfers` with **Transfer** CTA and inline soft delete, and up to 100
 * period expenses (including `loan_payment` transactions for loan envelopes).
 */
export function BudgetDetailSheet({
  visible,
  envelopeItem,
  transactions,
  currentDate,
  currencyCode,
  onClose,
  onEditEnvelope,
  envelopeTransfers = [],
  onSoftDeleteTransfer,
  onOpenTransfer,
}: BudgetDetailSheetProps) {
  const { topInset, bottomPadding } = useOverlayInsets();

  if (!envelopeItem) {
    return null;
  }

  const totalFundsCents = envelopeItem.availableCents + envelopeItem.spentCents;
  const progressRatio = envelopeItem.spentCents / Math.max(1, totalFundsCents);
  const isOver = envelopeItem.availableCents < 0 || envelopeItem.needsCover;
  const availableLabel = isOver
    ? `${formatCurrencyCents(Math.abs(envelopeItem.availableCents), currencyCode)} over`
    : `${formatCurrencyCents(envelopeItem.availableCents, currencyCode)} left`;
  const spentFormatted = formatCurrencyCents(envelopeItem.spentCents, currencyCode);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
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
          accessibilityLabel="Dismiss envelope details"
          onPress={onClose}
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
            <View
              style={{
                flex: 1,
                minWidth: 0,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
              }}
            >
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
                <AppText variant="sectionHeading">{envelopeItem.category.icon}</AppText>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  Envelope details
                </AppText>
                <AppText variant="title" numberOfLines={1}>
                  {envelopeItem.category.name}
                </AppText>
                <AppText
                  variant="meta"
                  tone={isOver ? 'expense' : 'secondary'}
                  tabular
                  numberOfLines={1}
                >
                  {availableLabel} · {spentFormatted} spent
                </AppText>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              {onEditEnvelope ? (
                <Pressable
                  onPress={() => onEditEnvelope(envelopeItem.category)}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${envelopeItem.category.name} envelope`}
                  style={{
                    minWidth: spacing.minTouch,
                    minHeight: spacing.minTouch,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: radii.full,
                  }}
                >
                  <Icon name="pencil" size={18} color={colors.textSecondary} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Close envelope details"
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
          </View>

          <ProgressBar
            progress={progressRatio}
            tone="auto"
            accessibilityLabel={`${envelopeItem.category.name} envelope progress`}
          />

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
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <AppText variant="caption" weight="semibold" tabular>
                Available: {formatCurrencyCents(envelopeItem.availableCents, currencyCode)}
              </AppText>
              <AppText variant="micro" tone="secondary" tabular>
                Carried over {formatCurrencyCents(envelopeItem.carriedOverCents, currencyCode)} ·
                Funded {formatCurrencyCents(envelopeItem.fundedCents, currencyCode)} · Transfers{' '}
                {formatCurrencyCents(envelopeItem.transfersNetCents, currencyCode)}
              </AppText>
            </View>
            {onOpenTransfer ? (
              <Button
                label="Transfer"
                variant="secondary"
                onPress={() => onOpenTransfer(envelopeItem.category.id)}
              />
            ) : null}
          </View>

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
                  No expenses in this envelope yet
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
                        <AppText
                          variant="body"
                          weight="medium"
                          numberOfLines={1}
                          style={{ flexShrink: 1 }}
                        >
                          {tx.title}
                        </AppText>
                        {tx.hasReceipt ? (
                          <Icon name="receipt" size={14} color={colors.textSecondary} />
                        ) : null}
                      </View>
                      <AppText variant="caption" tone="secondary" numberOfLines={1}>
                        {formatRelativeCalendarDate(tx.occurredAtMs, currentDate)} ·{' '}
                        {tx.memberDisplayName}
                      </AppText>
                    </View>

                    <AppText
                      variant="meta"
                      weight="semibold"
                      tone="expense"
                      tabular
                      style={{ flexShrink: 0 }}
                    >
                      -{formatCurrencyCents(tx.amountCents, currencyCode)}
                    </AppText>
                  </View>
                ))}
              </View>
            )}

            {envelopeTransfers.length > 0 ? (
              <View style={{ marginTop: spacing.md, gap: spacing.xs }}>
                <AppText variant="sectionHeading">Transfers</AppText>
                {envelopeTransfers.map((tr) => {
                  const isInbound = tr.transfer.toCategoryId === envelopeItem.category.id;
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
