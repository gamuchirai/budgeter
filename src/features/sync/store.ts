import { count, eq, inArray } from 'drizzle-orm';
import { create } from 'zustand';
import { db, type HearthDatabase } from '../../db/client';
import { syncOutbox, syncState } from '../../db/schema';
import { createLogger } from '../../lib/logger';

const log = createLogger('sync');

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'paused_auth' | 'error';

export interface SyncStoreState {
  readonly syncStatus: SyncStatus;
  readonly pendingCount: number;
  readonly failedCount: number;
  readonly lastSyncedAtMs: number | null;
  readonly lastError: string | null;
  setSyncStatus: (status: SyncStatus, lastError?: string | null) => void;
  setLastSyncedAtMs: (lastSyncedAtMs: number | null) => void;
  refreshCountsFromDb: (dbInstance?: HearthDatabase) => void;
  reset: () => void;
}

const INITIAL_STATE = {
  syncStatus: 'idle' as SyncStatus,
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAtMs: null as number | null,
  lastError: null as string | null,
};

/**
 * Reactive Zustand sync state derived from `sync_outbox` counts and `sync_state`.
 */
export const useSyncStore = create<SyncStoreState>((set, get) => ({
  ...INITIAL_STATE,

  setSyncStatus: (syncStatus, lastError = null) => {
    const prev = get();
    if (prev.syncStatus !== syncStatus || prev.lastError !== lastError) {
      if (syncStatus === 'error') {
        log.warn('Sync status changed to error', {
          from: prev.syncStatus,
          to: syncStatus,
          lastError,
        });
      } else {
        log.state('Sync status changed', {
          from: prev.syncStatus,
          to: syncStatus,
          lastError,
        });
      }
    }
    set(() => ({
      syncStatus,
      lastError,
    }));
  },

  setLastSyncedAtMs: (lastSyncedAtMs) =>
    set(() => ({
      lastSyncedAtMs,
    })),

  refreshCountsFromDb: (dbInstance: HearthDatabase = db) => {
    const pendingRow = dbInstance
      .select({ value: count() })
      .from(syncOutbox)
      .where(inArray(syncOutbox.status, ['pending', 'in_flight']))
      .get();

    const failedRow = dbInstance
      .select({ value: count() })
      .from(syncOutbox)
      .where(eq(syncOutbox.status, 'failed'))
      .get();

    const stateRows = dbInstance.select().from(syncState).all();
    let maxSyncedAt: number | null = null;
    for (const row of stateRows) {
      if (row.lastSyncedAtMs !== null) {
        maxSyncedAt =
          maxSyncedAt === null ? row.lastSyncedAtMs : Math.max(maxSyncedAt, row.lastSyncedAtMs);
      }
    }

    set(() => ({
      pendingCount: Number(pendingRow?.value ?? 0),
      failedCount: Number(failedRow?.value ?? 0),
      lastSyncedAtMs: maxSyncedAt,
    }));
  },

  reset: () => set(() => ({ ...INITIAL_STATE })),
}));
