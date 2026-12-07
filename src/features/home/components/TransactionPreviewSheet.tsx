import { Modal, Pressable, View } from 'react-native';

import { AppText, Avatar, Badge, Button, Icon } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { type HomeRecentTransaction } from '../queries';

export interface TransactionPreviewSheetProps {
  readonly transaction: HomeRecentTransaction | null;
  readonly currencyCode: string;
  readonly onClose: () => void;
}

function formatTypeLabel(type: HomeRecentTransaction['type']): string {
  if (type === 'income') return 'Income';
  if (type === 'loan_payment') return 'Loan Payment';
  return 'Expense';
}

export function TransactionPreviewSheet({
  transaction,
  currencyCode,
  onClose,
}: TransactionPreviewSheetProps) {
  if (!transaction) {
    return null;
  }

  const isIncome = transaction.type === 'income';
  const amountText = isIncome
    ? `+${formatCurrencyCents(transaction.amountCents, currencyCode)}`
    : `-${formatCurrencyCents(transaction.amountCents, currencyCode)}`;

  return (
    <Modal
      visible={transaction !== null}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}>
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss transaction preview"
          onPress={onClose}
        />
        <View
          testID="transaction-preview-sheet"
          style={{
            backgroundColor: colors.bgCard,
            borderTopLeftRadius: radii.sheet,
            borderTopRightRadius: radii.sheet,
            paddingHorizontal: spacing.xl,
            paddingTop: spacing.md,
            paddingBottom: spacing['2xl'],
            gap: spacing.lg,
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
            <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
              <Badge
                label={formatTypeLabel(transaction.type)}
                tone={isIncome ? 'income' : 'neutral'}
              />
              <AppText variant="title" numberOfLines={2}>
                {transaction.title}
              </AppText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close transaction preview"
              onPress={onClose}
              style={{
                minWidth: spacing.minTouch,
                minHeight: spacing.minTouch,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <AppText
            variant="stat"
            tone={isIncome ? 'income' : 'primary'}
            tabular
          >
            {amountText}
          </AppText>

          <View
            style={{
              backgroundColor: colors.bgCanvas,
              borderRadius: radii.pillCard,
              padding: spacing.lg,
              gap: spacing.sm,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
              <AppText variant="meta" tone="secondary">
                Category
              </AppText>
              <AppText variant="meta" weight="semibold">
                {transaction.icon} {transaction.categoryOrLoanLabel}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
              <AppText variant="meta" tone="secondary">
                Date
              </AppText>
              <AppText variant="meta" weight="semibold">
                {transaction.dateLabel}
              </AppText>
            </View>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: spacing.md,
              }}
            >
              <AppText variant="meta" tone="secondary">
                Member
              </AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <Avatar
                  initial={transaction.memberInitial}
                  color={transaction.memberColor}
                  size="sm"
                />
                <AppText variant="meta" weight="semibold">
                  {transaction.memberDisplayName}
                </AppText>
              </View>
            </View>
            {transaction.hasReceipt ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
                <AppText variant="meta" tone="secondary">
                  Receipt
                </AppText>
                <AppText variant="meta" weight="semibold" tone="brand">
                  Attached
                </AppText>
              </View>
            ) : null}
            {transaction.note ? (
              <View style={{ gap: spacing.xs, paddingTop: spacing.xs }}>
                <AppText variant="meta" tone="secondary">
                  Note
                </AppText>
                <AppText variant="body">{transaction.note}</AppText>
              </View>
            ) : null}
          </View>

          <Button label="Close" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
