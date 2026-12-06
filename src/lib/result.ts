/**
 * Discriminated result type for expected failures across SQLite, Firebase init,
 * sync, and local repositories.
 */
export type Result<T, E = StorageError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export type StorageErrorCode =
  | 'VALIDATION_ERROR'
  | 'FORBIDDEN'
  | 'CONSTRAINT_ERROR'
  | 'NOT_FOUND'
  | 'MIGRATION_ERROR'
  | 'SQLITE_ERROR'
  | 'FIRESTORE_INIT_ERROR'
  | 'NETWORK_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'UNAUTHENTICATED';

export interface StorageError {
  readonly code: StorageErrorCode;
  readonly message: string;
  readonly cause?: unknown;
}

/** Construct a successful Result. */
export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

/** Construct a failed Result. */
export function err<E = StorageError>(error: E): Result<never, E> {
  return { ok: false, error };
}

/** Construct a typed StorageError failure Result. */
export function storageErr(
  code: StorageErrorCode,
  message: string,
  cause?: unknown,
): Result<never, StorageError> {
  return err({ code, message, cause });
}
