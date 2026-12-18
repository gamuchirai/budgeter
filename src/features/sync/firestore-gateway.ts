import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type Firestore,
} from '@react-native-firebase/firestore';
import { ensureFirestoreReady } from '../../lib/firebase';
import type { EntityType } from './schemas';

export type SyncCollectionName =
  | 'members'
  | 'categories'
  | 'budgets'
  | 'loans'
  | 'transactions'
  | 'receipts'
  | 'envelope_transfers'
  | 'envelope_split_rules';

export interface RemoteBatchOperation {
  readonly entityType: EntityType;
  readonly entityId: string;
  readonly householdId: string;
  readonly outboxId: string;
  readonly mode: 'update' | 'set';
  readonly data: Record<string, unknown>;
}

export interface RemoteDocumentRecord {
  readonly id: string;
  readonly data: Record<string, unknown>;
}

export interface UserLookupRecord {
  readonly householdId: string;
  readonly memberId: string;
}

/**
 * Edge gateway interface encapsulating all Firestore reads, writes, and
 * realtime listeners so sync logic stays testable and side-effect-isolated.
 */
export interface SyncRemoteGateway {
  getUserLookup(uid: string): Promise<UserLookupRecord | null>;
  getHouseholdDoc(householdId: string): Promise<Record<string, unknown> | null>;
  queryCollection(
    householdId: string,
    collectionName: SyncCollectionName,
    sinceServerUpdatedAtMs: number | null,
  ): Promise<RemoteDocumentRecord[]>;
  commitBatch(operations: readonly RemoteBatchOperation[]): Promise<void>;
  subscribeUserLookup(
    uid: string,
    onChange: (user: UserLookupRecord | null) => void,
    onError: (error: unknown) => void,
  ): () => void;
  subscribeHouseholdDoc(
    householdId: string,
    onChange: (data: Record<string, unknown> | null) => void,
    onError: (error: unknown) => void,
  ): () => void;
  subscribeCollection(
    householdId: string,
    collectionName: SyncCollectionName,
    sinceServerUpdatedAtMs: number,
    onDocs: (docs: RemoteDocumentRecord[]) => void,
    onError: (error: unknown) => void,
  ): () => void;
}

function docPathForOperation(op: RemoteBatchOperation): string {
  switch (op.entityType) {
    case 'household':
      return `households/${op.householdId}`;
    case 'member':
      return `households/${op.householdId}/members/${op.entityId}`;
    case 'category':
      return `households/${op.householdId}/categories/${op.entityId}`;
    case 'budget':
      return `households/${op.householdId}/budgets/${op.entityId}`;
    case 'loan':
      return `households/${op.householdId}/loans/${op.entityId}`;
    case 'transaction':
      return `households/${op.householdId}/transactions/${op.entityId}`;
    case 'receipt':
      return `households/${op.householdId}/receipts/${op.entityId}`;
    case 'envelope_transfer':
      return `households/${op.householdId}/envelope_transfers/${op.entityId}`;
    case 'envelope_split_rule':
      return `households/${op.householdId}/envelope_split_rules/${op.entityId}`;
  }
}

/**
 * Builds the default `@react-native-firebase/firestore` gateway backed by
 * `ensureFirestoreReady()` (`persistence: false`).
 */
export async function createFirestoreSyncGateway(): Promise<SyncRemoteGateway> {
  const ready = await ensureFirestoreReady();
  if (!ready.ok) {
    throw ready.error;
  }
  return createFirestoreSyncGatewayFromInstance(ready.value);
}

export function createFirestoreSyncGatewayFromInstance(firestore: Firestore): SyncRemoteGateway {
  return {
    async getUserLookup(uid: string): Promise<UserLookupRecord | null> {
      const snap = await getDoc(doc(firestore, `users/${uid}`));
      if (!snap.exists()) {
        return null;
      }
      const data = snap.data() as Record<string, unknown> | undefined;
      if (!data || typeof data.householdId !== 'string' || typeof data.memberId !== 'string') {
        return null;
      }
      return { householdId: data.householdId, memberId: data.memberId };
    },

    async getHouseholdDoc(householdId: string): Promise<Record<string, unknown> | null> {
      const snap = await getDoc(doc(firestore, `households/${householdId}`));
      if (!snap.exists()) {
        return null;
      }
      return (snap.data() as Record<string, unknown> | undefined) ?? null;
    },

    async queryCollection(
      householdId: string,
      collectionName: SyncCollectionName,
      sinceServerUpdatedAtMs: number | null,
    ): Promise<RemoteDocumentRecord[]> {
      const colRef = collection(firestore, `households/${householdId}/${collectionName}`);
      const q =
        sinceServerUpdatedAtMs !== null
          ? query(
              colRef,
              where('serverUpdatedAt', '>=', Timestamp.fromMillis(sinceServerUpdatedAtMs)),
              orderBy('serverUpdatedAt', 'asc'),
            )
          : query(colRef);
      const snap = await getDocs(q);
      return snap.docs.map((docSnap) => ({
        id: docSnap.id,
        data: docSnap.data() as Record<string, unknown>,
      }));
    },

    async commitBatch(operations: readonly RemoteBatchOperation[]): Promise<void> {
      const batch = writeBatch(firestore);
      for (const op of operations) {
        const ref = doc(firestore, docPathForOperation(op));
        const stampedData = {
          ...op.data,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: op.outboxId,
        };
        if (op.mode === 'update') {
          batch.update(ref, stampedData);
        } else {
          batch.set(ref, stampedData);
        }
      }
      await batch.commit();
    },

    subscribeUserLookup(uid, onChange, onError) {
      return onSnapshot(
        doc(firestore, `users/${uid}`),
        (snap) => {
          if (!snap.exists()) {
            onChange(null);
            return;
          }
          const data = snap.data() as Record<string, unknown> | undefined;
          if (!data || typeof data.householdId !== 'string' || typeof data.memberId !== 'string') {
            onChange(null);
            return;
          }
          onChange({ householdId: data.householdId, memberId: data.memberId });
        },
        onError,
      );
    },

    subscribeHouseholdDoc(householdId, onChange, onError) {
      return onSnapshot(
        doc(firestore, `households/${householdId}`),
        (snap) => {
          if (!snap.exists()) {
            onChange(null);
            return;
          }
          onChange((snap.data() as Record<string, unknown> | undefined) ?? null);
        },
        onError,
      );
    },

    subscribeCollection(householdId, collectionName, sinceServerUpdatedAtMs, onDocs, onError) {
      const colRef = collection(firestore, `households/${householdId}/${collectionName}`);
      const q = query(
        colRef,
        where('serverUpdatedAt', '>=', Timestamp.fromMillis(sinceServerUpdatedAtMs)),
        orderBy('serverUpdatedAt', 'asc'),
      );
      return onSnapshot(
        q,
        (snap) => {
          const docs = snap.docs.map((docSnap) => ({
            id: docSnap.id,
            data: docSnap.data() as Record<string, unknown>,
          }));
          onDocs(docs);
        },
        onError,
      );
    },
  };
}
