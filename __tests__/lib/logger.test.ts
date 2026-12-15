import * as Crashlytics from '@react-native-firebase/crashlytics';
import { createLogger, diagnoseError } from '@/lib/logger';

describe('createLogger', () => {
  const globalWithDev = globalThis as typeof globalThis & { __DEV__?: boolean };
  const originalDev = globalWithDev.__DEV__;

  let infoSpy: jest.SpyInstance;
  let debugSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    globalWithDev.__DEV__ = true;
    infoSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    globalWithDev.__DEV__ = originalDev;
  });

  it('formats prefixed lines with unmasked metadata in __DEV__', () => {
    const log = createLogger('auth');

    log.action('Send magic link pressed', { email: 'alex@example.com' });
    expect(infoSpy).toHaveBeenCalledWith('[auth][action] Send magic link pressed', {
      email: 'alex@example.com',
    });

    log.state('Auth transitioned', { from: 'signed_out', to: 'ready' });
    expect(infoSpy).toHaveBeenCalledWith('[auth][state] Auth transitioned', {
      from: 'signed_out',
      to: 'ready',
    });

    log.debug('SQLite query complete', { durationMs: 4 });
    expect(debugSpy).toHaveBeenCalledWith('[auth][debug] SQLite query complete', {
      durationMs: 4,
    });
  });

  it('routes feedback via console.warn when level is warn or error, else console.info', () => {
    const log = createLogger('ui');

    log.feedback('Toast shown', { message: 'Saved' });
    expect(infoSpy).toHaveBeenCalledWith('[ui][feedback] Toast shown', {
      message: 'Saved',
    });

    log.feedback('Showing inline warning', { level: 'warn', code: 'invalid_email' });
    expect(warnSpy).toHaveBeenCalledWith('[ui][feedback] Showing inline warning', {
      level: 'warn',
      code: 'invalid_email',
    });

    log.feedback('Showing error banner', { level: 'error', message: 'Failed' });
    expect(warnSpy).toHaveBeenCalledWith('[ui][feedback] Showing error banner', {
      level: 'error',
      message: 'Failed',
    });
  });

  it('suppresses action, feedback, state, and debug in release builds while allowing warn and error', () => {
    globalWithDev.__DEV__ = false;
    const log = createLogger('sync');

    log.action('Sync button tapped', { householdId: 'hh_1' });
    log.feedback('Syncing toast', { message: 'Syncing' });
    log.state('Sync status changed', { to: 'syncing' });
    log.debug('Pull batch complete', { count: 12 });

    expect(infoSpy).not.toHaveBeenCalled();
    expect(debugSpy).not.toHaveBeenCalled();

    log.warn('Offline fallback triggered', { attempt: 2 });
    expect(warnSpy).toHaveBeenCalledWith('[sync][warn] Offline fallback triggered', {
      attempt: 2,
    });

    log.error('Flush failed', new Error('Network error'), { batchSize: 3 });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toBe('[sync][error] Flush failed');
  });

  it('masks sensitive keys and URL query parameters in release builds', () => {
    globalWithDev.__DEV__ = false;
    const log = createLogger('auth');

    log.warn('Magic link failed', {
      email: 'alex@example.com',
      token: 'tok-123',
      idToken: 'id-456',
      oobCode: 'oob-789',
      inviteCode: 'ABCD23',
      password: 'pw',
      secret: 'sec',
      authorization: 'Bearer xyz',
      note: 'Lunch with Sam',
      merchant: 'Trader Joes',
      amountCents: 1450,
      amount_cents: 2999,
      nested: {
        userEmail: 'nested@example.com',
        safeFlag: true,
      },
      redirectUrl: 'https://hearth.web.app/auth/link?oobCode=secret&mode=signIn#done',
      deepLink: 'hearth://join/ABCD23?token=abc',
      devUrl: 'exp+hearth://expo-development-client/?url=http://192.168.1.5:8081',
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const payload = warnSpy.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.email).toBe('[REDACTED]');
    expect(payload.token).toBe('[REDACTED]');
    expect(payload.idToken).toBe('[REDACTED]');
    expect(payload.oobCode).toBe('[REDACTED]');
    expect(payload.inviteCode).toBe('[REDACTED]');
    expect(payload.password).toBe('[REDACTED]');
    expect(payload.secret).toBe('[REDACTED]');
    expect(payload.authorization).toBe('[REDACTED]');
    expect(payload.note).toBe('[REDACTED]');
    expect(payload.merchant).toBe('[REDACTED]');
    expect(payload.amountCents).toBe('[REDACTED]');
    expect(payload.amount_cents).toBe('[REDACTED]');
    expect(payload.nested).toEqual({
      userEmail: '[REDACTED]',
      safeFlag: true,
    });
    expect(payload.redirectUrl).toBe(
      'https://hearth.web.app/auth/link?oobCode=[REDACTED]&mode=[REDACTED]#done',
    );
    expect(payload.deepLink).toBe('hearth://join/ABCD23?token=[REDACTED]');
    expect(payload.devUrl).toBe('exp+hearth://expo-development-client/?url=[REDACTED]');
  });

  it('extracts Error fields with stack in __DEV__ and without stack in release builds', () => {
    const log = createLogger('db');
    const err = Object.assign(new Error('Migration failed for https://a.b/x?token=123'), {
      code: 'MIGRATION_ERROR',
    });

    log.error('Init failed', err);
    const devError = (errorSpy.mock.calls[0][1] as { error: Record<string, unknown> }).error;
    expect(devError.name).toBe('Error');
    expect(devError.code).toBe('MIGRATION_ERROR');
    expect(devError.message).toBe('Migration failed for https://a.b/x?token=123');
    expect(typeof devError.stack).toBe('string');

    errorSpy.mockClear();
    globalWithDev.__DEV__ = false;

    log.error('Init failed', err);
    const prodError = (errorSpy.mock.calls[0][1] as { error: Record<string, unknown> }).error;
    expect(prodError.name).toBe('Error');
    expect(prodError.code).toBe('MIGRATION_ERROR');
    expect(prodError.message).toBe('Migration failed for https://a.b/x?token=[REDACTED]');
    expect(prodError.stack).toBeUndefined();
  });

  it('handles circular references, deep nesting, and throwing getters without throwing', () => {
    const log = createLogger('app');

    const circular: Record<string, unknown> = { ok: true };
    circular.self = circular;

    const deep = { a: { b: { c: { d: { e: { f: 'too deep' } } } } } };

    const hostile = {};
    Object.defineProperty(hostile, 'boom', {
      enumerable: true,
      get() {
        throw new Error('getter explosion');
      },
    });

    expect(() => log.action('Circular meta', circular)).not.toThrow();
    expect(infoSpy).toHaveBeenCalledWith('[app][action] Circular meta', {
      ok: true,
      self: '[Circular]',
    });

    expect(() => log.action('Deep meta', deep)).not.toThrow();
    const deepPayload = infoSpy.mock.calls[1][1] as {
      a: { b: { c: { d: { e: unknown } } } };
    };
    expect(deepPayload.a.b.c.d.e).toBe('[MaxDepth]');

    expect(() => log.error('Hostile object', hostile)).not.toThrow();
  });

  it('masks expanded sensitive keys and scrubs emails, phones, and cards in release strings', () => {
    globalWithDev.__DEV__ = false;
    const log = createLogger('transactions');

    const err = Object.assign(
      new Error('Failed for alex@example.com card 4111 1111 1111 1111 phone (555) 234-5678'),
      { code: 'ERR_SAVE' },
    );

    log.error(
      'Save failed for user@hearth.app +1 555-867-5309',
      err,
      {
        spentCents: 4500,
        displayName: 'Alex Miller',
        title: 'Groceries',
        description: 'Weekly shop',
        lineItems: [{ name: 'Milk' }],
        lineItemsJson: '[]',
        userId: 'user-123',
        uid: 'uid-456',
      },
    );

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [prefix, payload] = errorSpy.mock.calls[0] as [string, Record<string, unknown>];
    expect(prefix).toBe('[transactions][error] Save failed for [REDACTED] [REDACTED]');
    expect(payload.spentCents).toBe('[REDACTED]');
    expect(payload.displayName).toBe('[REDACTED]');
    expect(payload.title).toBe('[REDACTED]');
    expect(payload.description).toBe('[REDACTED]');
    expect(payload.lineItems).toBe('[REDACTED]');
    expect(payload.lineItemsJson).toBe('[REDACTED]');
    expect(payload.userId).toBe('[REDACTED]');
    expect(payload.uid).toBe('[REDACTED]');
    expect(payload.error).toEqual({
      name: 'Error',
      code: 'ERR_SAVE',
      message: 'Failed for [REDACTED] card [REDACTED] phone [REDACTED]',
    });
  });

  it('forwards sanitized errors to Crashlytics only in release builds and never throws', () => {
    const mockGetCrashlytics = Crashlytics.getCrashlytics as jest.Mock;
    const mockLog = Crashlytics.log as jest.Mock;
    const mockRecordError = Crashlytics.recordError as jest.Mock;

    mockGetCrashlytics.mockClear();
    mockLog.mockClear();
    mockRecordError.mockClear();

    const log = createLogger('sync');

    globalWithDev.__DEV__ = true;
    log.error('Dev error', new Error('Should not forward'));
    expect(mockGetCrashlytics).not.toHaveBeenCalled();
    expect(mockLog).not.toHaveBeenCalled();
    expect(mockRecordError).not.toHaveBeenCalled();

    globalWithDev.__DEV__ = false;
    log.warn('Release warning', { email: 'alex@example.com' });
    expect(mockRecordError).not.toHaveBeenCalled();

    const customErr = Object.assign(new Error('Sync failed for alex@example.com'), {
      name: 'SyncError',
      code: 'SYNC_TIMEOUT',
    });
    const longDetail = 'x'.repeat(1200);
    log.error('Outbox flush failed', customErr, {
      merchant: 'Secret Store',
      amountCents: 9900,
      oobCode: 'oob-secret',
      detail: longDetail,
    });

    expect(mockGetCrashlytics).toHaveBeenCalledTimes(1);
    expect(mockLog).toHaveBeenCalledTimes(1);
    const loggedString = mockLog.mock.calls[0][1] as string;
    expect(loggedString.length).toBeLessThanOrEqual(1024);
    expect(loggedString.endsWith('...[truncated]')).toBe(true);
    expect(loggedString).not.toContain('alex@example.com');
    expect(loggedString).not.toContain('Secret Store');
    expect(loggedString).not.toContain('9900');
    expect(loggedString).not.toContain('oob-secret');

    expect(mockRecordError).toHaveBeenCalledTimes(1);
    const [, recordedErr, jsErrorName] = mockRecordError.mock.calls[0] as [
      unknown,
      Error & { code?: unknown },
      string,
    ];
    expect(recordedErr).toBeInstanceOf(Error);
    expect(recordedErr.name).toBe('SyncError');
    expect(recordedErr.code).toBe('SYNC_TIMEOUT');
    expect(recordedErr.message).toBe('Sync failed for [REDACTED]');
    expect(jsErrorName).toBe('SyncError');

    mockRecordError.mockImplementationOnce(() => {
      throw new Error('Crashlytics native failure');
    });
    expect(() => log.error('Resilient error', new Error('Boom'))).not.toThrow();
  });
});

