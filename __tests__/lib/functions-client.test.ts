/// <reference types="jest" />
import { Platform } from 'react-native';
import {
  callCloudFunction,
  resolveCloudFunctionUrl,
} from '../../src/lib/functions-client';

const mockGetApp = jest.fn(() => ({
  options: { projectId: 'hearth-test-proj' },
}));

jest.mock('@react-native-firebase/app', () => ({
  getApp: () => mockGetApp(),
}));

jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(() => ({
    currentUser: {
      getIdToken: jest.fn(async () => 'token-123'),
    },
  })),
  connectAuthEmulator: jest.fn(),
}));

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: jest.fn() },
}));

describe('functions-client', () => {
  const originalEmulator = process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR;
  const originalHost = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;
  const originalRegion = process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION;
  const originalOs = Platform.OS;

  beforeEach(() => {
    delete process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR;
    delete process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;
    delete process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  });

  afterAll(() => {
    if (originalEmulator === undefined) delete process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR;
    else process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR = originalEmulator;
    if (originalHost === undefined) delete process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;
    else process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST = originalHost;
    if (originalRegion === undefined) delete process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION;
    else process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION = originalRegion;
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('resolves production HTTPS and emulator URLs with Android 10.0.2.2 loopback', () => {
    expect(resolveCloudFunctionUrl('createHousehold')).toEqual({
      ok: true,
      value: 'https://us-central1-hearth-test-proj.cloudfunctions.net/createHousehold',
    });

    process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR = 'true';
    process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION = 'europe-west1';
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });

    expect(resolveCloudFunctionUrl('joinHouseholdByCode')).toEqual({
      ok: true,
      value: 'http://10.0.2.2:5001/hearth-test-proj/europe-west1/joinHouseholdByCode',
    });

    process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST = '192.168.1.50';
    expect(resolveCloudFunctionUrl('joinHouseholdByCode')).toEqual({
      ok: true,
      value: 'http://192.168.1.50:5001/hearth-test-proj/europe-west1/joinHouseholdByCode',
    });
  });

  it('sends { data } with Bearer token and unwraps { result }', async () => {
    const mockFetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        result: { householdId: 'h1', memberId: 'm1', inviteCode: 'ABCD23' },
      }),
    })) as unknown as typeof fetch;

    const res = await callCloudFunction(
      'createHousehold',
      { name: 'Family' },
      { fetchImpl: mockFetch, getIdToken: async () => 'id-tok' },
    );

    expect(res).toEqual({
      ok: true,
      value: { householdId: 'h1', memberId: 'm1', inviteCode: 'ABCD23' },
    });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://us-central1-hearth-test-proj.cloudfunctions.net/createHousehold',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer id-tok',
        },
        body: JSON.stringify({ data: { name: 'Family' } }),
      }),
    );
  });

  it('maps callable error envelopes and AbortError timeouts to typed AuthError', async () => {
    const errFetch = jest.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({
        error: { status: 'RESOURCE_EXHAUSTED', message: 'Too many attempts' },
      }),
    })) as unknown as typeof fetch;

    const rateRes = await callCloudFunction(
      'joinHouseholdByCode',
      { inviteCode: 'ZZZZZZ' },
      { fetchImpl: errFetch, getIdToken: async () => 'id-tok' },
    );
    expect(rateRes).toEqual({
      ok: false,
      error: expect.objectContaining({
        code: 'rate_limited',
        message: 'Too many attempts',
      }),
    });

    const abortFetch = jest.fn(async () => {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }) as unknown as typeof fetch;

    const timeoutRes = await callCloudFunction(
      'createHousehold',
      {},
      { fetchImpl: abortFetch, getIdToken: async () => 'id-tok', timeoutMs: 10 },
    );
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) {
      expect(timeoutRes.error.code).toBe('network_error');
    }
  });
});
