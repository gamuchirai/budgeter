/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useAppStore } from '../../src/store/app-store';

let renderedTabBar: ((props: Record<string, unknown>) => ReactNode) | null = null;

jest.mock('expo-router', () => {
  const Tabs = ({
    tabBar,
  }: {
    readonly tabBar: (props: Record<string, unknown>) => ReactNode;
  }) => {
    renderedTabBar = tabBar;
    return null;
  };
  Tabs.Screen = () => null;
  return { Tabs };
});

jest.mock('../../src/features/transactions/components/QuickAddSheet', () => ({
  QuickAddSheet: () => null,
}));

jest.mock('../../src/features/transactions/components/TransactionDetailSheet', () => ({
  TransactionDetailSheet: () => null,
}));

import TabsLayout from '../../src/app/(tabs)/_layout';

describe('TabsLayout', () => {
  beforeEach(() => {
    renderedTabBar = null;
    useAppStore.getState().resetSessionUi();
  });

  it('opens Quick Add when the rendered tab bar FAB is pressed', async () => {
    await render(<TabsLayout />);
    expect(renderedTabBar).not.toBeNull();

    const routes = [
      { key: 'index-key', name: 'index' },
      { key: 'budgets-key', name: 'budgets' },
      { key: 'loans-key', name: 'loans' },
      { key: 'activity-key', name: 'activity' },
    ];

    await render(
      <>
        {renderedTabBar?.({
          state: { index: 0, routes },
          descriptors: Object.fromEntries(
            routes.map((route) => [route.key, { options: { title: route.name } }]),
          ),
          emitter: { emit: jest.fn(() => ({ defaultPrevented: false })) },
          navigateToTab: jest.fn(),
        })}
      </>,
    );

    await fireEvent.press(screen.getByTestId('fab-quick-add'));

    expect(useAppStore.getState().isQuickAddOpen).toBe(true);
    expect(useAppStore.getState().quickAddMode).toBe('expense');
  });
});
