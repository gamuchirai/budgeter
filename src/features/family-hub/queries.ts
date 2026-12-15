import { and, asc, eq, isNull } from 'drizzle-orm';
import { db, type HearthDatabase } from '../../db/client';
import { households, members, type HouseholdRow, type MemberRow } from '../../db/schema';
import { getBudgetPeriodWindow, type LocalCalendarDate } from '../../lib/period';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { getAuthLinkOrigin } from '../auth/auth-service';
import { getHouseholdPeriodSummary, type MemberPeriodTotal } from '../budgets/queries';
import { toStorageFailure } from '../sync/outbox';

export type FamilyHubHousehold = Omit<HouseholdRow, 'inviteCode' | 'inviteCodeUpdatedAtMs'>;

export interface FamilyHubMemberSummary extends MemberPeriodTotal {
  readonly role: MemberRow['role'] | null;
  readonly isCurrentMember: boolean;
}

export interface FamilyHubSnapshot {
  readonly household: FamilyHubHousehold;
  readonly actor: MemberRow;
  readonly period: {
    readonly label: string;
    readonly rangeLabel: string;
    readonly startMs: number;
    readonly endMs: number;
  };
  readonly members: readonly FamilyHubMemberSummary[];
}

export interface FamilyHubSnapshotInput {
  readonly currentUserId: string;
  readonly currentDate: LocalCalendarDate;
}

function withoutInviteFields(household: HouseholdRow): FamilyHubHousehold {
  const { inviteCode: _inviteCode, inviteCodeUpdatedAtMs: _inviteCodeUpdatedAtMs, ...safe } =
    household;
  return safe;
}

/** Builds the private Family Hub snapshot without exposing the invite code. */
export function getFamilyHubSnapshot(
  input: FamilyHubSnapshotInput,
  dbInstance: HearthDatabase = db,
): Result<FamilyHubSnapshot | null, StorageError> {
  try {
    const household =
      dbInstance
        .select()
        .from(households)
        .where(isNull(households.deletedAtMs))
        .orderBy(asc(households.createdAtMs))
        .limit(1)
        .get() ?? null;

    if (!household) {
      return ok(null);
    }

    const actor =
      dbInstance
        .select()
        .from(members)
        .where(
          and(
            eq(members.householdId, household.id),
            eq(members.userId, input.currentUserId),
            isNull(members.deletedAtMs),
          ),
        )
        .get() ?? null;

    if (!actor) {
      return storageErr('FORBIDDEN', 'Your active household member could not be found.');
    }

    const summary = getHouseholdPeriodSummary(
      {
        householdId: household.id,
        referenceDate: input.currentDate,
        budgetResetDay: household.budgetResetDay,
      },
      dbInstance,
    );
    if (!summary.ok) {
      return summary;
    }

    const period = getBudgetPeriodWindow(input.currentDate, household.budgetResetDay);
    const knownMembers = dbInstance
      .select()
      .from(members)
      .where(eq(members.householdId, household.id))
      .all();
    const memberById = new Map(knownMembers.map((member) => [member.id, member]));
    const memberSummaries: FamilyHubMemberSummary[] = summary.value.memberTotals.map((total) => {
      const member = memberById.get(total.memberId);
      return {
        ...total,
        displayName: total.displayName ?? 'Former member',
        role: total.isActiveMember ? member?.role ?? 'member' : null,
        isCurrentMember: total.memberId === actor.id,
      };
    });

    return ok({
      household: withoutInviteFields(household),
      actor,
      period: {
        label: period.label,
        rangeLabel: period.rangeLabel,
        startMs: period.startMs,
        endMs: period.endMs,
      },
      members: memberSummaries,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to load Family Hub');
  }
}

export interface AdminInvite {
  readonly inviteCode: string;
  readonly joinUrl: string;
}

/** Reads invite details only after rechecking that the actor is an active admin. */
export function getAdminInvite(
  input: { readonly householdId: string; readonly actorMemberId: string },
  dbInstance: HearthDatabase = db,
): Result<AdminInvite, StorageError> {
  try {
    const actor =
      dbInstance
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, input.actorMemberId),
            eq(members.householdId, input.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get() ?? null;

    if (!actor || actor.role !== 'admin') {
      return storageErr('FORBIDDEN', 'Only an active household admin can share an invite.');
    }

    const household =
      dbInstance
        .select()
        .from(households)
        .where(and(eq(households.id, input.householdId), isNull(households.deletedAtMs)))
        .get() ?? null;
    if (!household) {
      return storageErr('NOT_FOUND', 'Household not found.');
    }

    return ok({
      inviteCode: household.inviteCode,
      joinUrl: `${getAuthLinkOrigin()}/join/${household.inviteCode}`,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to load household invite');
  }
}
