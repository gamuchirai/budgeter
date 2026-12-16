import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Chip, IconButton, useOverlayInsets } from '@/components/ui';
import {
  formatPeriodMonthLabel,
  previousCalendarDate,
  shiftYearMonth,
  type LocalCalendarDate,
} from '@/lib/period';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { buildCalendarMonthGrid, isSameLocalDate } from '../date-labels';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export interface DatePickerSheetProps {
  readonly visible: boolean;
  readonly selectedDate: LocalCalendarDate;
  readonly maxDate: LocalCalendarDate;
  readonly onSelectDate: (date: LocalCalendarDate) => void;
  readonly onDismiss: () => void;
}

function compareDates(a: LocalCalendarDate, b: LocalCalendarDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

/** In-app JS calendar bottom sheet (`stackBehavior="switch"`, Sunday start, 6pt horizontal padding). */
export function DatePickerSheet({
  visible,
  selectedDate,
  maxDate,
  onSelectDate,
  onDismiss,
}: DatePickerSheetProps) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  const { topInset, bottomPadding } = useOverlayInsets();
  const [overrideMonth, setOverrideMonth] = useState<{
    readonly year: number;
    readonly month: number;
  } | null>(null);

  const viewMonth = overrideMonth ?? {
    year: selectedDate.year,
    month: selectedDate.month,
  };

  useEffect(() => {
    if (visible) {
      isPresentedRef.current = true;
      sheetRef.current?.present();
    } else if (isPresentedRef.current) {
      isPresentedRef.current = false;
      sheetRef.current?.dismiss();
    }
  }, [visible]);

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

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month],
  );

  const yesterday = useMemo(() => previousCalendarDate(maxDate), [maxDate]);
  const isAtMaxMonth =
    viewMonth.year > maxDate.year ||
    (viewMonth.year === maxDate.year && viewMonth.month >= maxDate.month);

  const handlePick = useCallback(
    (date: LocalCalendarDate) => {
      onSelectDate(date);
      onDismiss();
    },
    [onSelectDate, onDismiss],
  );

  const handleDismiss = useCallback(() => {
    isPresentedRef.current = false;
    setOverrideMonth(null);
    onDismiss();
  }, [onDismiss]);

  return (
    <BottomSheetModal
      ref={sheetRef}
      stackBehavior="switch"
      topInset={topInset}
      enableDynamicSizing
      enablePanDownToClose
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
      <BottomSheetView
        style={{
          paddingHorizontal: 6,
          paddingBottom: bottomPadding,
          gap: spacing.md,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: spacing.sm,
          }}
        >
          <AppText variant="sectionHeading" weight="extrabold">
            Select Date
          </AppText>
          <IconButton
            icon="close"
            accessibilityLabel="Close date picker"
            onPress={() => sheetRef.current?.dismiss()}
          />
        </View>

        <View
          style={{
            flexDirection: 'row',
            gap: spacing.sm,
            paddingHorizontal: spacing.sm,
          }}
        >
          <Chip
            label="Today"
            selected={isSameLocalDate(selectedDate, maxDate)}
            onPress={() => handlePick(maxDate)}
          />
          <Chip
            label="Yesterday"
            selected={isSameLocalDate(selectedDate, yesterday)}
            onPress={() => handlePick(yesterday)}
          />
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: spacing.xs,
          }}
        >
          <IconButton
            icon="chevronLeft"
            accessibilityLabel="Previous month"
            onPress={() => setOverrideMonth(shiftYearMonth(viewMonth.year, viewMonth.month, -1))}
          />
          <AppText variant="body" weight="bold">
            {formatPeriodMonthLabel(viewMonth.year, viewMonth.month)}
          </AppText>
          <IconButton
            icon="chevronRight"
            accessibilityLabel="Next month"
            disabled={isAtMaxMonth}
            onPress={() => {
              if (!isAtMaxMonth) {
                setOverrideMonth(shiftYearMonth(viewMonth.year, viewMonth.month, 1));
              }
            }}
          />
        </View>

        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((dayLabel, idx) => (
            <View
              key={`${dayLabel}-${idx}`}
              style={{
                flex: 1,
                minHeight: 32,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText variant="caption" tone="secondary">
                {dayLabel}
              </AppText>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cells.map((cell, index) => {
            if (!cell) {
              return (
                <View
                  key={`empty-${index}`}
                  style={{ width: '14.2857%', minHeight: spacing.minTouch }}
                />
              );
            }

            const isFuture = compareDates(cell, maxDate) > 0;
            const isSelected = isSameLocalDate(cell, selectedDate);
            const isToday = isSameLocalDate(cell, maxDate);

            return (
              <Pressable
                key={`${cell.year}-${cell.month}-${cell.day}`}
                accessibilityRole="button"
                accessibilityLabel={`${cell.year}-${cell.month}-${cell.day}`}
                accessibilityState={{ selected: isSelected, disabled: isFuture }}
                disabled={isFuture}
                onPress={() => handlePick(cell)}
                style={{
                  width: '14.2857%',
                  minHeight: spacing.minTouch,
                  minWidth: spacing.minTouch,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radii.full,
                  backgroundColor: isSelected
                    ? colors.brand
                    : isToday
                      ? colors.brandTint
                      : 'transparent',
                  opacity: isFuture ? 0.35 : 1,
                }}
              >
                <AppText
                  variant="body"
                  weight={isSelected || isToday ? 'bold' : 'medium'}
                  tone={isSelected ? 'inverse' : isToday ? 'brand' : 'primary'}
                  tabular
                >
                  {String(cell.day)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </BottomSheetView>
    </BottomSheetModal>
  );
}
