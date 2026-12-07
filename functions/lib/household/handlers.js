"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateInviteCode = generateInviteCode;
exports.handleCreateHousehold = handleCreateHousehold;
exports.handleJoinHouseholdByCode = handleJoinHouseholdByCode;
exports.handleRotateInviteCode = handleRotateInviteCode;
exports.handleRemoveMember = handleRemoveMember;
const node_crypto_1 = require("node:crypto");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const constants_js_1 = require("./constants.js");
const schemas_js_1 = require("./schemas.js");
const MAX_INVITE_CODE_ATTEMPTS = 8;
const JOIN_RATE_LIMIT_WINDOW_MS = 900_000;
const MAX_FAILED_JOIN_ATTEMPTS = 5;
function generateInviteCode(randomIntFn = node_crypto_1.randomInt) {
    let code = '';
    for (let i = 0; i < constants_js_1.INVITE_CODE_LENGTH; i += 1) {
        code += constants_js_1.INVITE_CODE_ALPHABET[randomIntFn(0, constants_js_1.INVITE_CODE_ALPHABET.length)];
    }
    return code;
}
function parseInput(schema, raw, label) {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
        throw new https_1.HttpsError('invalid-argument', `Invalid ${label} input.`);
    }
    return parsed.data;
}
async function allocateUniqueInviteCode(db, tx, excludeCode) {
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
    throw new https_1.HttpsError('aborted', 'Could not allocate a unique invite code. Please retry.');
}
/**
 * Creates a new household, the calling user's admin member record, all 11
 * prototype default categories, `users/{uid}`, and `invites/{code}` atomically.
 */
async function handleCreateHousehold(db, uid, rawInput) {
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    }
    const input = parseInput(schemas_js_1.createHouseholdInputSchema, rawInput, 'createHousehold');
    return db.runTransaction(async (tx) => {
        const userRef = db.doc(`users/${uid}`);
        const userSnap = await tx.get(userRef);
        if (userSnap.exists) {
            throw new https_1.HttpsError('already-exists', 'User already belongs to a household.');
        }
        const inviteCode = await allocateUniqueInviteCode(db, tx);
        const householdId = (0, node_crypto_1.randomUUID)();
        const memberId = (0, node_crypto_1.randomUUID)();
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
            serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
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
            serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
            lastOutboxId: null,
        });
        for (const category of constants_js_1.DEFAULT_CATEGORIES) {
            const categoryId = (0, node_crypto_1.randomUUID)();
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
                serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
                lastOutboxId: null,
            });
        }
        tx.set(userRef, {
            householdId,
            memberId,
            updatedAtMs: nowMs,
            serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
            lastOutboxId: null,
        });
        tx.set(inviteRef, {
            householdId,
            createdByUserId: uid,
            updatedAtMs: nowMs,
            serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
            lastOutboxId: null,
        });
        return { householdId, memberId, inviteCode };
    });
}
/**
 * Joins an existing household using a normalized 6-character invite code.
 */
