import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import {
  AppText,
  Button,
  Chip,
  ChipGroup,
  Icon,
  IconButton,
  useOverlayInsets,
} from '@/components/ui';
import { CURATED_CURRENCIES } from '@/lib/currencies';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface HouseholdSettingsSheetProps {
  readonly visible: boolean;
  readonly baseCurrency: string;
  readonly budgetResetDay: number;
  readonly canEditCurrency: boolean;
  readonly isCheckingCurrency: boolean;
  readonly hasFinancialHistory: boolean;
  readonly error: string | null;
  readonly isSubmitting: boolean;
  readonly onSave: (draft: {
    readonly baseCurrency: string;
    readonly budgetResetDay: number;
  }) => void;
  readonly onDismiss: () => void;
}

export function HouseholdSettingsSheet({
  visible,
  baseCurrency,
  budgetResetDay,
  canEditCurrency,
  isCheckingCurrency,
  hasFinancialHistory,
  error,
  isSubmitting,
  onSave,
  onDismiss,
}: HouseholdSettingsSheetProps) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  const { topInset, bottomPadding } = useOverlayInsets();
  const [draftCurrency, setDraftCurrency] = useState(baseCurrency);
  const [draftResetDay, setDraftResetDay] = useState(budgetResetDay);

  useEffect(() => {
    if (visible) {
      isPresentedRef.current = true;
      sheetRef.current?.present();
    } else if (isPresentedRef.current) {
      isPresentedRef.current = false;
      sheetRef.current?.dismiss();
    }
  }, [visible]);

  const handleDismiss = useCallback(() => {
    isPresentedRef.current = false;
    setDraftCurrency(baseCurrency);
    setDraftResetDay(budgetResetDay);
    onDismiss();
  }, [baseCurrency, budgetResetDay, onDismiss]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
      />
    ),
    [],
  );

  const resetDayChanged = draftResetDay !== budgetResetDay;
  const currencyChanged = draftCurrency !== baseCurrency;
  const hasChanges = resetDayChanged || currencyChanged;

  return (
    <BottomSheetModal
      ref={sheetRef}
      topInset={topInset}
      enableDynamicSizing
      enablePanDownToClose={!isSubmitting}
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      handleIndicatorStyle={{ backgroundColor: colors.grabber, width: 40, height: 4 }}
      backgroundStyle={{
        backgroundColor: colors.bgCard,
        borderTopLeftRadius: radii.sheet,
        borderTopRightRadius: radii.sheet,
        boxShadow: shadows.sheet,
      }}
    >
      <BottomSheetScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingBottom: bottomPadding,
          gap: spacing.lg,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="title">Household Settings</AppText>
            <AppText variant="meta" tone="secondary">
              Changes save offline and sync when available.
            </AppText>
          </View>
          <IconButton
            icon="close"
            accessibilityLabel="Close household settings"
            onPress={() => sheetRef.current?.dismiss()}
            disabled={isSubmitting}
          />
        </View>

        {error ? (
          <View
            accessibilityRole="alert"
            style={{
              padding: spacing.md,
              borderRadius: radii.input,
              backgroundColor: colors.badgeDangerBg,
              borderWidth: 1,
              borderColor: colors.badgeDangerBorder,
            }}
          >
            <AppText variant="caption" tone="expense">
              {error}
            </AppText>
          </View>
        ) : null}

        <View style={{ gap: spacing.sm }}>
          <AppText variant="sectionHeading">Base currency</AppText>
          <AppText variant="meta" tone="secondary">
            {isCheckingCurrency
              ? 'Checking the latest household data.'
              : canEditCurrency
                ? 'Choose the currency for new household amounts.'
                : hasFinancialHistory
                  ? 'Currency is locked because this household has financial history.'
                  : 'Currency needs a successful sync check before it can change.'}
          </AppText>
          <ChipGroup style={{ flexWrap: 'wrap' }}>
            {CURATED_CURRENCIES.map((currency) => (
              <Chip
                key={currency}
                label={currency}
                selected={draftCurrency === currency}
                disabled={!canEditCurrency || isCheckingCurrency || isSubmitting}
                onPress={() => setDraftCurrency(currency)}
              />
            ))}
          </ChipGroup>
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="sectionHeading">Envelope reset day</AppText>
          <AppText variant="meta" tone="secondary">
            Choose any day from 1 through 31. Shorter months use their final day.
          </AppText>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.sm,
            }}
          >
            <Button
              label="−"
              variant="secondary"
              accessibilityLabel="Decrease envelope reset day"
              disabled={draftResetDay <= 1 || isSubmitting}
              onPress={() => setDraftResetDay((day) => Math.max(1, day - 1))}
            />
            <View
              accessibilityLabel={`Envelope reset day ${draftResetDay}`}
              style={{
                flex: 1,
                minHeight: spacing.minTouch,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radii.input,
                backgroundColor: colors.surfaceSubtle,
              }}
            >
              <AppText variant="stat" tabular>
                {draftResetDay}
              </AppText>
            </View>
            <Button
              label="+"
              variant="secondary"
              accessibilityLabel="Increase envelope reset day"
              disabled={draftResetDay >= 31 || isSubmitting}
              onPress={() => setDraftResetDay((day) => Math.min(31, day + 1))}
            />
          </View>
        </View>

        {resetDayChanged ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: spacing.sm,
              padding: spacing.md,
              borderRadius: radii.input,
              backgroundColor: colors.badgeWarnBg,
            }}
          >
            <Icon name="alertCircle" size={20} color={colors.badgeWarnText} />
            <AppText
              variant="meta"
              style={{ color: colors.badgeWarnText, flex: 1 }}
            >
              Changing the reset day recalculates current and historical budget period
              summaries.
            </AppText>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button
            label="Cancel"
            variant="secondary"
            onPress={handleDismiss}
            disabled={isSubmitting}
            style={{ flex: 1 }}
          />
          <Button
            label="Save Settings"
            onPress={() =>
              onSave({
                baseCurrency: draftCurrency,
                budgetResetDay: draftResetDay,
              })
            }
            loading={isSubmitting}
            disabled={!hasChanges || isSubmitting}
            style={{ flex: 1 }}
          />
        </View>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}
