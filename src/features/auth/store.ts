import { onAuthStateChanged, type User } from '@react-native-firebase/auth';
import { eq } from 'drizzle-orm';
import { create } from 'zustand';
import { db, initializeDatabase, wipeLocalData } from '../../db/client';
import { syncState } from '../../db/schema';
import { ensureAuthReady } from '../../lib/firebase';
import {
  createHousehold as createHouseholdTx,
  joinHouseholdByCode as joinHouseholdByCodeTx,
  type CreateHouseholdInput,
  type JoinHouseholdByCodeInput,
} from './household-tx';
import { err, ok, type Result, type StorageError } from '../../lib/result';
import { createLogger, diagnoseError } from '../../lib/logger';
import { getHousehold } from '../households/repository';
import { getActiveMemberByUserId } from '../members/repository';
import { syncEngine } from '../sync/engine';
import { createFirestoreSyncGateway } from '../sync/firestore-gateway';
import {
  completeEmailMagicLink,
  requestEmailMagicLink,
  signInWithGoogle,
  signOutAll,
} from './auth-service';
import { type AuthError } from './errors';
import {
  clearPendingInviteCode,
  clearPendingMagicLink,
  getAuthSessionState,
  setLastSignedInUid,
  setPendingInviteCode,
} from './session-repository';

export type AuthStatus =
  | 'initializing'
  | 'db_error'
  | 'signed_out'
  | 'needs_onboarding'
  | 'invite_created'
  | 'bootstrapping'
  | 'bootstrap_error'
  | 'ready';

export const INVITE_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

export interface AuthState {
  status: AuthStatus;
  uid: string | null;
  email: string | null;
  displayName: string | null;
  householdId: string | null;
  memberId: string | null;
  createdInviteCode: string | null;
  pendingInviteCode: string | null;
  error: AuthError | StorageError | null;
  isBusy: boolean;
  initialize: () => Promise<void>;
  signInWithGoogle: () => Promise<Result<void, AuthError>>;
  sendMagicLink: (email: string) => Promise<Result<{ email: string; sentAtMs: number }, AuthError>>;
  completeMagicLink: (url: string, email?: string) => Promise<Result<void, AuthError>>;
  createHousehold: (input: CreateHouseholdInput) => Promise<Result<void, AuthError>>;
  joinHousehold: (input: JoinHouseholdByCodeInput) => Promise<Result<void, AuthError>>;
  continueAfterInvite: () => Promise<void>;
  retryBootstrap: () => Promise<void>;
  setPendingInvite: (code: string) => void;
  clearError: () => void;
  signOut: () => Promise<void>;
  wipeAndSignOut: () => Promise<void>;
  _resetForTests: () => void;
}

const INITIAL_STATE = {
  status: 'initializing' as AuthStatus,
  uid: null as string | null,
  email: null as string | null,
  displayName: null as string | null,
  householdId: null as string | null,
  memberId: null as string | null,
  createdInviteCode: null as string | null,
  pendingInviteCode: null as string | null,
  error: null as AuthError | StorageError | null,
  isBusy: false,
};

let authUnsubscribe: (() => void) | null = null;
let revocationUnsubscribe: (() => void) | null = null;
let isSigningOut = false;

const log = createLogger('auth');

const USER_LOOKUP_RETRY_DELAYS_MS = [300, 900] as const;

