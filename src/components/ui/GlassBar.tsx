import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/theme/cn';
import { colors, spacing } from '@/theme/tokens';

export interface GlassBarProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
}

/** Bottom navigation glass bar: native `BlurView` on iOS, elevated translucent surface on Android. */
export function GlassBar({ children, className, style }: GlassBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, spacing.navMinBottom);
  const height = spacing.navBase + bottomPadding;

  const baseStyle: ViewStyle = {
    height,
    paddingBottom: bottomPadding,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  };

  if (Platform.OS === 'ios') {
    return (
      <BlurView
        tint="light"
        intensity={80}
        className={cn(className)}
        style={[
          baseStyle,
          { backgroundColor: colors.glassIosTint },
          style,
        ]}
      >
        {children}
      </BlurView>
    );
  }

  return (
    <View
      className={cn(className)}
      style={[
        baseStyle,
        {
          backgroundColor: colors.glassSurface,
          elevation: 8,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
