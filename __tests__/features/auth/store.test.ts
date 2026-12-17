/// <reference types="jest" />
import { err, ok, type Result, type StorageError } from '../../../src/lib/result';

const mockInitializeDatabase = jest.fn<Promise<Result<void, StorageError>>, []>(async () =>
  ok(undefined),
);
const mockWipeLocalData = jest.fn(async () => ok(undefined));
const mockDbSelectGet = jest.fn(() => ({ bootstrapComplete: true }));

const mockEnsureAuthReady = jest.fn();
const mockOnAuthStateChanged = jest.fn((_auth: unknown, _cb: (user: unknown) => void) =>
  jest.fn(),
);
const mockGetUserLookup = jest.fn();
const mockSyncBootstrap = jest.fn<Promise<Result<void, StorageError>>, [string, string]>(
  async () => ok(undefined),
);
const mockSyncStartListeners = jest.fn(async (_hid: string, _uid: string) => ok(undefined));
const mockSyncPullAndFlush = jest.fn(async (_hid: string, _uid: string) => ok(undefined));
const mockSyncRecoverStale = jest.fn(() => 0);

let revocationCallback: ((householdId: string) => void) | null = null;
const mockOnMembershipRevoked = jest.fn((cb: (householdId: string) => void) => {
  revocationCallback = cb;
  return () => {
    revocationCallback = null;
  };
});

const mockGetAuthSessionState = jest.fn();
const mockSetLastSignedInUid = jest.fn((_uid: string | null) => ok({ id: 1 }));
const mockClearPendingMagicLink = jest.fn(() => ok({ id: 1 }));
const mockSetPendingInviteCode = jest.fn((_code: string, _ts: number) => ok({ id: 1 }));
const mockClearPendingInviteCode = jest.fn(() => ok({ id: 1 }));

const mockGetHousehold = jest.fn();
const mockGetActiveMemberByUserId = jest.fn();
const mockSignOutAll = jest.fn(async () => ok(undefined));
const mockSignInWithGoogle = jest.fn();

jest.mock('../../../src/db/client', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          get: () => mockDbSelectGet(),
        }),
      }),
    }),
  },
  initializeDatabase: () => mockInitializeDatabase(),
  wipeLocalData: () => mockWipeLocalData(),
}));

jest.mock('../../../src/lib/firebase', () => ({
  ensureAuthReady: () => mockEnsureAuthReady(),
}));

jest.mock('@react-native-firebase/auth', () => ({
  onAuthStateChanged: (auth: unknown, cb: (user: unknown) => void) =>
    mockOnAuthStateChanged(auth, cb),
}));

jest.mock('../../../src/features/sync/firestore-gateway', () => ({
  createFirestoreSyncGateway: jest.fn(async () => ({
    getUserLookup: (uid: string) => mockGetUserLookup(uid),
  })),
}));

jest.mock('../../../src/features/sync/engine', () => ({
  syncEngine: {
    bootstrap: (hid: string, uid: string) => mockSyncBootstrap(hid, uid),
    startListeners: (hid: string, uid: string) => mockSyncStartListeners(hid, uid),
    pullAndFlush: (hid: string, uid: string) => mockSyncPullAndFlush(hid, uid),
    recoverStaleInFlight: () => mockSyncRecoverStale(),
    onMembershipRevoked: (cb: (hid: string) => void) => mockOnMembershipRevoked(cb),
  },
}));

jest.mock('../../../src/features/auth/session-repository', () => ({
  getAuthSessionState: () => mockGetAuthSessionState(),
  setLastSignedInUid: (uid: string | null) => mockSetLastSignedInUid(uid),
  clearPendingMagicLink: () => mockClearPendingMagicLink(),
  setPendingInviteCode: (code: string, ts: number) => mockSetPendingInviteCode(code, ts),
  clearPendingInviteCode: () => mockClearPendingInviteCode(),
}));

jest.mock('../../../src/features/households/repository', () => ({
  getHousehold: (hid: string) => mockGetHousehold(hid),
}));

