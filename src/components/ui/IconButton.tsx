import { isValidElement, useState, type ReactElement } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from './Icon';
import { colors, motion, radii, shadows, spacing } from '@/theme/tokens';

export type IconButtonVariant = 'ghost' | 'fab' | 'surface' | 'dark';

export interface IconButtonProps {
  readonly variant?: IconButtonVariant;
  readonly icon: IconName | ReactElement;
  readonly onPress?: () => void;
  readonly disabled?: boolean;
  readonly accessibilityLabel: string;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
}

const VARIANT_STYLES: Record<
  IconButtonVariant,
  { readonly container: ViewStyle; readonly iconColor: string; readonly iconSize: number }
> = {
  ghost: {
    container: {
      width: spacing.minTouch,
      height: spacing.minTouch,
      borderRadius: radii.full,
      backgroundColor: 'transparent',
    },
    iconColor: colors.textSecondary,
    iconSize: 22,
  },
  fab: {
    container: {
      width: 60,
      height: 60,
      borderRadius: radii.full,
      backgroundColor: colors.brand,
      borderWidth: 4,
      borderColor: colors.bgCanvas,
      boxShadow: shadows.fab,
    },
    iconColor: colors.textInverse,
    iconSize: 28,
  },
  surface: {
    container: {
      width: spacing.minTouch,
      height: spacing.minTouch,
      borderRadius: radii.full,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    iconColor: colors.textPrimary,
    iconSize: 22,
  },
  dark: {
    container: {
      width: spacing.minTouch,
      height: spacing.minTouch,
      borderRadius: radii.full,
      backgroundColor: colors.surfaceDarkTranslucent,
    },
    iconColor: colors.textInverse,
    iconSize: 22,
  },
};

/** Circular icon-only pressable control enforcing at least 44pt by 44pt touch bounds. */
export function IconButton({
  variant = 'ghost',
  icon,
  onPress,
  disabled = false,
  accessibilityLabel,
  testID,
  style,
}: IconButtonProps) {
  const [pressed, setPressed] = useState(false);
  const config = VARIANT_STYLES[variant];
  const pressScale = variant === 'fab' ? motion.fabPressScale : motion.pressScale;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        {
          minWidth: spacing.minTouch,
          minHeight: spacing.minTouch,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.5 : pressed ? 0.9 : 1,
          transform: [{ scale: pressed && !disabled ? pressScale : 1 }],
        },
        config.container,
        style,
      ]}
    >
      {isValidElement(icon) ? (
        icon
      ) : (
        <Icon name={icon} size={config.iconSize} color={config.iconColor} />
      )}
    </Pressable>
  );
}
