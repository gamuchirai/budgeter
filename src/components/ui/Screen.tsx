import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { cn } from '@/theme/cn';
import { colors, spacing } from '@/theme/tokens';

export interface ScreenProps {
  readonly scroll?: boolean;
  readonly edges?: readonly Edge[];
  readonly className?: string;
  readonly contentClassName?: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly contentContainerStyle?: StyleProp<ViewStyle>;
  readonly scrollProps?: Omit<ScrollViewProps, 'style' | 'contentContainerStyle' | 'children'>;
  readonly keyboardAvoiding?: boolean;
  readonly children: ReactNode;
}

/** Root safe area canvas with standard Hearth background and horizontal gutter. */
export function Screen({
  scroll = false,
  edges = ['top', 'bottom'],
  className,
  contentClassName,
  style,
  contentContainerStyle,
  scrollProps,
  keyboardAvoiding = false,
  children,
}: ScreenProps) {
  const topPadding = edges.includes('top') ? spacing.md : 0;

  const content = scroll ? (
    <ScrollView
      {...scrollProps}
      className={cn('flex-1', contentClassName)}
      contentContainerStyle={[
        {
          paddingTop: topPadding,
          paddingHorizontal: spacing.gutter,
          paddingBottom: spacing['2xl'],
        },
        contentContainerStyle,
      ]}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View
      className={cn('flex-1', contentClassName)}
      style={[
        {
          paddingTop: topPadding,
          paddingHorizontal: spacing.gutter,
        },
        contentContainerStyle,
      ]}
    >
      {children}
    </View>
  );

  return (
    <SafeAreaView
      edges={edges}
      className={cn('flex-1', className)}
      style={[{ backgroundColor: colors.bgCanvas }, style]}
    >
      {keyboardAvoiding ? (
        <KeyboardAvoidingView
          testID="screen-keyboard-avoiding-view"
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}
