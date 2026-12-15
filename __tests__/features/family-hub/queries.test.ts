import * as schema from '../../../src/db/schema';
import {
  getAdminInvite,
  getFamilyHubSnapshot,
} from '../../../src/features/family-hub/queries';
import { generateUuid } from '../../../src/lib/uuid';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

describe('Family Hub queries', () => {
  const householdId = generateUuid();
  const adminId = generateUuid();
  const formerMemberId = generateUuid();
  let testDb: ReturnType<typeof createTestSqliteDb>;

  beforeEach(() => {
    testDb = createTestSqliteDb();
    testDb.db
      .insert(schema.households)
      .values({
        id: householdId,
        name: 'Miller Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'ABC234',
        inviteCodeUpdatedAtMs: 1,
        createdAtMs: 1,
        updatedAtMs: 1,
        deletedAtMs: null,
      })
      .run();
    testDb.db
      .insert(schema.members)
      .values([
        {
          id: adminId,
          householdId,
          userId: 'uid-admin',
          displayName: 'Alex',
          avatarColor: '#34A853',
          role: 'admin',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: 1,
          updatedAtMs: 1,
          deletedAtMs: null,
        },
        {
          id: formerMemberId,
          householdId,
          userId: 'uid-former',
          displayName: 'Sam',
          avatarColor: '#3B82F6',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: 1,
          updatedAtMs: 2,
          deletedAtMs: 3,
        },
      ])
      .run();
  });

  afterEach(() => {
    testDb.close();
  });

  it('reconciles active and former member totals without exposing invite data', () => {
    testDb.db
      .insert(schema.transactions)
      .values([
        {
          id: generateUuid(),
          householdId,
          memberId: adminId,
          createdByMemberId: adminId,
          categoryId: generateUuid(),
          loanId: null,
          type: 'income',
          amountCents: 25_000,
          title: 'Pay',
          note: null,
          occurredAtMs: Date.UTC(2026, 11, 4),
          hasReceipt: false,
          createdAtMs: 1,
          updatedAtMs: 1,
          deletedAtMs: null,
        },
        {
          id: generateUuid(),
          householdId,
          memberId: formerMemberId,
          createdByMemberId: formerMemberId,
          categoryId: generateUuid(),
          loanId: null,
          type: 'expense',
          amountCents: 4_500,
          title: 'Groceries',
          note: null,
          occurredAtMs: Date.UTC(2026, 11, 5),
          hasReceipt: false,
          createdAtMs: 1,
          updatedAtMs: 1,
          deletedAtMs: null,
        },
      ])
      .run();

    const result = getFamilyHubSnapshot(
      {
        currentUserId: 'uid-admin',
        currentDate: { year: 2026, month: 12, day: 8 },
      },
      testDb.db,
    );

    expect(result.ok).toBe(true);
    if (!result.ok || !result.value) return;
    expect(result.value.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          memberId: adminId,
          earnedCents: 25_000,
          spentCents: 0,
          role: 'admin',
          isCurrentMember: true,
        }),
        expect.objectContaining({
          memberId: formerMemberId,
          displayName: 'Sam',
          earnedCents: 0,
          spentCents: 4_500,
          isActiveMember: false,
          role: null,
        }),
      ]),
    );
    expect(JSON.stringify(result.value)).not.toContain('ABC234');
  });

  it('returns invite details only for an active admin', () => {
    const allowed = getAdminInvite(
      { householdId, actorMemberId: adminId },
      testDb.db,
    );
    expect(allowed).toMatchObject({
      ok: true,
      value: {
        inviteCode: 'ABC234',
        joinUrl: 'https://hearth-test.firebaseapp.com/join/ABC234',
      },
    });

    const denied = getAdminInvite(
      { householdId, actorMemberId: formerMemberId },
      testDb.db,
    );
    expect(denied).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
  });
});
