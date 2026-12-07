import { eq } from 'drizzle-orm';
import { db, type HearthDatabase } from '../../db/client';
import {
  authSessionState,
  type AuthSessionStateRow,
  type NewAuthSessionStateRow,
} from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';

const SINGLETON_ID = 1;

export type AuthSessionStatePatch = Partial<
  Omit<NewAuthSessionStateRow, 'id' | 'updatedAtMs'>
>;

/** Reads the singleton `auth_session_state` row (`id = 1`), or `null` if absent. */
export function getAuthSessionState(
  dbInstance: HearthDatabase = db,
): Result<AuthSessionStateRow | null, StorageError> {
  try {
    const row = dbInstance
      .select()
      .from(authSessionState)
      .where(eq(authSessionState.id, SINGLETON_ID))
      .get();
    return ok(row ?? null);
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : 'Failed to read auth session state';
    return storageErr('SQLITE_ERROR', message, cause);
  }
}

/** Upserts the singleton `auth_session_state` row (`id = 1`) with the given patch. */
export function upsertAuthSessionState(
  patch: AuthSessionStatePatch,
  dbInstance: HearthDatabase = db,
  nowMs: number = Date.now(),
): Result<AuthSessionStateRow, StorageError> {
  try {
    dbInstance
      .insert(authSessionState)
      .values({
        id: SINGLETON_ID,
        ...patch,
        updatedAtMs: nowMs,
      })
      .onConflictDoUpdate({
        target: authSessionState.id,
        set: {
          ...patch,
          updatedAtMs: nowMs,
        },
      })
      .run();

    const row = dbInstance
      .select()
      .from(authSessionState)
      .where(eq(authSessionState.id, SINGLETON_ID))
      .get();
    if (!row) {
      return storageErr('SQLITE_ERROR', 'Auth session state row missing after upsert');
    }
    return ok(row);
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : 'Failed to upsert auth session state';
    return storageErr('SQLITE_ERROR', message, cause);
  }
}

/** Records the currently active Firebase `uid` (or `null`) in `auth_session_state`. */
export function setLastSignedInUid(
  uid: string | null,
  dbInstance: HearthDatabase = db,
  nowMs: number = Date.now(),
): Result<AuthSessionStateRow, StorageError> {
  return upsertAuthSessionState({ lastSignedInUid: uid }, dbInstance, nowMs);
}

/** Persists the normalized email and send timestamp for an in-flight Email Magic Link. */
export function setPendingMagicLink(
  email: string,
  sentAtMs: number,
  dbInstance: HearthDatabase = db,
): Result<AuthSessionStateRow, StorageError> {
  return upsertAuthSessionState(
    {
      pendingMagicLinkEmail: email.trim().toLowerCase(),
      pendingMagicLinkSentAtMs: sentAtMs,
    },
    dbInstance,
    sentAtMs,
  );
}

/** Clears any pending Email Magic Link address and cooldown timestamp. */
export function clearPendingMagicLink(
  dbInstance: HearthDatabase = db,
  nowMs: number = Date.now(),
): Result<AuthSessionStateRow, StorageError> {
  return upsertAuthSessionState(
    {
      pendingMagicLinkEmail: null,
      pendingMagicLinkSentAtMs: null,
    },
    dbInstance,
    nowMs,
  );
}

/** Persists an incoming household invite code across sign-in or onboarding. */
export function setPendingInviteCode(
  code: string,
  receivedAtMs: number,
  dbInstance: HearthDatabase = db,
): Result<AuthSessionStateRow, StorageError> {
  return upsertAuthSessionState(
    {
      pendingInviteCode: code.trim().toUpperCase(),
      pendingInviteReceivedAtMs: receivedAtMs,
    },
    dbInstance,
    receivedAtMs,
  );
}

/** Clears any stored pending household invite code. */
export function clearPendingInviteCode(
  dbInstance: HearthDatabase = db,
  nowMs: number = Date.now(),
): Result<AuthSessionStateRow, StorageError> {
  return upsertAuthSessionState(
    {
      pendingInviteCode: null,
      pendingInviteReceivedAtMs: null,
    },
    dbInstance,
    nowMs,
  );
}
