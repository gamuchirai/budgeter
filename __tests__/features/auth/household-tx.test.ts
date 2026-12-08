/// <reference types="jest" />

const mockServerTimestampSentinel = { __serverTimestamp: true };

jest.mock('@react-native-firebase/firestore', () => {
  class MockDocumentReference {
    readonly id: string;
    readonly path: string;
    constructor(path: string) {
      this.path = path;
      this.id = path.split('/').pop() ?? '';
    }
  }

  return {
    collection: jest.fn((_db: unknown, colPath: string) => ({ _colPath: colPath })),
    doc: jest.fn((_db: unknown, docPath: string) => new MockDocumentReference(docPath)),
    where: jest.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
    query: jest.fn(
      (
        target: { _colPath: string },
        ...filters: Array<{ field: string; op: string; value: unknown }>
      ) => ({
        _colPath: target._colPath,
        _filters: filters,
      }),
    ),
    getDoc: jest.fn(
      async (ref: MockDocumentReference) => {
        const db = (globalThis as { __mockInMemoryFirestoreDb?: InMemoryDb }).__mockInMemoryFirestoreDb;
        if (!db) {
          return { id: ref.id, exists: () => false, data: () => undefined };
        }
        return db._readDoc(ref);
      },
    ),
    getDocs: jest.fn(
      async (q: { _colPath: string; _filters: Array<{ field: string; op: string; value: unknown }> }) => {
        const db = (globalThis as { __mockInMemoryFirestoreDb?: InMemoryDb }).__mockInMemoryFirestoreDb;
        if (!db) {
          return { docs: [] };
        }
        return db._readQuery(q);
      },
    ),
    runTransaction: jest.fn(
      async (db: InMemoryDb, fn: (tx: unknown) => Promise<unknown>) => db._runTransaction(fn),
    ),
    serverTimestamp: jest.fn(() => mockServerTimestampSentinel),
  };
});

import type { Firestore } from '@react-native-firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  INVITE_CODE_ALPHABET,
  createHousehold,
  generateInviteCode,
  joinHouseholdByCode,
  removeMember,
  rotateInviteCode,
} from '../../../src/features/auth/household-tx';

interface InMemoryDb {
  _store: Map<string, Record<string, unknown>>;
  _readDoc: (ref: { id: string; path: string }) => {
    id: string;
    exists: () => boolean;
    data: () => Record<string, unknown> | undefined;
  };
  _readQuery: (q: {
    _colPath: string;
    _filters: Array<{ field: string; op: string; value: unknown }>;
  }) => { docs: Array<{ id: string; data: () => Record<string, unknown> }> };
  _runTransaction: <T>(fn: (tx: unknown) => Promise<T>) => Promise<T>;
  _beforeTxGet?: (path: string) => void;
}

function createInMemoryFirestore(): {
  firestore: Firestore;
  store: Map<string, Record<string, unknown>>;
  setBeforeTxGet: (hook: ((path: string) => void) | undefined) => void;
} {
  const store = new Map<string, Record<string, unknown>>();
  let beforeTxGet: ((path: string) => void) | undefined;

  const db: InMemoryDb = {
    _store: store,
    _readDoc(ref) {
      const entry = store.get(ref.path);
      return {
        id: ref.id,
        exists: () => Boolean(entry),
        data: () => (entry ? { ...entry } : undefined),
      };
    },
    _readQuery(q) {
      const prefix = `${q._colPath}/`;
      const docs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
      for (const [docPath, entry] of store.entries()) {
        if (!docPath.startsWith(prefix)) continue;
        const rest = docPath.slice(prefix.length);
        if (rest.includes('/')) continue;
        const matches = q._filters.every((f) => entry[f.field] === f.value);
        if (matches) {
          docs.push({ id: rest, data: () => ({ ...entry }) });
        }
      }
      return { docs };
    },
    async _runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const pendingWrites: Array<() => void> = [];
      let writeStarted = false;

      const tx = {
        async get(ref: { id: string; path?: string }) {
          if (writeStarted) {
            throw new Error('Firestore transactions require all reads before writes.');
          }
          if (!ref.path) {
            throw new Error('Transaction.get() expected a DocumentReference.');
          }
          beforeTxGet?.(ref.path);
          return db._readDoc({ id: ref.id, path: ref.path });
        },
        set(ref: { path: string }, data: Record<string, unknown>) {
          writeStarted = true;
          pendingWrites.push(() => store.set(ref.path, { ...data }));
          return tx;
        },
        update(ref: { path: string }, data: Record<string, unknown>) {
          writeStarted = true;
          pendingWrites.push(() => {
            const existing = store.get(ref.path);
            if (!existing) {
              throw Object.assign(new Error(`Missing document ${ref.path}`), {
                code: 'firestore/not-found',
              });
            }
            store.set(ref.path, { ...existing, ...data });
          });
          return tx;
        },
        delete(ref: { path: string }) {
          writeStarted = true;
          pendingWrites.push(() => store.delete(ref.path));
          return tx;
        },
      };

      const result = await fn(tx);
      for (const apply of pendingWrites) {
        apply();
      }
      return result;
    },
  };

  (globalThis as { __mockInMemoryFirestoreDb?: InMemoryDb }).__mockInMemoryFirestoreDb = db;
  return {
    firestore: db as unknown as Firestore,
    store,
    setBeforeTxGet: (hook) => {
      beforeTxGet = hook;
    },
  };
}

