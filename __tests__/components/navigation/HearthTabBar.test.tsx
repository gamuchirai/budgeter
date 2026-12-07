/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  HearthTabBar,
  type BottomTabBarProps,
} from '../../../src/components/navigation/HearthTabBar';

function createTabBarProps(activeIndex: number = 0): BottomTabBarProps {
  const routes = [
    { key: 'index-key', name: 'index', params: undefined },
    { key: 'budgets-key', name: 'budgets', params: undefined },
    { key: 'loans-key', name: 'loans', params: undefined },
    { key: 'activity-key', name: 'activity', params: undefined },
  ];

  const descriptors = Object.fromEntries(
    routes.map((r) => [r.key, { options: { title: r.name } }]),
  );

  const emitter = {
    emit: jest.fn(() => ({ defaultPrevented: false })),
  };
  const navigateToTab = jest.fn();

  return {
    state: {
      index: activeIndex,
      routes,
    },
    descriptors,
    emitter,
    navigateToTab,
  } as unknown as BottomTabBarProps;
}

describe('HearthTabBar', () => {
  it('renders 4 tabs and the floating + FAB, navigating and opening Quick Add', async () => {
    const props = createTabBarProps(0);
    const onPressQuickAdd = jest.fn();

    await render(<HearthTabBar {...props} onPressQuickAdd={onPressQuickAdd} />);

    expect(screen.getByText('Home')).toBeOnTheScreen();
    expect(screen.getByText('Budgets')).toBeOnTheScreen();
    expect(screen.getByText('Loans')).toBeOnTheScreen();
    expect(screen.getByText('Activity')).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('tab-budgets'));
    expect(props.navigateToTab).toHaveBeenCalledWith('budgets-key');

    fireEvent.press(screen.getByTestId('fab-quick-add'));
    expect(onPressQuickAdd).toHaveBeenCalledTimes(1);
  });
});
