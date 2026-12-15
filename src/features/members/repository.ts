import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import { members, type MemberRow } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';
import { memberClientUpdatePayloadSchema } from '../sync/schemas';

const updateMemberInputSchema = z.object({
  householdId: z.string().min(1),
  actorMemberId: z.string().min(1),
  targetMemberId: z.string().min(1),
  displayName: z.string().trim().min(1).max(60).optional(),
  avatarColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  alert80PctEnabled: z.boolean().optional(),
  billDueAlertsEnabled: z.boolean().optional(),
});

export type UpdateMemberPreferencesInput = z.input<typeof updateMemberInputSchema>;

/** Lists all active members in a household. */
export function listActiveMembers(
  householdId: string,
  dbInstance: HearthDatabase = db,
): Result<MemberRow[], StorageError> {
  try {
    const rows = dbInstance
      .select()
      .from(members)
      .where(and(eq(members.householdId, householdId), isNull(members.deletedAtMs)))
      .orderBy(asc(members.createdAtMs))
      .all();
    return ok(rows);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to list members');
  }
}

/** Finds the active member row for a Firebase user ID. */
export function getActiveMemberByUserId(
  userId: string,
  dbInstance: HearthDatabase = db,
): Result<MemberRow | null, StorageError> {
  try {
    const row =
      dbInstance
        .select()
        .from(members)
        .where(and(eq(members.userId, userId), isNull(members.deletedAtMs)))
        .get() ?? null;
    return ok(row);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to load active member');
  }
}

/**
 * Updates a member's own profile and alert preferences, enforcing self-only
 * write authorization and enqueueing a partial-update `sync_outbox` record.
 */
export function updateMemberPreferences(
  rawInput: UpdateMemberPreferencesInput,
  dbInstance: HearthDatabase = db,
): Result<MemberRow, StorageError> {
  const parsed = updateMemberInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid member input');
  }
  const input = parsed.data;

  if (input.actorMemberId !== input.targetMemberId) {
    return storageErr('FORBIDDEN', 'Members can only update their own profile and alert preferences.');
  }

  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, input.targetMemberId),
            eq(members.householdId, input.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Member not found.');
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const updated: MemberRow = {
        ...existing,
        displayName: input.displayName ?? existing.displayName,
        avatarColor: input.avatarColor ?? existing.avatarColor,
        alert80PctEnabled: input.alert80PctEnabled ?? existing.alert80PctEnabled,
        billDueAlertsEnabled: input.billDueAlertsEnabled ?? existing.billDueAlertsEnabled,
        updatedAtMs,
      };

      const changedFields: Partial<
        Pick<
          MemberRow,
          'displayName' | 'avatarColor' | 'alert80PctEnabled' | 'billDueAlertsEnabled'
        >
      > = {};
      if (input.displayName !== undefined && input.displayName !== existing.displayName) {
        changedFields.displayName = updated.displayName;
      }
      if (input.avatarColor !== undefined && input.avatarColor !== existing.avatarColor) {
        changedFields.avatarColor = updated.avatarColor;
      }
      if (
        input.alert80PctEnabled !== undefined &&
        input.alert80PctEnabled !== existing.alert80PctEnabled
      ) {
        changedFields.alert80PctEnabled = updated.alert80PctEnabled;
      }
      if (
        input.billDueAlertsEnabled !== undefined &&
        input.billDueAlertsEnabled !== existing.billDueAlertsEnabled
      ) {
        changedFields.billDueAlertsEnabled = updated.billDueAlertsEnabled;
      }

      if (Object.keys(changedFields).length === 0) {
        return ok(existing);
      }

      tx.update(members)
        .set({ ...changedFields, updatedAtMs: updated.updatedAtMs })
        .where(eq(members.id, existing.id))
        .run();

      const payload = memberClientUpdatePayloadSchema.parse({
        ...changedFields,
        updatedAtMs: updated.updatedAtMs,
      });

      enqueueOutbox(tx, {
        entityType: 'member',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'upsert',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(updated);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to update member preferences');
  }
}
