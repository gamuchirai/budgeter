import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radii, tintHex } from '@/theme/tokens';

export interface IconBadgeProps {
  readonly colorToken?: string;
  readonly backgroundColor?: string;
  readonly size?: number;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
  readonly children: ReactNode;
}

/** Circular 40px icon badge tinted at 18% opacity from a category or semantic color. */
export function IconBadge({
  colorToken,
  backgroundColor,
  size = 40,
  style,
  testID,
  children,
}: IconBadgeProps) {
  const fill =
    backgroundColor ??
    (colorToken ? tintHex(colorToken, 0.18, colors.surfaceMuted) : colors.surfaceMuted);

  return (
    <View
      testID={testID}
      style={[
        {
          width: size,
          height: size,
          borderRadius: radii.full,
          backgroundColor: fill,
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
