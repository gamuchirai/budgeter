/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  getTabBarClearance,
  HearthTabBar,
  type BottomTabBarProps,
} from '../../../src/components/navigation/HearthTabBar';
import { colors, spacing } from '../../../src/theme/tokens';
import { StyleSheet } from 'react-native';

function flattenStyle(style: unknown) {
  return StyleSheet.flatten(style as never) as Record<string, unknown>;
}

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

    expect(getTabBarClearance(0)).toBe(
      spacing.navBase + spacing.navMinBottom + spacing.navFabProtrusion + spacing.md,
    );
    expect(getTabBarClearance(34)).toBe(
      spacing.navBase + 34 + spacing.navFabProtrusion + spacing.md,
    );

    const fab = screen.getByTestId('fab-quick-add');
    const fabStyle = flattenStyle(fab.props.style);
    expect(fabStyle).toMatchObject({
      width: 60,
      height: 60,
      borderWidth: 4,
      borderColor: colors.bgCanvas,
      elevation: 10,
    });

    expect(flattenStyle(fab.parent?.props.style).zIndex).toBeGreaterThan(1);
  });
});
