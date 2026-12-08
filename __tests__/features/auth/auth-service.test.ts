/// <reference types="jest" />
import { ok } from '../../../src/lib/result';

const mockSendSignInLinkToEmail = jest.fn();
const mockEnsureAuthReady = jest.fn(async () => ok({} as never));
const mockConfigureGoogleSignIn = jest.fn(() => true);
const mockGetAuthSessionState = jest.fn(() => ok(null));
const mockSetPendingMagicLink = jest.fn(() => ok({ id: 1 }));
const mockClearPendingMagicLink = jest.fn(() => ok({ id: 1 }));

jest.mock('@react-native-firebase/app', () => ({
  getApp: () => ({ options: { projectId: 'hearth-family-1b1ee' } }),
}));

jest.mock('@react-native-firebase/auth', () => ({
  GoogleAuthProvider: { credential: jest.fn() },
  isSignInWithEmailLink: jest.fn(() => false),
  sendSignInLinkToEmail: (...args: unknown[]) => mockSendSignInLinkToEmail(...args),
  signInWithCredential: jest.fn(),
  signInWithEmailLink: jest.fn(),
  signOut: jest.fn(),
}));

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(async () => ({ type: 'cancelled' })),
    signOut: jest.fn(async () => undefined),
  },
}));

jest.mock('../../../src/lib/firebase', () => ({
  configureGoogleSignIn: () => mockConfigureGoogleSignIn(),
  ensureAuthReady: () => mockEnsureAuthReady(),
}));

jest.mock('../../../src/features/auth/session-repository', () => ({
  getAuthSessionState: () => mockGetAuthSessionState(),
  setPendingMagicLink: () => mockSetPendingMagicLink(),
  clearPendingMagicLink: () => mockClearPendingMagicLink(),
}));

import { requestEmailMagicLink } from '../../../src/features/auth/auth-service';

describe('auth-service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnsureAuthReady.mockResolvedValue(ok({} as never));
    mockGetAuthSessionState.mockReturnValue(ok(null));
  });

  it('logs rate_limited as warn rather than error so LogBox does not show a redbox', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    mockSendSignInLinkToEmail.mockRejectedValueOnce(
      Object.assign(new Error('We have blocked all requests from this device due to unusual activity.'), {
        code: 'auth/too-many-requests',
      }),
    );

    const res = await requestEmailMagicLink('alex@example.com');

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('rate_limited');
    }
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();

    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
