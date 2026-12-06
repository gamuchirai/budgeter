import { getApp } from '@react-native-firebase/app';
import {
  connectFirestoreEmulator,
  getFirestore,
  type Firestore,
  type FirestoreSettings,
} from '@react-native-firebase/firestore';
import { ok, storageErr, type Result, type StorageError } from './result';

interface FirestoreWithSettings extends Firestore {
  settings?: (settings: FirestoreSettings) => Promise<void>;
}

let readyPromise: Promise<Result<Firestore, StorageError>> | null = null;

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
      connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    }

    return ok(firestore);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Failed to initialize Firestore';
    return storageErr('FIRESTORE_INIT_ERROR', message, cause);
  }
}

/** Test-only helper to clear cached Firestore readiness state between unit tests. */
export function _resetFirestoreReadyForTests(): void {
  readyPromise = null;
}
