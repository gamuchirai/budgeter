import { View } from 'react-native';

import { AppText, Card, ProgressBar } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { spacing } from '@/theme/tokens';

export interface BudgetSummaryCardProps {
  readonly periodLabel: string;
  readonly rangeLabel: string;
  readonly budgetResetDay: number;
  readonly selectedOffset: number;
  readonly cycleDaysRemaining: number;
  readonly budgetedSpentCents: number;
  readonly totalAllocatedCents: number;
  readonly progressRatio: number;
  readonly currencyCode: string;
}

/**
 * Top summary card on `Budgets` showing the selected period, remaining cycle days,
 * allocated spending rollup, and brand progress bar.
 */
export function BudgetSummaryCard({
  periodLabel,
  rangeLabel,
  budgetResetDay,
  selectedOffset,
  cycleDaysRemaining,
  budgetedSpentCents,
  totalAllocatedCents,
  progressRatio,
  currencyCode,
}: BudgetSummaryCardProps) {
  const daysLabel =
    selectedOffset < 0
      ? 'Period ended'
      : cycleDaysRemaining === 1
        ? '1 day left'
        : `${cycleDaysRemaining} days left`;

  const spentFormatted = formatCurrencyCents(budgetedSpentCents, currencyCode);
  const allocatedFormatted = formatCurrencyCents(totalAllocatedCents, currencyCode);

  return (
    <Card style={{ gap: spacing.md }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: spacing.sm,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {budgetResetDay > 1 ? `${periodLabel} (${rangeLabel})` : periodLabel}
          </AppText>
          <AppText variant="sectionHeading" tabular numberOfLines={2}>
            {spentFormatted} of {allocatedFormatted} allocated
          </AppText>
        </View>
        <AppText variant="caption" tone="secondary" tabular style={{ flexShrink: 0 }}>
          {daysLabel}
        </AppText>
      </View>

      <ProgressBar
        progress={progressRatio}
        tone="brand"
        accessibilityLabel={`Allocated spending ${spentFormatted} of ${allocatedFormatted}`}
      />
    </Card>
  );
}
