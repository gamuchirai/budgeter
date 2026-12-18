import { and, asc, eq, inArray, isNull, lte, ne } from 'drizzle-orm';
import { AppState, type AppStateStatus } from 'react-native';
import { db, registerWipeFence, truncateAllTables, type HearthDatabase } from '../../db/client';
import {
  budgets,
  categories,
  envelopeSplitRules,
  envelopeTransfers,
  households,
  loans,
  members,
  receipts,
  syncOutbox,
  syncState,
  transactions,
  type SyncOutboxRow,
} from '../../db/schema';
import { err, ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { createLogger, diagnoseError } from '../../lib/logger';
import {
  createFirestoreSyncGateway,
  type RemoteBatchOperation,
  type RemoteDocumentRecord,
  type SyncCollectionName,
  type SyncRemoteGateway,
} from './firestore-gateway';
import {
  budgetDocSchema,
  categoryDocSchema,
  envelopeSplitRuleDocSchema,
  envelopeTransferDocSchema,
  extractServerUpdatedAtMs,
  householdClientUpdatePayloadSchema,
  householdDocSchema,
  loanDocSchema,
  memberClientUpdatePayloadSchema,
  memberDocSchema,
  stripReceiptLocalFields,
  syncedReceiptDocSchema,
  transactionDocSchema,
  type EntityType,
} from './schemas';
import { useAppStore } from '../../store/app-store';
import { deleteReceiptFile } from '../receipts/files';
import { enqueueOutbox } from './outbox';
import { useSyncStore } from './store';

const log = createLogger('sync');

class RemoteValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RemoteValidationError';
  }
}

const MAX_BATCH_OPERATIONS = 500;
const BASE_RETRY_MS = 2000;
const MAX_RETRY_MS = 300_000;

export const SYNC_COLLECTIONS_ORDER: readonly SyncCollectionName[] = [
  'members',
  'categories',
  'budgets',
  'loans',
  'transactions',
  'receipts',
  'envelope_transfers',
  'envelope_split_rules',
];

const ENTITY_FLUSH_PRIORITY: Record<EntityType, number> = {
  household: 0,
  member: 1,
  category: 2,
  budget: 3,
  loan: 4,
  transaction: 5,
  receipt: 6,
  envelope_transfer: 7,
  envelope_split_rule: 8,
};

type ClassifiedRemoteError = 'unauthenticated' | 'non_retryable' | 'offline' | 'transient';

const NON_RETRYABLE_CODES = new Set([
  'permission-denied',
  'invalid-argument',
  'failed-precondition',
  'not-found',
]);

const OFFLINE_CODES = new Set(['unavailable', 'network-request-failed']);

/** Extracts normalized Firebase error code (stripping `firestore/` prefix if present). */
export function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const raw = String((error as { code: unknown }).code).toLowerCase();
    return raw.includes('/') ? raw.slice(raw.indexOf('/') + 1) : raw;
  }
  return '';
}

export function classifyRemoteError(error: unknown): ClassifiedRemoteError {
  const code = extractErrorCode(error);
  if (code === 'unauthenticated') {
    return 'unauthenticated';
  }
  if (NON_RETRYABLE_CODES.has(code)) {
    return 'non_retryable';
  }
  if (OFFLINE_CODES.has(code)) {
    return 'offline';
  }
  if (error instanceof Error && /network|offline|unavailable/i.test(error.message)) {
    return 'offline';
  }
  return 'transient';
}

export function computeNextRetryAtMs(attemptsSoFar: number, nowMs: number = Date.now()): number {
  const exponent = Math.max(0, attemptsSoFar);
  const delay = Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** exponent);
  return nowMs + delay;
}

function sanitizeErrorMessage(error: unknown): string {
  const code = extractErrorCode(error);
  if (code) {
    return code;
  }
  if (error instanceof Error) {
    return error.message.slice(0, 160);
  }
  return 'unknown_sync_error';
}

interface CoalescedOutboxItem {
  readonly winningRow: SyncOutboxRow;
  readonly coalescedIds: readonly string[];
  readonly operation: RemoteBatchOperation;
  readonly parentKeys: readonly string[];
}

function entityKey(entityType: EntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}

function extractParentKeys(
  entityType: EntityType,
  householdId: string,
  payload: Record<string, unknown>,
): string[] {
  switch (entityType) {
    case 'household':
      return [];
    case 'member':
    case 'category':
    case 'loan':
      return [entityKey('household', householdId)];
    case 'budget': {
      const keys = [entityKey('household', householdId)];
      if (typeof payload.categoryId === 'string') {
        keys.push(entityKey('category', payload.categoryId));
      }
      return keys;
    }
    case 'transaction': {
      const keys = [entityKey('household', householdId)];
      if (typeof payload.memberId === 'string') {
        keys.push(entityKey('member', payload.memberId));
      }
      if (typeof payload.createdByMemberId === 'string') {
        keys.push(entityKey('member', payload.createdByMemberId));
      }
      if (typeof payload.categoryId === 'string') {
        keys.push(entityKey('category', payload.categoryId));
      }
      if (typeof payload.loanId === 'string') {
        keys.push(entityKey('loan', payload.loanId));
      }
      return keys;
    }
    case 'receipt': {
      const keys = [entityKey('household', householdId)];
      if (typeof payload.transactionId === 'string') {
        keys.push(entityKey('transaction', payload.transactionId));
      }
      return keys;
    }
    case 'envelope_transfer': {
      const keys = [entityKey('household', householdId)];
      if (typeof payload.memberId === 'string') {
        keys.push(entityKey('member', payload.memberId));
      }
      if (typeof payload.fromCategoryId === 'string') {
        keys.push(entityKey('category', payload.fromCategoryId));
      }
      if (typeof payload.toCategoryId === 'string') {
        keys.push(entityKey('category', payload.toCategoryId));
      }
      return keys;
    }
    case 'envelope_split_rule': {
      const keys = [entityKey('household', householdId)];
      if (typeof payload.categoryId === 'string') {
        keys.push(entityKey('category', payload.categoryId));
      }
      return keys;
    }
  }
}

