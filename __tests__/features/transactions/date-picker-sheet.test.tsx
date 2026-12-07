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
});