async function handleJoinHouseholdByCode(db, uid, rawInput) {
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    }
    const input = parseInput(schemas_js_1.joinHouseholdByCodeInputSchema, rawInput, 'joinHouseholdByCode');
    const rateLimitRef = db.doc(`joinRateLimits/${uid}`);
    try {
        return await db.runTransaction(async (tx) => {
            const rateLimitSnap = await tx.get(rateLimitRef);
            if (rateLimitSnap.exists) {
                const rateLimitData = rateLimitSnap.data();
                if (typeof rateLimitData.blockedUntilMs === 'number' &&
                    Date.now() < rateLimitData.blockedUntilMs) {
                    throw new https_1.HttpsError('resource-exhausted', 'Too many invalid invite attempts. Please try again later.');
                }
            }
            const userRef = db.doc(`users/${uid}`);
            const userSnap = await tx.get(userRef);
            if (userSnap.exists) {
                throw new https_1.HttpsError('already-exists', 'User already belongs to a household.');
            }
            const inviteRef = db.doc(`invites/${input.inviteCode}`);
            const inviteSnap = await tx.get(inviteRef);
            if (!inviteSnap.exists) {
                throw new https_1.HttpsError('not-found', 'Invite code not found.');
            }
            const householdId = inviteSnap.data()?.householdId;
            if (!householdId) {
                throw new https_1.HttpsError('not-found', 'Invite code not found.');
            }
            const householdRef = db.doc(`households/${householdId}`);
            const householdSnap = await tx.get(householdRef);
            if (!householdSnap.exists || householdSnap.data()?.deletedAtMs !== null) {
                throw new https_1.HttpsError('not-found', 'Household not found.');
            }
            const memberId = (0, node_crypto_1.randomUUID)();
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
                serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
                lastOutboxId: null,
            });
            tx.set(userRef, {
                householdId,
                memberId,
                updatedAtMs: nowMs,
                serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
                lastOutboxId: null,
            });
            tx.delete(rateLimitRef);
            return { householdId, memberId };
        });
    }
    catch (error) {
        if (error instanceof https_1.HttpsError && error.code === 'not-found') {
            await db.runTransaction(async (rlTx) => {
                const snap = await rlTx.get(rateLimitRef);
                const nowMs = Date.now();
                const existing = snap.exists ? snap.data() : null;
                const windowExpired = !existing ||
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
                const blockedUntilMs = nextAttempts >= MAX_FAILED_JOIN_ATTEMPTS ? nowMs + JOIN_RATE_LIMIT_WINDOW_MS : null;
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
async function handleRotateInviteCode(db, uid, rawInput) {
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    }
    const input = parseInput(schemas_js_1.rotateInviteCodeInputSchema, rawInput, 'rotateInviteCode');
    return db.runTransaction(async (tx) => {
        const userSnap = await tx.get(db.doc(`users/${uid}`));
        const userData = userSnap.data();
        if (!userSnap.exists || userData?.householdId !== input.householdId) {
            throw new https_1.HttpsError('permission-denied', 'Not a member of this household.');
        }
        const callerMemberId = userData.memberId;
        if (!callerMemberId) {
            throw new https_1.HttpsError('permission-denied', 'Not a member of this household.');
        }
        const callerSnap = await tx.get(db.doc(`households/${input.householdId}/members/${callerMemberId}`));
        const callerData = callerSnap.data();
        if (!callerSnap.exists ||
            callerData?.deletedAtMs !== null ||
            callerData?.userId !== uid ||
            callerData?.role !== 'admin') {
            throw new https_1.HttpsError('permission-denied', 'Household admin role required.');
        }
        const householdRef = db.doc(`households/${input.householdId}`);
        const householdSnap = await tx.get(householdRef);
        const householdData = householdSnap.data();
        if (!householdSnap.exists || householdData?.deletedAtMs !== null) {
            throw new https_1.HttpsError('not-found', 'Household not found.');
        }
        const oldCode = householdData.inviteCode;
        const newCode = await allocateUniqueInviteCode(db, tx, oldCode);
        const prevUpdatedAtMs = typeof householdData.updatedAtMs === 'number' ? householdData.updatedAtMs : 0;
        const nowMs = Math.max(Date.now(), prevUpdatedAtMs + 1);
        if (oldCode) {
            tx.delete(db.doc(`invites/${oldCode}`));
        }
        tx.set(db.doc(`invites/${newCode}`), {
            householdId: input.householdId,
            createdByUserId: uid,
            updatedAtMs: nowMs,
            serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
            lastOutboxId: null,
        });
        tx.update(householdRef, {
            inviteCode: newCode,
            inviteCodeUpdatedAtMs: nowMs,
            updatedAtMs: nowMs,
            serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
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
async function handleRemoveMember(db, uid, rawInput) {
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    }
    const input = parseInput(schemas_js_1.removeMemberInputSchema, rawInput, 'removeMember');
    return db.runTransaction(async (tx) => {
        const userSnap = await tx.get(db.doc(`users/${uid}`));
        const userData = userSnap.data();
        if (!userSnap.exists || userData?.householdId !== input.householdId) {
            throw new https_1.HttpsError('permission-denied', 'Not a member of this household.');
        }
        const callerMemberId = userData.memberId;
        if (!callerMemberId) {
            throw new https_1.HttpsError('permission-denied', 'Not a member of this household.');
        }
        const callerSnap = await tx.get(db.doc(`households/${input.householdId}/members/${callerMemberId}`));
        const callerData = callerSnap.data();
        if (!callerSnap.exists || callerData?.deletedAtMs !== null || callerData?.userId !== uid) {
            throw new https_1.HttpsError('permission-denied', 'Active household membership required.');
        }
        const isSelf = callerMemberId === input.memberId;
        const isAdmin = callerData.role === 'admin';
        if (!isAdmin && !isSelf) {
            throw new https_1.HttpsError('permission-denied', 'Admin role required to remove other members.');
        }
        const targetRef = db.doc(`households/${input.householdId}/members/${input.memberId}`);
        const targetSnap = await tx.get(targetRef);
        const targetData = targetSnap.data();
        if (!targetSnap.exists || targetData?.deletedAtMs !== null) {
            throw new https_1.HttpsError('not-found', 'Member not found.');
        }
        if (isSelf) {
            const activeAdminsQuery = db
                .collection(`households/${input.householdId}/members`)
                .where('deletedAtMs', '==', null)
                .where('role', '==', 'admin');
            const activeAdminsSnap = await tx.get(activeAdminsQuery);
            const otherActiveAdmins = activeAdminsSnap.docs.filter((docSnap) => docSnap.id !== input.memberId);
            if (otherActiveAdmins.length === 0) {
                throw new https_1.HttpsError('failed-precondition', 'Another active admin must remain before removing yourself.');
            }
        }
        const targetUid = targetData.userId;
        const prevUpdatedAtMs = typeof targetData.updatedAtMs === 'number' ? targetData.updatedAtMs : 0;
        const nowMs = Math.max(Date.now(), prevUpdatedAtMs + 1);
        tx.update(targetRef, {
            deletedAtMs: nowMs,
            updatedAtMs: nowMs,
            serverUpdatedAt: firestore_1.FieldValue.serverTimestamp(),
            lastOutboxId: null,
        });
        if (targetUid) {
            tx.delete(db.doc(`users/${targetUid}`));
        }
        return { removedMemberId: input.memberId };
    });
}
//# sourceMappingURL=handlers.js.map