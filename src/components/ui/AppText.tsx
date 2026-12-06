import { Platform, Text, type TextProps, type TextStyle } from 'react-native';

import { useThemeFont } from '@/theme/font-context';
import { colors, typography, type TypographyVariant } from '@/theme/tokens';

export type AppTextWeight = 'regular' | 'medium' | 'semibold' | 'bold' | 'extrabold';
export type AppTextTone =
  | 'primary'
  | 'secondary'
  | 'brand'
  | 'income'
  | 'expense'
  | 'inverse'
  | 'warning';

export interface AppTextProps extends TextProps {
  readonly variant?: TypographyVariant;
  readonly weight?: AppTextWeight;
  readonly tone?: AppTextTone;
  readonly tabular?: boolean;
}

const TONE_COLOR_MAP: Record<AppTextTone, string> = {
  primary: colors.textPrimary,
  secondary: colors.textSecondary,
  brand: colors.brand,
  income: colors.incomeText,
  expense: colors.expenseText,
  inverse: colors.textInverse,
  warning: colors.badgeWarnText,
};

const WEIGHT_NUMERIC_MAP: Record<AppTextWeight, TextStyle['fontWeight']> = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
};

const CAPPED_DISPLAY_VARIANTS = new Set<TypographyVariant>([
  'amountInput',
  'hero',
  'stat',
  'title',
]);

function resolveLoadedFontFamily(
  variant: TypographyVariant,
  weight: AppTextWeight | undefined,
  defaultFamily: string
): string {
  if (variant === 'mono') {
    return Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    });
  }

  if (!weight) {
    return defaultFamily;
  }

  const isManropeDefault = defaultFamily.startsWith('Manrope');

  switch (weight) {
    case 'regular':
      return 'Inter_400Regular';
    case 'medium':
      return 'Inter_500Medium';
    case 'semibold':
      return 'Inter_600SemiBold';
    case 'bold':
      return isManropeDefault ? 'Manrope_700Bold' : 'Inter_700Bold';
    case 'extrabold':
      return 'Manrope_800ExtraBold';
  }
}

/** Design system typography component with tabular digit support and font fallback handling. */
export function AppText({
  variant = 'body',
  weight,
  tone = 'primary',
  tabular = false,
  maxFontSizeMultiplier,
  style,
  children,
  ...rest
}: AppTextProps) {
  const { fontFallback } = useThemeFont();
  const tokenStyle = typography[variant];

  const resolvedWeight = weight
    ? WEIGHT_NUMERIC_MAP[weight]
    : (tokenStyle.fontWeight as TextStyle['fontWeight']);

  const fontStyle: TextStyle =
    variant === 'mono'
      ? {
          fontFamily: Platform.select({
            ios: 'Menlo',
            android: 'monospace',
            default: 'monospace',
          }),
          fontWeight: resolvedWeight,
        }
      : fontFallback
        ? {
            fontFamily: Platform.select({
              ios: 'System',
              android: 'Roboto',
              default: 'System',
            }),
            fontWeight: resolvedWeight,
          }
        : {
            fontFamily: resolveLoadedFontFamily(
              variant,
              weight,
              tokenStyle.fontFamily
            ),
          };

  const resolvedMaxScale =
    maxFontSizeMultiplier ??
    (CAPPED_DISPLAY_VARIANTS.has(variant) ? 1.35 : undefined);

  return (
    <Text
      maxFontSizeMultiplier={resolvedMaxScale}
      style={[
        {
          fontSize: tokenStyle.fontSize,
          lineHeight: tokenStyle.lineHeight,
          color: TONE_COLOR_MAP[tone],
        },
        fontStyle,
        tabular ? { fontVariant: ['tabular-nums'] } : undefined,
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}
