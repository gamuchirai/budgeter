import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from './AppText';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface SegmentedOption<T extends string> {
  readonly key: T;
  readonly label: string;
}

export interface SegmentedControlProps<T extends string> {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (next: T) => void;
  readonly style?: StyleProp<ViewStyle>;
}

/** Pill tablist selector with 44pt minimum tab height and active white elevation pill. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: SegmentedControlProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      style={[
        {
          flexDirection: 'row',
          backgroundColor: colors.surfaceSubtle,
          borderRadius: radii.full,
          padding: spacing.xs,
        },
        style,
      ]}
    >
      {options.map((option) => {
        const selected = option.key === value;

        return (
          <Pressable
            key={option.key}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.key)}
            style={({ pressed }) => [
              {
                flex: 1,
                minHeight: spacing.minTouch,
                borderRadius: radii.full,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: spacing.sm,
                backgroundColor: selected ? colors.bgCard : 'transparent',
                boxShadow: selected ? shadows.segmentedActive : undefined,
                opacity: pressed && !selected ? 0.75 : 1,
              },
            ]}
          >
            <AppText
              variant="body"
              weight="bold"
              tone={selected ? 'brand' : 'secondary'}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
