import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, HeroGradientCard, Icon, ProgressBar } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, spacing } from '@/theme/tokens';
import { type HeroBasis } from '../queries';

export interface SafeToSpendCardProps {
  readonly currencyCode: string;
  readonly heroBasis?: HeroBasis;
  readonly budgetTargetCents?: number;
  readonly totalOutflowCents?: number;
  readonly safeToSpendCents: number;
  readonly isOver?: boolean;
  readonly progressRatio: number;
  readonly periodLabel?: string;
  readonly rangeLabel?: string | null;
  readonly showRangeLabel?: boolean;
  readonly onPressPeriod?: () => void;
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
  periodLabel,
  rangeLabel,
  showRangeLabel = false,
  onPressPeriod,
  envelopeSummary,
}: SafeToSpendCardProps) {
  const [periodPressed, setPeriodPressed] = useState(false);
  const leftInEnvelopesCents = envelopeSummary?.leftInEnvelopesCents ?? safeToSpendCents;
  const readyToAssignCents = envelopeSummary?.readyToAssignCents ?? 0;

  const primaryAmountLabel = formatCurrencyCents(leftInEnvelopesCents, currencyCode);
  const subtitleLabel = `Ready to Assign: ${formatCurrencyCents(readyToAssignCents, currencyCode)}`;

  return (
    <HeroGradientCard contentStyle={{ gap: spacing.md }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: spacing.md,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start', gap: spacing.xs }}>
          {periodLabel && onPressPeriod ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Select billing period, currently ${periodLabel}`}
              testID="home-period-pill"
              hitSlop={6}
              onPress={onPressPeriod}
              onPressIn={() => setPeriodPressed(true)}
              onPressOut={() => setPeriodPressed(false)}
              style={{
                minHeight: 34,
                paddingHorizontal: spacing.md,
                borderRadius: radii.full,
                backgroundColor: colors.surfaceDarkTranslucent,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                opacity: periodPressed ? 0.85 : 1,
              }}
            >
              <AppText variant="caption" weight="semibold" tone="inverse" numberOfLines={1}>
                {periodLabel}
              </AppText>
              <Icon name="chevronDown" size={14} color={colors.textInverse} />
            </Pressable>
          ) : null}

          {showRangeLabel && rangeLabel ? (
            <AppText
              variant="micro"
              tone="inverse"
              testID="home-period-range-caption"
              style={{ opacity: 0.85, paddingLeft: spacing.xs }}
            >
              {rangeLabel}
            </AppText>
          ) : null}
        </View>

        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: radii.select,
            backgroundColor: colors.surfaceDarkTranslucent,
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Icon name="wallet" size={20} color={colors.textInverse} />
        </View>
      </View>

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
