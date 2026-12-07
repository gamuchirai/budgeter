import { View } from 'react-native';

import { AppText, Card, ProgressBar } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { spacing } from '@/theme/tokens';
import type { LoansDashboardSummary } from '../queries';

export interface LoanSummaryCardProps {
  readonly summary: LoansDashboardSummary;
  readonly currencyCode: string;
}

/** Top `Loans & Debt` summary card showing total remaining, brand payoff progress, and paid this month. */
export function LoanSummaryCard({ summary, currencyCode }: LoanSummaryCardProps) {
  return (
    <Card padding="default" style={{ gap: spacing.md }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: spacing.xs,
        }}
      >
        <AppText variant="meta" tone="secondary">
          Total remaining
        </AppText>
        <AppText variant="stat" tabular>
          {formatCurrencyCents(summary.totalRemainingCents, currencyCode)}
        </AppText>
      </View>

      <ProgressBar progress={summary.summaryProgressRatio} tone="brand" />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: spacing.xs,
        }}
      >
        <AppText variant="meta" tone="secondary">
          Paid this month
        </AppText>
        <AppText variant="pillStat" tone="income" tabular>
          {formatCurrencyCents(summary.paidThisMonthCents, currencyCode)}
        </AppText>
      </View>
    </Card>
  );
}
