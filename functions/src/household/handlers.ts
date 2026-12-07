import { randomInt, randomUUID } from 'node:crypto';
import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import {
  DEFAULT_CATEGORIES,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
} from './constants.js';
import {
  createHouseholdInputSchema,
  joinHouseholdByCodeInputSchema,
  removeMemberInputSchema,
  rotateInviteCodeInputSchema,
  type CreateHouseholdOutput,
  type JoinHouseholdByCodeOutput,
  type RemoveMemberOutput,
  type RotateInviteCodeOutput,
} from './schemas.js';

const MAX_INVITE_CODE_ATTEMPTS = 8;
const JOIN_RATE_LIMIT_WINDOW_MS = 900_000;
const MAX_FAILED_JOIN_ATTEMPTS = 5;

interface JoinRateLimitDoc {
  failedAttempts: number;
  windowStartedAtMs: number;
  blockedUntilMs: number | null;
  updatedAtMs: number;
}

export function generateInviteCode(
  randomIntFn: (min: number, max: number) => number = randomInt,
): string {
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    code += INVITE_CODE_ALPHABET[randomIntFn(0, INVITE_CODE_ALPHABET.length)];
  }
  return code;
}

function parseInput<T>(
  schema: { safeParse: (data: unknown) => { success: true; data: T } | { success: false } },
  raw: unknown,
  label: string,
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpsError('invalid-argument', `Invalid ${label} input.`);
  }
  return parsed.data;
}

async function allocateUniqueInviteCode(
  db: Firestore,
  tx: Transaction,
  excludeCode?: string,
): Promise<string> {
  for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt += 1) {
    const candidate = generateInviteCode();
    if (candidate === excludeCode) {
      continue;
    }
    const inviteSnap = await tx.get(db.doc(`invites/${candidate}`));
    if (!inviteSnap.exists) {
      return candidate;
    }
  }
  throw new HttpsError('aborted', 'Could not allocate a unique invite code. Please retry.');
}

/**
 * Creates a new household, the calling user's admin member record, all 11
 * prototype default categories, `users/{uid}`, and `invites/{code}` atomically.
 */
export async function handleCreateHousehold(
  db: Firestore,
  uid: string | undefined,
  rawInput: unknown,
): Promise<CreateHouseholdOutput> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const input = parseInput(createHouseholdInputSchema, rawInput, 'createHousehold');

  return db.runTransaction(async (tx) => {
    const userRef = db.doc(`users/${uid}`);
    const userSnap = await tx.get(userRef);
    if (userSnap.exists) {
      throw new HttpsError('already-exists', 'User already belongs to a household.');
    }

    const inviteCode = await allocateUniqueInviteCode(db, tx);
    const householdId = randomUUID();
    const memberId = randomUUID();
    const nowMs = Date.now();

    const householdRef = db.doc(`households/${householdId}`);
    const memberRef = db.doc(`households/${householdId}/members/${memberId}`);
    const inviteRef = db.doc(`invites/${inviteCode}`);

    tx.set(householdRef, {
      id: householdId,
      name: input.name,
      baseCurrency: input.baseCurrency,
      budgetResetDay: input.budgetResetDay,
      inviteCode,
      inviteCodeUpdatedAtMs: nowMs,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
      deletedAtMs: null,
      serverUpdatedAt: FieldValue.serverTimestamp(),
      lastOutboxId: null,
    });

    tx.set(memberRef, {
      id: memberId,
      householdId,
      userId: uid,
      displayName: input.displayName,
      avatarColor: input.avatarColor,
      role: 'admin',
      alert80PctEnabled: true,
      billDueAlertsEnabled: true,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
      deletedAtMs: null,
      serverUpdatedAt: FieldValue.serverTimestamp(),
      lastOutboxId: null,
    });

    for (const category of DEFAULT_CATEGORIES) {
      const categoryId = randomUUID();
      const categoryRef = db.doc(`households/${householdId}/categories/${categoryId}`);
      tx.set(categoryRef, {
        id: categoryId,
        householdId,
        name: category.name,
        kind: category.kind,
        icon: category.icon,
        colorToken: category.colorToken,
        isDefault: true,
        sortOrder: category.sortOrder,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
        serverUpdatedAt: FieldValue.serverTimestamp(),
        lastOutboxId: null,
      });
    }

    tx.set(userRef, {
      householdId,
      memberId,
      updatedAtMs: nowMs,
      serverUpdatedAt: FieldValue.serverTimestamp(),
      lastOutboxId: null,
    });

    tx.set(inviteRef, {
      householdId,
      createdByUserId: uid,
      updatedAtMs: nowMs,
      serverUpdatedAt: FieldValue.serverTimestamp(),
      lastOutboxId: null,
    });

    return { householdId, memberId, inviteCode };
  });
}

/**
 * Joins an existing household using a normalized 6-character invite code.
 */