describe('household client Firestore transactions', () => {
  afterEach(() => {
    delete (globalThis as { __mockInMemoryFirestoreDb?: InMemoryDb }).__mockInMemoryFirestoreDb;
  });

  // covers: AC-9
  it('generates 6-character invite codes from INVITE_CODE_ALPHABET using CSPRNG', () => {
    const code = generateInviteCode((buf) => {
      for (let i = 0; i < buf.length; i += 1) {
        buf[i] = (i * 7 + 3) & 0xff;
      }
      return buf;
    });

    expect(code).toHaveLength(6);
    for (const ch of code) {
      expect(INVITE_CODE_ALPHABET).toContain(ch);
    }
  });

  // Regression: Hermes lacks globalThis.crypto.getRandomValues when no native polyfill is installed
  it('generates valid invite codes and creates a household when globalThis.crypto is unavailable', async () => {
    const { firestore } = createInMemoryFirestore();
    const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
      writable: true,
    });

    try {
      const code = generateInviteCode();
      expect(code).toHaveLength(6);
      for (const ch of code) {
        expect(INVITE_CODE_ALPHABET).toContain(ch);
      }

      const created = await createHousehold(
        {
          name: 'Hearth Family',
          baseCurrency: 'USD',
          budgetResetDay: 1,
          displayName: 'Alex',
          avatarColor: '#3B28CC',
        },
        {
          getUid: async () => 'uid-hermes',
          getFirestore: async () => firestore,
          generateId: () => 'hermes-id-1',
          now: () => 1_700_000_000_000,
        },
      );
      expect(created.ok).toBe(true);
    } finally {
      if (originalCryptoDescriptor) {
        Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
      } else {
        delete (globalThis as { crypto?: unknown }).crypto;
      }
    }
  });

  // covers: AC-9
  it('createHousehold validates input/auth and atomically writes household, admin, 11 categories, user, and invite', async () => {
    const { firestore, store } = createInMemoryFirestore();
    let seq = 0;
    const nextId = () => `id-${++seq}`;
    const nowMs = 1_700_000_000_000;

    const unauth = await createHousehold(
      {
        name: 'Hearth',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        displayName: 'Alex',
        avatarColor: '#3B28CC',
      },
      { getUid: async () => null, getFirestore: async () => firestore },
    );
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) {
      expect(unauth.error.code).toBe('unauthenticated');
    }

    const badReset = await createHousehold(
      {
        name: 'Hearth',
        baseCurrency: 'USD',
        budgetResetDay: 32,
        displayName: 'Alex',
        avatarColor: '#3B28CC',
      },
      { getUid: async () => 'uid-1', getFirestore: async () => firestore },
    );
    expect(badReset.ok).toBe(false);
    if (!badReset.ok) {
      expect(badReset.error.code).toBe('invalid_argument');
    }

    const created = await createHousehold(
      {
        name: 'Hearth Family',
        baseCurrency: 'usd',
        budgetResetDay: 25,
        displayName: 'Alex',
        avatarColor: '#34A853',
      },
      {
        getUid: async () => 'uid-1',
        getFirestore: async () => firestore,
        generateId: nextId,
        now: () => nowMs,
      },
    );

    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(created.value.inviteCode).toHaveLength(6);
    for (const ch of created.value.inviteCode) {
      expect(INVITE_CODE_ALPHABET).toContain(ch);
    }

    const householdDoc = store.get(`households/${created.value.householdId}`);
    expect(householdDoc).toMatchObject({
      id: created.value.householdId,
      name: 'Hearth Family',
      baseCurrency: 'USD',
      budgetResetDay: 25,
      inviteCode: created.value.inviteCode,
      inviteCodeUpdatedAtMs: nowMs,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
      deletedAtMs: null,
      serverUpdatedAt: mockServerTimestampSentinel,
      lastOutboxId: null,
    });

    const memberDoc = store.get(
      `households/${created.value.householdId}/members/${created.value.memberId}`,
    );
    expect(memberDoc).toMatchObject({
      id: created.value.memberId,
      householdId: created.value.householdId,
      userId: 'uid-1',
      displayName: 'Alex',
      avatarColor: '#34A853',
      role: 'admin',
      deletedAtMs: null,
      serverUpdatedAt: mockServerTimestampSentinel,
      lastOutboxId: null,
    });

    const categoryDocs = Array.from(store.entries())
      .filter(([path]) => path.startsWith(`households/${created.value.householdId}/categories/`))
      .map(([, doc]) => doc);
    expect(categoryDocs).toHaveLength(DEFAULT_CATEGORIES.length);
    for (const cat of categoryDocs) {
      expect(cat.isDefault).toBe(true);
      expect(cat.lastOutboxId).toBeNull();
      expect(cat.serverUpdatedAt).toEqual(mockServerTimestampSentinel);
    }

    expect(store.get('users/uid-1')).toMatchObject({
      householdId: created.value.householdId,
      memberId: created.value.memberId,
      lastOutboxId: null,
      serverUpdatedAt: mockServerTimestampSentinel,
    });

    expect(store.get(`invites/${created.value.inviteCode}`)).toMatchObject({
      householdId: created.value.householdId,
      createdByUserId: 'uid-1',
      lastOutboxId: null,
      serverUpdatedAt: mockServerTimestampSentinel,
    });

    const duplicate = await createHousehold(
      {
        name: 'Second',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        displayName: 'Alex',
        avatarColor: '#34A853',
      },
      { getUid: async () => 'uid-1', getFirestore: async () => firestore },
    );
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error.code).toBe('already_exists');
    }
  });

  // covers: AC-9
  it('joinHouseholdByCode normalizes codes, updates invites/{code}.updatedAtMs == member.createdAtMs, and enforces rate limits', async () => {
    const { firestore, store } = createInMemoryFirestore();
    let seq = 0;
    let clock = 1_700_000_000_000;

    const created = await createHousehold(
      {
        name: 'Hearth Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        displayName: 'Alex',
        avatarColor: '#34A853',
      },
      {
        getUid: async () => 'uid-admin',
        getFirestore: async () => firestore,
        generateId: () => `id-${++seq}`,
        now: () => clock,
      },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // 5 failed join attempts trigger rate limit on uid-brute
    for (let attempt = 0; attempt < 5; attempt += 1) {
      clock += 1_000;
      const miss = await joinHouseholdByCode(
        { inviteCode: 'ZZZZZZ', displayName: 'Brute', avatarColor: '#111111' },
        {
          getUid: async () => 'uid-brute',
          getFirestore: async () => firestore,
          now: () => clock,
        },
      );
      expect(miss.ok).toBe(false);
      if (!miss.ok) {
        expect(miss.error.code).toBe('not_found');
      }
    }

    const blocked = await joinHouseholdByCode(
      {
        inviteCode: created.value.inviteCode.toLowerCase(),
        displayName: 'Brute',
        avatarColor: '#111111',
      },
      {
        getUid: async () => 'uid-brute',
        getFirestore: async () => firestore,
        now: () => clock + 5_000,
      },
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe('rate_limited');
    }

    // After 15m window expires, a valid lowercase invite code succeeds and clears joinRateLimits/{uid}
    clock += 905_000;
    const joined = await joinHouseholdByCode(
      {
        inviteCode: created.value.inviteCode.toLowerCase(),
        displayName: 'Sam',
        avatarColor: '#3B82F6',
      },
      {
        getUid: async () => 'uid-brute',
        getFirestore: async () => firestore,
        generateId: () => `id-${++seq}`,
        now: () => clock,
      },
    );

    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    const inviteDoc = store.get(`invites/${created.value.inviteCode}`);
    const memberDoc = store.get(
      `households/${joined.value.householdId}/members/${joined.value.memberId}`,
    );
    expect(inviteDoc?.updatedAtMs).toBe(clock);
    expect(inviteDoc?.lastOutboxId).toBeNull();
    expect(inviteDoc?.serverUpdatedAt).toEqual(mockServerTimestampSentinel);
    expect(memberDoc?.createdAtMs).toBe(inviteDoc?.updatedAtMs);
    expect(memberDoc?.role).toBe('member');
    expect(store.get('users/uid-brute')).toMatchObject({
      householdId: joined.value.householdId,
      memberId: joined.value.memberId,
      lastOutboxId: null,
    });
    expect(store.has('joinRateLimits/uid-brute')).toBe(false);
  });

  // covers: AC-9
  it('rotateInviteCode enforces admin role, deletes invites/{oldCode}, and writes invites/{newCode}', async () => {
    const { firestore, store } = createInMemoryFirestore();
    let seq = 0;
    let clock = 1_700_000_000_000;

    const created = await createHousehold(
      {
        name: 'Hearth Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        displayName: 'Alex',
        avatarColor: '#34A853',
      },
      {
        getUid: async () => 'uid-admin',
        getFirestore: async () => firestore,
        generateId: () => `id-${++seq}`,
        now: () => clock,
      },
    );
    if (!created.ok) throw new Error('setup failed');

    clock += 1_000;
    await joinHouseholdByCode(
      {
        inviteCode: created.value.inviteCode,
        displayName: 'Sam',
        avatarColor: '#3B82F6',
      },
      {
        getUid: async () => 'uid-member',
        getFirestore: async () => firestore,
        generateId: () => `id-${++seq}`,
        now: () => clock,
      },
    );

    const memberAttempt = await rotateInviteCode(
      { householdId: created.value.householdId },
      { getUid: async () => 'uid-member', getFirestore: async () => firestore },
    );
    expect(memberAttempt.ok).toBe(false);
    if (!memberAttempt.ok) {
      expect(memberAttempt.error.code).toBe('permission_denied');
    }

    clock += 1_000;
    const rotated = await rotateInviteCode(
      { householdId: created.value.householdId },
      {
        getUid: async () => 'uid-admin',
        getFirestore: async () => firestore,
        now: () => clock,
      },
    );
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) return;

    expect(rotated.value.inviteCode).not.toBe(created.value.inviteCode);
    expect(store.has(`invites/${created.value.inviteCode}`)).toBe(false);
    expect(store.get(`invites/${rotated.value.inviteCode}`)).toMatchObject({
      householdId: created.value.householdId,
      createdByUserId: 'uid-admin',
      lastOutboxId: null,
      serverUpdatedAt: mockServerTimestampSentinel,
    });
    expect(store.get(`households/${created.value.householdId}`)?.inviteCode).toBe(
      rotated.value.inviteCode,
    );
  });

  // covers: AC-9
  it('removeMember deletes users/{targetUid} and guards last active admin inside transaction', async () => {
    const { firestore, store, setBeforeTxGet } = createInMemoryFirestore();
    let seq = 0;
    let clock = 1_700_000_000_000;

    const created = await createHousehold(
      {
        name: 'Hearth Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        displayName: 'Alex',
        avatarColor: '#34A853',
      },
      {
        getUid: async () => 'uid-admin-1',
        getFirestore: async () => firestore,
        generateId: () => `id-${++seq}`,
        now: () => clock,
      },
    );
    if (!created.ok) throw new Error('setup failed');

    clock += 1_000;
    const joined = await joinHouseholdByCode(
      {
        inviteCode: created.value.inviteCode,
        displayName: 'Sam',
        avatarColor: '#3B82F6',
      },
      {
        getUid: async () => 'uid-member-1',
        getFirestore: async () => firestore,
        generateId: () => `id-${++seq}`,
        now: () => clock,
      },
    );
    if (!joined.ok) throw new Error('setup failed');

    // Last active admin cannot remove themselves
    const lastAdminErr = await removeMember(
      { householdId: created.value.householdId, memberId: created.value.memberId },
      { getUid: async () => 'uid-admin-1', getFirestore: async () => firestore },
    );
    expect(lastAdminErr.ok).toBe(false);
    if (!lastAdminErr.ok) {
      expect(lastAdminErr.error.code).toBe('failed_precondition');
    }

    // Member cannot remove another member
    const forbidden = await removeMember(
      { householdId: created.value.householdId, memberId: created.value.memberId },
      { getUid: async () => 'uid-member-1', getFirestore: async () => firestore },
    );
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.error.code).toBe('permission_denied');
    }

    // Seed a second active admin, then simulate concurrent removal right before tx.get reads it
    const secondAdminPath = `households/${created.value.householdId}/members/admin-2`;
    store.set('users/uid-admin-2', {
      householdId: created.value.householdId,
      memberId: 'admin-2',
      updatedAtMs: clock,
    });
    store.set(secondAdminPath, {
      id: 'admin-2',
      householdId: created.value.householdId,
      userId: 'uid-admin-2',
      displayName: 'Taylor',
      avatarColor: '#EC4899',
      role: 'admin',
      alert80PctEnabled: true,
      billDueAlertsEnabled: true,
      createdAtMs: clock,
      updatedAtMs: clock,
      deletedAtMs: null,
    });

    setBeforeTxGet((path) => {
      if (path === secondAdminPath) {
        const doc = store.get(secondAdminPath);
        if (doc) {
          store.set(secondAdminPath, { ...doc, deletedAtMs: clock + 500 });
        }
      }
    });

    const concurrentLastAdminErr = await removeMember(
      { householdId: created.value.householdId, memberId: created.value.memberId },
      { getUid: async () => 'uid-admin-1', getFirestore: async () => firestore },
    );
    expect(concurrentLastAdminErr.ok).toBe(false);
    if (!concurrentLastAdminErr.ok) {
      expect(concurrentLastAdminErr.error.code).toBe('failed_precondition');
    }

    // Restore second admin as active and verify admin-1 self-removal now succeeds
    setBeforeTxGet(undefined);
    const secondDoc = store.get(secondAdminPath);
    if (secondDoc) {
      store.set(secondAdminPath, { ...secondDoc, deletedAtMs: null });
    }

    clock += 2_000;
    const selfRemoved = await removeMember(
      { householdId: created.value.householdId, memberId: created.value.memberId },
      {
        getUid: async () => 'uid-admin-1',
        getFirestore: async () => firestore,
        now: () => clock,
      },
    );
    expect(selfRemoved).toEqual({
      ok: true,
      value: { removedMemberId: created.value.memberId },
    });
    expect(store.has('users/uid-admin-1')).toBe(false);
    expect(
      store.get(`households/${created.value.householdId}/members/${created.value.memberId}`)
        ?.deletedAtMs,
    ).toBe(clock);

    // Remaining admin removes member-1
    clock += 1_000;
    const removedMember = await removeMember(
      { householdId: created.value.householdId, memberId: joined.value.memberId },
      {
        getUid: async () => 'uid-admin-2',
        getFirestore: async () => firestore,
        now: () => clock,
      },
    );
    expect(removedMember).toEqual({
      ok: true,
      value: { removedMemberId: joined.value.memberId },
    });
    expect(store.has('users/uid-member-1')).toBe(false);
  });
});
