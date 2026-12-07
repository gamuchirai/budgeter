import { Tabs } from 'expo-router';

import { HearthTabBar } from '@/components/navigation/HearthTabBar';
import { QuickAddStubModal } from '@/components/navigation/QuickAddStubModal';
import { useAppStore } from '@/store/app-store';

export default function TabsLayout() {
  const openQuickAdd = useAppStore((s) => s.openQuickAdd);

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => (
          <HearthTabBar {...props} onPressQuickAdd={() => openQuickAdd('default')} />
        )}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="budgets" options={{ title: 'Budgets' }} />
        <Tabs.Screen name="loans" options={{ title: 'Loans' }} />
        <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
      </Tabs>
      <QuickAddStubModal />
    </>
  );
}
