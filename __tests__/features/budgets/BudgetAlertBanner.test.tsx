/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

import { BudgetAlertBanner } from '@/features/budgets/components/BudgetAlertBanner';

describe('BudgetAlertBanner', () => {
  it('renders warning tier copy and dismisses on press (AC-3)', async () => {
    const onDismiss = jest.fn();

    await render(
      <BudgetAlertBanner
        banner={{ tier: 'warning', affectedCount: 2 }}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText('Envelope warning: 2 near limit (80%+)')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Dismiss envelope alert' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders over tier copy with alert role and dismisses on press (AC-3)', async () => {
    const onDismiss = jest.fn();

    await render(
      <BudgetAlertBanner
        banner={{ tier: 'over', affectedCount: 1 }}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText('Envelope alert: 1 need cover')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Dismiss envelope alert' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
