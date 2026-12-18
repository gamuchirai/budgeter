import { View } from 'react-native';

import { AppText, Button, Card, ProgressBar } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { spacing } from '@/theme/tokens';

export interface EnvelopeSummaryCardProps {
  readonly periodLabel: string;
  readonly rangeLabel: string;
  readonly budgetResetDay: number;
  readonly selectedOffset: number;
  readonly cycleDaysRemaining: number;
  readonly leftInEnvelopesCents: number;
  readonly readyToAssignCents: number;
  readonly periodSpentCents: number;
  readonly currencyCode: string;
  readonly onPressSplitSalary?: () => void;
  readonly onPressTransfer?: () => void;
  readonly onPressSplitRules?: () => void;
}

/**
 * Top summary card on `Envelopes` showing the selected period, remaining cycle days,
 * `Left in Envelopes`, `Ready to Assign`, period spending progress, and envelope actions.
 */
export function EnvelopeSummaryCard({
  periodLabel,
  rangeLabel,
  budgetResetDay,
  selectedOffset,
  cycleDaysRemaining,
  leftInEnvelopesCents,
  readyToAssignCents,
  periodSpentCents,
  currencyCode,
  onPressSplitSalary,
  onPressTransfer,
  onPressSplitRules,
}: EnvelopeSummaryCardProps) {
  const daysLabel =
    selectedOffset < 0
      ? 'Period ended'
      : cycleDaysRemaining === 1
        ? '1 day left'
        : `${cycleDaysRemaining} days left`;

  const leftFormatted = formatCurrencyCents(leftInEnvelopesCents, currencyCode);
  const readyFormatted = formatCurrencyCents(readyToAssignCents, currencyCode);
  const spentFormatted = formatCurrencyCents(periodSpentCents, currencyCode);
  const totalEnvelopeFundsCents = Math.max(0, leftInEnvelopesCents + periodSpentCents);
  const progressRatio =
    totalEnvelopeFundsCents > 0
      ? periodSpentCents / totalEnvelopeFundsCents
      : periodSpentCents > 0
        ? 1
        : 0;

  return (
    <Card style={{ gap: spacing.md }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.sm,
        }}
      >
        <AppText variant="caption" tone="secondary" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
          {budgetResetDay > 1 ? `${periodLabel} (${rangeLabel})` : periodLabel}
        </AppText>
        <AppText variant="caption" tone="secondary" tabular style={{ flexShrink: 0 }}>
          {daysLabel}
        </AppText>
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: spacing.md,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            Left in Envelopes
          </AppText>
          <AppText
            variant="pillStat"
            tabular
            tone={leftInEnvelopesCents < 0 ? 'expense' : 'primary'}
            numberOfLines={1}
          >
            {leftFormatted}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-end', flexShrink: 0, gap: 2 }}>
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            Ready to Assign
          </AppText>
          <AppText variant="pillStat" tabular tone="brand" numberOfLines={1}>
            {readyFormatted}
          </AppText>
        </View>
      </View>

      <View style={{ gap: spacing.xs }}>
        <ProgressBar
          progress={progressRatio}
          tone="brand"
          accessibilityLabel={`Period spending ${spentFormatted} with ${leftFormatted} left in envelopes`}
        />
        <AppText variant="caption" tone="secondary" tabular numberOfLines={1}>
          {spentFormatted} spent this period
        </AppText>
      </View>

      {onPressSplitSalary || onPressTransfer || onPressSplitRules ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {readyToAssignCents > 0 && onPressSplitSalary ? (
            <Button
              label="Split Salary"
              variant="primary"
              onPress={onPressSplitSalary}
              style={{ flexGrow: 1 }}
            />
          ) : null}
          {onPressTransfer ? (
            <Button
              label="Transfer"
              variant="secondary"
              onPress={onPressTransfer}
              style={{ flexGrow: 1 }}
            />
          ) : null}
          {onPressSplitRules ? (
            <Button
              label="Split Rules"
              variant="soft"
              onPress={onPressSplitRules}
              style={{ flexGrow: 1 }}
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
