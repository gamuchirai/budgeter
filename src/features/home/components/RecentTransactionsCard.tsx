import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Avatar, Card, Icon, IconBadge } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, spacing } from '@/theme/tokens';
import { type HomeRecentTransaction } from '../queries';

export interface RecentTransactionsCardProps {
  readonly transactions: readonly HomeRecentTransaction[];
  readonly currencyCode: string;
  readonly onPressSeeAll: () => void;
  readonly onPressTransaction: (transaction: HomeRecentTransaction) => void;
}

export function RecentTransactionsCard({
  transactions,
  currencyCode,
  onPressSeeAll,
  onPressTransaction,
}: RecentTransactionsCardProps) {
  const [seeAllPressed, setSeeAllPressed] = useState(false);

  return (
    <View style={{ gap: spacing.md }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.md,
        }}
      >
        <AppText variant="sectionHeading">Recent</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See all activity"
          onPress={onPressSeeAll}
          onPressIn={() => setSeeAllPressed(true)}
          onPressOut={() => setSeeAllPressed(false)}
          style={{
            minWidth: spacing.minTouch,
            minHeight: spacing.minTouch,
            justifyContent: 'center',
            alignItems: 'flex-end',
            opacity: seeAllPressed ? 0.7 : 1,
          }}
        >
          <AppText variant="meta" weight="semibold" tone="brand">
            See all
          </AppText>
        </Pressable>
      </View>

      {transactions.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xl }}>
          <AppText variant="body" weight="semibold">
            No transactions this period
          </AppText>
          <AppText variant="meta" tone="secondary" style={{ textAlign: 'center' }}>
            Tap + below to log your first expense or income
          </AppText>
        </Card>
      ) : (
        <Card padding="none" style={{ overflow: 'hidden' }}>
          {transactions.map((tx, index) => {
            const isIncome = tx.type === 'income';
            const formattedAmount = isIncome
              ? `+${formatCurrencyCents(tx.amountCents, currencyCode)}`
              : `-${formatCurrencyCents(tx.amountCents, currencyCode)}`;

            return (
              <Pressable
                key={tx.id}
                accessibilityRole="button"
                accessibilityLabel={`${tx.title}, ${formattedAmount}, ${tx.dateLabel}`}
                testID={`recent-tx-${tx.id}`}
                onPress={() => onPressTransaction(tx)}
                style={{
                  minHeight: 60,
                  paddingHorizontal: spacing.cardCompactX,
                  paddingVertical: spacing.md,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: colors.borderSubtle,
                  backgroundColor: colors.bgCard,
                }}
              >
                <IconBadge
                  colorToken={tx.categoryColorToken ?? undefined}
                  backgroundColor={
                    tx.type === 'income'
                      ? colors.incomeTint
                      : tx.type === 'loan_payment'
                        ? colors.brandTint
                        : undefined
                  }
                >
                  <AppText variant="body">{tx.icon}</AppText>
                </IconBadge>

                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <AppText variant="body" weight="semibold" numberOfLines={1}>
                    {tx.title}
                  </AppText>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    <Avatar
                      initial={tx.memberInitial}
                      color={tx.memberColor}
                      size="sm"
                    />
                    <AppText
                      variant="caption"
                      tone="secondary"
                      numberOfLines={1}
                      style={{ flex: 1, minWidth: 0 }}
                    >
                      {tx.categoryOrLoanLabel} · {tx.dateLabel}
                    </AppText>
                  </View>
                </View>

                <View style={{ alignItems: 'flex-end', flexShrink: 0, gap: 2 }}>
                  <AppText
                    variant="body"
                    weight="bold"
                    tone={isIncome ? 'income' : 'primary'}
                    tabular
                    numberOfLines={1}
                  >
                    {formattedAmount}
                  </AppText>
                  {tx.hasReceipt ? (
                    <Icon
                      name="receipt"
                      size={14}
                      color={colors.textSecondary}
                      accessibilityLabel="Receipt attached"
                    />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </Card>
      )}
    </View>
  );
}
