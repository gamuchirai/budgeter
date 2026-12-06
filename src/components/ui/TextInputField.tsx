import {
  Platform,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { AppText } from './AppText';
import { useThemeFont } from '@/theme/font-context';
import { colors, radii, spacing, typography } from '@/theme/tokens';

export type TextInputVariant = 'default' | 'search';

export interface TextInputFieldProps
  extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly placeholder?: string;
  readonly label?: string;
  readonly error?: string;
  readonly variant?: TextInputVariant;
  readonly accessibilityLabel: string;
  readonly containerStyle?: StyleProp<ViewStyle>;
  readonly style?: TextInputProps['style'];
}

/** Hearth text input with 48px minimum height, subtle border, and optional label or error state. */
export function TextInputField({
  value,
  onChangeText,
  placeholder,
  label,
  error,
  variant = 'default',
  accessibilityLabel,
  containerStyle,
  style,
  editable = true,
  ...rest
}: TextInputFieldProps) {
  const { fontFallback } = useThemeFont();
  const bodyType = typography.body;

  const fontFamily = fontFallback
    ? Platform.select({ ios: 'System', android: 'Roboto', default: 'System' })
    : bodyType.fontFamily;

  return (
    <View style={[{ gap: spacing.xs }, containerStyle]}>
      {label ? (
        <AppText variant="caption" tone="secondary">
          {label}
        </AppText>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        editable={editable}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !editable }}
        style={[
          {
            minHeight: 48,
            backgroundColor: colors.bgCard,
            borderWidth: 1,
            borderColor: error ? colors.coral : colors.borderSubtle,
            borderRadius: variant === 'search' ? radii.pillCard : radii.input,
            paddingHorizontal: variant === 'search' ? spacing.lg : spacing.cardCompactX,
            fontSize: bodyType.fontSize,
            lineHeight: bodyType.lineHeight,
            color: colors.textPrimary,
            fontFamily,
            opacity: editable ? 1 : 0.6,
          },
          fontFallback ? { fontWeight: '400' } : undefined,
          style,
        ]}
        {...rest}
      />
      {error ? (
        <AppText variant="caption" tone="expense" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
