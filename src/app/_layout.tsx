import '../global.css';

import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppText, Button, Card, Icon, Screen, Toast } from '@/components/ui';
import { wipeLocalData } from '@/db/client';
import { useAuthStore } from '@/features/auth/store';
import { sweepStaleDrafts } from '@/features/receipts/files';
import { createLogger } from '@/lib/logger';
import { useAppStore } from '@/store/app-store';
import { ThemeFontProvider } from '@/theme/font-context';
import { colors, spacing } from '@/theme/tokens';

export const FONT_LOAD_TIMEOUT_MS = 2000;

const log = createLogger('navigation');

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_700Bold,
    Manrope_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const [timedOut, setTimedOut] = useState(false);
  const splashHiddenRef = useRef(false);
  const prevAuthStatusRef = useRef<string | null>(null);
  const prevSegmentsKeyRef = useRef<string | null>(null);

  const router = useRouter();
  const segments = useSegments() as string[];
  const authStatus = useAuthStore((s) => s.status);
  const authError = useAuthStore((s) => s.error);
  const initializeAuth = useAuthStore((s) => s.initialize);
  const toastMessage = useAppStore((s) => s.toastMessage);
  const clearToast = useAppStore((s) => s.clearToast);

  useEffect(() => {
    void initializeAuth();
    void sweepStaleDrafts();
  }, [initializeAuth]);

  useEffect(() => {
    if (fontsLoaded || fontError || timedOut) {
      return;
    }

    const timer = setTimeout(() => {
      setTimedOut(true);
    }, FONT_LOAD_TIMEOUT_MS);

    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError, timedOut]);

  useEffect(() => {
    if ((fontsLoaded || fontError || timedOut) && !splashHiddenRef.current) {
      splashHiddenRef.current = true;
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, timedOut]);

  useEffect(() => {
    const segmentsKey = segments.join('/');
    if (prevSegmentsKeyRef.current !== segmentsKey) {
      log.state('Route segments changed', {
        from: prevSegmentsKeyRef.current,
        to: segmentsKey || '(root)',
        authStatus,
      });
      prevSegmentsKeyRef.current = segmentsKey;
    }

    if (prevAuthStatusRef.current !== authStatus) {
      log.state('Auth status changed in RootLayout', {
        from: prevAuthStatusRef.current,
        to: authStatus,
        segments,
      });
      prevAuthStatusRef.current = authStatus;
    }
  }, [authStatus, segments]);

  useEffect(() => {
    if (authStatus === 'initializing' || authStatus === 'db_error') {
      return;
    }

    const rootSegment = segments[0];
    const secondSegment = segments[1];
    const isExemptRoute =
      rootSegment === 'join' ||
      (rootSegment === 'auth' && secondSegment === 'link') ||
      (__DEV__ && rootSegment === 'design-system');

    if (isExemptRoute) {
      return;
    }

    if (authStatus === 'signed_out') {
      if (rootSegment !== '(auth)') {
        log.state('Navigating to sign-in route', { authStatus, from: segments });
        router.replace('/(auth)/sign-in' as Href);
      }
      return;
    }

    if (
      authStatus === 'needs_onboarding' ||
      authStatus === 'invite_created' ||
      authStatus === 'bootstrapping' ||
      authStatus === 'bootstrap_error'
    ) {
      if (rootSegment !== '(onboarding)') {
        log.state('Navigating to onboarding route', { authStatus, from: segments });
        router.replace('/(onboarding)' as Href);
      }
      return;
    }

    if (authStatus === 'ready') {
      if (rootSegment === '(auth)' || rootSegment === '(onboarding)') {
        log.state('Navigating to home route', { authStatus, from: segments });
        router.replace('/(tabs)' as Href);
      }
    }
  }, [authStatus, segments, router]);

  const fontFallback = Boolean(fontError) || (timedOut && !fontsLoaded);

  if (authStatus === 'db_error') {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ThemeFontProvider fontFallback={fontFallback}>
          <Screen contentContainerStyle={{ flex: 1, justifyContent: 'center' }}>
            <Card>
              <View style={{ alignItems: 'center', marginBottom: spacing.lg }}>
                <Icon name="databaseZap" size={32} color={colors.coral} />
                <AppText variant="title" style={{ marginTop: spacing.md, textAlign: 'center' }}>
                  Local storage error
                </AppText>
                <AppText
                  variant="body"
                  tone="secondary"
                  style={{ marginTop: spacing.xs, textAlign: 'center' }}
                >
                  {authError?.message ?? 'Hearth could not initialize local storage.'}
                </AppText>
              </View>
              <View style={{ gap: spacing.sm }}>
                <Button
                  label="Retry"
                  variant="primary"
                  onPress={() => {
                    log.action('Retry local storage pressed');
                    void initializeAuth();
                  }}
                />
                <Button
                  label="Wipe Local Storage"
                  variant="secondary"
                  onPress={() => {
                    log.action('Wipe local storage pressed');
                    void wipeLocalData().then(() => initializeAuth());
                  }}
                />
              </View>
            </Card>
          </Screen>
        </ThemeFontProvider>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeFontProvider fontFallback={fontFallback}>
        <BottomSheetModalProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="family-hub" options={{ presentation: 'modal' }} />
          </Stack>
        </BottomSheetModalProvider>
        <Toast message={toastMessage} onDismiss={clearToast} />
      </ThemeFontProvider>
    </GestureHandlerRootView>
  );
}
