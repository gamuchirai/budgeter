import { Pressable, View } from 'react-native';

import { AppText, Icon } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { type BudgetAlertBannerState } from '../queries';

export interface BudgetAlertBannerProps {
  readonly banner: BudgetAlertBannerState;
  readonly onDismiss: () => void;
}

/**
 * Dismissible top alert banner shown on the current billing period when
 * budgeted categories reach 80%+ (`warning`) or 100%+ (`over`).
 */
export function BudgetAlertBanner({ banner, onDismiss }: BudgetAlertBannerProps) {
  const isOver = banner.tier === 'over';
  const backgroundColor = isOver ? colors.badgeDangerBg : colors.badgeWarnBg;
  const borderColor = isOver ? colors.badgeDangerBorder : colors.badgeWarnBorder;
  const textTone = isOver ? 'expense' : 'warning';
  const iconColor = isOver ? colors.expenseText : colors.badgeWarnText;

  const message = isOver
    ? `Budget alert: ${banner.affectedCount} at or over limit`
    : `Budget warning: ${banner.affectedCount} near limit (80%+)`;

  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: spacing.sm,
        backgroundColor,
        borderColor,
        borderWidth: 1,
        borderRadius: radii.cta,
        paddingLeft: spacing.lg,
        paddingRight: spacing.sm,
        paddingVertical: spacing.sm,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Icon name="alertCircle" size={18} color={iconColor} />
        <AppText variant="meta" weight="semibold" tone={textTone} style={{ flexShrink: 1 }}>
          {message}
        </AppText>
      </View>

      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss budget alert"
        style={{
          minHeight: spacing.minTouch,
          minWidth: spacing.minTouch,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: spacing.sm,
          borderRadius: radii.select,
        }}
      >
        <AppText variant="caption" weight="bold" tone={textTone}>
          Dismiss
        </AppText>
      </Pressable>
    </View>
  );
}
