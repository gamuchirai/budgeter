import { useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { cn } from '@/theme/cn';
import { colors, motion, radii, spacing } from '@/theme/tokens';

export interface ChipAvatarSpec {
  readonly initial: string;
  readonly color: string;
}

export interface ChipProps {
  readonly label: string;
  readonly emoji?: string;
  readonly avatar?: ChipAvatarSpec;
  readonly badge?: string;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly onPress?: () => void;
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}

/** Pill selection chip with 44pt minimum height, optional emoji/avatar/badge, and truncation guard. */
export function Chip({
  label,
  emoji,
  avatar,
  badge,
  selected = false,
  disabled = false,
  onPress,
  accessibilityLabel,
  style,
}: ChipProps) {
  const [pressed, setPressed] = useState(false);
  const hasAvatar = Boolean(avatar);
  const backgroundColor = selected
    ? hasAvatar
      ? colors.brandTint
      : colors.brand
    : colors.bgCard;
  const borderColor = selected ? colors.brand : colors.borderSubtle;
  const textTone = selected ? (hasAvatar ? 'brand' : 'inverse') : 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        {
          minHeight: spacing.minTouch,
          minWidth: spacing.minTouch,
          maxWidth: 260,
          borderRadius: radii.full,
          backgroundColor,
          borderWidth: 1,
          borderColor,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.xs,
          paddingLeft: hasAvatar ? spacing.sm : spacing.lg,
          paddingRight: spacing.lg,
          opacity: disabled ? 0.5 : pressed ? 0.9 : 1,
          transform: [{ scale: pressed && !disabled ? motion.pressScale : 1 }],
        },
        style,
      ]}
    >
      {avatar ? <Avatar initial={avatar.initial} color={avatar.color} size="sm" /> : null}
      {emoji ? (
        <AppText variant="body" style={{ flexShrink: 0 }}>
          {emoji}
        </AppText>
      ) : null}
      <AppText
        variant="body"
        weight="semibold"
        tone={textTone}
        numberOfLines={1}
        style={{ flexShrink: 1 }}
      >
        {label}
      </AppText>
      {badge ? (
        <View
          style={{
            marginLeft: spacing.xs,
            borderRadius: radii.full,
            paddingHorizontal: spacing.sm,
            paddingVertical: 2,
            backgroundColor: selected && !hasAvatar ? colors.chipBadgeBg : colors.brandTint,
          }}
        >
          <AppText
            variant="badgeMicro"
            tone={selected && !hasAvatar ? 'inverse' : 'brand'}
            numberOfLines={1}
          >
            {badge}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

export interface ChipGroupProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly contentContainerStyle?: StyleProp<ViewStyle>;
}

/** Horizontally scrollable strip of `Chip` controls that prevents narrow-screen wrapping overflow. */
export function ChipGroup({
  children,
  className,
  style,
  contentContainerStyle,
}: ChipGroupProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className={cn(className)}
      style={style}
      contentContainerStyle={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingVertical: spacing.xs,
        },
        contentContainerStyle,
      ]}
    >
      {children}
    </ScrollView>
  );
}
