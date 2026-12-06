/// <reference types="jest" />
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { DEFAULT_CATEGORIES, INVITE_CODE_ALPHABET } from '../src/household/constants';
import {
  handleCreateHousehold,
  handleJoinHouseholdByCode,
  handleRemoveMember,
  handleRotateInviteCode,
} from '../src/household/handlers';

interface InMemoryDoc {
  data: Record<string, unknown>;
}

function createInMemoryFirestore(): {
  db: Firestore;
  store: Map<string, InMemoryDoc>;
} {
  const store = new Map<string, InMemoryDoc>();

  const makeDocRef = (path: string) => ({
    id: path.split('/').pop() ?? '',
    path,
  });

  const db = {
    doc: (path: string) => makeDocRef(path),
    collection: (colPath: string) => {
      const filters: Array<{ field: string; value: unknown }> = [];
      const queryObj = {
        where(field: string, _op: string, value: unknown) {
          filters.push({ field, value });
          return queryObj;
        },
        _colPath: colPath,
        _filters: filters,
      };
      return queryObj;
    },
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const pendingWrites: Array<() => void> = [];
      const tx = {
        async get(target: { path?: string; _colPath?: string; _filters?: Array<{ field: string; value: unknown }> }) {
          if (target.path) {
            const entry = store.get(target.path);
            return {
              id: target.path.split('/').pop() ?? '',
              exists: Boolean(entry),
              data: () => (entry ? { ...entry.data } : undefined),
            };
          }
          const prefix = `${target._colPath}/`;
          const docs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
          for (const [docPath, entry] of store.entries()) {
            if (!docPath.startsWith(prefix)) continue;
            const rest = docPath.slice(prefix.length);
            if (rest.includes('/')) continue;
            const matches = (target._filters ?? []).every((f) => entry.data[f.field] === f.value);
            if (matches) {
              docs.push({ id: rest, data: () => ({ ...entry.data }) });
            }
          }
          return { docs };
        },
        set(ref: { path: string }, data: Record<string, unknown>) {
          pendingWrites.push(() => store.set(ref.path, { data: { ...data } }));
        },
        update(ref: { path: string }, data: Record<string, unknown>) {
          pendingWrites.push(() => {
            const existing = store.get(ref.path);
            if (!existing) throw new Error(`Missing doc ${ref.path}`);
            store.set(ref.path, { data: { ...existing.data, ...data } });
          });
        },
        delete(ref: { path: string }) {
          pendingWrites.push(() => store.delete(ref.path));
        },
      };

      const result = await fn(tx);
      for (const write of pendingWrites) {
        write();
      }
      return result;
    },
  };

  return { db: db as unknown as Firestore, store };
}