describe('diagnoseError', () => {
  it('classifies offline/unreachable Firebase, emulator unreachable, timeout, and permission errors', () => {
    const offlineErr = Object.assign(new Error('Unable to resolve host firestore.googleapis.com'), {
      code: 'firestore/unavailable',
    });
    expect(diagnoseError(offlineErr, { useEmulator: false })).toEqual(
      expect.objectContaining({
        category: 'offline_or_unreachable',
        rawCode: 'firestore/unavailable',
      }),
    );

    expect(diagnoseError(offlineErr, { useEmulator: true })).toEqual(
      expect.objectContaining({
        category: 'emulator_unreachable',
        rawCode: 'firestore/unavailable',
      }),
    );

    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    expect(diagnoseError(abortErr)).toEqual(
      expect.objectContaining({
        category: 'timeout',
      }),
    );

    const permErr = Object.assign(new Error('Missing permissions'), {
      code: 'firestore/permission-denied',
    });
    expect(diagnoseError(permErr)).toEqual(
      expect.objectContaining({
        category: 'permission_denied',
        rawCode: 'firestore/permission-denied',
      }),
    );

    const wrappedInitErr = {
      code: 'FIRESTORE_INIT_ERROR',
      message: 'Native module unavailable',
    };
    expect(diagnoseError(wrappedInitErr)).toEqual(
      expect.objectContaining({
        category: 'config_or_init',
        rawCode: 'FIRESTORE_INIT_ERROR',
        rawMessage: 'Native module unavailable',
      }),
    );
  });
});
