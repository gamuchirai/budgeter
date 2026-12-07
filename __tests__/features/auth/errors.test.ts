import { mapFirebaseAuthError } from '../../../src/features/auth/errors';

describe('mapFirebaseAuthError', () => {
  it('maps CONFIGURATION_NOT_FOUND internal errors to config_error', () => {
    const nativeError = Object.assign(
      new Error('An internal error has occured.[ CONFIGURATION_NOT_FOUND ]'),
      { code: 'auth/internal-error' },
    );

    const mapped = mapFirebaseAuthError(nativeError);

    expect(mapped.code).toBe('config_error');
    expect(mapped.message).toContain('Firebase Authentication is not enabled');
    expect(mapped.cause).toBe(nativeError);
  });
});
