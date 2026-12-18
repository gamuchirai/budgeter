import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';

import { AppText, HeroGradientCard, Icon } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { type HomeTimeframe, type TimeframeTotals } from '../queries';

export const TIMEFRAME_OPTIONS: readonly {
  readonly key: HomeTimeframe;
  readonly label: string;
}[] = [
  { key: 'all_time', label: 'All Time' },
  { key: 'this_year', label: 'This Year' },
  { key: 'this_month', label: 'This Month' },
];

function getTimeframeLabel(timeframe: HomeTimeframe): string {
  return TIMEFRAME_OPTIONS.find((opt) => opt.key === timeframe)?.label ?? 'All Time';
}

export interface NetBalanceCardProps {
  readonly currencyCode: string;
  readonly totalsByTimeframe: Record<HomeTimeframe, TimeframeTotals>;
  readonly timeframe: HomeTimeframe;
  readonly onChangeTimeframe: (timeframe: HomeTimeframe) => void;
}

export function NetBalanceCard({
  currencyCode,
  totalsByTimeframe,
  timeframe,
  onChangeTimeframe,
}: NetBalanceCardProps) {
  const [isMasked, setIsMasked] = useState(false);
  const [isTimeframeModalOpen, setIsTimeframeModalOpen] = useState(false);
  const [timeframePressed, setTimeframePressed] = useState(false);

  const activeTotals = totalsByTimeframe[timeframe];
  const normalizedNetCents =
    activeTotals.netBalanceCents === 0 ? 0 : activeTotals.netBalanceCents;
  const formattedNet = isMasked
    ? '••••'
    : formatCurrencyCents(normalizedNetCents, currencyCode);

  const formattedIncome = isMasked
    ? '••••'
    : activeTotals.incomeCents === 0
      ? formatCurrencyCents(0, currencyCode)
      : `+${formatCurrencyCents(activeTotals.incomeCents, currencyCode)}`;

  const formattedOutflow = isMasked
    ? '••••'
    : activeTotals.outflowCents === 0
      ? formatCurrencyCents(0, currencyCode)
      : `-${formatCurrencyCents(activeTotals.outflowCents, currencyCode)}`;

  const activeLabel = getTimeframeLabel(timeframe);

  return (
    <>
      <HeroGradientCard contentStyle={{ gap: spacing.lg }}>
        <View style={{ gap: spacing.xs }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.sm,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <AppText
                variant="caption"
                weight="semibold"
                tone="inverse"
                style={{ opacity: 0.8 }}
              >
                Total Balance
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isMasked ? 'Show amounts' : 'Hide amounts'}
                testID="balance-privacy-toggle"
                onPress={() => setIsMasked((prev) => !prev)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={{
                  minWidth: 24,
                  minHeight: 24,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon
                  name={isMasked ? 'eyeOff' : 'eye'}
                  size={15}
                  color={colors.textInverse}
                />
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Timeframe: ${activeLabel}`}
              testID="balance-timeframe-button"
              onPress={() => setIsTimeframeModalOpen(true)}
              onPressIn={() => setTimeframePressed(true)}
              onPressOut={() => setTimeframePressed(false)}
              hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
              style={{
                minHeight: 34,
                paddingHorizontal: spacing.md,
                borderRadius: radii.full,
                backgroundColor: colors.surfaceDarkTranslucent,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                opacity: timeframePressed ? 0.8 : 1,
              }}
            >
              <AppText variant="caption" weight="semibold" tone="inverse">
                {activeLabel}
              </AppText>
              <Icon name="chevronDown" size={14} color={colors.textInverse} />
            </Pressable>
          </View>

          <AppText
            variant="hero"
            tabular
            tone="inverse"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            accessibilityLabel={isMasked ? 'Balance hidden' : undefined}
            testID="net-balance-amount"
          >
            {formattedNet}
          </AppText>
        </View>

        <View
          style={{
            flexDirection: 'row',
            gap: spacing.lg,
            paddingTop: spacing.md,
            borderTopWidth: 1,
            borderTopColor: colors.surfaceDarkTranslucent,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Icon name="arrowUp" size={13} color={colors.textInverse} />
              <AppText
                variant="caption"
                tone="inverse"
                style={{ opacity: 0.78 }}
              >
                Income
              </AppText>
            </View>
            <AppText
              variant="cta"
              tabular
              tone="inverse"
              numberOfLines={1}
              adjustsFontSizeToFit
              testID="net-balance-income"
            >
              {formattedIncome}
            </AppText>
          </View>

          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Icon name="arrowDown" size={13} color={colors.textInverse} />
              <AppText
                variant="caption"
                tone="inverse"
                style={{ opacity: 0.78 }}
              >
                Expenses
              </AppText>
            </View>
            <AppText
              variant="cta"
              tabular
              tone="inverse"
              numberOfLines={1}
              adjustsFontSizeToFit
              testID="net-balance-expenses"
            >
              {formattedOutflow}
            </AppText>
          </View>
        </View>
      </HeroGradientCard>

      <Modal
        transparent
        animationType="fade"
        visible={isTimeframeModalOpen}
        onRequestClose={() => setIsTimeframeModalOpen(false)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close timeframe selector"
          onPress={() => setIsTimeframeModalOpen(false)}
          style={{
            flex: 1,
            backgroundColor: colors.scrim,
            justifyContent: 'center',
            alignItems: 'center',
            padding: spacing.lg,
          }}
        >
          <Pressable
            onPress={() => {}}
            style={{
              width: '100%',
              maxWidth: 320,
              backgroundColor: colors.bgCard,
              borderRadius: radii.card,
              padding: spacing.sm,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
              boxShadow: shadows.card,
              gap: spacing.xs,
            }}
          >
            {TIMEFRAME_OPTIONS.map((option) => {
              const selected = option.key === timeframe;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected }}
                  testID={`timeframe-option-${option.key}`}
                  onPress={() => {
                    onChangeTimeframe(option.key);
                    setIsTimeframeModalOpen(false);
                  }}
                  style={{
                    minHeight: spacing.minTouch,
                    paddingHorizontal: spacing.md,
                    borderRadius: radii.select,
                    backgroundColor: selected ? colors.brandTint : 'transparent',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <AppText
                    variant="body"
                    weight={selected ? 'semibold' : 'medium'}
                    tone={selected ? 'brand' : 'primary'}
                  >
                    {option.label}
                  </AppText>
                  {selected ? (
                    <Icon name="check" size={18} color={colors.brand} />
                  ) : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