function isTransientLookupError(cause: unknown): boolean {
  const diag = diagnoseError(cause);
  return diag.category === 'offline_or_unreachable' || diag.category === 'timeout';
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getUserLookupWithRetry(
  gateway: Awaited<ReturnType<typeof createFirestoreSyncGateway>>,
  uid: string,
): Promise<Awaited<ReturnType<typeof gateway.getUserLookup>>> {
  let attempt = 0;
  while (true) {
    try {
      return await gateway.getUserLookup(uid);
    } catch (cause) {
      if (!isTransientLookupError(cause) || attempt >= USER_LOOKUP_RETRY_DELAYS_MS.length) {
        throw cause;
      }
      const delayMs = USER_LOOKUP_RETRY_DELAYS_MS[attempt];
      const diag = diagnoseError(cause);
      log.warn('Household lookup hit transient error, retrying', {
        attempt: attempt + 1,
        delayMs,
        category: diag.category,
        rawCode: diag.rawCode,
      });
      attempt += 1;
      await waitMs(delayMs);
    }
  }
}

function hasCompleteLocalBootstrap(): boolean {
  try {
    const row = db
      .select()
      .from(syncState)
      .where(eq(syncState.key, 'bootstrap'))
      .get();
    return row?.bootstrapComplete === true;
  } catch {
    return false;
  }
}

export const useAuthStore = create<AuthState>((set, get) => {
  async function bootstrapAndEnterReady(
    householdId: string,
    uid: string,
    memberId: string | null,
  ): Promise<void> {
    set({ status: 'bootstrapping', householdId, memberId, error: null });
    log.state('Household bootstrap started', { householdId });
    const res = await syncEngine.bootstrap(householdId, uid);
    if (!res.ok) {
      const diag = diagnoseError(res.error.cause ?? res.error);
      if (res.error.code === 'PERMISSION_DENIED' && !res.error.cause) {
        log.warn('Household bootstrap membership revoked, routing to onboarding', {
          householdId,
          category: diag.category,
          rawCode: diag.rawCode,
          diagnosis: diag.diagnosis,
        });
        setLastSignedInUid(uid);
        set({
          status: 'needs_onboarding',
          householdId: null,
          memberId: null,
          error: null,
        });
        return;
      }
      log.error('Household bootstrap failed', res.error.cause ?? res.error, {
        householdId,
        code: res.error.code,
        category: diag.category,
        rawCode: diag.rawCode,
        diagnosis: diag.diagnosis,
      });
      set({ status: 'bootstrap_error', error: res.error });
      return;
    }

    await syncEngine.startListeners(householdId, uid);
    log.state('Auth status resolved', { status: 'ready', householdId });
    set({ status: 'ready', householdId, memberId, error: null });
  }

  async function resolveAuthenticatedUser(
    user: User,
    options: { allowOfflineFastPath: boolean },
  ): Promise<void> {
    const sessionRes = getAuthSessionState();
    const session = sessionRes.ok ? sessionRes.value : null;
    const preservedInvite = session?.pendingInviteCode ?? get().pendingInviteCode;
    const preservedInviteAt = session?.pendingInviteReceivedAtMs ?? Date.now();

    const uidMismatch =
      session?.lastSignedInUid != null && session.lastSignedInUid !== user.uid;

    if (uidMismatch) {
      log.state('UID mismatch detected, wiping local data');
      await wipeLocalData();
      if (preservedInvite && INVITE_CODE_REGEX.test(preservedInvite)) {
        setPendingInviteCode(preservedInvite, preservedInviteAt);
      }
    }

    clearPendingMagicLink();
    setLastSignedInUid(user.uid);

    const activeInvite =
      preservedInvite && INVITE_CODE_REGEX.test(preservedInvite) ? preservedInvite : null;

    set({
      uid: user.uid,
      email: user.email ?? null,
      displayName: user.displayName ?? null,
      pendingInviteCode: activeInvite,
    });

    if (options.allowOfflineFastPath && !uidMismatch && session?.lastSignedInUid === user.uid) {
      const memberRes = getActiveMemberByUserId(user.uid);
      const member = memberRes.ok ? memberRes.value : null;
      const householdRes = member ? getHousehold(member.householdId) : null;
      const household = householdRes?.ok ? householdRes.value : null;
      const bootstrapComplete = hasCompleteLocalBootstrap();

      if (member && household && bootstrapComplete) {
        log.state('Auth offline fast path ready', { householdId: household.id });
        set({
          status: 'ready',
          householdId: household.id,
          memberId: member.id,
          error: null,
        });
        syncEngine.recoverStaleInFlight();
        void syncEngine.startListeners(household.id, user.uid);
        void syncEngine.pullAndFlush(household.id, user.uid);
        return;
      }

      log.debug('Offline fast path skipped, querying Firestore', {
        hasMember: Boolean(member),
        hasHousehold: Boolean(household),
        bootstrapComplete,
      });
    } else {
      log.debug('Offline fast path bypassed, querying Firestore', {
        allowOfflineFastPath: options.allowOfflineFastPath,
        uidMismatch,
        hasMatchingLastUid: session?.lastSignedInUid === user.uid,
      });
    }

    let step: 'init_firestore' | 'read_user_doc' | 'bootstrap_sync' = 'init_firestore';
    try {
      const gateway = await createFirestoreSyncGateway();
      step = 'read_user_doc';
      const lookup = await getUserLookupWithRetry(gateway, user.uid);
      if (!lookup) {
        log.state('Auth status resolved', { status: 'needs_onboarding' });
        set({
          status: 'needs_onboarding',
          householdId: null,
          memberId: null,
          error: null,
        });
        return;
      }
      step = 'bootstrap_sync';
      await bootstrapAndEnterReady(lookup.householdId, user.uid, lookup.memberId);
    } catch (cause) {
      const diag = diagnoseError(cause);
      const message =
        cause instanceof Error
          ? cause.message
          : typeof cause === 'object' && cause !== null && 'message' in cause
            ? String((cause as { message: unknown }).message)
            : 'Unable to check your household status. Please try again.';
      log.error('Household lookup failed during auth resolution', cause, {
        step,
        category: diag.category,
        rawCode: diag.rawCode,
        diagnosis: diag.diagnosis,
        useEmulator: process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === 'true',
        emulatorHostOverride: process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST?.trim() || null,
      });
      set({
        status: 'bootstrap_error',
        error: { code: 'network_error', message, cause },
      });
    }
  }

  return {
    ...INITIAL_STATE,

    async initialize(): Promise<void> {
      log.state('Auth initialize started');
      set({ status: 'initializing', error: null });

      const dbRes = await initializeDatabase();
      if (!dbRes.ok) {
        log.error('Database initialization failed', dbRes.error, { code: dbRes.error.code });
        set({ status: 'db_error', error: dbRes.error });
        return;
      }

      const authRes = await ensureAuthReady();
      if (!authRes.ok) {
        log.error('Firebase auth initialization failed', authRes.error, {
          code: authRes.error.code,
        });
        set({ status: 'bootstrap_error', error: authRes.error });
        return;
      }

      if (!revocationUnsubscribe) {
        revocationUnsubscribe = syncEngine.onMembershipRevoked((householdId) => {
          log.warn('Household membership revoked', { householdId });
          const currentUid = get().uid;
          if (currentUid) {
            setLastSignedInUid(currentUid);
            set({
              status: 'needs_onboarding',
              householdId: null,
              memberId: null,
              createdInviteCode: null,
              error: null,
            });
          } else {
            set({ ...INITIAL_STATE, status: 'signed_out' });
          }
        });
      }

      if (!authUnsubscribe) {
        authUnsubscribe = onAuthStateChanged(authRes.value, (nextUser) => {
          if (nextUser === null && !isSigningOut) {
            const currentStatus = get().status;
            if (currentStatus !== 'initializing' && currentStatus !== 'signed_out') {
              log.state('Firebase auth user signed out remotely', { previousStatus: currentStatus });
              void get().wipeAndSignOut();
            }
          }
        });
      }

      const sessionRes = getAuthSessionState();
      const pendingInviteCode =
        sessionRes.ok && sessionRes.value?.pendingInviteCode
          ? sessionRes.value.pendingInviteCode
          : null;

      const currentUser = authRes.value.currentUser;
      if (!currentUser) {
        log.state('Auth status resolved', {
          status: 'signed_out',
          hasPendingInvite: Boolean(pendingInviteCode),
        });
        set({
          ...INITIAL_STATE,
          status: 'signed_out',
          pendingInviteCode,
        });
        return;
      }

      await resolveAuthenticatedUser(currentUser, { allowOfflineFastPath: true });
    },

    async signInWithGoogle(): Promise<Result<void, AuthError>> {
      set({ isBusy: true, error: null });
      const res = await signInWithGoogle();
      if (!res.ok) {
        if (res.error.code === 'cancelled') {
          log.state('Google sign-in cancelled by user');
        } else {
          log.warn('Google sign-in failed', { code: res.error.code });
        }
        set({ isBusy: false, error: res.error.code === 'cancelled' ? null : res.error });
        return res;
      }
      log.state('Google sign-in succeeded');
      await resolveAuthenticatedUser(res.value, { allowOfflineFastPath: false });
      set({ isBusy: false });
      return ok(undefined);
    },

    async sendMagicLink(
      email: string,
    ): Promise<Result<{ email: string; sentAtMs: number }, AuthError>> {
      set({ isBusy: true, error: null });
      const res = await requestEmailMagicLink(email);
      if (!res.ok) {
        log.warn('Magic link request failed', { code: res.error.code });
      } else {
        log.state('Magic link sent', { email: res.value.email });
      }
      set({ isBusy: false, error: res.ok ? null : res.error });
      return res;
    },

    async completeMagicLink(url: string, email?: string): Promise<Result<void, AuthError>> {
      set({ isBusy: true, error: null });
      try {
        const res = await completeEmailMagicLink(url, email);
        if (!res.ok) {
          log.warn('Magic link completion failed', { code: res.error.code, url });
          set({ isBusy: false, error: res.error });
          return res;
        }
        log.state('Magic link verified', { email: res.value.email ?? email });
        await resolveAuthenticatedUser(res.value, { allowOfflineFastPath: false });
        set({ isBusy: false });
        return ok(undefined);
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : 'Unable to complete sign-in. Please try again.';
        const authError: AuthError = { code: 'unknown', message, cause };
        log.error('Magic link completion threw unexpectedly', cause, { url });
        set({ isBusy: false, error: authError });
        return err(authError);
      }
    },

    async createHousehold(input: CreateHouseholdInput): Promise<Result<void, AuthError>> {
      set({ isBusy: true, error: null });
      const res = await createHouseholdTx(input);
      if (!res.ok) {
        log.warn('Create household failed', { code: res.error.code });
        set({ isBusy: false, error: res.error });
        return res;
      }
      clearPendingInviteCode();
      log.state('Household created, invite ready', {
        householdId: res.value.householdId,
        inviteCode: res.value.inviteCode,
      });
      set({
        isBusy: false,
        status: 'invite_created',
        householdId: res.value.householdId,
        memberId: res.value.memberId,
        createdInviteCode: res.value.inviteCode,
        pendingInviteCode: null,
        error: null,
      });
      return ok(undefined);
    },

    async joinHousehold(input: JoinHouseholdByCodeInput): Promise<Result<void, AuthError>> {
      const uid = get().uid;
      if (!uid) {
        const errResult: AuthError = {
          code: 'unauthenticated',
          message: 'Please sign in before joining a household.',
        };
        log.warn('Join household rejected: unauthenticated');
        set({ error: errResult });
        return { ok: false, error: errResult };
      }

      set({ isBusy: true, error: null });
      const res = await joinHouseholdByCodeTx(input);
      if (!res.ok) {
        log.warn('Join household failed', { code: res.error.code, inviteCode: input.inviteCode });
        set({ isBusy: false, error: res.error });
        return res;
      }
      clearPendingInviteCode();
      log.state('Joined household', { householdId: res.value.householdId });
      set({
        isBusy: false,
        pendingInviteCode: null,
        error: null,
      });
      await bootstrapAndEnterReady(res.value.householdId, uid, res.value.memberId);
      return ok(undefined);
    },

    async continueAfterInvite(): Promise<void> {
      const { householdId, uid, memberId } = get();
      if (!householdId || !uid) {
        return;
      }
      set({ createdInviteCode: null });
      await bootstrapAndEnterReady(householdId, uid, memberId);
    },

    async retryBootstrap(): Promise<void> {
      const { householdId, uid, memberId } = get();
      log.state('Retrying household bootstrap', { householdId });
      set({ isBusy: true, error: null });
      try {
        if (householdId && uid) {
          await bootstrapAndEnterReady(householdId, uid, memberId);
          return;
        }
        await get().initialize();
      } finally {
        set({ isBusy: false });
      }
    },

    setPendingInvite(code: string): void {
      const normalized = code.trim().toUpperCase();
      if (!INVITE_CODE_REGEX.test(normalized)) {
        log.warn('Ignored invalid invite code', { inviteCode: code });
        return;
      }
      setPendingInviteCode(normalized, Date.now());
      log.state('Pending invite code saved', { inviteCode: normalized });
      set({ pendingInviteCode: normalized });
    },

    clearError(): void {
      set({ error: null });
    },

    async signOut(): Promise<void> {
      await get().wipeAndSignOut();
    },

    async wipeAndSignOut(): Promise<void> {
      if (isSigningOut) {
        return;
      }
      isSigningOut = true;
      log.state('Wiping local data and signing out');
      try {
        set({ isBusy: true });
        await signOutAll();
        await wipeLocalData();
        set({ ...INITIAL_STATE, status: 'signed_out' });
      } finally {
        isSigningOut = false;
      }
    },

    _resetForTests(): void {
      if (authUnsubscribe) {
        authUnsubscribe();
        authUnsubscribe = null;
      }
      if (revocationUnsubscribe) {
        revocationUnsubscribe();
        revocationUnsubscribe = null;
      }
      isSigningOut = false;
      set({ ...INITIAL_STATE });
    },
  };
});