function buildOperationForOutboxRow(row: SyncOutboxRow): {
  operation: RemoteBatchOperation;
  parentKeys: string[];
} {
  const parsedJson: unknown = JSON.parse(row.payloadJson);
  let data: Record<string, unknown>;
  let mode: 'update' | 'set' = 'set';

  switch (row.entityType) {
    case 'household': {
      mode = 'update';
      data = householdClientUpdatePayloadSchema.parse(parsedJson);
      break;
    }
    case 'member': {
      mode = 'update';
      data = memberClientUpdatePayloadSchema.parse(parsedJson);
      break;
    }
    case 'category': {
      data = categoryDocSchema.parse(parsedJson);
      break;
    }
    case 'budget': {
      data = budgetDocSchema.parse(parsedJson);
      break;
    }
    case 'loan': {
      data = loanDocSchema.parse(parsedJson);
      break;
    }
    case 'transaction': {
      data = transactionDocSchema.parse(parsedJson);
      break;
    }
    case 'receipt': {
      data = stripReceiptLocalFields(syncedReceiptDocSchema.parse(parsedJson));
      break;
    }
    case 'envelope_transfer': {
      data = envelopeTransferDocSchema.parse(parsedJson);
      break;
    }
    case 'envelope_split_rule': {
      data = envelopeSplitRuleDocSchema.parse(parsedJson);
      break;
    }
  }

  return {
    operation: {
      entityType: row.entityType,
      entityId: row.entityId,
      householdId: row.householdId,
      outboxId: row.id,
      mode,
      data,
    },
    parentKeys: extractParentKeys(row.entityType, row.householdId, data),
  };
}

export interface SyncEngineDependencies {
  readonly db?: HearthDatabase;
  readonly getGateway?: () => Promise<SyncRemoteGateway>;
  readonly now?: () => number;
  readonly onDataChanged?: () => void;
}

export interface SyncEngine {
  bootstrap(householdId: string, uid: string): Promise<Result<void, StorageError>>;
  pullChanges(householdId: string, uid: string): Promise<Result<void, StorageError>>;
  flushOutbox(householdId: string): Promise<Result<void, StorageError>>;
  pullAndFlush(householdId: string, uid: string): Promise<Result<void, StorageError>>;
  startListeners(householdId: string, uid: string): Promise<Result<void, StorageError>>;
  stopListeners(): void;
  wipeLocalData(): Promise<Result<void, StorageError>>;
  recoverStaleInFlight(): number;
  onMembershipRevoked(listener: (householdId: string) => void): () => void;
}

/**
 * Creates a self-contained sync engine instance bound to SQLite and a remote
 * Firestore gateway.
 */
