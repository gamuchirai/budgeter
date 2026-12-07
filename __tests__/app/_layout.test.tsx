/// <reference types="jest" />
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { useThemeFont } from '../../src/theme/font-context';

const mockStack = jest.fn((_props: Record<string, unknown>): ReactNode => null);
const mockReplace = jest.fn();
const mockInitializeAuth = jest.fn(async () => undefined);
const mockGestureHandlerRootView = jest.fn(
  ({ children }: { children?: ReactNode }) => <>{children}</>
);

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('expo-router', () => {
  const Stack = (props: Record<string, unknown>) => mockStack(props);
  Stack.Screen = () => null;
  return {
    Stack,
    useRouter: () => ({ replace: mockReplace }),
    useSegments: () => [],
  };
});

jest.mock('../../src/db/client', () => ({
  wipeLocalData: jest.fn(async () => ({ ok: true, value: undefined })),
}));

jest.mock('../../src/features/auth/store', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      status: 'initializing',
      error: null,
      initialize: mockInitializeAuth,
    }),
}));

jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: (props: {
    children?: ReactNode;
    style?: Record<string, unknown>;
  }) => mockGestureHandlerRootView(props),
}));

jest.mock('expo-font', () => ({
  useFonts: jest.fn(() => [true, null]),
}));

jest.mock('@expo-google-fonts/manrope', () => ({
  Manrope_700Bold: 1,
  Manrope_800ExtraBold: 2,
}));

jest.mock('@expo-google-fonts/inter', () => ({
  Inter_400Regular: 3,
  Inter_500Medium: 4,
  Inter_600SemiBold: 5,
  Inter_700Bold: 6,
}));

import RootLayout, { FONT_LOAD_TIMEOUT_MS } from '../../src/app/_layout';

const preventAutoHideCallsOnImport = (
  SplashScreen.preventAutoHideAsync as jest.Mock
).mock.calls.length;

function FontFallbackProbe() {
  const { fontFallback } = useThemeFont();
  return <Text testID="font-fallback-state">{String(fontFallback)}</Text>;
}

describe('RootLayout', () => {
  beforeEach(() => {
    jest.useRealTimers();
    (useFonts as jest.Mock).mockReturnValue([true, null]);
  });

  // covers: REQ-1, REQ-2, AC-3
  it('prevents splash auto hide on module load and hides it when fonts load', async () => {
    expect(preventAutoHideCallsOnImport).toBe(1);

    await render(<RootLayout />);

    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    });
  });

  // covers: REQ-1, REQ-2
  it('wraps the Expo Router Stack inside a full flex GestureHandlerRootView with hidden headers', async () => {
    await render(<RootLayout />);

    expect(mockGestureHandlerRootView).toHaveBeenCalledWith(
      expect.objectContaining({
        style: { flex: 1 },
      })
    );
    expect(mockStack).toHaveBeenCalledWith(
      expect.objectContaining({
        screenOptions: { headerShown: false },
      })
    );
  });

  // covers: AC-3
  it('hides splash immediately and enables fontFallback when useFonts returns an error', async () => {
    (useFonts as jest.Mock).mockReturnValue([false, new Error('font load failed')]);
    mockStack.mockImplementationOnce(() => <FontFallbackProbe />);

    await render(<RootLayout />);

    await waitFor(() => {
      expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('font-fallback-state')).toHaveTextContent('true');
    });
  });

  // covers: AC-3
  it('hides splash and switches to fontFallback after 2000ms timeout', async () => {
    jest.useFakeTimers();
    (useFonts as jest.Mock).mockReturnValue([false, null]);
    mockStack.mockImplementation(() => <FontFallbackProbe />);

    await render(<RootLayout />);

    expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
    expect(screen.getByTestId('font-fallback-state')).toHaveTextContent('false');

    await act(async () => {
      jest.advanceTimersByTime(FONT_LOAD_TIMEOUT_MS);
    });

    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('font-fallback-state')).toHaveTextContent('true');

    mockStack.mockReset();
    mockStack.mockImplementation(() => null);
  });
});
