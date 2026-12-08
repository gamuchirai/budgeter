import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText, Button, Card, Icon, Screen, TextInputField } from '@/components/ui';
import { getAuthLinkOrigin } from '@/features/auth/auth-service';
import { useAuthStore } from '@/features/auth/store';
import { createLogger } from '@/lib/logger';
import { colors, spacing } from '@/theme/tokens';

const log = createLogger('auth');

const MISSING_LINK_MESSAGE =
  "We couldn't find your sign-in link details. Please open the link from your email again.";

function unwrapIncomingUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) {
    return null;
  }
  const unwrapped =
    typeof Linking.unwrapDevLaunchURL === 'function'
      ? Linking.unwrapDevLaunchURL(rawUrl)
      : rawUrl;
  const trimmed = unwrapped.trim();
  return trimmed ? trimmed : null;
}

function extractOobCode(url: string): string | null {
  try {
    const parsed = new URL(url);
    const directCode = parsed.searchParams.get('oobCode')?.trim();
    if (directCode) {
      return directCode;
    }
    const nestedLink = parsed.searchParams.get('link')?.trim();
    if (nestedLink) {
      return extractOobCode(nestedLink);
    }
  } catch {
    // Fall back to query-string scan for custom schemes that fail URL parsing.
  }
  const match = url.match(/[?&]oobCode=([^&#]+)/);
  if (match?.[1]) {
    try {
      const decoded = decodeURIComponent(match[1]).trim();
      return decoded || null;
    } catch {
      return match[1].trim() || null;
    }
  }
  return null;
}

function isDevClientBaseUrl(url: string): boolean {
  return /^https?:\/\/[^/]+(?::\d+)?\/?$/.test(url) || /^exp\+[^:]+:\/\/expo-development-client/i.test(url);
}

function buildMagicLinkUrlFromParams(
  params: Record<string, string | string[] | undefined>,
): string | null {
  const oobCode = typeof params.oobCode === 'string' ? params.oobCode.trim() : '';
  if (!oobCode) {
    return null;
  }

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') {
      search.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        search.append(key, item);
      }
    }
  }
  return `${getAuthLinkOrigin()}/auth/link?${search.toString()}`;
}

function resolveMagicLinkUrl(
  rawLinkingUrl: string | null | undefined,
  params: Record<string, string | string[] | undefined>,
): string | null {
  const unwrapped = unwrapIncomingUrl(rawLinkingUrl);
  const paramUrl = buildMagicLinkUrlFromParams(params);
  const paramOobCode = typeof params.oobCode === 'string' ? params.oobCode.trim() : '';

  if (unwrapped) {
    const linkingOobCode = extractOobCode(unwrapped);
    if (linkingOobCode && (!paramOobCode || linkingOobCode === paramOobCode)) {
      // Prefer HTTPS URLs (including reconstructed HTTPS origin when redirected from custom scheme).
      if (/^https?:\/\//i.test(unwrapped) || !paramUrl) {
        return unwrapped;
      }
      return paramUrl;
    }
    if (paramUrl) {
      return paramUrl;
    }
    if (!isDevClientBaseUrl(unwrapped)) {
      return unwrapped;
    }
  }

  return paramUrl;
}

