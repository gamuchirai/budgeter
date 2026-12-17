/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

import { DatePickerSheet } from '../../../src/features/transactions/components/DatePickerSheet';

describe('DatePickerSheet', () => {
  const maxDate = { year: 2026, month: 12, day: 7 };

  it('disables future dates and next month button, and selects Yesterday (AC-3, AC-8)', async () => {
    const onSelectDate = jest.fn();
    const onDismiss = jest.fn();

    await render(
      <DatePickerSheet
        visible
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );

    expect(await screen.findByText('Select Date')).toBeOnTheScreen();
    expect(screen.getByText('December 2026')).toBeOnTheScreen();
    expect(screen.getByLabelText('Next month')).toBeDisabled();
    expect(screen.getByLabelText('2026-12-8')).toBeDisabled();

    await fireEvent.press(screen.getByText('Yesterday'));
    expect(onSelectDate).toHaveBeenCalledWith({ year: 2026, month: 12, day: 6 });
    expect(onDismiss).toHaveBeenCalled();
  });

  it('opens after mounting closed, closes via Close button, and reopens cleanly', async () => {
    const onSelectDate = jest.fn();
    const onDismiss = jest.fn();

    const { rerender } = await render(
      <DatePickerSheet
        visible={false}
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.queryByText('Select Date')).toBeNull();

    await rerender(
      <DatePickerSheet
        visible
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );
    expect(await screen.findByText('Select Date')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Close date picker'));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    await rerender(
      <DatePickerSheet
        visible={false}
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.queryByText('Select Date')).toBeNull();

    await rerender(
      <DatePickerSheet
        visible
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );
    expect(await screen.findByText('Select Date')).toBeOnTheScreen();
  });

  it('navigates to previous month and selects Today', async () => {
    const onSelectDate = jest.fn();
    const onDismiss = jest.fn();

    await render(
      <DatePickerSheet
        visible
        selectedDate={{ year: 2026, month: 12, day: 5 }}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );

    await fireEvent.press(screen.getByLabelText('Previous month'));
    expect(await screen.findByText('November 2026')).toBeOnTheScreen();
    expect(screen.getByLabelText('Next month')).toBeEnabled();

    await fireEvent.press(screen.getByText('Today'));
    expect(onSelectDate).toHaveBeenCalledWith(maxDate);
    expect(onDismiss).toHaveBeenCalled();
  });

  it('selects any past calendar day in the current or previous month', async () => {
    const onSelectDate = jest.fn();
    const onDismiss = jest.fn();

    await render(
      <DatePickerSheet
        visible
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );

    await fireEvent.press(screen.getByLabelText('2026-12-3'));
    expect(onSelectDate).toHaveBeenCalledWith({ year: 2026, month: 12, day: 3 });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByLabelText('Previous month'));
    expect(await screen.findByText('November 2026')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('2026-11-15'));
    expect(onSelectDate).toHaveBeenCalledWith({ year: 2026, month: 11, day: 15 });
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it('dismisses via backdrop and resets month navigation when reopened', async () => {
    const onSelectDate = jest.fn();
    const onDismiss = jest.fn();

    const { rerender } = await render(
      <DatePickerSheet
        visible
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );

    await fireEvent.press(screen.getByLabelText('Previous month'));
    expect(await screen.findByText('November 2026')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Dismiss date picker'));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    await rerender(
      <DatePickerSheet
        visible={false}
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );
    await rerender(
      <DatePickerSheet
        visible
        selectedDate={maxDate}
        maxDate={maxDate}
        onSelectDate={onSelectDate}
        onDismiss={onDismiss}
      />,
    );

    expect(await screen.findByText('December 2026')).toBeOnTheScreen();
  });

  it('exposes accessible button roles and selected/disabled states across date controls', async () => {
    await render(
      <DatePickerSheet
        visible
        selectedDate={{ year: 2026, month: 12, day: 5 }}
        maxDate={maxDate}
        onSelectDate={jest.fn()}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getByLabelText('2026-12-5')).toBeSelected();
    expect(screen.getByLabelText('2026-12-5')).toBeEnabled();
    expect(screen.getByLabelText('2026-12-8')).toBeDisabled();
    expect(screen.getByLabelText('Close date picker')).toBeOnTheScreen();
    expect(screen.getByLabelText('Previous month')).toBeEnabled();
  });
});
