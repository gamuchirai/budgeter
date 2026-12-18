import { useState } from 'react';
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

const COMPACT_NAME_LENGTH_THRESHOLD = 22;

export function getTimeOfDayGreeting(hour: number): string {
  if (hour >= 5 && hour <= 11) return 'Good Morning';
  if (hour >= 12 && hour <= 17) return 'Good Afternoon';
  return 'Good Evening';
}

/**
 * Formats a member's display name for the Home greeting. When `compact` is true,
 * 3+ part names shorten middle name(s) to initials (`First M. Last`), and 2-part
 * names shorten the first name to an initial (`F. Last`).
 */
export function formatGreetingDisplayName(rawName: string, compact: boolean): string {
  const parts = rawName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'there';
  if (!compact) return parts.join(' ');
  if (parts.length >= 3) {
    const first = parts[0];
    const middleInitials = parts
      .slice(1, -1)
      .map((part) => `${part.charAt(0).toUpperCase()}.`)
      .join(' ');
    const last = parts[parts.length - 1];
    return `${first} ${middleInitials} ${last}`;
  }
  if (parts.length === 2) {
    return `${parts[0].charAt(0).toUpperCase()}. ${parts[1]}`;
  }
  return parts[0];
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

  const rawName = activeMember?.displayName.trim() || 'there';
  const [wrappedCompact, setWrappedCompact] = useState(false);
  const isCompact = wrappedCompact || rawName.length > COMPACT_NAME_LENGTH_THRESHOLD;

  const greeting = getTimeOfDayGreeting(new Date().getHours());
  const formattedName = formatGreetingDisplayName(rawName, isCompact);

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
      <View style={{ gap: 2 }}>
        <AppText
          variant="meta"
          weight="medium"
          tone="secondary"
          numberOfLines={1}
          testID="home-greeting-text"
        >
          {greeting}
        </AppText>
        <AppText
          variant="title"
          numberOfLines={isCompact ? 1 : undefined}
          adjustsFontSizeToFit={isCompact}
          minimumFontScale={0.85}
          onTextLayout={(event) => {
            if (!isCompact && event.nativeEvent.lines.length > 1) {
              setWrappedCompact(true);
            }
          }}
          testID="home-greeting-name"
        >
          {formattedName}
        </AppText>
      </View>
    </View>
  );
}
