import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { cn } from '@/theme/cn';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface HeroGradientCardProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly contentStyle?: StyleProp<ViewStyle>;
}

/** Brand gradient hero card with unclipped outer `boxShadow` wrapper. */
export function HeroGradientCard({
  children,
  className,
  style,
  contentStyle,
}: HeroGradientCardProps) {
  return (
    <View
      className={cn(className)}
      style={[
        {
          borderRadius: radii.hero,
          borderCurve: 'continuous',
          backgroundColor: colors.brand,
          boxShadow: shadows.hero,
        },
        style,
      ]}
    >
      <LinearGradient
        colors={[colors.brand, colors.brandGradientEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          {
            borderRadius: radii.hero,
            borderCurve: 'continuous',
            overflow: 'hidden',
            padding: spacing.xl,
          },
          contentStyle,
        ]}
      >
        {children}
      </LinearGradient>
    </View>
  );
}
