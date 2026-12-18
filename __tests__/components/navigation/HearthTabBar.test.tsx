/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  getTabBarClearance,
  HearthTabBar,
  type BottomTabBarProps,
} from '../../../src/components/navigation/HearthTabBar';
import { colors, motion, spacing } from '../../../src/theme/tokens';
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

    const tabBarStyle = flattenStyle(screen.getByTestId('hearth-tab-bar').props.style);
    expect(tabBarStyle.position).toBeUndefined();
    expect(screen.getByTestId('hearth-tab-bar').props.pointerEvents).toBe('auto');
    expect(tabBarStyle.height).toBe(
      getTabBarClearance(34) - spacing.md,
    );
    const fabContainer = screen.getByTestId('fab-quick-add-container');
    expect(flattenStyle(fabContainer.props.style)).toMatchObject({
      width: 60,
      height: 60,
    });
    expect(fabContainer.props.pointerEvents).toBeUndefined();

    expect(screen.getByText('Home')).toBeOnTheScreen();
    expect(screen.getByText('Envelopes')).toBeOnTheScreen();
    expect(screen.getByText('Loans')).toBeOnTheScreen();
    expect(screen.getByText('Activity')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('tab-budgets'));
    expect(props.navigateToTab).toHaveBeenCalledWith('budgets-key');

    await fireEvent.press(screen.getByTestId('fab-quick-add'));
    expect(onPressQuickAdd).toHaveBeenCalledTimes(1);

    expect(getTabBarClearance(0)).toBe(
      spacing.navBase + spacing.navMinBottom + spacing.navFabProtrusion + spacing.md,
    );
    expect(getTabBarClearance(34)).toBe(
      spacing.navBase + 34 + spacing.navFabProtrusion + spacing.md,
    );

    const fab = screen.getByTestId('fab-quick-add');
    expect(fab.props.hitSlop).toBe(spacing.md);
    expect(typeof fab.props.style).not.toBe('function');
    const fabStyle = flattenStyle(fab.props.style);
    expect(fabStyle).toMatchObject({
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: colors.brand,
      borderWidth: 4,
      borderColor: colors.bgCanvas,
      elevation: 10,
    });

    const fabContainerStyle = flattenStyle(fab.parent?.props.style);
    expect(fabContainerStyle.zIndex).toBeGreaterThan(1);
    expect(fabContainerStyle.elevation).toBeGreaterThan(8);

    for (const tabId of ['tab-index', 'tab-budgets', 'tab-loans', 'tab-activity']) {
      const tab = screen.getByTestId(tabId);
      expect(typeof tab.props.style).not.toBe('function');
      expect(flattenStyle(tab.props.style).flex).toBe(1);
    }
  });

  // covers: AC-2, AC-6
  it('applies press scale on QuickAddFab and opacity feedback on TabBarButton with >= 44pt touch targets', async () => {
    const props = createTabBarProps(0);
    const onPressQuickAdd = jest.fn();

    await render(<HearthTabBar {...props} onPressQuickAdd={onPressQuickAdd} />);

    const fab = screen.getByTestId('fab-quick-add');
    expect(flattenStyle(fab.props.style).transform).toEqual([{ scale: 1 }]);
    await fireEvent(fab, 'pressIn');
    expect(flattenStyle(fab.props.style).transform).toEqual([{ scale: motion.fabPressScale }]);
    await fireEvent(fab, 'pressOut');
    expect(flattenStyle(fab.props.style).transform).toEqual([{ scale: 1 }]);

    const budgetsTab = screen.getByTestId('tab-budgets');
    const tabStyleBefore = flattenStyle(budgetsTab.props.style);
    expect(Number(tabStyleBefore.minWidth)).toBeGreaterThanOrEqual(spacing.minTouch);
    expect(Number(tabStyleBefore.minHeight)).toBeGreaterThanOrEqual(spacing.minTouch);
    expect(tabStyleBefore.opacity).toBe(1);

    await fireEvent(budgetsTab, 'pressIn');
    expect(flattenStyle(budgetsTab.props.style).opacity).toBe(0.7);
    await fireEvent(budgetsTab, 'pressOut');
    expect(flattenStyle(budgetsTab.props.style).opacity).toBe(1);

    await fireEvent(budgetsTab, 'longPress');
    expect(props.emitter?.emit).toHaveBeenCalledWith({
      type: 'tabLongPress',
      target: 'budgets-key',
    });
  });

  it('does not navigate for the active tab or when a tab press is prevented', async () => {
    const props = createTabBarProps(0);
    const emit = jest.fn()
      .mockReturnValueOnce({ defaultPrevented: false })
      .mockReturnValueOnce({ defaultPrevented: true });
    props.emitter!.emit = emit;

    await render(<HearthTabBar {...props} onPressQuickAdd={jest.fn()} />);

    await fireEvent.press(screen.getByTestId('tab-index'));
    await fireEvent.press(screen.getByTestId('tab-budgets'));

    expect(emit).toHaveBeenCalledTimes(2);
    expect(props.navigateToTab).not.toHaveBeenCalled();
  });
});
