/// <reference types="jest" />
jest.mock('@react-native-firebase/app', () => ({
  getApp: jest.fn(() => ({ name: '[DEFAULT]' })),
}));

jest.mock('@react-native-firebase/firestore', () => {
  const settings = jest.fn(async () => undefined);
  const instance = { settings };
  return {
    getFirestore: jest.fn(() => instance),
    connectFirestoreEmulator: jest.fn(),
    __mockSettings: settings,
    __mockInstance: instance,
  };
});

import * as firestoreModule from '@react-native-firebase/firestore';
import { _resetFirestoreReadyForTests, ensureFirestoreReady } from '../../src/lib/firebase';

const mockedFirestore = firestoreModule as unknown as {
  getFirestore: jest.Mock;
  connectFirestoreEmulator: jest.Mock;
  __mockSettings: jest.Mock;
  __mockInstance: unknown;
};

describe('ensureFirestoreReady', () => {
  const originalEnv = process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR;

  beforeEach(() => {
    _resetFirestoreReadyForTests();
    mockedFirestore.__mockSettings.mockClear();
    mockedFirestore.__mockSettings.mockResolvedValue(undefined);
    mockedFirestore.getFirestore.mockClear();
    mockedFirestore.connectFirestoreEmulator.mockClear();
    delete process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR;
  });

  afterAll(() => {
    if (originalEnv === undefined) {
      delete process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR;
    } else {
      process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR = originalEnv;
    }
  });

  it('disables native Firestore disk persistence and caches the ready result', async () => {
    const first = await ensureFirestoreReady();
    const second = await ensureFirestoreReady();

    expect(first).toEqual({ ok: true, value: mockedFirestore.__mockInstance });
    expect(second).toEqual({ ok: true, value: mockedFirestore.__mockInstance });
    expect(mockedFirestore.__mockSettings).toHaveBeenCalledTimes(1);
    expect(mockedFirestore.__mockSettings).toHaveBeenCalledWith({ persistence: false });
    expect(mockedFirestore.connectFirestoreEmulator).not.toHaveBeenCalled();
  });

  it('connects to the Firestore emulator when EXPO_PUBLIC_USE_FIREBASE_EMULATOR=true', async () => {
    process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR = 'true';

    const result = await ensureFirestoreReady();

    expect(result.ok).toBe(true);
    expect(mockedFirestore.connectFirestoreEmulator).toHaveBeenCalledWith(
      mockedFirestore.__mockInstance,
      '127.0.0.1',
      8080,
    );
  });

  it('returns FIRESTORE_INIT_ERROR and resets cache when settings fails', async () => {
    mockedFirestore.__mockSettings.mockRejectedValueOnce(new Error('Native module unavailable'));

    const failed = await ensureFirestoreReady();
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error.code).toBe('FIRESTORE_INIT_ERROR');
    }

    mockedFirestore.__mockSettings.mockResolvedValueOnce(undefined);
    const retried = await ensureFirestoreReady();
    expect(retried.ok).toBe(true);
  });
});
