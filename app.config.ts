import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

function resolveAuthLinkHost(): string | null {
  const envDomain = process.env.EXPO_PUBLIC_FIREBASE_AUTH_LINK_DOMAIN?.trim();
  if (envDomain) {
    return envDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  }

  try {
    const firebasercPath = path.resolve(__dirname, '.firebaserc');
    if (fs.existsSync(firebasercPath)) {
      const parsed = JSON.parse(fs.readFileSync(firebasercPath, 'utf8')) as {
        projects?: { default?: string };
      };
      const projectId = parsed.projects?.default?.trim();
      if (projectId) {
        return `${projectId}.firebaseapp.com`;
      }
    }
  } catch {
    // Ignore malformed .firebaserc during config evaluation.
  }

  try {
    const googleServicesPath = path.resolve(
      __dirname,
      process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
    );
    if (fs.existsSync(googleServicesPath)) {
      const parsed = JSON.parse(fs.readFileSync(googleServicesPath, 'utf8')) as {
        project_info?: { project_id?: string };
      };
      const projectId = parsed.project_info?.project_id?.trim();
      if (projectId) {
        return `${projectId}.firebaseapp.com`;
      }
    }
  } catch {
    // Ignore malformed google-services.json during config evaluation.
  }

  return null;
}

const authLinkHost = resolveAuthLinkHost();

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Hearth',
  slug: 'hearth',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'hearth',
  userInterfaceStyle: 'light',
  updates: {
    url: 'https://u.expo.dev/43a0ff6f-7cb2-4110-9f78-dfe1c09aabb8',
    enabled: true,
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'com.hearth.family',
    usesAppleSignIn: true,
    icon: './assets/expo.icon',
    googleServicesFile:
      process.env.GOOGLE_SERVICES_PLIST ?? './GoogleService-Info.plist',
    ...(authLinkHost ? { associatedDomains: [`applinks:${authLinkHost}`] } : {}),
  },
  android: {
    package: 'com.hearth.family',
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
    adaptiveIcon: {
      backgroundColor: '#3B28CC',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    ...(authLinkHost
      ? {
          intentFilters: [
            {
              action: 'VIEW',
              autoVerify: true,
              data: [
                { scheme: 'https', host: authLinkHost, pathPrefix: '/auth/link' },
                { scheme: 'https', host: authLinkHost, pathPrefix: '/join' },
              ],
              category: ['BROWSABLE', 'DEFAULT'],
            },
          ],
        }
      : {}),
  },
  web: {
    bundler: 'metro',
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#F7F8FA',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          kotlinVersion: '2.4.0',
        },
        ios: {
          useFrameworks: 'dynamic',
        },
      },
    ],
    'expo-sqlite',
    'expo-apple-authentication',
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-firebase/crashlytics',
    '@react-native-google-signin/google-signin',
    [
      'expo-image-picker',
      {
        photosPermission:
          'Allow Hearth to access your photo library to attach receipt images.',
        cameraPermission: 'Allow Hearth to access your camera to scan receipts.',
        microphonePermission: false,
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/images/android-icon-monochrome.png',
        color: '#3B28CC',
        enableRemoteNotifications: false,
      },
    ],
    [
      'react-native-vision-camera',
      {
        cameraPermissionText:
          'Allow Hearth to access your camera to scan receipts.',
        enableFrameProcessors: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    ...config.extra,
    eas: {
      projectId: '43a0ff6f-7cb2-4110-9f78-dfe1c09aabb8',
    },
  },
});
