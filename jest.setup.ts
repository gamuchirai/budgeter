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
    useBottomSheetTimingConfigs: (configs: unknown) => configs,
  };
});

jest.mock('expo-updates', () => ({
  updateId: null,
  channel: null,
  runtimeVersion: '1.0.0',
  isEmbeddedLaunch: true,
  isEnabled: false,
  checkForUpdateAsync: jest.fn(async () => ({ isAvailable: false })),
  fetchUpdateAsync: jest.fn(async () => ({ isNew: false })),
  reloadAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
    Soft: 'soft',
    Rigid: 'rigid',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));

jest.mock('@react-native-firebase/crashlytics', () => ({
  getCrashlytics: jest.fn(() => ({ app: { name: '[DEFAULT]' } })),
  log: jest.fn(),
  recordError: jest.fn(),
  setCrashlyticsCollectionEnabled: jest.fn(async () => undefined),
  crash: jest.fn(),
}));

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  scheduleNotificationAsync: jest.fn(async () => 'notif-1'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  AndroidImportance: {
    DEFAULT: 3,
    HIGH: 4,
    LOW: 2,
    MIN: 1,
  },
  SchedulableTriggerInputTypes: {
    DATE: 'date',
    TIME_INTERVAL: 'timeInterval',
    DAILY: 'daily',
    WEEKLY: 'weekly',
    CALENDAR: 'calendar',
  },
}));

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    granted: true,
  })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: null })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: null })),
  PermissionStatus: {
    GRANTED: 'granted',
    DENIED: 'denied',
    UNDETERMINED: 'undetermined',
  },
}));

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(async (uri: string) => ({
    uri,
    width: 1000,
    height: 1000,
  })),
  SaveFormat: {
    JPEG: 'jpeg',
    PNG: 'png',
    WEBP: 'webp',
  },
}));

const mockFileSystemLegacy = {
  documentDirectory: 'file:///mock-document/',
  cacheDirectory: 'file:///mock-cache/',
  EncodingType: {
    UTF8: 'utf8',
    Base64: 'base64',
  },
  getInfoAsync: jest.fn(async () => ({ exists: false })),
  makeDirectoryAsync: jest.fn(async () => undefined),
  copyAsync: jest.fn(async () => undefined),
  moveAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
  readDirectoryAsync: jest.fn(async () => []),
  readAsStringAsync: jest.fn(async () => ''),
  writeAsStringAsync: jest.fn(async () => undefined),
};

jest.mock('expo-file-system', () => ({
  ...mockFileSystemLegacy,
  Paths: {
    document: { uri: 'file:///mock-document/' },
    cache: { uri: 'file:///mock-cache/' },
  },
  File: jest.fn().mockImplementation((...parts: string[]) => ({
    uri: parts.join('/'),
    exists: false,
    delete: jest.fn(),
    copy: jest.fn(),
    move: jest.fn(),
  })),
  Directory: jest.fn().mockImplementation((...parts: string[]) => ({
    uri: parts.join('/'),
    exists: false,
    create: jest.fn(),
    delete: jest.fn(),
  })),
}));

jest.mock('expo-file-system/legacy', () => mockFileSystemLegacy);

jest.mock('react-native-vision-camera', () => {
  const React = require('react');
  return {
    Camera: React.forwardRef((_props: Record<string, unknown>, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({
        takePhoto: jest.fn(async () => ({ path: '/tmp/mock-camera-photo.jpg' })),
      }));
      return null;
    }),
    useCameraDevice: jest.fn(() => ({ id: 'back', position: 'back' })),
    useCameraPermission: jest.fn(() => ({
      hasPermission: true,
      requestPermission: jest.fn(async () => true),
    })),
  };
});

jest.mock('@react-native-ml-kit/text-recognition', () => ({
  __esModule: true,
  default: {
    recognize: jest.fn(async () => ({
      text: '',
      blocks: [],
    })),
  },
}));
