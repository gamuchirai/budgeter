import { View } from 'react-native';

import { AppText, HeroGradientCard, ProgressBar } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { spacing } from '@/theme/tokens';
import { type HeroBasis } from '../queries';

export interface SafeToSpendCardProps {
  readonly currencyCode: string;
  readonly heroBasis: HeroBasis;
  readonly budgetTargetCents: number;
  readonly totalOutflowCents: number;
  readonly safeToSpendCents: number;
  readonly isOver: boolean;
  readonly progressRatio: number;
  readonly envelopeSummary?: {
    readonly readyToAssignCents: number;
    readonly leftInEnvelopesCents: number;
    readonly isEnvelopeModeActive: boolean;
  };
}

export function SafeToSpendCard({
  currencyCode,
  heroBasis,
  budgetTargetCents,
  totalOutflowCents,
  safeToSpendCents,
  isOver,
  progressRatio,
  envelopeSummary,
}: SafeToSpendCardProps) {
  const spentFormatted = formatCurrencyCents(totalOutflowCents, currencyCode);
  const targetFormatted = formatCurrencyCents(budgetTargetCents, currencyCode);

  const isEnvelopeActive = Boolean(envelopeSummary?.isEnvelopeModeActive);
  const primaryAmountLabel = isEnvelopeActive
    ? formatCurrencyCents(envelopeSummary!.leftInEnvelopesCents, currencyCode)
    : heroBasis === 'none' && totalOutflowCents === 0
      ? `${formatCurrencyCents(0, currencyCode)} left`
      : isOver
        ? `${formatCurrencyCents(Math.abs(safeToSpendCents), currencyCode)} over`
        : `${formatCurrencyCents(safeToSpendCents, currencyCode)} left`;

  const subtitleLabel = isEnvelopeActive
    ? `Ready to Assign: ${formatCurrencyCents(envelopeSummary!.readyToAssignCents, currencyCode)}`
    : heroBasis === 'budget'
      ? `${spentFormatted} spent of ${targetFormatted} budget`
      : heroBasis === 'income'
        ? `${spentFormatted} spent of ${targetFormatted} income`
        : totalOutflowCents === 0
          ? 'Add a budget or log income to track safe to spend'
          : `${spentFormatted} spent with no budget or income set`;

  return (
    <HeroGradientCard contentStyle={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="caption" weight="semibold" tone="inverse" style={{ opacity: 0.9 }}>
          {isEnvelopeActive ? 'Left in Envelopes' : 'Safe to Spend'}
        </AppText>
        <AppText
          variant="hero"
          tone="inverse"
          tabular
          numberOfLines={1}
          adjustsFontSizeToFit
          testID="home-safe-to-spend-value"
        >
          {primaryAmountLabel}
        </AppText>
      </View>

      <ProgressBar
        progress={progressRatio}
        variant="hero"
        accessibilityLabel="Period safe to spend progress"
      />

      <AppText
        variant="caption"
        tone="inverse"
        tabular
        style={{ opacity: 0.92 }}
        testID="home-safe-to-spend-subtitle"
      >
        {subtitleLabel}
      </AppText>
    </HeroGradientCard>
  );
}
