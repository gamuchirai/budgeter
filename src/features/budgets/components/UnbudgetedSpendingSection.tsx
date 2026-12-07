import { Pressable, View } from 'react-native';

import { AppText, Card } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, spacing } from '@/theme/tokens';
import { type UnbudgetedCategoryItem } from '../queries';

export interface UnbudgetedSpendingSectionProps {
  readonly items: readonly UnbudgetedCategoryItem[];
  readonly currencyCode: string;
  readonly onSetBudget: (categoryId: string) => void;
}

/**
 * Compact list of active expense categories that have spending in the current
 * period without an active budget, offering a one-tap `Set budget` action.
 */
export function UnbudgetedSpendingSection({
  items,
  currencyCode,
  onSetBudget,
}: UnbudgetedSpendingSectionProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="sectionHeading">Unbudgeted spending</AppText>
      <Card padding="compact" style={{ paddingVertical: spacing.xs }}>
        {items.map((item, index) => {
          const spentFormatted = formatCurrencyCents(item.spentCents, currencyCode);
          return (
            <View
              key={item.category.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: spacing.sm,
                paddingVertical: spacing.sm,
                borderTopWidth: index > 0 ? 1 : 0,
                borderTopColor: colors.borderSubtle,
              }}
            >
              <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: radii.select,
                    backgroundColor: colors.surfaceMuted,
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <AppText variant="body">{item.category.icon}</AppText>
                </View>

                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="body" weight="medium" numberOfLines={1}>
                    {item.category.name}
                  </AppText>
                  <AppText variant="caption" tone="secondary" tabular numberOfLines={1}>
                    {spentFormatted} spent
                  </AppText>
                </View>
              </View>

              <Pressable
                onPress={() => onSetBudget(item.category.id)}
                accessibilityRole="button"
                accessibilityLabel={`Set budget for ${item.category.name}`}
                style={{
                  minHeight: spacing.minTouch,
                  minWidth: spacing.minTouch,
                  paddingHorizontal: spacing.md,
                  borderRadius: radii.full,
                  backgroundColor: colors.brandTint,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AppText variant="caption" weight="bold" tone="brand">
                  Set budget
                </AppText>
              </Pressable>
            </View>
          );
        })}
      </Card>
    </View>
  );
}
