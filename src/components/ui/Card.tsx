import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { cn } from '@/theme/cn';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export type CardPadding = 'default' | 'compact' | 'none';

export interface CardProps {
  readonly padding?: CardPadding;
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
  readonly children: ReactNode;
}

const PADDING_STYLES: Record<CardPadding, ViewStyle> = {
  default: { padding: spacing.cardPad },
  compact: {
    paddingVertical: spacing.cardCompactY,
    paddingHorizontal: spacing.cardCompactX,
  },
  none: { padding: 0 },
};

/** Standard Hearth white card with subtle 1px border and continuous 20px radius. */
export function Card({
  padding = 'default',
  className,
  style,
  testID,
  children,
}: CardProps) {
  return (
    <View
      testID={testID}
      className={cn(className)}
      style={[
        {
          backgroundColor: colors.bgCard,
          borderRadius: radii.card,
          borderCurve: 'continuous',
          borderWidth: 1,
          borderColor: colors.borderSubtle,
          boxShadow: shadows.card,
        },
        PADDING_STYLES[padding],
        style,
      ]}
    >
      {children}
    </View>
  );
}
