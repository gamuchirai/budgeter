import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Badge, Card, IconBadge, ProgressBar } from '@/components/ui';
import { type EnvelopeCategoryComputation } from '@/features/envelopes/math';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, spacing } from '@/theme/tokens';

export interface EnvelopeCategoryCardProps {
  readonly item: EnvelopeCategoryComputation;
  readonly currencyCode: string;
  readonly onPress: () => void;
  readonly onPressCover?: () => void;
}

/**
 * Interactive envelope card for an active expense category displaying available
 * balance, period spent, carried over amount, split percentage, and cover CTA.
 */
export function EnvelopeCategoryCard({
  item,
  currencyCode,
  onPress,
  onPressCover,
}: EnvelopeCategoryCardProps) {
  const [pressed, setPressed] = useState(false);

  const totalFundsCents = item.availableCents + item.spentCents;
  const progressRatio = totalFundsCents > 0 ? item.spentCents / totalFundsCents : item.spentCents > 0 ? 1 : 0;
  const percentUsed =
    totalFundsCents > 0 ? Math.round((item.spentCents / totalFundsCents) * 100) : null;
  const percentLabel = percentUsed !== null ? `${percentUsed}%` : 'Over';

  const isOver = item.availableCents < 0 || item.needsCover;
  const isWarning = !isOver && totalFundsCents > 0 && item.spentCents * 100 >= totalFundsCents * 80;

  const spentFormatted = formatCurrencyCents(item.spentCents, currencyCode);
  const availableLabel = isOver
    ? `${formatCurrencyCents(Math.abs(item.availableCents), currencyCode)} over`
    : `${formatCurrencyCents(item.availableCents, currencyCode)} left`;

  const splitPercent = Math.round(item.splitBasisPoints / 100);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      accessibilityLabel={`${item.category.name} envelope, ${availableLabel}, ${spentFormatted} spent`}
      style={{ opacity: pressed ? 0.88 : 1 }}
    >
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <IconBadge colorToken={item.category.colorToken}>
            <AppText variant="body">{item.category.icon}</AppText>
          </IconBadge>

          <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: spacing.sm,
              }}
            >
              <AppText variant="body" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>
                {item.category.name}
              </AppText>
              <AppText
                variant="meta"
                weight="semibold"
                tone={isOver ? 'expense' : 'primary'}
                tabular
                numberOfLines={1}
                style={{ flexShrink: 0 }}
              >
                {availableLabel}
              </AppText>
            </View>

            <ProgressBar
              progress={progressRatio}
              tone="auto"
              accessibilityLabel={`${item.category.name} envelope ${percentLabel} used`}
            />
          </View>

          <AppText
            variant="caption"
            weight="bold"
            tone={percentUsed === null || isOver ? 'expense' : 'secondary'}
            tabular
            numberOfLines={1}
            style={{ flexShrink: 0, minWidth: 36, textAlign: 'right' }}
          >
            {percentLabel}
          </AppText>
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: spacing.sm,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <AppText variant="caption" tone="secondary" tabular numberOfLines={1}>
              {spentFormatted} spent{splitPercent > 0 ? ` · ${splitPercent}% split` : ''}
            </AppText>
            {item.carriedOverCents !== 0 ? (
              <AppText variant="micro" tone="secondary" tabular numberOfLines={1}>
                Carried over: {formatCurrencyCents(item.carriedOverCents, currencyCode)}
              </AppText>
            ) : null}
          </View>

          {isOver ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 0 }}>
              <Badge label="Needs Cover" tone="danger" />
              {onPressCover ? (
                <Pressable
                  onPress={onPressCover}
                  accessibilityRole="button"
                  accessibilityLabel={`Cover ${item.category.name}`}
                  style={{
                    minHeight: spacing.minTouch,
                    minWidth: spacing.minTouch,
                    paddingHorizontal: spacing.sm,
                    borderRadius: radii.full,
                    backgroundColor: colors.brandTint,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AppText variant="caption" weight="semibold" tone="brand">
                    Cover
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          ) : isWarning ? (
            <Badge label="80%+ used" tone="warning" />
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}
