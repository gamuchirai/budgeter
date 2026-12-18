import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import migrations from '../../drizzle/migrations';
import { ok, storageErr, type Result, type StorageError } from '../lib/result';
import { createLogger } from '../lib/logger';
import { wipeAllReceiptFiles } from '../features/receipts/files';
import * as schema from './schema';

const log = createLogger('db');

const DATABASE_NAME = 'hearth.db';

export type HearthDatabase = ExpoSQLiteDatabase<typeof schema>;

export const sqlite = openDatabaseSync(DATABASE_NAME, {
  enableChangeListener: true,
});

export const db: HearthDatabase = drizzle(sqlite, { schema });

let initPromise: Promise<Result<void, StorageError>> | null = null;
let wipeFenceHandler: (() => Promise<void>) | null = null;

/**
 * Registers the sync lifecycle fence (detach listeners, drain active sync
 * epoch, reset Zustand sync state) invoked before `wipeLocalData()` truncates SQLite.
 */
export function registerWipeFence(handler: (() => Promise<void>) | null): void {
  wipeFenceHandler = handler;
}

/**
 * Enables SQLite WAL mode, disables SQLite foreign key enforcement (referential
 * integrity is enforced in TypeScript repositories so unordered sync snapshots
 * never fail), and runs bundled Drizzle migrations.
 */
export async function initializeDatabase(
  targetDb: HearthDatabase = db,
  targetSqlite: Pick<SQLiteDatabase, 'execSync'> = sqlite,
): Promise<Result<void, StorageError>> {
  const isDefaultInstance = targetDb === db && targetSqlite === sqlite;

  if (isDefaultInstance && initPromise) {
    return initPromise;
  }

  const runInit = async (): Promise<Result<void, StorageError>> => {
    const startedAtMs = Date.now();
    try {
      targetSqlite.execSync('PRAGMA journal_mode = WAL;');
      targetSqlite.execSync('PRAGMA foreign_keys = OFF;');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Failed to configure SQLite PRAGMA';
      log.error('SQLite PRAGMA setup failed', cause, { durationMs: Date.now() - startedAtMs });
      return storageErr('SQLITE_ERROR', message, cause);
    }

    try {
      await migrate(targetDb, migrations);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Failed to run SQLite migrations';
      log.error('SQLite migration failed', cause, { durationMs: Date.now() - startedAtMs });
      return storageErr('MIGRATION_ERROR', message, cause);
    }

    log.debug('Database initialized', { durationMs: Date.now() - startedAtMs });
    return ok(undefined);
  };

  if (!isDefaultInstance) {
    return runInit();
  }

  initPromise = runInit().then((result) => {
    if (!result.ok) {
      initPromise = null;
    }
    return result;
  });

  return initPromise;
}

/**
 * Atomically truncates all 11 SQLite tables inside a single transaction.
 */
export function truncateAllTables(targetDb: HearthDatabase = db): Result<void, StorageError> {
  const startedAtMs = Date.now();
  try {
    targetDb.transaction((tx) => {
      tx.delete(schema.receipts).run();
      tx.delete(schema.transactions).run();
      tx.delete(schema.envelopeTransfers).run();
      tx.delete(schema.envelopeSplitRules).run();
      tx.delete(schema.budgets).run();
      tx.delete(schema.loans).run();
      tx.delete(schema.categories).run();
      tx.delete(schema.members).run();
      tx.delete(schema.households).run();
      tx.delete(schema.syncOutbox).run();
      tx.delete(schema.syncState).run();
      tx.delete(schema.authSessionState).run();
      tx.delete(schema.budgetAlertDismissals).run();
    });
    log.debug('Truncated all SQLite tables', { durationMs: Date.now() - startedAtMs });
    return ok(undefined);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Failed to truncate SQLite tables';
    log.error('Failed to truncate SQLite tables', cause, { durationMs: Date.now() - startedAtMs });
    return storageErr('SQLITE_ERROR', message, cause);
  }
}

/**
 * Fenced sign-out / account-switch cleanup: detaches active sync listeners and
 * awaits any in-flight sync epoch (via the registered wipe fence), then
 * atomically truncates all 11 SQLite tables.
 */
export async function wipeLocalData(
  targetDb: HearthDatabase = db,
): Promise<Result<void, StorageError>> {
  const startedAtMs = Date.now();
  try {
    if (wipeFenceHandler && targetDb === db) {
      await wipeFenceHandler();
    }
    const res = truncateAllTables(targetDb);
    if (res.ok) {
      if (targetDb === db) {
        await wipeAllReceiptFiles();
      }
      log.debug('Wiped local SQLite data', { durationMs: Date.now() - startedAtMs });
    }
    return res;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Failed to wipe local data';
    log.error('Failed to wipe local data', cause, { durationMs: Date.now() - startedAtMs });
    return storageErr('SQLITE_ERROR', message, cause);
  }
}

/** Test-only helper to reset the cached `initializeDatabase` promise. */
export function _resetDatabaseInitForTests(): void {
  initPromise = null;
}
