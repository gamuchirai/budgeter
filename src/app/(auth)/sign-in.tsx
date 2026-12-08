import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  HeroGradientCard,
  Icon,
  Screen,
  TextInputField,
  Toast,
} from '@/components/ui';
import { MAGIC_LINK_RESEND_COOLDOWN_MS } from '@/features/auth/auth-service';
import { useAuthStore } from '@/features/auth/store';
import { createLogger } from '@/lib/logger';
import { colors, spacing } from '@/theme/tokens';

const log = createLogger('auth');

export default function SignInScreen() {
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);
  const sendMagicLink = useAuthStore((s) => s.sendMagicLink);
  const pendingInviteCode = useAuthStore((s) => s.pendingInviteCode);
  const storeError = useAuthStore((s) => s.error);
  const clearError = useAuthStore((s) => s.clearError);
  const isBusy = useAuthStore((s) => s.isBusy);

  const [email, setEmail] = useState('');
  const [waitingEmail, setWaitingEmail] = useState<string | null>(null);
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownRemainingSec <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setCooldownRemainingSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownRemainingSec]);

  async function handleGoogleSignIn() {
    log.action('Continue with Google pressed', { hasPendingInvite: Boolean(pendingInviteCode) });
    setLocalError(null);
    clearError();
    const res = await signInWithGoogle();
    if (!res.ok && res.error.code !== 'cancelled') {
      log.feedback('Showing Google sign-in error', {
        level: 'error',
        code: res.error.code,
        message: res.error.message,
      });
      setLocalError(res.error.message);
    }
  }

  async function handleSendMagicLink(targetEmail: string) {
    log.action('Send magic link pressed', { email: targetEmail, isResend: Boolean(waitingEmail) });
    setLocalError(null);
    clearError();
    const res = await sendMagicLink(targetEmail);
    if (!res.ok) {
      log.feedback('Showing magic link error', {
        level: 'error',
        code: res.error.code,
        message: res.error.message,
      });
      setLocalError(res.error.message);
      return;
    }
    log.feedback('Magic link waiting view shown', { email: res.value.email });
    setWaitingEmail(res.value.email);
    setCooldownRemainingSec(Math.ceil(MAGIC_LINK_RESEND_COOLDOWN_MS / 1000));
    setToastMessage(`Sign-in link sent to ${res.value.email}`);
  }

  const displayedError = localError ?? storeError?.message ?? null;

  return (
    <Screen
      scroll
      keyboardAvoiding
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: spacing.lg }}
    >
      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />

      <HeroGradientCard>
        <View style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name="home" size={22} color={colors.textInverse} />
            <AppText variant="title" tone="inverse">
              Hearth
            </AppText>
          </View>
          <AppText variant="body" tone="inverse" style={{ opacity: 0.92 }}>
            Calm family budgeting and under-5-second expense capture.
          </AppText>
          {pendingInviteCode ? (
            <View style={{ marginTop: spacing.xs, alignSelf: 'flex-start' }}>
              <Badge
                label={`Invite ${pendingInviteCode} ready`}
                tone="brand"
              />
            </View>
          ) : null}
        </View>
      </HeroGradientCard>

      <Card>
        {waitingEmail ? (
          <View style={{ gap: spacing.md }}>
            <View style={{ alignItems: 'center', gap: spacing.xs }}>
              <Icon name="mail" size={32} color={colors.brand} />
              <AppText variant="sectionHeading" style={{ textAlign: 'center' }}>
                Check your inbox
              </AppText>
              <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
                We sent a one-tap sign-in link to{' '}
                <AppText variant="body" weight="semibold">
                  {waitingEmail}
                </AppText>
                .
              </AppText>
            </View>

            {displayedError ? (
              <AppText
                variant="meta"
                tone="expense"
                accessibilityLiveRegion="assertive"
                style={{ textAlign: 'center' }}
              >
                {displayedError}
              </AppText>
            ) : null}

            <Button
              label={
                cooldownRemainingSec > 0
                  ? `Resend in ${cooldownRemainingSec}s`
                  : 'Resend Magic Link'
              }
              variant="primary"
              disabled={cooldownRemainingSec > 0 || isBusy}
              loading={isBusy}
              onPress={() => {
                void handleSendMagicLink(waitingEmail);
              }}
            />

            <Button
              label="Use a different email"
              variant="text"
              disabled={isBusy}
              onPress={() => {
                log.action('Use a different email pressed');
                setWaitingEmail(null);
                setCooldownRemainingSec(0);
                setLocalError(null);
              }}
            />
          </View>
        ) : (
          <View style={{ gap: spacing.md }}>
            <AppText variant="sectionHeading">Sign in without a password</AppText>

            <Button
              label="Continue with Google"
              variant="primary"
              loading={isBusy}
              onPress={() => {
                void handleGoogleSignIn();
              }}
            />

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                marginVertical: spacing.xs,
              }}
            >
              <View style={{ flex: 1, height: 1, backgroundColor: colors.borderSubtle }} />
              <AppText variant="caption" tone="secondary">
                or email magic link
              </AppText>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.borderSubtle }} />
            </View>

            <TextInputField
              label="Email address"
              accessibilityLabel="Email address"
              value={email}
              onChangeText={setEmail}
              placeholder="alex@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              error={displayedError ?? undefined}
            />

            <Button
              label="Send Magic Link"
              variant="secondary"
              loading={isBusy}
              onPress={() => {
                void handleSendMagicLink(email);
              }}
            />
          </View>
        )}
      </Card>
    </Screen>
  );
}
