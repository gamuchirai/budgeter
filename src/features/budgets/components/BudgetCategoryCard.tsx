import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Badge, Card, ProgressBar } from '@/components/ui';
import { type EnvelopeCategoryComputation } from '@/features/envelopes/math';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, spacing } from '@/theme/tokens';
import { type BudgetCategoryItem } from '../queries';

export interface BudgetCategoryCardProps {
  readonly item: BudgetCategoryItem;
  readonly currencyCode: string;
  readonly onPress: () => void;
  readonly envelopeItem?: EnvelopeCategoryComputation | null;
  readonly onPressCover?: () => void;
}

/**
 * Interactive category budget card displaying emoji tile, spent vs limit,
 * color-coded `ProgressBar`, integer `% used`, and status badge/readout.
 */
export function BudgetCategoryCard({
  item,
  currencyCode,
  onPress,
  envelopeItem,
  onPressCover,
}: BudgetCategoryCardProps) {
  const [pressed, setPressed] = useState(false);
  const spentFormatted = formatCurrencyCents(item.spentCents, currencyCode);
  const limitFormatted = formatCurrencyCents(item.limitCents, currencyCode);
  const zeroLeftFormatted = formatCurrencyCents(0, currencyCode);

  const renderStatusReadout = () => {
    if (item.status === 'over') {
      const overage = formatCurrencyCents(item.spentCents - item.limitCents, currencyCode);
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 }}>
          <Badge label="Over budget" tone="danger" />
          <AppText variant="caption" weight="semibold" tone="expense" tabular numberOfLines={1}>
            {overage} over
          </AppText>
        </View>
      );
    }

    if (item.status === 'at_limit') {
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 }}>
          <Badge label="At limit" tone="danger" />
          <AppText variant="caption" tone="secondary" tabular numberOfLines={1}>
            {zeroLeftFormatted} left
          </AppText>
        </View>
      );
    }

    const remainingFormatted = formatCurrencyCents(item.remainingCents, currencyCode);
    if (item.status === 'warning') {
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 }}>
          <Badge label="Near limit" tone="warning" />
          <AppText variant="caption" tone="secondary" tabular numberOfLines={1}>
            {remainingFormatted} left
          </AppText>
        </View>
      );
    }

    return (
      <AppText variant="caption" tone="secondary" tabular numberOfLines={1}>
        {remainingFormatted} left
      </AppText>
    );
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      accessibilityLabel={`${item.category.name} budget, ${item.percentUsed}% used, ${spentFormatted} of ${limitFormatted}`}
      style={{ opacity: pressed ? 0.88 : 1 }}
    >
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: radii.pillCard,
              backgroundColor: colors.surfaceMuted,
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <AppText variant="sectionHeading">{item.category.icon}</AppText>
          </View>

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
              <AppText variant="meta" weight="semibold" tabular numberOfLines={1} style={{ flexShrink: 0 }}>
                {spentFormatted} / {limitFormatted}
              </AppText>
            </View>

            <ProgressBar
              progress={item.ratio}
              tone="auto"
              accessibilityLabel={`${item.category.name} progress ${item.percentUsed}%`}
            />
          </View>
        </View>

        {envelopeItem &&
        (envelopeItem.availableCents !== 0 ||
          envelopeItem.carriedOverCents !== 0 ||
          envelopeItem.fundedCents > 0 ||
          envelopeItem.needsCover) ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.sm,
              paddingTop: spacing.xs,
              borderTopWidth: 1,
              borderTopColor: colors.borderSubtle,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <AppText
                variant="caption"
                weight="semibold"
                tone={envelopeItem.needsCover ? 'expense' : 'secondary'}
                tabular
              >
                Available: {formatCurrencyCents(envelopeItem.availableCents, currencyCode)}
              </AppText>
              {envelopeItem.carriedOverCents !== 0 ? (
                <AppText variant="micro" tone="secondary" tabular>
                  Carried over: {formatCurrencyCents(envelopeItem.carriedOverCents, currencyCode)}
                </AppText>
              ) : null}
            </View>
            {envelopeItem.needsCover ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <Badge label="Needs Cover" tone="danger" />
                {onPressCover ? (
                  <Pressable
                    onPress={onPressCover}
                    accessibilityRole="button"
                    accessibilityLabel={`Cover ${item.category.name}`}
                    style={{
                      minHeight: spacing.minTouch,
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
            ) : null}
          </View>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: spacing.sm,
            flexWrap: 'wrap',
          }}
        >
          <AppText variant="caption" tone="secondary" tabular>
            {item.percentUsed}% used
          </AppText>
          {renderStatusReadout()}
        </View>
      </Card>
    </Pressable>
  );
}
