/// <reference types="jest" />
import type { ReactNode } from 'react';

jest.doMock('react-native-reanimated', () => {
  const r = require('react');
  const { View } = require('react-native');

  return {
    __esModule: true,
    default: {
      View,
      createAnimatedComponent: (Component: unknown) => Component,
    },
    View,
    useSharedValue: <T,>(initialValue: T) => {
      const ref = r.useRef({ value: initialValue });
      return ref.current;
    },
    useAnimatedStyle: (updater: () => Record<string, unknown>) => updater(),
    useReducedMotion: () => false,
    withTiming: <T,>(toValue: T) => toValue,
    withSpring: <T,>(toValue: T) => toValue,
    interpolateColor: (
      value: number,
      _inputRange: readonly number[],
      outputRange: readonly string[]
    ) => (value >= 0.5 ? outputRange[1] : outputRange[0]),
  };
});

jest.doMock('react-native-safe-area-context', () => {
  const { createElement, Fragment } = require('react');
  const { View } = require('react-native');
  const insets = { top: 44, bottom: 34, left: 0, right: 0 };

  return {
    SafeAreaProvider: ({ children }: { children?: ReactNode }) =>
      createElement(Fragment, null, children),
    SafeAreaView: ({
      children,
      ...props
    }: {
      children?: ReactNode;
      [key: string]: unknown;
    }) => createElement(View, props, children),
    useSafeAreaInsets: jest.fn(() => insets),
  };
});

jest.doMock('expo-blur', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');

  return {
    BlurView: ({
      children,
      ...props
    }: {
      children?: ReactNode;
      [key: string]: unknown;
    }) => createElement(View, { testID: 'expo-blur-view', ...props }, children),
  };
});

jest.doMock('expo-linear-gradient', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');

  return {
    LinearGradient: ({
      children,
      ...props
    }: {
      children?: ReactNode;
      [key: string]: unknown;
    }) =>
      createElement(
        View,
        { testID: 'expo-linear-gradient', ...props },
        children
      ),
  };
});

jest.doMock('react-native-svg', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');
  const createMockSvg =
    (name: string) =>
    ({ children, ...props }: { children?: ReactNode; [key: string]: unknown }) =>
      createElement(View, { testID: `svg-${name}`, ...props }, children);

  return {
    __esModule: true,
    default: createMockSvg('Svg'),
    Svg: createMockSvg('Svg'),
    Path: createMockSvg('Path'),
    Circle: createMockSvg('Circle'),
    Rect: createMockSvg('Rect'),
    Line: createMockSvg('Line'),
    Polyline: createMockSvg('Polyline'),
    Polygon: createMockSvg('Polygon'),
    G: createMockSvg('G'),
  };
});

jest.doMock('lucide-react-native', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');

  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') {
          return true;
        }
        return function MockLucideIcon(props: Record<string, unknown>) {
          return createElement(View, {
            testID: `lucide-${String(prop)}`,
            ...props,
          });
        };
      },
    }
  );
});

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

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: jest.fn(() => ({
    execSync: jest.fn(),
    closeSync: jest.fn(),
    prepareSync: jest.fn(() => ({
      executeSync: jest.fn(() => ({
        changes: 0,
        lastInsertRowId: 0,
        getAllSync: () => [],
        getFirstSync: () => null,
      })),
      executeForRawResultSync: jest.fn(() => ({
        getAllSync: () => [],
      })),
    })),
  })),
}));

jest.mock('@react-native-firebase/app', () => ({
  getApp: jest.fn(() => ({ options: { projectId: 'hearth-test' } })),
}));

jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(() => ({
    currentUser: null,
    authStateReady: jest.fn(async () => undefined),
  })),
  connectAuthEmulator: jest.fn(),
  onAuthStateChanged: jest.fn(() => jest.fn()),
  GoogleAuthProvider: { credential: jest.fn(() => ({})) },
  signInWithCredential: jest.fn(),
  sendSignInLinkToEmail: jest.fn(),
  isSignInWithEmailLink: jest.fn(() => false),
  signInWithEmailLink: jest.fn(),
  signOut: jest.fn(async () => undefined),
}));

jest.mock('@react-native-firebase/firestore', () => ({
  getFirestore: jest.fn(() => ({ settings: jest.fn(async () => undefined) })),
  connectFirestoreEmulator: jest.fn(),
}));

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(),
    signOut: jest.fn(async () => undefined),
  },
}));

jest.doMock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { ScrollView, TextInput, View } = require('react-native');

  const BottomSheetModal = React.forwardRef(
    (
      {
        children,
        footerComponent,
        onDismiss,
      }: {
        children?: ReactNode;
        footerComponent?: (props: { animatedFooterPosition: { value: number } }) => ReactNode;
        onDismiss?: () => void;
      },
      ref: unknown,
    ) => {
      const [isOpen, setIsOpen] = React.useState(false);

      React.useImperativeHandle(ref, () => ({
        present: () => setIsOpen(true),
        dismiss: () => {
          setIsOpen((prev: boolean) => {
            if (prev && onDismiss) {
              queueMicrotask(onDismiss);
            }
            return false;
          });
        },
        close: () => setIsOpen(false),
        snapToIndex: jest.fn(),
        expand: jest.fn(),
        collapse: jest.fn(),
      }));

      if (!isOpen) {
        return null;
      }

      return React.createElement(
        View,
        { testID: 'gorhom-bottom-sheet-modal' },
        children,
        footerComponent ? footerComponent({ animatedFooterPosition: { value: 0 } }) : null,
      );
    },
  );

  return {
    __esModule: true,
    BottomSheetModalProvider: ({ children }: { children?: ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    BottomSheetModal,
    BottomSheetScrollView: ({
      children,
      ...props
    }: {
      children?: ReactNode;
      [key: string]: unknown;
    }) => React.createElement(ScrollView, props, children),
    BottomSheetView: ({
      children,
      ...props
    }: {
      children?: ReactNode;
      [key: string]: unknown;
    }) => React.createElement(View, props, children),
    BottomSheetTextInput: (props: Record<string, unknown>) =>
      React.createElement(TextInput, props),
    BottomSheetFooter: ({ children }: { children?: ReactNode }) =>
      React.createElement(View, null, children),
    BottomSheetBackdrop: () => null,
  };
});