describe('household Cloud Functions handlers', () => {
  it('createHousehold seeds 11 default categories, admin member, CSPRNG invite, and users/{uid}', async () => {
    const { db, store } = createInMemoryFirestore();

    await expect(handleCreateHousehold(db, undefined, {})).rejects.toMatchObject({
      code: 'unauthenticated',
    });

    const created = await handleCreateHousehold(db, 'uid-1', {
      name: 'Hearth Family',
      baseCurrency: 'usd',
      budgetResetDay: 25,
      displayName: 'Alex',
      avatarColor: '#34A853',
    });

    expect(created.inviteCode).toHaveLength(6);
    for (const ch of created.inviteCode) {
      expect(INVITE_CODE_ALPHABET).toContain(ch);
    }

    const householdDoc = store.get(`households/${created.householdId}`)?.data;
    expect(householdDoc?.baseCurrency).toBe('USD');
    expect(householdDoc?.lastOutboxId).toBeNull();
    expect(householdDoc?.serverUpdatedAt).toEqual(FieldValue.serverTimestamp());

    const memberDoc = store.get(
      `households/${created.householdId}/members/${created.memberId}`,
    )?.data;
    expect(memberDoc?.role).toBe('admin');
    expect(memberDoc?.userId).toBe('uid-1');

    const userDoc = store.get('users/uid-1')?.data;
    expect(userDoc).toMatchObject({
      householdId: created.householdId,
      memberId: created.memberId,
    });

    const inviteDoc = store.get(`invites/${created.inviteCode}`)?.data;
    expect(inviteDoc?.householdId).toBe(created.householdId);

    const categoryDocs = Array.from(store.entries()).filter(([p]) =>
      p.startsWith(`households/${created.householdId}/categories/`),
    );
    expect(categoryDocs).toHaveLength(DEFAULT_CATEGORIES.length);

    await expect(
      handleCreateHousehold(db, 'uid-1', {
        name: 'Second',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        displayName: 'Alex',
        avatarColor: '#34A853',
      }),
    ).rejects.toMatchObject({ code: 'already-exists' });
  });

  it('joinHouseholdByCode normalizes lowercase codes and enforces invite + single-household constraints', async () => {
    const { db, store } = createInMemoryFirestore();
    const created = await handleCreateHousehold(db, 'uid-1', {
      name: 'Hearth Family',
      baseCurrency: 'USD',
      budgetResetDay: 1,
      displayName: 'Alex',
      avatarColor: '#34A853',
    });

    const joined = await handleJoinHouseholdByCode(db, 'uid-2', {
      inviteCode: created.inviteCode.toLowerCase(),
      displayName: 'Sam',
      avatarColor: '#3B82F6',
    });

    expect(joined.householdId).toBe(created.householdId);
    const member2 = store.get(`households/${created.householdId}/members/${joined.memberId}`)?.data;
    expect(member2?.role).toBe('member');

    await expect(
      handleJoinHouseholdByCode(db, 'uid-3', {
        inviteCode: 'ZZZZZZ',
        displayName: 'Pat',
        avatarColor: '#EC4899',
      }),
    ).rejects.toMatchObject({ code: 'not-found' });
  });

  it('rotateInviteCode enforces admin role and atomically deletes invites/{oldCode}', async () => {
    const { db, store } = createInMemoryFirestore();
    const created = await handleCreateHousehold(db, 'uid-1', {
      name: 'Hearth Family',
      baseCurrency: 'USD',
      budgetResetDay: 1,
      displayName: 'Alex',
      avatarColor: '#34A853',
    });
    await handleJoinHouseholdByCode(db, 'uid-2', {
      inviteCode: created.inviteCode,
      displayName: 'Sam',
      avatarColor: '#3B82F6',
    });

    await expect(
      handleRotateInviteCode(db, 'uid-2', { householdId: created.householdId }),
    ).rejects.toMatchObject({ code: 'permission-denied' });

    const rotated = await handleRotateInviteCode(db, 'uid-1', {
      householdId: created.householdId,
    });
    expect(rotated.inviteCode).not.toBe(created.inviteCode);
    expect(store.has(`invites/${created.inviteCode}`)).toBe(false);
    expect(store.get(`invites/${rotated.inviteCode}`)?.data.householdId).toBe(created.householdId);
  });

  it('removeMember deletes users/{targetUid} and guards against removing the last active admin', async () => {
    const { db, store } = createInMemoryFirestore();
    const created = await handleCreateHousehold(db, 'uid-1', {
      name: 'Hearth Family',
      baseCurrency: 'USD',
      budgetResetDay: 1,
      displayName: 'Alex',
      avatarColor: '#34A853',
    });
    const joined = await handleJoinHouseholdByCode(db, 'uid-2', {
      inviteCode: created.inviteCode,
      displayName: 'Sam',
      avatarColor: '#3B82F6',
    });

    // Last admin cannot remove themselves.
    await expect(
      handleRemoveMember(db, 'uid-1', {
        householdId: created.householdId,
        memberId: created.memberId,
      }),
    ).rejects.toMatchObject({ code: 'failed-precondition' });

    // Non-admin cannot remove admin.
    await expect(
      handleRemoveMember(db, 'uid-2', {
        householdId: created.householdId,
        memberId: created.memberId,
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });

    // Non-admin can remove themselves when an active admin exists.
    const selfRemoved = await handleRemoveMember(db, 'uid-2', {
      householdId: created.householdId,
      memberId: joined.memberId,
    });
    expect(selfRemoved.removedMemberId).toBe(joined.memberId);
    expect(store.has('users/uid-2')).toBe(false);
    const removedMemberDoc = store.get(
      `households/${created.householdId}/members/${joined.memberId}`,
    )?.data;
    expect(typeof removedMemberDoc?.deletedAtMs).toBe('number');
  });

  // covers: AC-9
  it('validates inputs, enforces authentication across callables, and allows admin removal of another member', async () => {
    const { db, store } = createInMemoryFirestore();

    await expect(handleJoinHouseholdByCode(db, undefined, {})).rejects.toMatchObject({
      code: 'unauthenticated',
    });
    await expect(handleRotateInviteCode(db, undefined, {})).rejects.toMatchObject({
      code: 'unauthenticated',
    });
    await expect(handleRemoveMember(db, undefined, {})).rejects.toMatchObject({
      code: 'unauthenticated',
    });

    await expect(
      handleCreateHousehold(db, 'uid-1', {
        name: 'Bad Reset',
        baseCurrency: 'USD',
        budgetResetDay: 29,
        displayName: 'Alex',
        avatarColor: '#34A853',
      }),
    ).rejects.toMatchObject({ code: 'invalid-argument' });

    const created = await handleCreateHousehold(db, 'uid-1', {
      name: 'Hearth Family',
      baseCurrency: 'USD',
      budgetResetDay: 1,
      displayName: 'Alex',
      avatarColor: '#34A853',
    });

    // Verify exact 11 prototype default categories (7 expense + 4 income).
    const categoryEntries = Array.from(store.entries())
      .filter(([p]) => p.startsWith(`households/${created.householdId}/categories/`))
      .map(([, v]) => v.data);
    expect(categoryEntries.filter((c) => c.kind === 'expense')).toHaveLength(7);
    expect(categoryEntries.filter((c) => c.kind === 'income')).toHaveLength(4);
    expect(categoryEntries.every((c) => c.isDefault === true && c.lastOutboxId === null)).toBe(true);

    // Caller already belonging to a household cannot join another.
    await expect(
      handleJoinHouseholdByCode(db, 'uid-1', {
        inviteCode: created.inviteCode,
        displayName: 'Alex',
        avatarColor: '#34A853',
      }),
    ).rejects.toMatchObject({ code: 'already-exists' });

    const joined = await handleJoinHouseholdByCode(db, 'uid-2', {
      inviteCode: `  ${created.inviteCode.toLowerCase()} `,
      displayName: 'Sam',
      avatarColor: '#3B82F6',
    });

    // Admin removes another member (not self).
    const removed = await handleRemoveMember(db, 'uid-1', {
      householdId: created.householdId,
      memberId: joined.memberId,
    });
    expect(removed.removedMemberId).toBe(joined.memberId);
    expect(store.has('users/uid-2')).toBe(false);

    // Re-removing the already soft-deleted member returns not-found.
    await expect(
      handleRemoveMember(db, 'uid-1', {
        householdId: created.householdId,
        memberId: joined.memberId,
      }),
    ).rejects.toMatchObject({ code: 'not-found' });
  });
});
