import { View } from 'react-native';

import { AppText, HeroGradientCard, ProgressBar } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { spacing } from '@/theme/tokens';
import { type HeroBasis } from '../queries';

export interface SafeToSpendCardProps {
  readonly currencyCode: string;
  readonly heroBasis?: HeroBasis;
  readonly budgetTargetCents?: number;
  readonly totalOutflowCents?: number;
  readonly safeToSpendCents: number;
  readonly isOver?: boolean;
  readonly progressRatio: number;
  readonly envelopeSummary?: {
    readonly readyToAssignCents: number;
    readonly leftInEnvelopesCents: number;
    readonly isEnvelopeModeActive?: boolean;
  };
}

export function SafeToSpendCard({
  currencyCode,
  safeToSpendCents,
  progressRatio,
  envelopeSummary,
}: SafeToSpendCardProps) {
  const leftInEnvelopesCents = envelopeSummary?.leftInEnvelopesCents ?? safeToSpendCents;
  const readyToAssignCents = envelopeSummary?.readyToAssignCents ?? 0;

  const primaryAmountLabel = formatCurrencyCents(leftInEnvelopesCents, currencyCode);
  const subtitleLabel = `Ready to Assign: ${formatCurrencyCents(readyToAssignCents, currencyCode)}`;

  return (
    <HeroGradientCard contentStyle={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="caption" weight="semibold" tone="inverse" style={{ opacity: 0.9 }}>
          Left in Envelopes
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
        accessibilityLabel="Period envelope spending progress"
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
