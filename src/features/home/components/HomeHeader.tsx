import { View } from 'react-native';

import { AppText, ScreenHeader } from '@/components/ui';
import { type MemberRow } from '@/db/schema';
import { useAuthStore } from '@/features/auth/store';
import { spacing } from '@/theme/tokens';

export interface HomeHeaderProps {
  readonly members: readonly MemberRow[];
  readonly hasAlerts: boolean;
  readonly onPressFamilyHub: () => void;
  readonly onPressAlerts: () => void;
}

export function getTimeOfDayGreeting(hour: number): string {
  if (hour >= 5 && hour <= 11) return 'Good Morning';
  if (hour >= 12 && hour <= 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function HomeHeader({
  members,
  hasAlerts,
  onPressFamilyHub,
  onPressAlerts,
}: HomeHeaderProps) {
  const uid = useAuthStore((s) => s.uid);
  const memberId = useAuthStore((s) => s.memberId);

  const activeMember =
    members.find((m) => (uid ? m.userId === uid : false)) ??
    members.find((m) => (memberId ? m.id === memberId : false)) ??
    null;

  const displayName = activeMember?.displayName.trim() || 'there';
  const greeting = `${getTimeOfDayGreeting(new Date().getHours())}, ${displayName}`;

  return (
    <View style={{ gap: spacing.md }}>
      <ScreenHeader
        left={{
          icon: 'menu',
          onPress: onPressFamilyHub,
          accessibilityLabel: 'Open Family Hub',
          testID: 'home-menu-button',
        }}
        right={{
          icon: 'bell',
          onPress: onPressAlerts,
          accessibilityLabel: 'Open alerts',
          showDot: hasAlerts,
          testID: 'home-alerts-button',
        }}
      />
      <AppText
        variant="title"
        numberOfLines={1}
        testID="home-greeting-text"
      >
        {greeting}
      </AppText>
    </View>
  );
}