export async function handleJoinHouseholdByCode(
  db: Firestore,
  uid: string | undefined,
  rawInput: unknown,
): Promise<JoinHouseholdByCodeOutput> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const input = parseInput(joinHouseholdByCodeInputSchema, rawInput, 'joinHouseholdByCode');
  const rateLimitRef = db.doc(`joinRateLimits/${uid}`);

  try {
    return await db.runTransaction(async (tx) => {
      const rateLimitSnap = await tx.get(rateLimitRef);
      if (rateLimitSnap.exists) {
        const rateLimitData = rateLimitSnap.data() as Partial<JoinRateLimitDoc>;
        if (
          typeof rateLimitData.blockedUntilMs === 'number' &&
          Date.now() < rateLimitData.blockedUntilMs
        ) {
          throw new HttpsError(
            'resource-exhausted',
            'Too many invalid invite attempts. Please try again later.',
          );
        }
      }

      const userRef = db.doc(`users/${uid}`);
      const userSnap = await tx.get(userRef);
      if (userSnap.exists) {
        throw new HttpsError('already-exists', 'User already belongs to a household.');
      }

      const inviteRef = db.doc(`invites/${input.inviteCode}`);
      const inviteSnap = await tx.get(inviteRef);
      if (!inviteSnap.exists) {
        throw new HttpsError('not-found', 'Invite code not found.');
      }

      const householdId = inviteSnap.data()?.householdId as string | undefined;
      if (!householdId) {
        throw new HttpsError('not-found', 'Invite code not found.');
      }

      const householdRef = db.doc(`households/${householdId}`);
      const householdSnap = await tx.get(householdRef);
      if (!householdSnap.exists || householdSnap.data()?.deletedAtMs !== null) {
        throw new HttpsError('not-found', 'Household not found.');
      }

      const memberId = randomUUID();
      const nowMs = Date.now();
      const memberRef = db.doc(`households/${householdId}/members/${memberId}`);

      tx.set(memberRef, {
        id: memberId,
        householdId,
        userId: uid,
        displayName: input.displayName,
        avatarColor: input.avatarColor,
        role: 'member',
        alert80PctEnabled: true,
        billDueAlertsEnabled: true,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
        serverUpdatedAt: FieldValue.serverTimestamp(),
        lastOutboxId: null,
      });

      tx.set(userRef, {
        householdId,
        memberId,
        updatedAtMs: nowMs,
        serverUpdatedAt: FieldValue.serverTimestamp(),
        lastOutboxId: null,
      });

      tx.delete(rateLimitRef);

      return { householdId, memberId };
    });
  } catch (error) {
    if (error instanceof HttpsError && error.code === 'not-found') {
      await db.runTransaction(async (rlTx) => {
        const snap = await rlTx.get(rateLimitRef);
        const nowMs = Date.now();
        const existing = snap.exists ? (snap.data() as Partial<JoinRateLimitDoc>) : null;
        const windowExpired =
          !existing ||
          typeof existing.windowStartedAtMs !== 'number' ||
          nowMs - existing.windowStartedAtMs >= JOIN_RATE_LIMIT_WINDOW_MS ||
          (typeof existing.blockedUntilMs === 'number' && nowMs >= existing.blockedUntilMs);

        if (windowExpired) {
          rlTx.set(rateLimitRef, {
            failedAttempts: 1,
            windowStartedAtMs: nowMs,
            blockedUntilMs: null,
            updatedAtMs: nowMs,
          });
          return;
        }

        const nextAttempts = (existing.failedAttempts ?? 0) + 1;
        const blockedUntilMs =
          nextAttempts >= MAX_FAILED_JOIN_ATTEMPTS ? nowMs + JOIN_RATE_LIMIT_WINDOW_MS : null;
        rlTx.set(rateLimitRef, {
          failedAttempts: nextAttempts,
          windowStartedAtMs: existing.windowStartedAtMs,
          blockedUntilMs,
          updatedAtMs: nowMs,
        });
      });
    }
    throw error;
  }
}

/**
 * Rotates a household's 6-character invite code, atomically deleting `invites/{oldCode}`.
 */
