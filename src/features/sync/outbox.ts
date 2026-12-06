import type { HearthDatabase } from '../../db/client';
import { syncOutbox } from '../../db/schema';
import { storageErr, type Result, type StorageError } from '../../lib/result';
import { generateUuid } from '../../lib/uuid';
import type { EntityType } from './schemas';

export type OutboxOp = 'upsert' | 'delete';
export type SqliteTransaction = Parameters<Parameters<HearthDatabase['transaction']>[0]>[0];
export type SqliteExecutor = HearthDatabase | SqliteTransaction;

export interface EnqueueOutboxParams {
  readonly entityType: EntityType;
  readonly entityId: string;
  readonly householdId: string;
  readonly op: OutboxOp;
  readonly payload: unknown;
  readonly clientUpdatedAtMs: number;
  readonly nowMs?: number;
}

/**
 * Ensures every local create, edit, or soft delete strictly advances
 * `updatedAtMs` even if multiple edits happen within the same millisecond.
 */
export function nextMonotonicTimestamp(
  existingUpdatedAtMs: number | null | undefined,
  nowMs: number = Date.now(),
): number {
  return Math.max(nowMs, (existingUpdatedAtMs ?? 0) + 1);
}

/**
 * Enqueues a `sync_outbox` row inside the caller's active SQLite transaction.
 */
export function enqueueOutbox(
  tx: SqliteExecutor,
  params: EnqueueOutboxParams,
): string {
  const id = generateUuid();
  const createdAtMs = params.nowMs ?? params.clientUpdatedAtMs;

  tx.insert(syncOutbox)
    .values({
      id,
      entityType: params.entityType,
      entityId: params.entityId,
      householdId: params.householdId,
      op: params.op,
      payloadJson: JSON.stringify(params.payload),
      clientUpdatedAtMs: params.clientUpdatedAtMs,
      attempts: 0,
      status: 'pending',
      lastError: null,
      nextRetryAtMs: null,
      createdAtMs,
    })
    .run();

  return id;
}

/**
 * Maps SQLite/Drizzle thrown errors into typed `StorageError` values without
 * logging sensitive user financial fields.
 */
export function toStorageFailure(cause: unknown, fallbackMessage: string): Result<never, StorageError> {
  const message = cause instanceof Error ? cause.message : fallbackMessage;
  if (
    message.includes('UNIQUE constraint failed') ||
    message.includes('SQLITE_CONSTRAINT')
  ) {
    return storageErr('CONSTRAINT_ERROR', message, cause);
  }
  return storageErr('SQLITE_ERROR', message, cause);
}
