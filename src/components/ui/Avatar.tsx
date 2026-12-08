import { useState } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from './AppText';
import { colors, radii, spacing } from '@/theme/tokens';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  readonly initial: string;
  readonly color: string;
  readonly size?: AvatarSize;
  readonly style?: StyleProp<ViewStyle>;
}

const AVATAR_DIMENSIONS: Record<
  AvatarSize,
  {
    readonly size: number;
    readonly borderWidth: number;
    readonly textVariant: 'badgeMicro' | 'caption' | 'cta';
  }
> = {
  sm: { size: 24, borderWidth: 1, textVariant: 'badgeMicro' },
  md: { size: 30, borderWidth: 2, textVariant: 'caption' },
  lg: { size: 44, borderWidth: 0, textVariant: 'cta' },
};

/** Circular member initial badge with optional white ring. */
export function Avatar({
  initial,
  color,
  size = 'md',
  style,
}: AvatarProps) {
  const spec = AVATAR_DIMENSIONS[size];

  return (
    <View
      style={[
        {
          width: spec.size,
          height: spec.size,
          borderRadius: radii.full,
          backgroundColor: color,
          borderWidth: spec.borderWidth,
          borderColor: colors.bgCard,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <AppText
        variant={spec.textVariant}
        weight="bold"
        tone="inverse"
        numberOfLines={1}
      >
        {initial.slice(0, 2)}
      </AppText>
    </View>
  );
}

export interface AvatarStackItem {
  readonly id?: string;
  readonly initial: string;
  readonly color: string;
}

export interface AvatarStackProps {
  readonly items: readonly AvatarStackItem[];
  readonly max?: number;
  readonly onPress?: () => void;
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}

/** Overlapping row of household member avatars; interactive 44pt button when `onPress` is provided. */
export function AvatarStack({
  items,
  max = 3,
  onPress,
  accessibilityLabel = 'Open Family Hub',
  style,
}: AvatarStackProps) {
  const visible = items.slice(0, max);
  const overflow = items.length - visible.length;

  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {visible.map((item, index) => (
        <Avatar
          key={item.id ?? `${item.initial}-${index}`}
          initial={item.initial}
          color={item.color}
          size="md"
          style={index > 0 ? { marginLeft: -10 } : undefined}
        />
      ))}
      {overflow > 0 ? (
        <View
          style={{
            marginLeft: -10,
            width: 30,
            height: 30,
            borderRadius: radii.full,
            backgroundColor: colors.surfaceSubtle,
            borderWidth: 2,
            borderColor: colors.bgCard,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText variant="badgeMicro" weight="bold" tone="primary" tabular>
            +{overflow}
          </AppText>
        </View>
      ) : null}
    </View>
  );

  const [pressed, setPressed] = useState(false);

  if (!onPress) {
    return <View style={style}>{content}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        {
          minWidth: spacing.minTouch,
          minHeight: spacing.minTouch,
          justifyContent: 'center',
          alignItems: 'center',
          opacity: pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {content}
    </Pressable>
  );
}
