import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppText, type AppTextTone } from './AppText';
import { cn } from '@/theme/cn';
import { colors, motion, radii, shadows, spacing } from '@/theme/tokens';

export type ButtonVariant = 'primary' | 'pill' | 'secondary' | 'soft' | 'text';

export interface ButtonProps {
  readonly variant?: ButtonVariant;
  readonly label: string;
  readonly onPress?: () => void;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly accessibilityLabel?: string;
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
}

interface VariantVisualConfig {
  readonly container: ViewStyle;
  readonly textTone: AppTextTone;
  readonly textVariant: 'cta' | 'body';
  readonly spinnerColor: string;
}

const VARIANT_CONFIG: Record<ButtonVariant, VariantVisualConfig> = {
  primary: {
    container: {
      minHeight: 54,
      borderRadius: radii.cta,
      borderCurve: 'continuous',
      backgroundColor: colors.brand,
      paddingHorizontal: spacing.xl,
      boxShadow: shadows.primaryCta,
    },
    textTone: 'inverse',
    textVariant: 'cta',
    spinnerColor: colors.textInverse,
  },
  pill: {
    container: {
      minHeight: spacing.minTouch,
      borderRadius: radii.full,
      backgroundColor: colors.brand,
      paddingHorizontal: spacing.xl,
    },
    textTone: 'inverse',
    textVariant: 'body',
    spinnerColor: colors.textInverse,
  },
  secondary: {
    container: {
      minHeight: spacing.minTouch,
      borderRadius: radii.full,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      paddingHorizontal: spacing.lg,
    },
    textTone: 'primary',
    textVariant: 'body',
    spinnerColor: colors.textPrimary,
  },
  soft: {
    container: {
      minHeight: spacing.minTouch,
      borderRadius: radii.full,
      backgroundColor: colors.surfaceSubtle,
      paddingHorizontal: spacing.lg,
    },
    textTone: 'primary',
    textVariant: 'body',
    spinnerColor: colors.textPrimary,
  },
  text: {
    container: {
      minHeight: spacing.minTouch,
      backgroundColor: 'transparent',
      paddingHorizontal: spacing.xs,
    },
    textTone: 'brand',
    textVariant: 'body',
    spinnerColor: colors.brand,
  },
};

/** Interactive Hearth button enforcing >= 44pt touch target, loading stability, and press feedback. */
export function Button({
  variant = 'primary',
  label,
  onPress,
  disabled = false,
  loading = false,
  accessibilityLabel,
  className,
  style,
}: ButtonProps) {
  const [pressed, setPressed] = useState(false);
  const config = VARIANT_CONFIG[variant];
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      className={className ? cn(className) : undefined}
      style={[
        {
          minWidth: spacing.minTouch,
          minHeight: spacing.minTouch,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.5 : pressed ? 0.9 : 1,
          transform: [{ scale: pressed && !isDisabled ? motion.pressScale : 1 }],
        },
        config.container,
        style,
      ]}
    >
      <View style={{ alignItems: 'center', justifyContent: 'center' }}>
        <AppText
          variant={config.textVariant}
          weight="bold"
          tone={config.textTone}
          numberOfLines={1}
          style={loading ? { opacity: 0 } : undefined}
        >
          {label}
        </AppText>
        {loading ? (
          <View
            style={{
              position: 'absolute',
              inset: 0,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ActivityIndicator size="small" color={config.spinnerColor} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
