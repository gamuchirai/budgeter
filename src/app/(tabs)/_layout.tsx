import { Tabs } from 'expo-router';
import { useCallback } from 'react';

import { HearthTabBar, type BottomTabBarProps } from '@/components/navigation/HearthTabBar';
import { GlobalSalarySplitSheet } from '@/features/envelopes/components/GlobalSalarySplitSheet';
import { QuickAddSheet } from '@/features/transactions/components/QuickAddSheet';
import { TransactionDetailSheet } from '@/features/transactions/components/TransactionDetailSheet';
import { createLogger } from '@/lib/logger';
import { useAppStore } from '@/store/app-store';

const log = createLogger('navigation');

export default function TabsLayout() {
  const openQuickAdd = useAppStore((s) => s.openQuickAdd);

  const handlePressQuickAdd = useCallback(() => {
    log.action('Quick Add FAB pressed');
    openQuickAdd('default');
  }, [openQuickAdd]);

  const renderTabBar = useCallback(
    (props: BottomTabBarProps) => (
      <HearthTabBar {...props} onPressQuickAdd={handlePressQuickAdd} />
    ),
    [handlePressQuickAdd],
  );

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false, lazy: false }}
        tabBar={renderTabBar}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="budgets" options={{ title: 'Envelopes' }} />
        <Tabs.Screen name="loans" options={{ title: 'Loans' }} />
        <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
      </Tabs>
      <QuickAddSheet />
      <GlobalSalarySplitSheet />
      <TransactionDetailSheet />
    </>
  );
}