export default function MagicLinkScreen() {
  const router = useRouter();
  const urlFromHook = Linking.useURL();
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const status = useAuthStore((s) => s.status);
  const completeMagicLink = useAuthStore((s) => s.completeMagicLink);
  const isBusy = useAuthStore((s) => s.isBusy);

  const [initialUrl, setInitialUrl] = useState<string | null>(() =>
    typeof Linking.getLinkingURL === 'function' ? Linking.getLinkingURL() : null,
  );
  const [initialUrlChecked, setInitialUrlChecked] = useState(() =>
    Boolean(urlFromHook) ||
    (typeof Linking.getLinkingURL === 'function' && Boolean(Linking.getLinkingURL())),
  );
  const [verification, setVerification] = useState<{
    url: string;
    needsEmail: boolean;
    errorMessage: string | null;
    completed: boolean;
  } | null>(null);
  const [email, setEmail] = useState('');
  const attemptedUrlRef = useRef<string | null>(null);

  const resolvedUrl = resolveMagicLinkUrl(urlFromHook ?? initialUrl, params);
  const hasCheckedInitialUrl = initialUrlChecked || Boolean(urlFromHook);
  const activeVerification =
    resolvedUrl && verification?.url === resolvedUrl ? verification : null;
  const needsEmail = activeVerification?.needsEmail ?? false;
  const completed = activeVerification?.completed ?? false;
  const errorMessage =
    activeVerification?.errorMessage ??
    (status !== 'initializing' && !resolvedUrl && hasCheckedInitialUrl
      ? MISSING_LINK_MESSAGE
      : null);

  useEffect(() => {
    if (!completed) {
      return;
    }
    if (status === 'ready') {
      router.replace('/(tabs)' as Href);
      return;
    }
    if (
      status === 'needs_onboarding' ||
      status === 'invite_created' ||
      status === 'bootstrapping' ||
      status === 'bootstrap_error'
    ) {
      router.replace('/(onboarding)' as Href);
    }
  }, [completed, status, router]);

  useEffect(() => {
    if (urlFromHook) {
      return;
    }
    let active = true;
    void Promise.resolve(Linking.getInitialURL())
      .then((initial) => {
        if (active && initial) {
          setInitialUrl(initial);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) {
          setInitialUrlChecked(true);
        }
      });
    return () => {
      active = false;
    };
  }, [urlFromHook]);

  useEffect(() => {
    if (status === 'initializing' || !resolvedUrl) {
      return;
    }
    if (attemptedUrlRef.current === resolvedUrl) {
      return;
    }
    attemptedUrlRef.current = resolvedUrl;
    log.action('Magic link arrived', { url: resolvedUrl });

    void completeMagicLink(resolvedUrl)
      .then((res) => {
        if (attemptedUrlRef.current !== resolvedUrl) {
          return;
        }
        if (res.ok) {
          log.feedback('Magic link verification succeeded');
          setVerification({
            url: resolvedUrl,
            needsEmail: false,
            errorMessage: null,
            completed: true,
          });
          return;
        }
        if (res.error.code === 'missing_email') {
          log.feedback('Magic link requires email confirmation', { level: 'warn' });
          setVerification({
            url: resolvedUrl,
            needsEmail: true,
            errorMessage: null,
            completed: false,
          });
          return;
        }
        log.feedback('Showing magic link verification error', {
          level: 'error',
          code: res.error.code,
          message: res.error.message,
        });
        setVerification({
          url: resolvedUrl,
          needsEmail: false,
          errorMessage: res.error.message,
          completed: false,
        });
      })
      .catch((cause) => {
        if (attemptedUrlRef.current !== resolvedUrl) {
          return;
        }
        const message =
          cause instanceof Error
            ? cause.message
            : 'Unable to verify your sign-in link. Please try again.';
        log.error('Magic link screen effect failed unexpectedly', cause);
        log.feedback('Showing magic link unexpected error', { level: 'error', message });
        setVerification({
          url: resolvedUrl,
          needsEmail: false,
          errorMessage: message,
          completed: false,
        });
      });
  }, [status, resolvedUrl, completeMagicLink]);

  async function handleConfirmEmail() {
    log.action('Confirm magic link email pressed', { email });
    if (!resolvedUrl) {
      log.feedback('Showing missing magic link URL error', { level: 'error' });
      setVerification({
        url: '',
        needsEmail: false,
        errorMessage: 'Missing sign-in link URL. Please open the link from your email again.',
        completed: false,
      });
      return;
    }
    setVerification({
      url: resolvedUrl,
      needsEmail: true,
      errorMessage: null,
      completed: false,
    });
    try {
      const res = await completeMagicLink(resolvedUrl, email);
      if (!res.ok) {
        log.feedback('Showing magic link email confirmation error', {
          level: 'error',
          code: res.error.code,
          message: res.error.message,
        });
        setVerification({
          url: resolvedUrl,
          needsEmail: true,
          errorMessage: res.error.message,
          completed: false,
        });
        return;
      }
      log.feedback('Magic link email confirmation succeeded');
      setVerification({
        url: resolvedUrl,
        needsEmail: true,
        errorMessage: null,
        completed: true,
      });
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : 'Unable to verify your sign-in link. Please try again.';
      log.error('Magic link email confirmation threw unexpectedly', cause);
      log.feedback('Showing magic link email confirmation unexpected error', {
        level: 'error',
        message,
      });
      setVerification({
        url: resolvedUrl,
        needsEmail: true,
        errorMessage: message,
        completed: false,
      });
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
              onPress={() => {
                log.action('Back to Sign In pressed from magic link screen');
                router.replace('/(auth)/sign-in' as Href);
              }}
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
