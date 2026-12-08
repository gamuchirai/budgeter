import { useEffect, useState } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AppText } from './AppText';
import { colors, motion, radii, shadows, spacing } from '@/theme/tokens';

export interface ToggleSwitchProps {
  readonly label: string;
  readonly value: boolean;
  readonly onValueChange: (next: boolean) => void;
  readonly disabled?: boolean;
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}

const TRACK_WIDTH = 46;
const TRACK_HEIGHT = 28;
const THUMB_SIZE = 22;
const THUMB_REST_X = 3;
const THUMB_ACTIVE_X = 21;

/** Labeled Hearth switch row enforcing 48px touch target and React Compiler safe Reanimated motion. */
export function ToggleSwitch({
  label,
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  style,
}: ToggleSwitchProps) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    const target = value ? 1 : 0;
    progress.value = reducedMotion
      ? target
      : withTiming(target, { duration: motion.toggleMs });
  }, [value, reducedMotion, progress]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [colors.toggleOff, colors.emerald]
    ),
  }));

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX:
          THUMB_REST_X + progress.value * (THUMB_ACTIVE_X - THUMB_REST_X),
      },
    ],
  }));

  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        {
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.md,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      <AppText
        variant="body"
        weight="semibold"
        numberOfLines={2}
        style={{ flexShrink: 1 }}
      >
        {label}
      </AppText>
      <Animated.View
        style={[
          {
            width: TRACK_WIDTH,
            height: TRACK_HEIGHT,
            borderRadius: radii.full,
            justifyContent: 'center',
            flexShrink: 0,
          },
          trackStyle,
        ]}
      >
        <Animated.View
          style={[
            {
              width: THUMB_SIZE,
              height: THUMB_SIZE,
              borderRadius: radii.full,
              backgroundColor: colors.bgCard,
              boxShadow: shadows.toggleThumb,
            },
            thumbStyle,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}
