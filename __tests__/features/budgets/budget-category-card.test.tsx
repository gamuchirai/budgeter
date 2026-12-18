/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { BudgetCategoryCard } from '../../../src/features/budgets/components/BudgetCategoryCard';
import { type BudgetCategoryItem } from '../../../src/features/budgets/queries';

function makeBudgetItem(overrides: Partial<BudgetCategoryItem> = {}): BudgetCategoryItem {
  return {
    budget: {
      id: 'b-1',
      householdId: 'hh-1',
      categoryId: 'cat-1',
      monthKey: '2026-12',
      limitCents: 50_000,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    },
    category: {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense',
      icon: '🛒',
      colorToken: '#34A853',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    },
    spentCents: 25_000,
    limitCents: 50_000,
    remainingCents: 25_000,
    percentUsed: 50,
    ratio: 0.5,
    status: 'healthy',
    ...overrides,
  };
}

describe('BudgetCategoryCard', () => {
  // covers: AC-6
  it('uses plain style object with pressIn/pressOut opacity feedback and fires onPress', async () => {
    const onPress = jest.fn();

    await render(
      <BudgetCategoryCard
        item={makeBudgetItem()}
        currencyCode="USD"
        onPress={onPress}
      />,
    );

    const cardBtn = screen.getByRole('button', {
      name: 'Groceries budget, 50% used, $250.00 of $500.00',
    });
    expect(typeof cardBtn.props.style).not.toBe('function');
    expect((StyleSheet.flatten(cardBtn.props.style) as Record<string, unknown>).opacity).toBe(1);

    await fireEvent(cardBtn, 'pressIn');
    expect((StyleSheet.flatten(cardBtn.props.style) as Record<string, unknown>).opacity).toBe(0.88);
    await fireEvent(cardBtn, 'pressOut');
    expect((StyleSheet.flatten(cardBtn.props.style) as Record<string, unknown>).opacity).toBe(1);

    await fireEvent.press(cardBtn);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders warning, at_limit, and over budget status readouts', async () => {
    await render(
      <>
        <BudgetCategoryCard
          item={makeBudgetItem({ spentCents: 42_500, remainingCents: 7_500, percentUsed: 85, ratio: 0.85, status: 'warning' })}
          currencyCode="USD"
          onPress={jest.fn()}
        />
        <BudgetCategoryCard
          item={makeBudgetItem({ spentCents: 50_000, remainingCents: 0, percentUsed: 100, ratio: 1, status: 'at_limit' })}
          currencyCode="USD"
          onPress={jest.fn()}
        />
        <BudgetCategoryCard
          item={makeBudgetItem({ spentCents: 60_000, remainingCents: -10_000, percentUsed: 120, ratio: 1, status: 'over' })}
          currencyCode="USD"
          onPress={jest.fn()}
        />
      </>,
    );

    expect(screen.getByText('Near limit')).toBeOnTheScreen();
    expect(screen.getByText('$75.00 left')).toBeOnTheScreen();
    expect(screen.getByText('At limit')).toBeOnTheScreen();
    expect(screen.getByText('$0.00 left')).toBeOnTheScreen();
    expect(screen.getByText('Over budget')).toBeOnTheScreen();
    expect(screen.getByText('$100.00 over')).toBeOnTheScreen();
  });
});
