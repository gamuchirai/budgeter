import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, AvatarStack, Icon, type AvatarStackItem } from '@/components/ui';
import { type HouseholdRow, type MemberRow } from '@/db/schema';
import { type SelectablePeriod } from '@/lib/period';
import { colors, radii, spacing } from '@/theme/tokens';

export interface HomeHeaderProps {
  readonly household: HouseholdRow;
  readonly members: readonly MemberRow[];
  readonly selectedPeriod: SelectablePeriod;
  readonly onPressPeriodPicker: () => void;
  readonly onPressFamilyHub: () => void;
}

export function HomeHeader({
  household,
  members,
  selectedPeriod,
  onPressPeriodPicker,
  onPressFamilyHub,
}: HomeHeaderProps) {
  const [periodPressed, setPeriodPressed] = useState(false);
  const avatarItems: AvatarStackItem[] =
    members.length > 0
      ? members.map((member) => ({
          id: member.id,
          initial: member.displayName.trim().charAt(0).toUpperCase() || '?',
          color: member.avatarColor,
        }))
      : [
          {
            id: 'household-fallback',
            initial: household.name.trim().charAt(0).toUpperCase() || 'H',
            color: colors.brand,
          },
        ];

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: spacing.md,
        minHeight: spacing.screenHeaderMinHeight,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Select billing period, currently ${selectedPeriod.label}`}
          testID="home-period-pill"
          onPress={onPressPeriodPicker}
          onPressIn={() => setPeriodPressed(true)}
          onPressOut={() => setPeriodPressed(false)}
          style={{
            minHeight: spacing.minTouch,
            paddingHorizontal: spacing.md,
            borderRadius: radii.full,
            backgroundColor: colors.bgCard,
            borderWidth: 1,
            borderColor: colors.borderSubtle,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            opacity: periodPressed ? 0.85 : 1,
          }}
        >
          <AppText variant="caption" weight="semibold" numberOfLines={1}>
            {selectedPeriod.label}
          </AppText>
          <Icon name="chevronDown" size={16} color={colors.textSecondary} />
        </Pressable>
        {household.budgetResetDay > 1 ? (
          <AppText
            variant="micro"
            tone="secondary"
            testID="home-period-range-caption"
            style={{ marginTop: spacing.xs, paddingLeft: spacing.xs }}
          >
            {selectedPeriod.rangeLabel}
          </AppText>
        ) : null}
      </View>

      <AvatarStack
        items={avatarItems}
        max={3}
        onPress={onPressFamilyHub}
        accessibilityLabel="Open Family Hub"
      />
    </View>
  );
}
