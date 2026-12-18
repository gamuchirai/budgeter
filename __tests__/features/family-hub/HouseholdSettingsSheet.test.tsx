import { fireEvent, render, screen } from '@testing-library/react-native';

import { HouseholdSettingsSheet } from '../../../src/features/family-hub/components/HouseholdSettingsSheet';

describe('HouseholdSettingsSheet', () => {
  it('locks currency after financial history and still allows reset day changes', async () => {
    const onSave = jest.fn();
    await render(
      <HouseholdSettingsSheet
        visible
        baseCurrency="USD"
        budgetResetDay={1}
        canEditCurrency={false}
        isCheckingCurrency={false}
        hasFinancialHistory
        error={null}
        isSubmitting={false}
        onSave={onSave}
        onDismiss={jest.fn()}
      />,
    );

    expect(screen.getByText('Currency is locked because this household has financial history.'))
      .toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'EUR' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Increase envelope reset day' }));
    expect(screen.getByText('Changing the reset day recalculates current and historical budget period summaries.'))
      .toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Save Settings' }));
    expect(onSave).toHaveBeenCalledWith({ baseCurrency: 'USD', budgetResetDay: 2 });
  });

  it('lets a fresh empty household select another currency', async () => {
    const onSave = jest.fn();
    await render(
      <HouseholdSettingsSheet
        visible
        baseCurrency="USD"
        budgetResetDay={1}
        canEditCurrency
        isCheckingCurrency={false}
        hasFinancialHistory={false}
        error={null}
        isSubmitting={false}
        onSave={onSave}
        onDismiss={jest.fn()}
      />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'EUR' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save Settings' }));

    expect(onSave).toHaveBeenCalledWith({ baseCurrency: 'EUR', budgetResetDay: 1 });
  });
});