export function createSyncEngine(deps: SyncEngineDependencies = {}): SyncEngine {
  const dbInstance = deps.db ?? db;
  const getGateway = deps.getGateway ?? createFirestoreSyncGateway;
  const now = deps.now ?? Date.now;

  let epoch = 0;
  let activeLock: Promise<void> = Promise.resolve();
  let listenerUnsubscribes: (() => void)[] = [];
  let appStateSubscription: { remove: () => void } | null = null;
  let activeContext: { householdId: string; uid: string } | null = null;
  const membershipRevokedListeners = new Set<(householdId: string) => void>();

  function notifyDataChanged(): void {
    if (!deps.onDataChanged) return;
    try {
      deps.onDataChanged();
    } catch {
      // Data-change listeners must never crash sync operations.
    }
  }

  function notifyMembershipRevoked(householdId: string): void {
    for (const listener of membershipRevokedListeners) {
      try {
        listener(householdId);
      } catch {
        // Never throw from revocation callbacks back into sync loops.
      }
    }
  }

  function enqueueLocked<T>(fn: (capturedEpoch: number) => Promise<T>): Promise<T> {
    const capturedEpoch = epoch;
    const next = activeLock.then(() => fn(capturedEpoch));
    activeLock = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function stopListenersInternal(): void {
    for (const unsub of listenerUnsubscribes) {
      try {
        unsub();
      } catch {
        // Ignore unsubscribe errors during teardown.
      }
    }
    listenerUnsubscribes = [];
    if (appStateSubscription) {
      try {
        appStateSubscription.remove();
      } catch {
        // Ignore AppState removal errors.
      }
      appStateSubscription = null;
    }
    activeContext = null;
  }

  function recoverStaleInFlight(): number {
    const stale = dbInstance
      .select({ id: syncOutbox.id })
      .from(syncOutbox)
      .where(eq(syncOutbox.status, 'in_flight'))
      .all();
    if (stale.length === 0) {
      return 0;
    }
    dbInstance
      .update(syncOutbox)
      .set({ status: 'pending' })
      .where(eq(syncOutbox.status, 'in_flight'))
      .run();
    useSyncStore.getState().refreshCountsFromDb(dbInstance);
    return stale.length;
  }

  function cursorKey(collectionName: SyncCollectionName): string {
    return `cursor:${collectionName}`;
  }

  function readCursorMs(collectionName: SyncCollectionName): number {
    const row = dbInstance
      .select()
      .from(syncState)
      .where(eq(syncState.key, cursorKey(collectionName)))
      .get();
    return row?.cursorMs ?? 0;
  }

  function upsertSyncStateCursor(
    key: string,
    cursorMs: number,
    lastSyncedAtMs: number,
    bootstrapComplete?: boolean,
  ): void {
    const existing = dbInstance.select().from(syncState).where(eq(syncState.key, key)).get();
    if (existing) {
      dbInstance
        .update(syncState)
        .set({
          cursorMs: Math.max(existing.cursorMs, cursorMs),
          lastSyncedAtMs,
          bootstrapComplete: bootstrapComplete ?? existing.bootstrapComplete,
        })
        .where(eq(syncState.key, key))
        .run();
    } else {
      dbInstance
        .insert(syncState)
        .values({
          key,
          cursorMs,
          lastSyncedAtMs,
          bootstrapComplete: bootstrapComplete ?? false,
          schemaVersion: 1,
        })
        .run();
    }
  }

  function mergeHouseholdDoc(raw: Record<string, unknown>): void {
    const parsed = householdDocSchema.safeParse(raw);
    if (!parsed.success) {
      throw new RemoteValidationError(
        `Invalid remote household document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
      );
    }
    const remote = parsed.data;
    dbInstance.transaction((tx) => {
      const local = tx.select().from(households).where(eq(households.id, remote.id)).get();
      if (!local) {
        tx.insert(households).values(remote).run();
        return;
      }
      if (remote.updatedAtMs > local.updatedAtMs) {
        tx.update(households)
          .set({
            name: remote.name,
            baseCurrency: remote.baseCurrency,
            budgetResetDay: remote.budgetResetDay,
            inviteCode: remote.inviteCode,
            inviteCodeUpdatedAtMs: remote.inviteCodeUpdatedAtMs,
            envelopeModeEnabledAtMs: remote.envelopeModeEnabledAtMs,
            loanEnvelopeCategoryId: remote.loanEnvelopeCategoryId,
            updatedAtMs: remote.updatedAtMs,
            deletedAtMs: remote.deletedAtMs,
          })
          .where(eq(households.id, remote.id))
          .run();

        tx.delete(syncOutbox)
          .where(
            and(
              eq(syncOutbox.entityType, 'household'),
              eq(syncOutbox.entityId, remote.id),
              lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
            ),
          )
          .run();
      }
    });
  }

  function compareReceiptVersion(
    a: { readonly updatedAtMs: number; readonly createdAtMs: number; readonly id: string },
    b: { readonly updatedAtMs: number; readonly createdAtMs: number; readonly id: string },
  ): number {
    if (a.updatedAtMs !== b.updatedAtMs) {
      return a.updatedAtMs - b.updatedAtMs;
    }
    if (a.createdAtMs !== b.createdAtMs) {
      return a.createdAtMs - b.createdAtMs;
    }
    return a.id.localeCompare(b.id);
  }

  function mergeCollectionDocs(
    collectionName: SyncCollectionName,
    docs: readonly RemoteDocumentRecord[],
  ): number {
    let maxServerUpdatedAtMs = 0;
    const filesToDeleteAfterCommit: string[] = [];

    dbInstance.transaction((tx) => {
      for (const docRecord of docs) {
        const serverMs = extractServerUpdatedAtMs(docRecord.data.serverUpdatedAt);
        if (serverMs !== null) {
          maxServerUpdatedAtMs = Math.max(maxServerUpdatedAtMs, serverMs);
        }

        const rawWithId = { ...docRecord.data, id: docRecord.id };

        if (collectionName === 'members') {
          const parsed = memberDocSchema.safeParse(rawWithId);
          if (!parsed.success) {
            throw new RemoteValidationError(
              `Invalid remote member document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
            );
          }
          const remote = parsed.data;
          const local = tx.select().from(members).where(eq(members.id, remote.id)).get();
          if (!local) {
            tx.insert(members).values(remote).run();
          } else if (remote.updatedAtMs > local.updatedAtMs) {
            tx.update(members)
              .set({
                householdId: remote.householdId,
                userId: remote.userId,
                displayName: remote.displayName,
                avatarColor: remote.avatarColor,
                role: remote.role,
                alert80PctEnabled: remote.alert80PctEnabled,
                billDueAlertsEnabled: remote.billDueAlertsEnabled,
                updatedAtMs: remote.updatedAtMs,
                deletedAtMs: remote.deletedAtMs,
              })
              .where(eq(members.id, remote.id))
              .run();
            tx.delete(syncOutbox)
              .where(
                and(
                  eq(syncOutbox.entityType, 'member'),
                  eq(syncOutbox.entityId, remote.id),
                  lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                ),
              )
              .run();
          }
        } else if (collectionName === 'categories') {
          const parsed = categoryDocSchema.safeParse(rawWithId);
          if (!parsed.success) {
            throw new RemoteValidationError(
              `Invalid remote category document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
            );
          }
          const remote = parsed.data;
          const local = tx.select().from(categories).where(eq(categories.id, remote.id)).get();
          if (!local) {
            tx.insert(categories).values(remote).run();
          } else if (remote.updatedAtMs > local.updatedAtMs) {
            tx.update(categories)
              .set({
                name: remote.name,
                kind: remote.kind,
                icon: remote.icon,
                colorToken: remote.colorToken,
                isDefault: remote.isDefault,
                isLoanEnvelope: remote.isLoanEnvelope,
                sortOrder: remote.sortOrder,
                updatedAtMs: remote.updatedAtMs,
                deletedAtMs: remote.deletedAtMs,
              })
              .where(eq(categories.id, remote.id))
              .run();
            tx.delete(syncOutbox)
              .where(
                and(
                  eq(syncOutbox.entityType, 'category'),
                  eq(syncOutbox.entityId, remote.id),
                  lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                ),
              )
              .run();
          }
        } else if (collectionName === 'budgets') {
          const parsed = budgetDocSchema.safeParse(rawWithId);
          if (!parsed.success) {
            throw new RemoteValidationError(
              `Invalid remote budget document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
            );
          }
          const remote = parsed.data;
          const local = tx.select().from(budgets).where(eq(budgets.id, remote.id)).get();
          if (!local) {
            tx.insert(budgets).values(remote).run();
          } else {
            const minCreatedAtMs = Math.min(local.createdAtMs, remote.createdAtMs);
            if (remote.updatedAtMs > local.updatedAtMs) {
              tx.update(budgets)
                .set({
                  limitCents: remote.limitCents,
                  createdAtMs: minCreatedAtMs,
                  updatedAtMs: remote.updatedAtMs,
                  deletedAtMs: remote.deletedAtMs,
                })
                .where(eq(budgets.id, remote.id))
                .run();
              tx.delete(syncOutbox)
                .where(
                  and(
                    eq(syncOutbox.entityType, 'budget'),
                    eq(syncOutbox.entityId, remote.id),
                    lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                  ),
                )
                .run();
            } else if (minCreatedAtMs < local.createdAtMs) {
              tx.update(budgets)
                .set({ createdAtMs: minCreatedAtMs })
                .where(eq(budgets.id, remote.id))
                .run();
              const outboxRows = tx
                .select()
                .from(syncOutbox)
                .where(and(eq(syncOutbox.entityType, 'budget'), eq(syncOutbox.entityId, remote.id)))
                .all();
              for (const outboxRow of outboxRows) {
                try {
                  const payload = JSON.parse(outboxRow.payloadJson) as Record<string, unknown>;
                  if (typeof payload.createdAtMs === 'number' && payload.createdAtMs > minCreatedAtMs) {
                    payload.createdAtMs = minCreatedAtMs;
                    tx.update(syncOutbox)
                      .set({ payloadJson: JSON.stringify(payload) })
                      .where(eq(syncOutbox.id, outboxRow.id))
                      .run();
                  }
                } catch {
                  // Ignore malformed outbox payloads
                }
              }
            }
          }
        } else if (collectionName === 'loans') {
          const parsed = loanDocSchema.safeParse(rawWithId);
          if (!parsed.success) {
            throw new RemoteValidationError(
              `Invalid remote loan document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
            );
          }
          const remote = parsed.data;
          const local = tx.select().from(loans).where(eq(loans.id, remote.id)).get();
          if (!local) {
            tx.insert(loans).values(remote).run();
          } else if (remote.updatedAtMs > local.updatedAtMs) {
            tx.update(loans)
              .set({
                name: remote.name,
                lender: remote.lender,
                icon: remote.icon,
                originalPrincipalCents: remote.originalPrincipalCents,
                interestRateBps: remote.interestRateBps,
                minimumPaymentCents: remote.minimumPaymentCents,
                dueDayOfMonth: remote.dueDayOfMonth,
                reminderDismissedMonth: remote.reminderDismissedMonth,
                updatedAtMs: remote.updatedAtMs,
                deletedAtMs: remote.deletedAtMs,
              })
              .where(eq(loans.id, remote.id))
              .run();
            tx.delete(syncOutbox)
              .where(
                and(
                  eq(syncOutbox.entityType, 'loan'),
                  eq(syncOutbox.entityId, remote.id),
                  lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                ),
              )
              .run();
          }
        } else if (collectionName === 'transactions') {
          const parsed = transactionDocSchema.safeParse(rawWithId);
          if (!parsed.success) {
            throw new RemoteValidationError(
              `Invalid remote transaction document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
            );
          }
          const remote = parsed.data;
          const local = tx
            .select()
            .from(transactions)
            .where(eq(transactions.id, remote.id))
            .get();
          if (!local) {
            tx.insert(transactions).values(remote).run();
          } else if (remote.updatedAtMs > local.updatedAtMs) {
            tx.update(transactions)
              .set({
                memberId: remote.memberId,
                createdByMemberId: remote.createdByMemberId,
                categoryId: remote.categoryId,
                loanId: remote.loanId,
                type: remote.type,
                amountCents: remote.amountCents,
                title: remote.title,
                note: remote.note,
                occurredAtMs: remote.occurredAtMs,
                hasReceipt: remote.hasReceipt,
                updatedAtMs: remote.updatedAtMs,
                deletedAtMs: remote.deletedAtMs,
              })
              .where(eq(transactions.id, remote.id))
              .run();
            tx.delete(syncOutbox)
              .where(
                and(
                  eq(syncOutbox.entityType, 'transaction'),
                  eq(syncOutbox.entityId, remote.id),
                  lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                ),
              )
              .run();
          }
        } else if (collectionName === 'receipts') {
          const parsed = syncedReceiptDocSchema.safeParse(rawWithId);
          if (!parsed.success) {
            throw new RemoteValidationError(
              `Invalid remote receipt document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
            );
          }
          const remote = parsed.data;
          const local = tx.select().from(receipts).where(eq(receipts.id, remote.id)).get();

          if (remote.deletedAtMs !== null) {
            if (!local) {
              tx.insert(receipts)
                .values({
                  ...remote,
                  localImageUri: null,
                  ocrRawText: null,
                })
                .run();
            } else if (remote.updatedAtMs > local.updatedAtMs) {
              if (local.localImageUri) {
                filesToDeleteAfterCommit.push(local.localImageUri);
              }
              tx.update(receipts)
                .set({
                  merchant: remote.merchant,
                  purchasedAtMs: remote.purchasedAtMs,
                  currencyCode: remote.currencyCode,
                  totalCents: remote.totalCents,
                  taxCents: remote.taxCents,
                  lineItemsJson: remote.lineItemsJson,
                  storagePath: remote.storagePath,
                  localImageUri: null,
                  updatedAtMs: remote.updatedAtMs,
                  deletedAtMs: remote.deletedAtMs,
                })
                .where(eq(receipts.id, remote.id))
                .run();
              tx.delete(syncOutbox)
                .where(
                  and(
                    eq(syncOutbox.entityType, 'receipt'),
                    eq(syncOutbox.entityId, remote.id),
                    lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                  ),
                )
                .run();
            }
          } else {
            const competingActive = tx
              .select()
              .from(receipts)
              .where(
                and(
                  eq(receipts.householdId, remote.householdId),
                  eq(receipts.transactionId, remote.transactionId),
                  isNull(receipts.deletedAtMs),
                  ne(receipts.id, remote.id),
                ),
              )
              .get();

            if (competingActive && compareReceiptVersion(remote, competingActive) < 0) {
              const deleteTs = Math.max(Date.now(), remote.updatedAtMs + 1);
              const loser = {
                ...remote,
                updatedAtMs: deleteTs,
                deletedAtMs: deleteTs,
              };
              if (!local) {
                tx.insert(receipts)
                  .values({
                    ...loser,
                    localImageUri: null,
                    ocrRawText: null,
                  })
                  .run();
              } else {
                if (local.localImageUri) {
                  filesToDeleteAfterCommit.push(local.localImageUri);
                }
                tx.update(receipts)
                  .set({
                    localImageUri: null,
                    updatedAtMs: loser.updatedAtMs,
                    deletedAtMs: loser.deletedAtMs,
                  })
                  .where(eq(receipts.id, remote.id))
                  .run();
              }
              enqueueOutbox(tx, {
                entityType: 'receipt',
                entityId: loser.id,
                householdId: loser.householdId,
                op: 'delete',
                payload: stripReceiptLocalFields(loser),
                clientUpdatedAtMs: deleteTs,
              });
            } else {
              if (competingActive) {
                const deleteTs = Math.max(Date.now(), competingActive.updatedAtMs + 1);
                const loser = {
                  ...competingActive,
                  updatedAtMs: deleteTs,
                  deletedAtMs: deleteTs,
                };
                if (competingActive.localImageUri) {
                  filesToDeleteAfterCommit.push(competingActive.localImageUri);
                }
                tx.update(receipts)
                  .set({
                    localImageUri: null,
                    updatedAtMs: loser.updatedAtMs,
                    deletedAtMs: loser.deletedAtMs,
                  })
                  .where(eq(receipts.id, competingActive.id))
                  .run();
                enqueueOutbox(tx, {
                  entityType: 'receipt',
                  entityId: competingActive.id,
                  householdId: competingActive.householdId,
                  op: 'delete',
                  payload: stripReceiptLocalFields(loser),
                  clientUpdatedAtMs: deleteTs,
                });
              }

              if (!local) {
                tx.insert(receipts)
                  .values({
                    ...remote,
                    localImageUri: null,
                    ocrRawText: null,
                  })
                  .run();
              } else if (remote.updatedAtMs > local.updatedAtMs) {
                tx.update(receipts)
                  .set({
                    merchant: remote.merchant,
                    purchasedAtMs: remote.purchasedAtMs,
                    currencyCode: remote.currencyCode,
                    totalCents: remote.totalCents,
                    taxCents: remote.taxCents,
                    lineItemsJson: remote.lineItemsJson,
                    storagePath: remote.storagePath,
                    updatedAtMs: remote.updatedAtMs,
                    deletedAtMs: remote.deletedAtMs,
                  })
                  .where(eq(receipts.id, remote.id))
                  .run();
                tx.delete(syncOutbox)
                  .where(
                    and(
                      eq(syncOutbox.entityType, 'receipt'),
                      eq(syncOutbox.entityId, remote.id),
                      lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                    ),
                  )
                  .run();
              }
            }
          }
        } else if (collectionName === 'envelope_transfers') {
          const parsed = envelopeTransferDocSchema.safeParse(rawWithId);
          if (!parsed.success) {
            throw new RemoteValidationError(
              `Invalid remote envelope_transfer document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
            );
          }
          const remote = parsed.data;
          const local = tx
            .select()
            .from(envelopeTransfers)
            .where(eq(envelopeTransfers.id, remote.id))
            .get();
          if (!local) {
            tx.insert(envelopeTransfers).values(remote).run();
          } else if (remote.updatedAtMs > local.updatedAtMs) {
            tx.update(envelopeTransfers)
              .set({
                memberId: remote.memberId,
                fromCategoryId: remote.fromCategoryId,
                toCategoryId: remote.toCategoryId,
                amountCents: remote.amountCents,
                note: remote.note,
                occurredAtMs: remote.occurredAtMs,
                updatedAtMs: remote.updatedAtMs,
                deletedAtMs: remote.deletedAtMs,
              })
              .where(eq(envelopeTransfers.id, remote.id))
              .run();
            tx.delete(syncOutbox)
              .where(
                and(
                  eq(syncOutbox.entityType, 'envelope_transfer'),
                  eq(syncOutbox.entityId, remote.id),
                  lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                ),
              )
              .run();
          }
        } else if (collectionName === 'envelope_split_rules') {
          const parsed = envelopeSplitRuleDocSchema.safeParse(rawWithId);
          if (!parsed.success) {
            throw new RemoteValidationError(
              `Invalid remote envelope_split_rule document: ${parsed.error.issues[0]?.message ?? 'schema mismatch'}`,
            );
          }
          const remote = parsed.data;
          const local = tx
            .select()
            .from(envelopeSplitRules)
            .where(eq(envelopeSplitRules.id, remote.id))
            .get();
          if (!local) {
            tx.insert(envelopeSplitRules).values(remote).run();
          } else {
            const minCreatedAtMs = Math.min(local.createdAtMs, remote.createdAtMs);
            if (remote.updatedAtMs > local.updatedAtMs) {
              tx.update(envelopeSplitRules)
                .set({
                  splitBasisPoints: remote.splitBasisPoints,
                  createdAtMs: minCreatedAtMs,
                  updatedAtMs: remote.updatedAtMs,
                  deletedAtMs: remote.deletedAtMs,
                })
                .where(eq(envelopeSplitRules.id, remote.id))
                .run();
              tx.delete(syncOutbox)
                .where(
                  and(
                    eq(syncOutbox.entityType, 'envelope_split_rule'),
                    eq(syncOutbox.entityId, remote.id),
                    lte(syncOutbox.clientUpdatedAtMs, remote.updatedAtMs),
                  ),
                )
                .run();
            } else if (minCreatedAtMs < local.createdAtMs) {
              tx.update(envelopeSplitRules)
                .set({ createdAtMs: minCreatedAtMs })
                .where(eq(envelopeSplitRules.id, remote.id))
                .run();
              const outboxRows = tx
                .select()
                .from(syncOutbox)
                .where(
                  and(
                    eq(syncOutbox.entityType, 'envelope_split_rule'),
                    eq(syncOutbox.entityId, remote.id),
                  ),
                )
                .all();
              for (const outboxRow of outboxRows) {
                try {
                  const payload = JSON.parse(outboxRow.payloadJson) as Record<string, unknown>;
                  if (typeof payload.createdAtMs === 'number' && payload.createdAtMs > minCreatedAtMs) {
                    payload.createdAtMs = minCreatedAtMs;
                    tx.update(syncOutbox)
                      .set({ payloadJson: JSON.stringify(payload) })
                      .where(eq(syncOutbox.id, outboxRow.id))
                      .run();
                  }
                } catch {
                  // Ignore malformed outbox payloads
                }
              }
            }
          }
        }
      }
    });

    for (const uri of filesToDeleteAfterCommit) {
      void deleteReceiptFile(uri);
    }

    return maxServerUpdatedAtMs;
  }

  async function runPullInternal(
    gateway: SyncRemoteGateway,
    householdId: string,
    uid: string,
    fullBootstrap: boolean,
    capturedEpoch: number,
  ): Promise<Result<void, StorageError>> {
    const startedAtMs = Date.now();
    if (capturedEpoch !== epoch) {
      return ok(undefined);
    }

    const userLookup = await gateway.getUserLookup(uid);
    if (capturedEpoch !== epoch) {
      return ok(undefined);
    }
    if (!userLookup || userLookup.householdId !== householdId) {
      log.warn('Membership revoked during sync pull', { householdId });
      stopListenersInternal();
      truncateAllTables(dbInstance);
      useSyncStore.getState().reset();
      notifyDataChanged();
      notifyMembershipRevoked(householdId);
      return storageErr('PERMISSION_DENIED', 'Household membership revoked.');
    }

    const householdData = await gateway.getHouseholdDoc(householdId);
    if (capturedEpoch !== epoch) {
      return ok(undefined);
    }
    if (householdData) {
      mergeHouseholdDoc(householdData);
    }

    const syncTimestamp = now();
    let totalDocs = 0;
    for (const collectionName of SYNC_COLLECTIONS_ORDER) {
      if (capturedEpoch !== epoch) {
        return ok(undefined);
      }
      const existingCursor = fullBootstrap ? null : readCursorMs(collectionName);
      const docs = await gateway.queryCollection(householdId, collectionName, existingCursor);
      totalDocs += docs.length;
      if (capturedEpoch !== epoch) {
        return ok(undefined);
      }
      const maxServerMs = mergeCollectionDocs(collectionName, docs);
      const nextCursor = Math.max(existingCursor ?? 0, maxServerMs || syncTimestamp);
      upsertSyncStateCursor(cursorKey(collectionName), nextCursor, syncTimestamp);
    }

    if (fullBootstrap) {
      upsertSyncStateCursor('bootstrap', syncTimestamp, syncTimestamp, true);
    } else {
      upsertSyncStateCursor('bootstrap', syncTimestamp, syncTimestamp);
    }

    useSyncStore.getState().refreshCountsFromDb(dbInstance);
    notifyDataChanged();
    log.debug('Sync pull completed', {
      householdId,
      fullBootstrap,
      docCount: totalDocs,
      durationMs: Date.now() - startedAtMs,
    });
    return ok(undefined);
  }

  async function runFlushInternal(
    gateway: SyncRemoteGateway,
    householdId: string,
    capturedEpoch: number,
  ): Promise<Result<void, StorageError>> {
    const startedAtMs = Date.now();
    if (capturedEpoch !== epoch) {
      return ok(undefined);
    }

    recoverStaleInFlight();
    const currentNow = now();

    const failedRows = dbInstance
      .select()
      .from(syncOutbox)
      .where(and(eq(syncOutbox.householdId, householdId), eq(syncOutbox.status, 'failed')))
      .all();

    const failedEntities = new Set<string>(
      failedRows.map((row) => entityKey(row.entityType, row.entityId)),
    );

    const pendingRows = dbInstance
      .select()
      .from(syncOutbox)
      .where(and(eq(syncOutbox.householdId, householdId), eq(syncOutbox.status, 'pending')))
      .orderBy(asc(syncOutbox.createdAtMs), asc(syncOutbox.id))
      .all()
      .filter((row) => row.nextRetryAtMs === null || row.nextRetryAtMs <= currentNow);

    if (pendingRows.length === 0) {
      useSyncStore.getState().refreshCountsFromDb(dbInstance);
      const currentFailed = useSyncStore.getState().failedCount;
      useSyncStore.getState().setSyncStatus(currentFailed > 0 ? 'error' : 'idle', null);
      return ok(undefined);
    }

    // Coalesce multiple pending rows for the same entity, keeping the latest mutation
    // while retaining superseded IDs to clean up atomically upon ack.
    const grouped = new Map<string, SyncOutboxRow[]>();
    for (const row of pendingRows) {
      const k = entityKey(row.entityType, row.entityId);
      const list = grouped.get(k);
      if (list) {
        list.push(row);
      } else {
        grouped.set(k, [row]);
      }
    }

    const coalescedItems: CoalescedOutboxItem[] = [];
    for (const group of grouped.values()) {
      let winner = group[0];
      for (const candidate of group) {
        if (
          candidate.clientUpdatedAtMs > winner.clientUpdatedAtMs ||
          (candidate.clientUpdatedAtMs === winner.clientUpdatedAtMs &&
            candidate.createdAtMs >= winner.createdAtMs)
        ) {
          winner = candidate;
        }
      }

      try {
        const built = buildOperationForOutboxRow(winner);
        coalescedItems.push({
          winningRow: winner,
          coalescedIds: group.map((r) => r.id),
          operation: built.operation,
          parentKeys: built.parentKeys,
        });
      } catch (validationError) {
        const idsToFail = group.map((r) => r.id);
        dbInstance
          .update(syncOutbox)
          .set({
            status: 'failed',
            lastError: sanitizeErrorMessage(validationError),
          })
          .where(inArray(syncOutbox.id, idsToFail))
          .run();
        failedEntities.add(entityKey(winner.entityType, winner.entityId));
      }
    }

    coalescedItems.sort((a, b) => {
      const prioDiff =
        ENTITY_FLUSH_PRIORITY[a.winningRow.entityType] -
        ENTITY_FLUSH_PRIORITY[b.winningRow.entityType];
      if (prioDiff !== 0) {
        return prioDiff;
      }
      return a.winningRow.createdAtMs - b.winningRow.createdAtMs;
    });

    const eligibleItems = coalescedItems.filter(
      (item) => !item.parentKeys.some((pk) => failedEntities.has(pk)),
    );

    if (eligibleItems.length === 0) {
      useSyncStore.getState().refreshCountsFromDb(dbInstance);
      const currentFailed = useSyncStore.getState().failedCount;
      useSyncStore.getState().setSyncStatus(currentFailed > 0 ? 'error' : 'idle', null);
      return ok(undefined);
    }

    // Claim selected rows as in_flight by exact outbox ID.
    const allClaimedIds = eligibleItems.map((item) => item.winningRow.id);
    dbInstance
      .update(syncOutbox)
      .set({ status: 'in_flight' })
      .where(inArray(syncOutbox.id, allClaimedIds))
      .run();
    useSyncStore.getState().refreshCountsFromDb(dbInstance);

    let lastTransientError: StorageError | null = null;

    for (let offset = 0; offset < eligibleItems.length; offset += MAX_BATCH_OPERATIONS) {
      if (capturedEpoch !== epoch) {
        return ok(undefined);
      }

      const rawChunk = eligibleItems.slice(offset, offset + MAX_BATCH_OPERATIONS);
      const chunk: CoalescedOutboxItem[] = [];
      for (const item of rawChunk) {
        if (item.parentKeys.some((pk) => failedEntities.has(pk))) {
          dbInstance
            .update(syncOutbox)
            .set({ status: 'pending' })
            .where(eq(syncOutbox.id, item.winningRow.id))
            .run();
        } else {
          chunk.push(item);
        }
      }

      if (chunk.length === 0) {
        continue;
      }

      try {
        await gateway.commitBatch(chunk.map((item) => item.operation));
        if (capturedEpoch !== epoch) {
          return ok(undefined);
        }
        const ackedIds = chunk.flatMap((item) => item.coalescedIds);
        dbInstance.delete(syncOutbox).where(inArray(syncOutbox.id, ackedIds)).run();
      } catch (batchError) {
        if (capturedEpoch !== epoch) {
          return ok(undefined);
        }

        const kind = classifyRemoteError(batchError);
        if (kind === 'unauthenticated') {
          const remainingIds = eligibleItems
            .slice(offset)
            .map((item) => item.winningRow.id);
          dbInstance
            .update(syncOutbox)
            .set({ status: 'pending' })
            .where(inArray(syncOutbox.id, remainingIds))
            .run();
          useSyncStore.getState().refreshCountsFromDb(dbInstance);
          useSyncStore.getState().setSyncStatus('paused_auth', 'Authentication required');
          return storageErr('UNAUTHENTICATED', 'Authentication required.', batchError);
        }

        if (kind === 'non_retryable') {
          if (chunk.length === 1) {
            const only = chunk[0];
            const supersededIds = only.coalescedIds.filter((id) => id !== only.winningRow.id);
            if (supersededIds.length > 0) {
              dbInstance.delete(syncOutbox).where(inArray(syncOutbox.id, supersededIds)).run();
            }
            dbInstance
              .update(syncOutbox)
              .set({
                status: 'failed',
                lastError: sanitizeErrorMessage(batchError),
              })
              .where(eq(syncOutbox.id, only.winningRow.id))
              .run();
            failedEntities.add(
              entityKey(only.winningRow.entityType, only.winningRow.entityId),
            );
            continue;
          }

          // Fallback to per-row writes to isolate poison-pill rows.
          for (let i = 0; i < chunk.length; i += 1) {
            const item = chunk[i];
            if (item.parentKeys.some((pk) => failedEntities.has(pk))) {
              dbInstance
                .update(syncOutbox)
                .set({ status: 'pending' })
                .where(eq(syncOutbox.id, item.winningRow.id))
                .run();
              continue;
            }

            try {
              await gateway.commitBatch([item.operation]);
              if (capturedEpoch !== epoch) {
                return ok(undefined);
              }
              dbInstance
                .delete(syncOutbox)
                .where(inArray(syncOutbox.id, [...item.coalescedIds]))
                .run();
            } catch (rowError) {
              if (capturedEpoch !== epoch) {
                return ok(undefined);
              }
              const rowKind = classifyRemoteError(rowError);
              if (rowKind === 'unauthenticated') {
                const unacked = [
                  ...chunk.slice(i).map((x) => x.winningRow.id),
                  ...eligibleItems.slice(offset + MAX_BATCH_OPERATIONS).map((x) => x.winningRow.id),
                ];
                dbInstance
                  .update(syncOutbox)
                  .set({ status: 'pending' })
                  .where(inArray(syncOutbox.id, unacked))
                  .run();
                useSyncStore.getState().refreshCountsFromDb(dbInstance);
                useSyncStore.getState().setSyncStatus('paused_auth', 'Authentication required');
                return storageErr('UNAUTHENTICATED', 'Authentication required.', rowError);
              }

              if (rowKind === 'non_retryable') {
                const supersededIds = item.coalescedIds.filter((id) => id !== item.winningRow.id);
                if (supersededIds.length > 0) {
                  dbInstance.delete(syncOutbox).where(inArray(syncOutbox.id, supersededIds)).run();
                }
                dbInstance
                  .update(syncOutbox)
                  .set({
                    status: 'failed',
                    lastError: sanitizeErrorMessage(rowError),
                  })
                  .where(eq(syncOutbox.id, item.winningRow.id))
                  .run();
                failedEntities.add(
                  entityKey(item.winningRow.entityType, item.winningRow.entityId),
                );
              } else {
                const retryNow = now();
                dbInstance
                  .update(syncOutbox)
                  .set({
                    status: 'pending',
                    attempts: item.winningRow.attempts + 1,
                    lastError: sanitizeErrorMessage(rowError),
                    nextRetryAtMs: computeNextRetryAtMs(item.winningRow.attempts, retryNow),
                  })
                  .where(eq(syncOutbox.id, item.winningRow.id))
                  .run();
                lastTransientError = {
                  code: rowKind === 'offline' ? 'NETWORK_UNAVAILABLE' : 'SQLITE_ERROR',
                  message: sanitizeErrorMessage(rowError),
                  cause: rowError,
                };
              }
            }
          }
          continue;
        }

        // Transient / offline batch error: schedule exponential backoff on all items in chunk.
        const retryNow = now();
        for (const item of chunk) {
          dbInstance
            .update(syncOutbox)
            .set({
              status: 'pending',
              attempts: item.winningRow.attempts + 1,
              lastError: sanitizeErrorMessage(batchError),
              nextRetryAtMs: computeNextRetryAtMs(item.winningRow.attempts, retryNow),
            })
            .where(eq(syncOutbox.id, item.winningRow.id))
            .run();
        }
        const remainingIds = eligibleItems
          .slice(offset + MAX_BATCH_OPERATIONS)
          .map((item) => item.winningRow.id);
        if (remainingIds.length > 0) {
          dbInstance
            .update(syncOutbox)
            .set({ status: 'pending' })
            .where(inArray(syncOutbox.id, remainingIds))
            .run();
        }
        useSyncStore.getState().refreshCountsFromDb(dbInstance);
        const status = kind === 'offline' ? 'offline' : 'error';
        const message = sanitizeErrorMessage(batchError);
        useSyncStore.getState().setSyncStatus(status, message);
        return storageErr(
          kind === 'offline' ? 'NETWORK_UNAVAILABLE' : 'SQLITE_ERROR',
          message,
          batchError,
        );
      }
    }

    useSyncStore.getState().refreshCountsFromDb(dbInstance);
    if (lastTransientError) {
      const storeStatus =
        lastTransientError.code === 'NETWORK_UNAVAILABLE' ? 'offline' : 'error';
      useSyncStore.getState().setSyncStatus(storeStatus, lastTransientError.message);
      return err(lastTransientError);
    }

    const currentFailed = useSyncStore.getState().failedCount;
    useSyncStore.getState().setSyncStatus(currentFailed > 0 ? 'error' : 'idle', null);
    log.debug('Sync outbox flush completed', {
      householdId,
      itemCount: eligibleItems.length,
      failedCount: currentFailed,
      durationMs: Date.now() - startedAtMs,
    });
    return ok(undefined);
  }

  async function bootstrap(householdId: string, uid: string): Promise<Result<void, StorageError>> {
    return enqueueLocked(async (capturedEpoch) => {
      if (capturedEpoch !== epoch) {
        return ok(undefined);
      }
      const bootstrapRow = dbInstance
        .select()
        .from(syncState)
        .where(eq(syncState.key, 'bootstrap'))
        .get();
      if (bootstrapRow?.bootstrapComplete) {
        return ok(undefined);
      }

      useSyncStore.getState().setSyncStatus('syncing', null);
      try {
        const gateway = await getGateway();
        const result = await runPullInternal(gateway, householdId, uid, true, capturedEpoch);
        if (result.ok) {
          useSyncStore.getState().setSyncStatus('idle', null);
        }
        return result;
      } catch (error) {
        return handleTopLevelSyncFailure(error);
      }
    });
  }

  async function pullChanges(householdId: string, uid: string): Promise<Result<void, StorageError>> {
    return enqueueLocked(async (capturedEpoch) => {
      if (capturedEpoch !== epoch) {
        return ok(undefined);
      }
      useSyncStore.getState().setSyncStatus('syncing', null);
      try {
        const gateway = await getGateway();
        const result = await runPullInternal(gateway, householdId, uid, false, capturedEpoch);
        if (result.ok) {
          const failedCount = useSyncStore.getState().failedCount;
          useSyncStore.getState().setSyncStatus(failedCount > 0 ? 'error' : 'idle', null);
        }
        return result;
      } catch (error) {
        return handleTopLevelSyncFailure(error);
      }
    });
  }

  async function flushOutbox(householdId: string): Promise<Result<void, StorageError>> {
    return enqueueLocked(async (capturedEpoch) => {
      if (capturedEpoch !== epoch) {
        return ok(undefined);
      }
      useSyncStore.getState().setSyncStatus('syncing', null);
      try {
        const gateway = await getGateway();
        return await runFlushInternal(gateway, householdId, capturedEpoch);
      } catch (error) {
        return handleTopLevelSyncFailure(error);
      }
    });
  }

  async function pullAndFlush(
    householdId: string,
    uid: string,
  ): Promise<Result<void, StorageError>> {
    return enqueueLocked(async (capturedEpoch) => {
      const startedAtMs = Date.now();
      if (capturedEpoch !== epoch) {
        return ok(undefined);
      }
      useSyncStore.getState().setSyncStatus('syncing', null);
      try {
        const gateway = await getGateway();
        const bootstrapRow = dbInstance
          .select()
          .from(syncState)
          .where(eq(syncState.key, 'bootstrap'))
          .get();
        const needsBootstrap = !bootstrapRow?.bootstrapComplete;
        const pullResult = await runPullInternal(
          gateway,
          householdId,
          uid,
          needsBootstrap,
          capturedEpoch,
        );
        if (!pullResult.ok) {
          return pullResult;
        }
        const flushResult = await runFlushInternal(gateway, householdId, capturedEpoch);
        log.debug('Sync pullAndFlush cycle finished', {
          householdId,
          ok: flushResult.ok,
          durationMs: Date.now() - startedAtMs,
        });
        return flushResult;
      } catch (error) {
        return handleTopLevelSyncFailure(error);
      }
    });
  }

  function handleTopLevelSyncFailure(error: unknown): Result<never, StorageError> {
    const diag = diagnoseError(error);
    if (error instanceof RemoteValidationError) {
      const message = sanitizeErrorMessage(error);
      log.warn('Sync remote validation failed', {
        message,
        category: diag.category,
        rawCode: diag.rawCode,
        diagnosis: diag.diagnosis,
      });
      useSyncStore.getState().setSyncStatus('error', message);
      return storageErr('VALIDATION_ERROR', message, error);
    }
    const kind = classifyRemoteError(error);
    const message = sanitizeErrorMessage(error);
    if (kind === 'unauthenticated') {
      log.warn('Sync paused due to unauthenticated state', {
        message,
        category: diag.category,
        rawCode: diag.rawCode,
        diagnosis: diag.diagnosis,
      });
      useSyncStore.getState().setSyncStatus('paused_auth', message);
      return storageErr('UNAUTHENTICATED', message, error);
    }
    if (kind === 'offline') {
      log.warn('Sync offline or unreachable fallback', {
        message,
        category: diag.category,
        rawCode: diag.rawCode,
        diagnosis: diag.diagnosis,
        error,
      });
      useSyncStore.getState().setSyncStatus('offline', message);
      return storageErr('NETWORK_UNAVAILABLE', message, error);
    }
    if (kind === 'non_retryable') {
      log.error('Sync non-retryable failure', error, {
        message,
        category: diag.category,
        rawCode: diag.rawCode,
        diagnosis: diag.diagnosis,
      });
      useSyncStore.getState().setSyncStatus('error', message);
      return storageErr('PERMISSION_DENIED', message, error);
    }
    log.error('Sync transient or unexpected failure', error, {
      message,
      category: diag.category,
      rawCode: diag.rawCode,
      diagnosis: diag.diagnosis,
    });
    useSyncStore.getState().setSyncStatus('error', message);
    return storageErr('SQLITE_ERROR', message, error);
  }

  async function startListeners(
    householdId: string,
    uid: string,
  ): Promise<Result<void, StorageError>> {
    stopListenersInternal();
    activeContext = { householdId, uid };
    const capturedEpoch = epoch;

    try {
      const gateway = await getGateway();
      if (capturedEpoch !== epoch) {
        return ok(undefined);
      }

      const onListenerError = (err: unknown): void => {
        if (capturedEpoch !== epoch) return;
        const kind = classifyRemoteError(err);
        const msg = sanitizeErrorMessage(err);
        if (kind === 'unauthenticated') {
          useSyncStore.getState().setSyncStatus('paused_auth', msg);
        } else if (kind === 'offline') {
          useSyncStore.getState().setSyncStatus('offline', msg);
        } else {
          useSyncStore.getState().setSyncStatus('error', msg);
        }
      };

      listenerUnsubscribes.push(
        gateway.subscribeUserLookup(
          uid,
          (userLookup) => {
            if (capturedEpoch !== epoch) return;
            if (!userLookup || userLookup.householdId !== householdId) {
              void wipeLocalData().then(() => {
                notifyMembershipRevoked(householdId);
              });
            }
          },
          onListenerError,
        ),
      );

      listenerUnsubscribes.push(
        gateway.subscribeHouseholdDoc(
          householdId,
          (data) => {
            if (capturedEpoch !== epoch || !data) return;
            void enqueueLocked(async (lockEpoch) => {
              if (lockEpoch !== epoch) return;
              try {
                mergeHouseholdDoc(data);
                useSyncStore.getState().refreshCountsFromDb(dbInstance);
                notifyDataChanged();
              } catch (err) {
                onListenerError(err);
              }
            });
          },
          onListenerError,
        ),
      );

      for (const collectionName of SYNC_COLLECTIONS_ORDER) {
        const sinceMs = readCursorMs(collectionName);
        listenerUnsubscribes.push(
          gateway.subscribeCollection(
            householdId,
            collectionName,
            sinceMs,
            (docs) => {
              if (capturedEpoch !== epoch || docs.length === 0) return;
              void enqueueLocked(async (lockEpoch) => {
                if (lockEpoch !== epoch) return;
                try {
                  const maxServerMs = mergeCollectionDocs(collectionName, docs);
                  const ts = now();
                  upsertSyncStateCursor(
                    cursorKey(collectionName),
                    Math.max(sinceMs, maxServerMs || ts),
                    ts,
                  );
                  useSyncStore.getState().refreshCountsFromDb(dbInstance);
                  notifyDataChanged();
                } catch (err) {
                  onListenerError(err);
                }
              });
            },
            onListenerError,
          ),
        );
      }

      if (typeof AppState?.addEventListener === 'function') {
        appStateSubscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
          if (nextState === 'active' && capturedEpoch === epoch && activeContext) {
            void pullAndFlush(activeContext.householdId, activeContext.uid);
          }
        });
      }

      return ok(undefined);
    } catch (error) {
      return handleTopLevelSyncFailure(error);
    }
  }

  async function wipeFenceOnly(): Promise<void> {
    epoch += 1;
    stopListenersInternal();
    await activeLock;
    useSyncStore.getState().reset();
  }

  async function wipeLocalData(): Promise<Result<void, StorageError>> {
    await wipeFenceOnly();
    const result = truncateAllTables(dbInstance);
    notifyDataChanged();
    return result;
  }

  if (dbInstance === db) {
    registerWipeFence(wipeFenceOnly);
  }

  return {
    bootstrap,
    pullChanges,
    flushOutbox,
    pullAndFlush,
    startListeners,
    stopListeners: stopListenersInternal,
    wipeLocalData,
    recoverStaleInFlight,
    onMembershipRevoked(listener: (householdId: string) => void): () => void {
      membershipRevokedListeners.add(listener);
      return () => {
        membershipRevokedListeners.delete(listener);
      };
    },
  };
}

export const syncEngine = createSyncEngine({
  onDataChanged: () => useAppStore.getState().bumpDataRevision(),
});