export async function handleRotateInviteCode(
  db: Firestore,
  uid: string | undefined,
  rawInput: unknown,
): Promise<RotateInviteCodeOutput> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const input = parseInput(rotateInviteCodeInputSchema, rawInput, 'rotateInviteCode');

  return db.runTransaction(async (tx) => {
    const userSnap = await tx.get(db.doc(`users/${uid}`));
    const userData = userSnap.data();
    if (!userSnap.exists || userData?.householdId !== input.householdId) {
      throw new HttpsError('permission-denied', 'Not a member of this household.');
    }

    const callerMemberId = userData.memberId as string | undefined;
    if (!callerMemberId) {
      throw new HttpsError('permission-denied', 'Not a member of this household.');
    }

    const callerSnap = await tx.get(
      db.doc(`households/${input.householdId}/members/${callerMemberId}`),
    );
    const callerData = callerSnap.data();
    if (
      !callerSnap.exists ||
      callerData?.deletedAtMs !== null ||
      callerData?.userId !== uid ||
      callerData?.role !== 'admin'
    ) {
      throw new HttpsError('permission-denied', 'Household admin role required.');
    }

    const householdRef = db.doc(`households/${input.householdId}`);
    const householdSnap = await tx.get(householdRef);
    const householdData = householdSnap.data();
    if (!householdSnap.exists || householdData?.deletedAtMs !== null) {
      throw new HttpsError('not-found', 'Household not found.');
    }

    const oldCode = householdData.inviteCode as string | undefined;
    const newCode = await allocateUniqueInviteCode(db, tx, oldCode);
    const prevUpdatedAtMs =
      typeof householdData.updatedAtMs === 'number' ? householdData.updatedAtMs : 0;
    const nowMs = Math.max(Date.now(), prevUpdatedAtMs + 1);

    if (oldCode) {
      tx.delete(db.doc(`invites/${oldCode}`));
    }

    tx.set(db.doc(`invites/${newCode}`), {
      householdId: input.householdId,
      createdByUserId: uid,
      updatedAtMs: nowMs,
      serverUpdatedAt: FieldValue.serverTimestamp(),
      lastOutboxId: null,
    });

    tx.update(householdRef, {
      inviteCode: newCode,
      inviteCodeUpdatedAtMs: nowMs,
      updatedAtMs: nowMs,
      serverUpdatedAt: FieldValue.serverTimestamp(),
      lastOutboxId: null,
    });

    return { inviteCode: newCode, inviteCodeUpdatedAtMs: nowMs };
  });
}

/**
 * Soft-deletes a household member and removes `users/{targetUid}` so their
 * access revokes immediately. Admins may remove other members, and a member may
 * remove themselves when another active admin remains.
 */
export async function handleRemoveMember(
  db: Firestore,
  uid: string | undefined,
  rawInput: unknown,
): Promise<RemoveMemberOutput> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const input = parseInput(removeMemberInputSchema, rawInput, 'removeMember');

  return db.runTransaction(async (tx) => {
    const userSnap = await tx.get(db.doc(`users/${uid}`));
    const userData = userSnap.data();
    if (!userSnap.exists || userData?.householdId !== input.householdId) {
      throw new HttpsError('permission-denied', 'Not a member of this household.');
    }

    const callerMemberId = userData.memberId as string | undefined;
    if (!callerMemberId) {
      throw new HttpsError('permission-denied', 'Not a member of this household.');
    }

    const callerSnap = await tx.get(
      db.doc(`households/${input.householdId}/members/${callerMemberId}`),
    );
    const callerData = callerSnap.data();
    if (!callerSnap.exists || callerData?.deletedAtMs !== null || callerData?.userId !== uid) {
      throw new HttpsError('permission-denied', 'Active household membership required.');
    }

    const isSelf = callerMemberId === input.memberId;
    const isAdmin = callerData.role === 'admin';
    if (!isAdmin && !isSelf) {
      throw new HttpsError('permission-denied', 'Admin role required to remove other members.');
    }

    const targetRef = db.doc(`households/${input.householdId}/members/${input.memberId}`);
    const targetSnap = await tx.get(targetRef);
    const targetData = targetSnap.data();
    if (!targetSnap.exists || targetData?.deletedAtMs !== null) {
      throw new HttpsError('not-found', 'Member not found.');
    }

    if (isSelf) {
      const activeAdminsQuery = db
        .collection(`households/${input.householdId}/members`)
        .where('deletedAtMs', '==', null)
        .where('role', '==', 'admin');
      const activeAdminsSnap = await tx.get(activeAdminsQuery);
      const otherActiveAdmins = activeAdminsSnap.docs.filter((docSnap) => docSnap.id !== input.memberId);
      if (otherActiveAdmins.length === 0) {
        throw new HttpsError(
          'failed-precondition',
          'Another active admin must remain before removing yourself.',
        );
      }
    }

    const targetUid = targetData.userId as string | undefined;
    const prevUpdatedAtMs =
      typeof targetData.updatedAtMs === 'number' ? targetData.updatedAtMs : 0;
    const nowMs = Math.max(Date.now(), prevUpdatedAtMs + 1);

    tx.update(targetRef, {
      deletedAtMs: nowMs,
      updatedAtMs: nowMs,
      serverUpdatedAt: FieldValue.serverTimestamp(),
      lastOutboxId: null,
    });

    if (targetUid) {
      tx.delete(db.doc(`users/${targetUid}`));
    }

    return { removedMemberId: input.memberId };
  });
}
