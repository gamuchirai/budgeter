import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Icon, Screen, TextInputField } from '@/components/ui';
import { INVITE_CODE_REGEX, useAuthStore } from '@/features/auth/store';
import { createLogger } from '@/lib/logger';
import { colors, spacing } from '@/theme/tokens';

const log = createLogger('auth');

export default function JoinByCodeDeepLinkScreen() {
  const router = useRouter();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const status = useAuthStore((s) => s.status);
  const setPendingInvite = useAuthStore((s) => s.setPendingInvite);
  const wipeAndSignOut = useAuthStore((s) => s.wipeAndSignOut);
  const isBusy = useAuthStore((s) => s.isBusy);

  const normalizedIncoming = (typeof code === 'string' ? code : '').trim().toUpperCase();
  const isValidIncoming = INVITE_CODE_REGEX.test(normalizedIncoming);

  const [manualCode, setManualCode] = useState(normalizedIncoming);
  const [manualError, setManualError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'initializing' || !isValidIncoming) {
      return;
    }

    if (status === 'signed_out') {
      log.action('Invite deep link arrived while signed out', { inviteCode: normalizedIncoming });
      setPendingInvite(normalizedIncoming);
      router.replace('/(auth)/sign-in' as Href);
      return;
    }

    if (status === 'needs_onboarding') {
      log.action('Invite deep link arrived during onboarding', { inviteCode: normalizedIncoming });
      setPendingInvite(normalizedIncoming);
      router.replace('/(onboarding)' as Href);
    }
  }, [status, isValidIncoming, normalizedIncoming, setPendingInvite, router]);

  function handleManualSubmit() {
    const cleaned = manualCode.trim().toUpperCase();
    log.action('Manual invite code submitted', { inviteCode: cleaned });
    if (!INVITE_CODE_REGEX.test(cleaned)) {
      log.feedback('Showing invalid manual invite code error', { level: 'warn' });
      setManualError('Enter a valid 6-character invite code (letters & digits 2-9).');
      return;
    }
    setManualError(null);
    setPendingInvite(cleaned);
    if (status === 'signed_out') {
      router.replace('/(auth)/sign-in' as Href);
    } else if (status === 'needs_onboarding') {
      router.replace('/(onboarding)' as Href);
    }
  }

  if (status === 'initializing') {
    return (
      <Screen contentContainerStyle={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={colors.brand} />
      </Screen>
    );
  }

  if (status === 'ready') {
    return (
      <Screen
        scroll
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      >
        <Card>
          <View style={{ alignItems: 'center', marginBottom: spacing.lg }}>
            <Icon name="users" size={32} color={colors.brand} />
            <AppText variant="title" style={{ marginTop: spacing.md, textAlign: 'center' }}>
              Already in a household
            </AppText>
            <AppText
              variant="body"
              tone="secondary"
              style={{ marginTop: spacing.xs, textAlign: 'center' }}
            >
              Each Hearth account belongs to one household at a time. Sign out to join a different
              family with code {normalizedIncoming || 'provided'}.
            </AppText>
          </View>
          <View style={{ gap: spacing.sm }}>
            <Button
              label="Go Home"
              variant="primary"
              onPress={() => {
                log.action('Go Home pressed from invite conflict screen');
                router.replace('/(tabs)' as Href);
              }}
            />
            <Button
              label="Sign Out"
              variant="secondary"
              loading={isBusy}
              onPress={() => {
                log.action('Sign Out pressed from invite conflict screen');
                void wipeAndSignOut();
              }}
            />
          </View>
        </Card>
      </Screen>
    );
  }

  if (!isValidIncoming) {
    return (
      <Screen
        scroll
        keyboardAvoiding
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      >
        <Card>
          <View style={{ alignItems: 'center', marginBottom: spacing.lg }}>
            <Icon name="alertCircle" size={32} color={colors.coral} />
            <AppText variant="title" style={{ marginTop: spacing.md, textAlign: 'center' }}>
              Invalid invite link
            </AppText>
            <AppText
              variant="body"
              tone="secondary"
              style={{ marginTop: spacing.xs, textAlign: 'center' }}
            >
              That invite code looks incomplete. Enter the 6-character code from your family member.
            </AppText>
          </View>
          <View style={{ gap: spacing.md }}>
            <TextInputField
              label="Invite code"
              accessibilityLabel="Invite code"
              value={manualCode}
              onChangeText={(text) => setManualCode(text.toUpperCase())}
              placeholder="ABCD23"
              autoCapitalize="characters"
              maxLength={6}
              error={manualError ?? undefined}
            />
            <Button label="Continue" variant="primary" onPress={handleManualSubmit} />
            <Button
              label="Go Home"
              variant="text"
              onPress={() => {
                log.action('Go Home pressed from invalid invite screen');
                router.replace('/(tabs)' as Href);
              }}
            />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen contentContainerStyle={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <ActivityIndicator size="large" color={colors.brand} />
    </Screen>
  );
}
