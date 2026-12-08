/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PeriodPickerSheet } from '../../../src/components/ui/PeriodPickerSheet';
import { type SelectablePeriod } from '../../../src/lib/period';
import { spacing } from '../../../src/theme/tokens';

const periods: readonly SelectablePeriod[] = [
  {
    offset: 0,
    monthKey: '2026-12',
    startMs: new Date(2026, 11, 1, 0, 0, 0, 0).getTime(),
    endMs: new Date(2027, 0, 1, 0, 0, 0, 0).getTime(),
    startDate: { year: 2026, month: 12, day: 1 },
    endDateInclusive: { year: 2026, month: 12, day: 31 },
    label: 'December 2026',
    rangeLabel: 'Dec 1 to Dec 31',
  },
  {
    offset: -1,
    monthKey: '2026-11',
    startMs: new Date(2026, 10, 1, 0, 0, 0, 0).getTime(),
    endMs: new Date(2026, 11, 1, 0, 0, 0, 0).getTime(),
    startDate: { year: 2026, month: 11, day: 1 },
    endDateInclusive: { year: 2026, month: 11, day: 30 },
    label: 'November 2026',
    rangeLabel: 'Nov 1 to Nov 30',
  },
];

describe('PeriodPickerSheet', () => {
  afterEach(() => {
    jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 44, bottom: 34, left: 0, right: 0 });
  });

  // covers: AC-5, AC-6
  it('renders periods with plain style objects, >= 44pt close button, and selects a period', async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();

    await render(
      <PeriodPickerSheet
        visible
        periods={periods}
        selectedOffset={0}
        budgetResetDay={15}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    const decBtn = screen.getByRole('button', { name: 'December 2026, Dec 1 to Dec 31' });
    const novBtn = screen.getByRole('button', { name: 'November 2026, Nov 1 to Nov 30' });
    expect(decBtn.props.accessibilityState).toEqual({ selected: true });
    expect(novBtn.props.accessibilityState).toEqual({ selected: false });
    expect(typeof decBtn.props.style).not.toBe('function');
    expect(typeof novBtn.props.style).not.toBe('function');

    const closeBtn = screen.getByRole('button', { name: 'Close period picker' });
    const closeStyle = StyleSheet.flatten(closeBtn.props.style) as Record<string, unknown>;
    expect(Number(closeStyle.minWidth)).toBeGreaterThanOrEqual(spacing.minTouch);
    expect(Number(closeStyle.minHeight)).toBeGreaterThanOrEqual(spacing.minTouch);

    await fireEvent.press(novBtn);
    expect(onSelect).toHaveBeenCalledWith(-1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // covers: AC-5
  it('applies live topInset and bottomPadding floor when bottom inset is zero', async () => {
    jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 52, bottom: 0, left: 0, right: 0 });

    await render(
      <PeriodPickerSheet
        visible
        periods={periods}
        selectedOffset={0}
        budgetResetDay={1}
        onSelect={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByText('Dec 1 to Dec 31')).toBeNull();

    const dismissBackdrop = screen.getByRole('button', { name: 'Dismiss period picker' });
    const rootOverlayStyle = StyleSheet.flatten(dismissBackdrop.parent?.props.style) as Record<string, unknown>;
    expect(rootOverlayStyle.paddingTop).toBe(52);

    const closeBtn = screen.getByRole('button', { name: 'Close period picker' });
    const sheetSurfaceStyle = StyleSheet.flatten(
      closeBtn.parent?.parent?.props.style,
    ) as Record<string, unknown>;
    expect(sheetSurfaceStyle.paddingBottom).toBe(spacing.lg);
  });

  it('closes from the backdrop and close button without selecting a period', async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();

    await render(
      <PeriodPickerSheet
        visible
        periods={periods}
        selectedOffset={0}
        budgetResetDay={1}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    await fireEvent.press(
      screen.getByRole('button', { name: 'Dismiss period picker' }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Close period picker' }),
    );

    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
