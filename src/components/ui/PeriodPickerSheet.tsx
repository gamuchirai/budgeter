import { Modal, Pressable, ScrollView, View } from 'react-native';

import { AppText } from './AppText';
import { Icon } from './Icon';
import { useOverlayInsets } from './use-overlay-insets';
import { type SelectablePeriod } from '@/lib/period';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface PeriodPickerSheetProps {
  readonly visible: boolean;
  readonly periods: readonly SelectablePeriod[];
  readonly selectedOffset: number;
  readonly budgetResetDay: number;
  readonly onSelect: (offset: number) => void;
  readonly onClose: () => void;
}

/**
 * Shared 13-period billing cycle selector modal used by `Home` and `Budgets`.
 */
export function PeriodPickerSheet({
  visible,
  periods,
  selectedOffset,
  budgetResetDay,
  onSelect,
  onClose,
}: PeriodPickerSheetProps) {
  const { topInset, bottomPadding } = useOverlayInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          backgroundColor: colors.scrim,
          paddingTop: topInset,
        }}
      >
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss period picker"
          onPress={onClose}
        />
        <View
          style={{
            backgroundColor: colors.bgCard,
            borderTopLeftRadius: radii.sheet,
            borderTopRightRadius: radii.sheet,
            paddingTop: spacing.md,
            paddingBottom: bottomPadding,
            maxHeight: '78%',
            boxShadow: shadows.sheet,
          }}
        >
          <View style={{ alignItems: 'center', marginBottom: spacing.sm }}>
            <View
              style={{
                width: 40,
                height: 4,
                borderRadius: radii.track,
                backgroundColor: colors.grabber,
              }}
            />
          </View>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: spacing.xl,
              paddingBottom: spacing.md,
              borderBottomWidth: 1,
              borderBottomColor: colors.borderSubtle,
            }}
          >
            <AppText variant="sectionHeading">Select Billing Period</AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close period picker"
              onPress={onClose}
              style={{
                minWidth: spacing.minTouch,
                minHeight: spacing.minTouch,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: spacing.xl,
              paddingTop: spacing.md,
              gap: spacing.sm,
            }}
          >
            {periods.map((period) => {
              const isSelected = period.offset === selectedOffset;
              return (
                <Pressable
                  key={`${period.offset}-${period.monthKey}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={
                    budgetResetDay > 1
                      ? `${period.label}, ${period.rangeLabel}`
                      : period.label
                  }
                  onPress={() => {
                    onSelect(period.offset);
                    onClose();
                  }}
                  style={({ pressed }) => ({
                    minHeight: 52,
                    borderRadius: radii.input,
                    paddingHorizontal: spacing.lg,
                    paddingVertical: spacing.md,
                    backgroundColor: isSelected ? colors.brandTint : colors.bgCanvas,
                    borderWidth: 1,
                    borderColor: isSelected ? colors.brandTintBorder : colors.borderSubtle,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: spacing.md,
                    opacity: pressed ? 0.85 : 1,
                  })}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <AppText
                      variant="body"
                      weight="semibold"
                      tone={isSelected ? 'brand' : 'primary'}
                    >
                      {period.label}
                    </AppText>
                    {budgetResetDay > 1 ? (
                      <AppText variant="caption" tone="secondary">
                        {period.rangeLabel}
                      </AppText>
                    ) : null}
                  </View>
                  {isSelected ? (
                    <Icon name="check" size={18} color={colors.brand} />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
