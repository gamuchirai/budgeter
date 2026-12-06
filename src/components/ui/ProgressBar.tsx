import { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { colors, motion, radii } from '@/theme/tokens';

export type ProgressBarTone = 'auto' | 'brand' | 'emerald' | 'amber' | 'coral';
export type ProgressBarVariant = 'default' | 'hero';

export interface ProgressBarProps {
  readonly progress: number;
  readonly tone?: ProgressBarTone;
  readonly variant?: ProgressBarVariant;
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}

function resolveFillColor(
  progress: number,
  tone: ProgressBarTone,
  variant: ProgressBarVariant
): string {
  if (variant === 'hero') {
    return colors.textInverse;
  }

  if (tone !== 'auto') {
    return colors[tone];
  }

  if (progress >= 1) {
    return colors.coral;
  }
  if (progress >= 0.8) {
    return colors.amber;
  }
  return colors.emerald;
}

/** Animated 8px progress track with threshold coloring and percentage fill. */
export function ProgressBar({
  progress,
  tone = 'auto',
  variant = 'default',
  accessibilityLabel = 'Progress',
  style,
}: ProgressBarProps) {
  const reducedMotion = useReducedMotion();
  const safeProgress = Number.isFinite(progress) ? progress : 0;
  const clampedPct = Math.max(0, Math.min(1, safeProgress)) * 100;
  const widthPct = useSharedValue(clampedPct);

  useEffect(() => {
    widthPct.value = reducedMotion
      ? clampedPct
      : withTiming(clampedPct, { duration: motion.progressMs });
  }, [clampedPct, reducedMotion, widthPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${widthPct.value}%`,
  }));

  const trackColor = variant === 'hero' ? colors.heroTrack : colors.trackMuted;
  const fillColor = resolveFillColor(safeProgress, tone, variant);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clampedPct) }}
      style={[
        {
          height: 8,
          width: '100%',
          borderRadius: radii.track,
          backgroundColor: trackColor,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          {
            height: '100%',
            borderRadius: radii.track,
            backgroundColor: fillColor,
          },
          fillStyle,
        ]}
      />
    </View>
  );
}
