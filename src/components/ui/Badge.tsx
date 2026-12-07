import { View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText, type AppTextTone } from './AppText';
import { colors, radii, spacing } from '@/theme/tokens';

export type BadgeTone = 'warning' | 'danger' | 'brand' | 'income' | 'neutral';

export interface BadgeProps {
  readonly label: string;
  readonly tone?: BadgeTone;
  readonly style?: StyleProp<ViewStyle>;
}

const BADGE_STYLES: Record<
  BadgeTone,
  { readonly backgroundColor: string; readonly textTone: AppTextTone }
> = {
  warning: { backgroundColor: colors.badgeWarnBg, textTone: 'warning' },
  danger: { backgroundColor: colors.badgeDangerBg, textTone: 'expense' },
  brand: { backgroundColor: colors.brandTint, textTone: 'brand' },
  income: { backgroundColor: colors.incomeTint, textTone: 'income' },
  neutral: { backgroundColor: colors.surfaceSubtle, textTone: 'secondary' },
};

/** Compact status pill badge (`Due soon`, `Admin`, `Auto-filled`). */
export function Badge({ label, tone = 'neutral', style }: BadgeProps) {
  const palette = BADGE_STYLES[tone];

  return (
    <View
      style={[
        {
          alignSelf: 'flex-start',
          borderRadius: radii.full,
          backgroundColor: palette.backgroundColor,
          paddingHorizontal: spacing.sm,
          paddingVertical: spacing.xs,
        },
        style,
      ]}
    >
      <AppText
        variant="caption"
        weight="bold"
        tone={palette.textTone}
        numberOfLines={1}
      >
        {label}
      </AppText>
    </View>
  );
}