jest.mock('../../../src/features/members/repository', () => ({
  getActiveMemberByUserId: (uid: string) => mockGetActiveMemberByUserId(uid),
}));

jest.mock('../../../src/features/auth/auth-service', () => ({
  signInWithGoogle: () => mockSignInWithGoogle(),
  requestEmailMagicLink: jest.fn(),
  completeEmailMagicLink: jest.fn(),
  signOutAll: () => mockSignOutAll(),
}));

const mockCreateHouseholdTx = jest.fn();
const mockJoinHouseholdByCodeTx = jest.fn();

jest.mock('../../../src/features/auth/household-tx', () => ({
  createHousehold: (input: unknown) => mockCreateHouseholdTx(input),
  joinHouseholdByCode: (input: unknown) => mockJoinHouseholdByCodeTx(input),
}));

import { useAuthStore } from '../../../src/features/auth/store';

describe('useAuthStore', () => {
  beforeEach(() => {
    useAuthStore.getState()._resetForTests();
    revocationCallback = null;
    mockInitializeDatabase.mockResolvedValue(ok(undefined));
    mockWipeLocalData.mockResolvedValue(ok(undefined));
    mockDbSelectGet.mockReturnValue({ bootstrapComplete: true });
    mockGetAuthSessionState.mockReturnValue(ok(null));
    mockSyncBootstrap.mockResolvedValue(ok(undefined));
  });

  it('transitions to db_error when initializeDatabase fails', async () => {
    mockInitializeDatabase.mockResolvedValueOnce(
      err({ code: 'MIGRATION_ERROR', message: 'Migration failed' }),
    );

    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().status).toBe('db_error');
  });

  it('enters ready immediately offline on cold launch when local household is complete', async () => {
    mockEnsureAuthReady.mockResolvedValueOnce(
      ok({
        currentUser: {
          uid: 'uid-1',
          email: 'alex@example.com',
          displayName: 'Alex',
        },
      }),
    );
    mockGetAuthSessionState.mockReturnValue(
      ok({
        id: 1,
        lastSignedInUid: 'uid-1',
        pendingMagicLinkEmail: null,
        pendingMagicLinkSentAtMs: null,
        pendingInviteCode: null,
        pendingInviteReceivedAtMs: null,
        updatedAtMs: 1000,
      }),
    );
    mockGetActiveMemberByUserId.mockReturnValue(
      ok({ id: 'm1', householdId: 'h1', userId: 'uid-1' }),
    );
    mockGetHousehold.mockReturnValue(ok({ id: 'h1', name: 'Hearth Family' }));

    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().status).toBe('ready');
    expect(useAuthStore.getState().householdId).toBe('h1');
    expect(mockGetUserLookup).not.toHaveBeenCalled();
    expect(mockSyncRecoverStale).toHaveBeenCalledTimes(1);
    expect(mockSyncStartListeners).toHaveBeenCalledWith('h1', 'uid-1');
    expect(mockSyncPullAndFlush).toHaveBeenCalledWith('h1', 'uid-1');
  });

  it('wipes local data on UID mismatch while preserving signed-out pendingInviteCode', async () => {
    mockEnsureAuthReady.mockResolvedValueOnce(ok({ currentUser: null }));
    mockGetAuthSessionState.mockReturnValue(
      ok({
        id: 1,
        lastSignedInUid: 'uid-old',
        pendingMagicLinkEmail: null,
        pendingMagicLinkSentAtMs: null,
        pendingInviteCode: 'ABCD23',
        pendingInviteReceivedAtMs: 5000,
        updatedAtMs: 5000,
      }),
    );

    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().status).toBe('signed_out');
    expect(useAuthStore.getState().pendingInviteCode).toBe('ABCD23');

    mockSignInWithGoogle.mockResolvedValueOnce(
      ok({ uid: 'uid-new', email: 'sam@example.com', displayName: 'Sam' }),
    );
    mockGetUserLookup.mockResolvedValueOnce(null);

    const res = await useAuthStore.getState().signInWithGoogle();
    expect(res.ok).toBe(true);
    expect(mockWipeLocalData).toHaveBeenCalledTimes(1);
    expect(mockSetPendingInviteCode).toHaveBeenCalledWith('ABCD23', 5000);
    expect(mockSetLastSignedInUid).toHaveBeenCalledWith('uid-new');
    expect(useAuthStore.getState().status).toBe('needs_onboarding');
    expect(useAuthStore.getState().pendingInviteCode).toBe('ABCD23');
  });

  it('transitions to bootstrap_error on lookup failure and recovers via retryBootstrap', async () => {
    mockEnsureAuthReady.mockResolvedValueOnce(
      ok({ currentUser: { uid: 'uid-1', email: 'a@b.com', displayName: 'Alex' } }),
    );
    mockGetUserLookup
      .mockRejectedValueOnce(new Error('Offline'))
      .mockRejectedValueOnce(new Error('Offline'))
      .mockRejectedValueOnce(new Error('Offline'));

    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().status).toBe('bootstrap_error');

    mockEnsureAuthReady.mockResolvedValueOnce(
      ok({ currentUser: { uid: 'uid-1', email: 'a@b.com', displayName: 'Alex' } }),
    );
    mockGetUserLookup.mockResolvedValueOnce({ householdId: 'h1', memberId: 'm1' });

    await useAuthStore.getState().retryBootstrap();
    expect(useAuthStore.getState().status).toBe('ready');
    expect(useAuthStore.getState().isBusy).toBe(false);
    expect(mockSyncBootstrap).toHaveBeenCalledWith('h1', 'uid-1');
  });

  it('retries transient firestore/unavailable lookup errors after Google sign-in', async () => {
    mockEnsureAuthReady.mockResolvedValueOnce(ok({ currentUser: null }));
    await useAuthStore.getState().initialize();

    mockSignInWithGoogle.mockResolvedValueOnce(
      ok({ uid: 'uid-google', email: 'alex@example.com', displayName: 'Alex' }),
    );
    mockGetUserLookup
      .mockRejectedValueOnce(
        Object.assign(new Error('The service is currently unavailable.'), {
          code: 'firestore/unavailable',
        }),
      )
      .mockResolvedValueOnce(null);

    const res = await useAuthStore.getState().signInWithGoogle();
    expect(res.ok).toBe(true);
    expect(mockGetUserLookup).toHaveBeenCalledTimes(2);
    expect(useAuthStore.getState().status).toBe('needs_onboarding');
  });

  it('resets isBusy to false when retryBootstrap fails back to bootstrap_error', async () => {
    mockEnsureAuthReady.mockResolvedValue(
      ok({ currentUser: { uid: 'uid-1', email: 'a@b.com', displayName: 'Alex' } }),
    );
    mockGetUserLookup.mockRejectedValue(new Error('Still offline'));

    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().status).toBe('bootstrap_error');

    await useAuthStore.getState().retryBootstrap();
    expect(useAuthStore.getState().status).toBe('bootstrap_error');
    expect(useAuthStore.getState().isBusy).toBe(false);
  });

  it('handles onMembershipRevoked mid-session by moving to needs_onboarding', async () => {
    mockEnsureAuthReady.mockResolvedValueOnce(
      ok({ currentUser: { uid: 'uid-1', email: 'a@b.com', displayName: 'Alex' } }),
    );
    mockGetAuthSessionState.mockReturnValue(
      ok({
        id: 1,
        lastSignedInUid: 'uid-1',
        pendingMagicLinkEmail: null,
        pendingMagicLinkSentAtMs: null,
        pendingInviteCode: null,
        pendingInviteReceivedAtMs: null,
        updatedAtMs: 1000,
      }),
    );
    mockGetActiveMemberByUserId.mockReturnValue(
      ok({ id: 'm1', householdId: 'h1', userId: 'uid-1' }),
    );
    mockGetHousehold.mockReturnValue(ok({ id: 'h1', name: 'Hearth Family' }));

    await useAuthStore.getState().initialize();
    expect(useAuthStore.getState().status).toBe('ready');
    expect(revocationCallback).not.toBeNull();

    revocationCallback?.('h1');
    expect(useAuthStore.getState().status).toBe('needs_onboarding');
    expect(mockSetLastSignedInUid).toHaveBeenCalledWith('uid-1');
  });

  it('creates a household via household-tx and enters invite_created before bootstrapping', async () => {
    mockCreateHouseholdTx.mockResolvedValueOnce(
      ok({ householdId: 'h-new', memberId: 'm-new', inviteCode: 'WXYZ23' }),
    );
    useAuthStore.setState({ uid: 'uid-1', status: 'needs_onboarding', pendingInviteCode: 'ABCD23' });

    const res = await useAuthStore.getState().createHousehold({
      name: 'Family',
      baseCurrency: 'USD',
      budgetResetDay: 15,
      displayName: 'Alex',
      avatarColor: '#3B28CC',
    });

    expect(res.ok).toBe(true);
    expect(mockCreateHouseholdTx).toHaveBeenCalledWith({
      name: 'Family',
      baseCurrency: 'USD',
      budgetResetDay: 15,
      displayName: 'Alex',
      avatarColor: '#3B28CC',
    });
    expect(mockClearPendingInviteCode).toHaveBeenCalled();
    expect(useAuthStore.getState().status).toBe('invite_created');
    expect(useAuthStore.getState().createdInviteCode).toBe('WXYZ23');

    await useAuthStore.getState().continueAfterInvite();
    expect(mockSyncBootstrap).toHaveBeenCalledWith('h-new', 'uid-1');
    expect(useAuthStore.getState().status).toBe('ready');
  });

  it('joins a household via household-tx and bootstraps into ready', async () => {
    mockJoinHouseholdByCodeTx.mockResolvedValueOnce(
      ok({ householdId: 'h-join', memberId: 'm-join' }),
    );
    useAuthStore.setState({ uid: 'uid-2', status: 'needs_onboarding', pendingInviteCode: 'WXYZ23' });

    const res = await useAuthStore.getState().joinHousehold({
      inviteCode: 'wxyz23',
      displayName: 'Sam',
      avatarColor: '#10B981',
    });

    expect(res.ok).toBe(true);
    expect(mockJoinHouseholdByCodeTx).toHaveBeenCalledWith({
      inviteCode: 'wxyz23',
      displayName: 'Sam',
      avatarColor: '#10B981',
    });
    expect(mockClearPendingInviteCode).toHaveBeenCalled();
    expect(mockSyncBootstrap).toHaveBeenCalledWith('h-join', 'uid-2');
    expect(useAuthStore.getState().status).toBe('ready');
  });

  it('routes to bootstrap_error instead of needs_onboarding when bootstrap fails with PERMISSION_DENIED cause', async () => {
    mockEnsureAuthReady.mockResolvedValueOnce(
      ok({ currentUser: { uid: 'uid-1', email: 'a@b.com', displayName: 'Alex' } }),
    );
    mockGetUserLookup.mockResolvedValueOnce({ householdId: 'h1', memberId: 'm1' });
    mockSyncBootstrap.mockResolvedValueOnce(
      err({
        code: 'PERMISSION_DENIED',
        message: 'permission-denied',
        cause: Object.assign(new Error('Missing or insufficient permissions.'), {
          code: 'firestore/permission-denied',
        }),
      }),
    );

    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().status).toBe('bootstrap_error');
    expect(useAuthStore.getState().error?.code).toBe('PERMISSION_DENIED');
  });

  it('routes to needs_onboarding when bootstrap reports membership revoked without a Firestore error cause', async () => {
    mockEnsureAuthReady.mockResolvedValueOnce(
      ok({ currentUser: { uid: 'uid-1', email: 'a@b.com', displayName: 'Alex' } }),
    );
    mockGetUserLookup.mockResolvedValueOnce({ householdId: 'h1', memberId: 'm1' });
    mockSyncBootstrap.mockResolvedValueOnce(
      err({
        code: 'PERMISSION_DENIED',
        message: 'Household membership revoked.',
      }),
    );

    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().status).toBe('needs_onboarding');
  });
});
