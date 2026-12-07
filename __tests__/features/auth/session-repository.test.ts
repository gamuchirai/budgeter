/// <reference types="jest" />
import { truncateAllTables } from '../../../src/db/client';
import {
  clearPendingInviteCode,
  clearPendingMagicLink,
  getAuthSessionState,
  setLastSignedInUid,
  setPendingInviteCode,
  setPendingMagicLink,
} from '../../../src/features/auth/session-repository';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

describe('auth_session_state repository', () => {
  it('upserts singleton state, normalizes fields, and clears on 10-table truncate', () => {
    const testDb = createTestSqliteDb();

    try {
      const empty = getAuthSessionState(testDb.db);
      expect(empty).toEqual({ ok: true, value: null });

      const uidRes = setLastSignedInUid('uid-123', testDb.db, 1000);
      expect(uidRes.ok).toBe(true);
      if (uidRes.ok) {
        expect(uidRes.value.id).toBe(1);
        expect(uidRes.value.lastSignedInUid).toBe('uid-123');
      }

      const magicRes = setPendingMagicLink('  Alex@Example.COM ', 2000, testDb.db);
      expect(magicRes.ok).toBe(true);
      if (magicRes.ok) {
        expect(magicRes.value.pendingMagicLinkEmail).toBe('alex@example.com');
        expect(magicRes.value.pendingMagicLinkSentAtMs).toBe(2000);
        expect(magicRes.value.lastSignedInUid).toBe('uid-123');
      }

      const inviteRes = setPendingInviteCode(' abcd23 ', 3000, testDb.db);
      expect(inviteRes.ok).toBe(true);
      if (inviteRes.ok) {
        expect(inviteRes.value.pendingInviteCode).toBe('ABCD23');
        expect(inviteRes.value.pendingInviteReceivedAtMs).toBe(3000);
      }

      const clearedMagic = clearPendingMagicLink(testDb.db, 4000);
      expect(clearedMagic.ok).toBe(true);
      if (clearedMagic.ok) {
        expect(clearedMagic.value.pendingMagicLinkEmail).toBeNull();
        expect(clearedMagic.value.pendingMagicLinkSentAtMs).toBeNull();
        expect(clearedMagic.value.pendingInviteCode).toBe('ABCD23');
      }

      const clearedInvite = clearPendingInviteCode(testDb.db, 5000);
      expect(clearedInvite.ok).toBe(true);
      if (clearedInvite.ok) {
        expect(clearedInvite.value.pendingInviteCode).toBeNull();
      }

      const truncRes = truncateAllTables(testDb.db);
      expect(truncRes).toEqual({ ok: true, value: undefined });
      expect(getAuthSessionState(testDb.db)).toEqual({ ok: true, value: null });
    } finally {
      testDb.close();
    }
  });
});
