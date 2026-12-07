import { getApp } from '@react-native-firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  type Auth,
} from '@react-native-firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  type Firestore,
  type FirestoreSettings,
} from '@react-native-firebase/firestore';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import { ok, storageErr, type Result, type StorageError } from './result';

interface FirestoreWithSettings extends Firestore {
  settings?: (settings: FirestoreSettings) => Promise<void>;
}

let readyPromise: Promise<Result<Firestore, StorageError>> | null = null;
let authReadyPromise: Promise<Result<Auth, StorageError>> | null = null;
let googleConfigured = false;

/**
 * Resolves the local Firebase Emulator host, honoring `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST`
 * and falling back to Android emulator loopback (`10.0.2.2`) or `127.0.0.1`.
 */
export function getFirebaseEmulatorHost(): string {
  const override = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST?.trim();
  if (override) {
    return override;
  }
  return Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
}

/**
 * Configures `@react-native-google-signin/google-signin` idempotently when
 * `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is present.
 */
export function configureGoogleSignIn(): boolean {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) {
    return false;
  }
  if (!googleConfigured) {
    GoogleSignin.configure({ webClientId });
    googleConfigured = true;
  }
  return true;
}

/**
 * Resolves the Firestore modular instance after explicitly disabling native
 * disk persistence (`persistence: false`) so SQLite + `sync_outbox` remains the
 * sole offline cache.
 */
export async function ensureFirestoreReady(): Promise<Result<Firestore, StorageError>> {
  if (!readyPromise) {
    readyPromise = initFirestoreInternal().then((result) => {
      if (!result.ok) {
        readyPromise = null;
      }
      return result;
    });
  }
  return readyPromise;
}

async function initFirestoreInternal(): Promise<Result<Firestore, StorageError>> {
  try {
    const app = getApp();
    const firestore = getFirestore(app) as FirestoreWithSettings;

    if (typeof firestore.settings === 'function') {
      await firestore.settings({ persistence: false });
    }

    if (process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === 'true') {
      connectFirestoreEmulator(firestore, getFirebaseEmulatorHost(), 8080);
    }

    return ok(firestore);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Failed to initialize Firestore';
    return storageErr('FIRESTORE_INIT_ERROR', message, cause);
  }
}

/**
 * Resolves the Firebase Auth modular instance, connects the Auth Emulator when
 * enabled, configures Google Sign-In if configured, and awaits `authStateReady()`.
 */
export async function ensureAuthReady(): Promise<
  Result<Auth, StorageError>
> {
  if (!authReadyPromise) {
    authReadyPromise = initAuthInternal().then((result) => {
      if (!result.ok) {
        authReadyPromise = null;
      }
      return result;
    });
  }
  return authReadyPromise;
}

async function initAuthInternal(): Promise<Result<Auth, StorageError>> {
  try {
    const app = getApp();
    const auth = getAuth(app);

    if (process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === 'true') {
      connectAuthEmulator(auth, `http://${getFirebaseEmulatorHost()}:9099`);
    }

    configureGoogleSignIn();

    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }

    return ok(auth);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Failed to initialize Firebase Auth';
    return storageErr('UNAUTHENTICATED', message, cause);
  }
}

/** Test-only helper to clear cached Firestore readiness state between unit tests. */
export function _resetFirestoreReadyForTests(): void {
  readyPromise = null;
}

/** Test-only helper to clear cached Auth readiness state between unit tests. */
export function _resetAuthReadyForTests(): void {
  authReadyPromise = null;
  googleConfigured = false;
}
