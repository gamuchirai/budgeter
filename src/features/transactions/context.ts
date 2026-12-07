import { and, asc, eq, isNull } from 'drizzle-orm';

import { db, type HearthDatabase } from '../../db/client';
import { households, members, type HouseholdRow, type MemberRow } from '../../db/schema';
import { ok, type Result, type StorageError } from '../../lib/result';
import { toStorageFailure } from '../sync/outbox';

export interface ActiveHouseholdContext {
  readonly household: HouseholdRow;
  readonly actorMember: MemberRow;
  readonly members: readonly MemberRow[];
}

/**
 * Resolves the active household, active household members, and the actor member
 * matching `userId` (falling back to the first active member in pre-auth dev builds).
 */
export function resolveActiveHouseholdContext(
  userId?: string | null,
  dbInstance: HearthDatabase = db,
): Result<ActiveHouseholdContext | null, StorageError> {
  try {
    const household = dbInstance
      .select()
      .from(households)
      .where(isNull(households.deletedAtMs))
      .orderBy(asc(households.createdAtMs))
      .limit(1)
      .get();

    if (!household) {
      return ok(null);
    }

    const activeMembers = dbInstance
      .select()
      .from(members)
      .where(and(eq(members.householdId, household.id), isNull(members.deletedAtMs)))
      .orderBy(asc(members.createdAtMs))
      .all();

    if (activeMembers.length === 0) {
      return ok(null);
    }

    const trimmedUid = userId?.trim();
    const actorMember =
      (trimmedUid ? activeMembers.find((m) => m.userId === trimmedUid) : undefined) ??
      activeMembers[0];

    return ok({
      household,
      actorMember,
      members: activeMembers,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to resolve active household context');
  }
}
