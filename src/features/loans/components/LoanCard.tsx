import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Badge, Button, Card, ProgressBar } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import type { LocalCalendarDate } from '@/lib/period';
import { colors, radii, spacing } from '@/theme/tokens';
import { formatLoanDueDate } from '../calculations';
import type { LoanCardItem } from '../queries';

export interface LoanCardProps {
  readonly item: LoanCardItem;
  readonly currencyCode: string;
  readonly currentDate: LocalCalendarDate;
  readonly onPressCard: (loanId: string) => void;
  readonly onLogPayment: (loanId: string) => void;
}

/** Interactive loan card displaying remaining principal, emerald payoff bar, due status, and `Log Payment`. */
export function LoanCard({
  item,
  currencyCode,
  currentDate,
  onPressCard,
  onLogPayment,
}: LoanCardProps) {
  const [pressed, setPressed] = useState(false);
  const {
    loan,
    remainingPrincipalCents,
    payoffPercent,
    cycleDueDate,
    nextCycleDueDate,
    dueStatus,
  } = item;

  const badge =
    dueStatus === 'overdue'
      ? { label: 'Overdue', tone: 'danger' as const }
      : dueStatus === 'due_soon'
        ? { label: 'Due soon', tone: 'warning' as const }
        : dueStatus === 'paid_off'
          ? { label: 'Paid Off', tone: 'income' as const }
          : null;

  let footerDueText: string | null = null;
  if (dueStatus === 'paid_this_cycle') {
    footerDueText = `Paid this cycle · Next ${formatLoanDueDate(nextCycleDueDate, currentDate)}`;
  } else if (dueStatus !== 'paid_off') {
    const dueLabel = `Due ${formatLoanDueDate(cycleDueDate, currentDate)}`;
    footerDueText =
      loan.minimumPaymentCents !== null
        ? `Next: ${formatCurrencyCents(loan.minimumPaymentCents, currencyCode)} · ${dueLabel}`
        : dueLabel;
  }

  return (
    <Card padding="default" style={{ gap: spacing.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${loan.name} loan details`}
        onPress={() => onPressCard(loan.id)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={{
          gap: spacing.md,
          opacity: pressed ? 0.85 : 1,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: spacing.sm,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              flex: 1,
              minWidth: 0,
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: radii.select,
                backgroundColor: colors.surfaceMuted,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText variant="cta">{loan.icon}</AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="sectionHeading" numberOfLines={1}>
                {loan.name}
              </AppText>
              {loan.lender ? (
                <AppText variant="meta" tone="secondary" numberOfLines={1}>
                  {loan.lender}
                </AppText>
              ) : null}
            </View>
          </View>

          {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
        </View>

        <View style={{ gap: spacing.xs }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: spacing.xs,
            }}
          >
            <AppText variant="stat" tabular>
              {formatCurrencyCents(remainingPrincipalCents, currencyCode)}
            </AppText>
            <AppText variant="caption" tone="secondary" tabular>
              {payoffPercent}% paid off
            </AppText>
          </View>

          <ProgressBar progress={payoffPercent / 100} tone="emerald" />
        </View>
      </Pressable>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: spacing.sm,
          borderTopWidth: 1,
          borderTopColor: colors.borderSubtle,
          paddingTop: spacing.sm,
        }}
      >
        <View style={{ flex: 1, minWidth: 140 }}>
          {footerDueText ? (
            <AppText variant="meta" tone="secondary" tabular>
              {footerDueText}
            </AppText>
          ) : null}
        </View>

        {remainingPrincipalCents > 0 ? (
          <Button
            variant="soft"
            label="Log Payment"
            onPress={() => onLogPayment(loan.id)}
          />
        ) : (
          <View
            style={{
              minHeight: spacing.minTouch,
              justifyContent: 'center',
              paddingHorizontal: spacing.sm,
            }}
          >
            <AppText variant="caption" weight="bold" tone="income">
              Paid in full
            </AppText>
          </View>
        )}
      </View>
    </Card>
  );
}
