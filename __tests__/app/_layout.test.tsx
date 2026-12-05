/// <reference types="jest" />
import { render, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import type { ReactNode } from 'react';

const mockStack = jest.fn((_props: Record<string, unknown>) => null);
const mockGestureHandlerRootView = jest.fn(
  ({ children }: { children?: ReactNode }) => <>{children}</>
);

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('expo-router', () => ({
  Stack: (props: Record<string, unknown>) => mockStack(props),
}));

jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: (props: {
    children?: ReactNode;
    style?: Record<string, unknown>;
  }) => mockGestureHandlerRootView(props),
}));

import RootLayout from '../../src/app/_layout';

const preventAutoHideCallsOnImport = (
  SplashScreen.preventAutoHideAsync as jest.Mock
).mock.calls.length;

describe('RootLayout', () => {
  // covers: REQ-1, REQ-2
  it('prevents splash auto hide on module load and hides it after mount', async () => {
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
});
