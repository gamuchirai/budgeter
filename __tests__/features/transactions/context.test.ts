/// <reference types="jest" />
import { households, members } from '../../../src/db/schema';
import { resolveActiveHouseholdContext } from '../../../src/features/transactions/context';
import { generateUuid } from '../../../src/lib/uuid';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

describe('transactions/context', () => {
  let testDb: ReturnType<typeof createTestSqliteDb>;

  beforeEach(() => {
    testDb = createTestSqliteDb();
  });

  afterEach(() => {
    testDb.close();
  });

  it('returns null when no active household exists (AC-3)', () => {
    const res = resolveActiveHouseholdContext('uid-1', testDb.db);
    expect(res).toEqual({ ok: true, value: null });
  });

  it('resolves matching actorMember by userId and falls back to first active member when null (AC-3, AC-4)', () => {
    const now = Date.now();
    const householdId = generateUuid();
    const memberAId = generateUuid();
    const memberBId = generateUuid();
    const deletedMemberId = generateUuid();

    testDb.db
      .insert(households)
      .values({
        id: householdId,
        name: 'Miller Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'ABCD23',
        inviteCodeUpdatedAtMs: now,
        createdAtMs: now,
        updatedAtMs: now,
        deletedAtMs: null,
      })
      .run();

    testDb.db
      .insert(members)
      .values([
        {
          id: memberAId,
          householdId,
          userId: 'uid-a',
          displayName: 'Alex',
          avatarColor: '#3B28CC',
          role: 'admin',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        },
        {
          id: memberBId,
          householdId,
          userId: 'uid-b',
          displayName: 'Sam',
          avatarColor: '#F26D5B',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now + 1,
          updatedAtMs: now + 1,
          deletedAtMs: null,
        },
        {
          id: deletedMemberId,
          householdId,
          userId: 'uid-del',
          displayName: 'Removed',
          avatarColor: '#6B7280',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now + 2,
          updatedAtMs: now + 2,
          deletedAtMs: now + 3,
        },
      ])
      .run();

    const matched = resolveActiveHouseholdContext('uid-b', testDb.db);
    expect(matched.ok).toBe(true);
    if (matched.ok && matched.value) {
      expect(matched.value.actorMember.id).toBe(memberBId);
      expect(matched.value.members.map((m) => m.id)).toEqual([memberAId, memberBId]);
    }

    const fallback = resolveActiveHouseholdContext(null, testDb.db);
    expect(fallback.ok).toBe(true);
    if (fallback.ok && fallback.value) {
      expect(fallback.value.actorMember.id).toBe(memberAId);
    }
  });
});
