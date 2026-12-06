import '../global.css';

import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ThemeFontProvider } from '@/theme/font-context';

export const FONT_LOAD_TIMEOUT_MS = 2000;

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

  const fontFallback = Boolean(fontError) || (timedOut && !fontsLoaded);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeFontProvider fontFallback={fontFallback}>
        <Stack screenOptions={{ headerShown: false }} />
      </ThemeFontProvider>
    </GestureHandlerRootView>
  );
}
