import * as Linking from 'expo-linking';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Icon, Screen, TextInputField } from '@/components/ui';
import { useAuthStore } from '@/features/auth/store';
import { colors, spacing } from '@/theme/tokens';

export default function MagicLinkScreen() {
  const router = useRouter();
  const urlFromHook = Linking.useURL();
  const status = useAuthStore((s) => s.status);
  const completeMagicLink = useAuthStore((s) => s.completeMagicLink);
  const isBusy = useAuthStore((s) => s.isBusy);

  const [initialUrl, setInitialUrl] = useState<string | null>(null);
  const [needsEmail, setNeedsEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const attemptedUrlRef = useRef<string | null>(null);

  const resolvedUrl = urlFromHook ?? initialUrl;

  useEffect(() => {
    if (urlFromHook) {
      return;
    }
    void Linking.getInitialURL().then((initial) => {
      if (initial) {
        setInitialUrl(initial);
      }
    });
  }, [urlFromHook]);

  useEffect(() => {
    if (status === 'initializing' || !resolvedUrl) {
      return;
    }
    if (attemptedUrlRef.current === resolvedUrl) {
      return;
    }
    attemptedUrlRef.current = resolvedUrl;

    void completeMagicLink(resolvedUrl).then((res) => {
      if (res.ok) {
        return;
      }
      if (res.error.code === 'missing_email') {
        setNeedsEmail(true);
        setErrorMessage(null);
        return;
      }
      setErrorMessage(res.error.message);
    });
  }, [status, resolvedUrl, completeMagicLink]);

  async function handleConfirmEmail() {
    if (!resolvedUrl) {
      setErrorMessage('Missing sign-in link URL. Please open the link from your email again.');
      return;
    }
    setErrorMessage(null);
    const res = await completeMagicLink(resolvedUrl, email);
    if (!res.ok) {
      setErrorMessage(res.error.message);
    }
  }

  return (
    <Screen scroll contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
      <Card>
        <View style={{ alignItems: 'center', marginBottom: spacing.lg }}>
          <Icon name="mailCheck" size={32} color={colors.brand} />
          <AppText variant="title" style={{ marginTop: spacing.md, textAlign: 'center' }}>
            {needsEmail ? 'Confirm your email' : 'Completing sign in'}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            style={{ marginTop: spacing.xs, textAlign: 'center' }}
          >
            {needsEmail
              ? 'Because you opened this link on a new device, enter the email address that requested it.'
              : 'Verifying your Hearth sign-in link…'}
          </AppText>
        </View>

        {needsEmail ? (
          <View style={{ gap: spacing.md }}>
            <TextInputField
              label="Email address"
              accessibilityLabel="Email address"
              value={email}
              onChangeText={setEmail}
              placeholder="alex@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              error={errorMessage ?? undefined}
            />
            <Button
              label="Complete Sign In"
              variant="primary"
              loading={isBusy}
              onPress={() => {
                void handleConfirmEmail();
              }}
            />
          </View>
        ) : errorMessage ? (
          <View style={{ gap: spacing.md }}>
            <AppText
              variant="body"
              tone="expense"
              accessibilityLiveRegion="assertive"
              style={{ textAlign: 'center' }}
            >
              {errorMessage}
            </AppText>
            <Button
              label="Back to Sign In"
              variant="secondary"
              onPress={() => router.replace('/(auth)/sign-in' as Href)}
            />
          </View>
        ) : (
          <View style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
            <ActivityIndicator size="large" color={colors.brand} />
          </View>
        )}
      </Card>
    </Screen>
  );
}
