import { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from './AppText';
import { colors, motion, radii, spacing } from '@/theme/tokens';

export interface ToastProps {
  readonly message: string | null;
  readonly onDismiss: () => void;
  readonly style?: StyleProp<ViewStyle>;
}

/** Floating top confirmation toast with automatic 1800ms timer reset and safe offscreen slide. */
export function Toast({ message, onDismiss, style }: ToastProps) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const hiddenY = -(insets.top + 80);
  const translateY = useSharedValue(hiddenY);

  useEffect(() => {
    if (message) {
      translateY.value = reducedMotion
        ? 0
        : withSpring(0, { damping: 18, stiffness: 220 });
    } else {
      translateY.value = reducedMotion
        ? hiddenY
        : withTiming(hiddenY, { duration: motion.toastMs });
    }
  }, [message, hiddenY, reducedMotion, translateY]);

  useEffect(() => {
    if (!message) {
      return;
    }

    const timer = setTimeout(() => {
      onDismiss();
    }, motion.toastDurationMs);

    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <View
      pointerEvents={message ? 'box-none' : 'none'}
      style={{
        position: 'absolute',
        top: insets.top + spacing.sm,
        left: spacing.gutter,
        right: spacing.gutter,
        alignItems: 'center',
        zIndex: 50,
      }}
    >
      <Animated.View
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          {
            maxWidth: '90%',
            backgroundColor: colors.textPrimary,
            borderRadius: radii.full,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.md,
          },
          animatedStyle,
          style,
        ]}
      >
        <AppText
          variant="body"
          weight="semibold"
          tone="inverse"
          numberOfLines={2}
          style={{ textAlign: 'center' }}
        >
          {message ?? ''}
        </AppText>
      </Animated.View>
    </View>
  );
}
