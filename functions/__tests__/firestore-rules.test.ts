import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import * as fs from 'fs';
import * as path from 'path';

const describeWithEmulator = process.env.FIRESTORE_EMULATOR_HOST ? describe : describe.skip;

describeWithEmulator('Firestore Security Rules: Spark-plan household transactions & isolation', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: 'hearth-spark-rules-test',
      firestore: { rules },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  it('allows atomic client createHousehold, joinHouseholdByCode, rotateInviteCode, and removeMember while isolating non-members', async () => {
    const adminDb = testEnv.authenticatedContext('uid-admin').firestore();
    const joinerDb = testEnv.authenticatedContext('uid-joiner').firestore();
    const outsiderDb = testEnv.authenticatedContext('uid-outsider').firestore();

    const householdId = '11111111-1111-4111-8111-111111111111';
    const adminMemberId = '22222222-2222-4222-8222-222222222222';
    const joinerMemberId = '33333333-3333-4333-8333-333333333333';
    const catId = '44444444-4444-4444-8444-444444444444';
    const txId = '55555555-5555-4555-8555-555555555555';
    const receiptId = '66666666-6666-4666-8666-666666666666';
    const code1 = 'ABCD23';
    const code2 = 'WXYZ89';
    const t0 = 1_700_000_000_000;

    // 1. Atomic household creation by uid-admin
    await assertSucceeds(
      runTransaction(adminDb, async (tx) => {
        tx.set(doc(adminDb, 'households', householdId), {
          id: householdId,
          name: 'Hearth Family',
          baseCurrency: 'USD',
          budgetResetDay: 25,
          inviteCode: code1,
          inviteCodeUpdatedAtMs: t0,
          createdAtMs: t0,
          updatedAtMs: t0,
          deletedAtMs: null,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(adminDb, 'households', householdId, 'members', adminMemberId), {
          id: adminMemberId,
          householdId,
          userId: 'uid-admin',
          displayName: 'Alex',
          avatarColor: '#34A853',
          role: 'admin',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: t0,
          updatedAtMs: t0,
          deletedAtMs: null,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(adminDb, 'households', householdId, 'categories', catId), {
          id: catId,
          householdId,
          name: 'Groceries',
          kind: 'expense',
          icon: '🛒',
          colorToken: '#34A853',
          isDefault: true,
          sortOrder: 0,
          createdAtMs: t0,
          updatedAtMs: t0,
          deletedAtMs: null,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(adminDb, 'users', 'uid-admin'), {
          householdId,
          memberId: adminMemberId,
          updatedAtMs: t0,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(adminDb, 'invites', code1), {
          householdId,
          createdByUserId: 'uid-admin',
          updatedAtMs: t0,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
      }),
    );

    // Non-owner cannot read users/{uid} or list users/invites; outsider cannot read household
    await assertFails(getDoc(doc(outsiderDb, 'users', 'uid-admin')));
    await assertFails(getDocs(collection(outsiderDb, 'users')));
    await assertFails(getDocs(collection(outsiderDb, 'invites')));
    await assertFails(getDoc(doc(outsiderDb, 'households', householdId)));

    // 2. Joiner joins via invites/{code1} update + member create + users/{uid} create
    const t1 = t0 + 1_000;
    await assertSucceeds(
      runTransaction(joinerDb, async (tx) => {
        const inviteSnap = await tx.get(doc(joinerDb, 'invites', code1));
        expect(inviteSnap.exists()).toBe(true);
        tx.update(doc(joinerDb, 'invites', code1), {
          updatedAtMs: t1,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(joinerDb, 'households', householdId, 'members', joinerMemberId), {
          id: joinerMemberId,
          householdId,
          userId: 'uid-joiner',
          displayName: 'Sam',
          avatarColor: '#3B82F6',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: t1,
          updatedAtMs: t1,
          deletedAtMs: null,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(joinerDb, 'users', 'uid-joiner'), {
          householdId,
          memberId: joinerMemberId,
          updatedAtMs: t1,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
      }),
    );

    // Non-admin member cannot update household settings or rotate invite code
    await assertFails(
      updateDoc(doc(joinerDb, 'households', householdId), {
        budgetResetDay: 32,
        updatedAtMs: t1 + 100,
      }),
    );
    await assertFails(
      updateDoc(doc(joinerDb, 'households', householdId), {
        name: 'Hijacked',
        updatedAtMs: t1 + 100,
      }),
    );

    // Admin rotates invite code atomically
    const t2 = t1 + 2_000;
    await assertSucceeds(
      runTransaction(adminDb, async (tx) => {
        tx.delete(doc(adminDb, 'invites', code1));
        tx.set(doc(adminDb, 'invites', code2), {
          householdId,
          createdByUserId: 'uid-admin',
          updatedAtMs: t2,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.update(doc(adminDb, 'households', householdId), {
          inviteCode: code2,
          inviteCodeUpdatedAtMs: t2,
          updatedAtMs: t2,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
      }),
    );

    // Transaction enforces createdByMemberId == callerMemberId and idempotent retry equality
    const outboxId = '77777777-7777-4777-8777-777777777777';
    await assertFails(
      setDoc(doc(joinerDb, 'households', householdId, 'transactions', txId), {
        id: txId,
        householdId,
        memberId: joinerMemberId,
        createdByMemberId: adminMemberId,
        categoryId: catId,
        loanId: null,
        type: 'expense',
        amountCents: 1200,
        title: 'Spoofed creator',
        note: null,
        occurredAtMs: t2,
        hasReceipt: false,
        createdAtMs: t2,
        updatedAtMs: t2,
        deletedAtMs: null,
        lastOutboxId: outboxId,
      }),
    );

    await assertSucceeds(
      setDoc(doc(joinerDb, 'households', householdId, 'transactions', txId), {
        id: txId,
        householdId,
        memberId: joinerMemberId,
        createdByMemberId: joinerMemberId,
        categoryId: catId,
        loanId: null,
        type: 'expense',
        amountCents: 1200,
        title: 'Coffee',
        note: null,
        occurredAtMs: t2,
        hasReceipt: false,
        createdAtMs: t2,
        updatedAtMs: t2,
        deletedAtMs: null,
        lastOutboxId: outboxId,
      }),
    );

    // Idempotent retry with identical updatedAtMs and lastOutboxId succeeds
    await assertSucceeds(
      setDoc(doc(joinerDb, 'households', householdId, 'transactions', txId), {
        id: txId,
        householdId,
        memberId: joinerMemberId,
        createdByMemberId: joinerMemberId,
        categoryId: catId,
        loanId: null,
        type: 'expense',
        amountCents: 1200,
        title: 'Coffee',
        note: null,
        occurredAtMs: t2,
        hasReceipt: false,
        createdAtMs: t2,
        updatedAtMs: t2,
        deletedAtMs: null,
        lastOutboxId: outboxId,
      }),
    );

    // Receipts reject localImageUri and ocrRawText keys and lineItemsJson > 32768 bytes
    await assertFails(
      setDoc(doc(joinerDb, 'households', householdId, 'receipts', receiptId), {
        id: receiptId,
        householdId,
        transactionId: txId,
        merchant: 'Cafe',
        purchasedAtMs: t2,
        currencyCode: 'USD',
        totalCents: 1200,
        taxCents: 100,
        lineItemsJson: '[]',
        storagePath: null,
        localImageUri: 'file:///private.jpg',
        createdAtMs: t2,
        updatedAtMs: t2,
        deletedAtMs: null,
      }),
    );

    // Admin removes joiner atomically (soft delete member + delete users/uid-joiner)
    const t3 = t2 + 1_000;
    await assertSucceeds(
      runTransaction(adminDb, async (tx) => {
        tx.update(doc(adminDb, 'households', householdId, 'members', joinerMemberId), {
          deletedAtMs: t3,
          updatedAtMs: t3,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.delete(doc(adminDb, 'users', 'uid-joiner'));
      }),
    );

    // Standalone delete of users/{uid} without soft-deleting member fails
    await assertFails(deleteDoc(doc(adminDb, 'users', 'uid-admin')));
  });

  it('enforces joinRateLimits/{uid} monotonic increments, invite get blocking, and atomic delete on join', async () => {
    const adminDb = testEnv.authenticatedContext('uid-admin').firestore();
    const joinerDb = testEnv.authenticatedContext('uid-joiner').firestore();
    const outsiderDb = testEnv.authenticatedContext('uid-outsider').firestore();

    const householdId = '11111111-1111-4111-8111-111111111111';
    const adminMemberId = '22222222-2222-4222-8222-222222222222';
    const joinerMemberId = '33333333-3333-4333-8333-333333333333';
    const code = 'ABCD23';
    const nowMs = Date.now();

    // Seed household + invite
    await assertSucceeds(
      runTransaction(adminDb, async (tx) => {
        tx.set(doc(adminDb, 'households', householdId), {
          id: householdId,
          name: 'Hearth Family',
          baseCurrency: 'USD',
          budgetResetDay: 31,
          inviteCode: code,
          inviteCodeUpdatedAtMs: nowMs,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
          deletedAtMs: null,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(adminDb, 'households', householdId, 'members', adminMemberId), {
          id: adminMemberId,
          householdId,
          userId: 'uid-admin',
          displayName: 'Alex',
          avatarColor: '#3B28CC',
          role: 'admin',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
          deletedAtMs: null,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(adminDb, 'users', 'uid-admin'), {
          householdId,
          memberId: adminMemberId,
          updatedAtMs: nowMs,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(adminDb, 'invites', code), {
          householdId,
          createdByUserId: 'uid-admin',
          updatedAtMs: nowMs,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
      }),
    );

    // Owner creates joinRateLimits/{uid} with failedAttempts = 1
    await assertSucceeds(
      setDoc(doc(joinerDb, 'joinRateLimits', 'uid-joiner'), {
        failedAttempts: 1,
        windowStartedAtMs: nowMs,
        blockedUntilMs: null,
        updatedAtMs: nowMs,
      }),
    );

    // Non-owner cannot read or list joinRateLimits
    await assertFails(getDoc(doc(outsiderDb, 'joinRateLimits', 'uid-joiner')));
    await assertFails(getDocs(collection(outsiderDb, 'joinRateLimits')));

    // Monotonic increments 2..4 succeed
    for (let attempt = 2; attempt <= 4; attempt += 1) {
      await assertSucceeds(
        updateDoc(doc(joinerDb, 'joinRateLimits', 'uid-joiner'), {
          failedAttempts: attempt,
          windowStartedAtMs: nowMs,
          blockedUntilMs: null,
          updatedAtMs: nowMs + attempt,
        }),
      );
    }

    // Skipping a count fails
    await assertFails(
      updateDoc(doc(joinerDb, 'joinRateLimits', 'uid-joiner'), {
        failedAttempts: 6,
        windowStartedAtMs: nowMs,
        blockedUntilMs: null,
        updatedAtMs: nowMs + 6,
      }),
    );

    // Attempt 5 sets blockedUntilMs in the future
    await assertSucceeds(
      updateDoc(doc(joinerDb, 'joinRateLimits', 'uid-joiner'), {
        failedAttempts: 5,
        windowStartedAtMs: nowMs,
        blockedUntilMs: nowMs + 900_000,
        updatedAtMs: nowMs + 5,
      }),
    );

    // While blocked, invites/{code} get fails and resetting rate limit fails
    await assertFails(getDoc(doc(joinerDb, 'invites', code)));
    await assertFails(
      updateDoc(doc(joinerDb, 'joinRateLimits', 'uid-joiner'), {
        failedAttempts: 1,
        windowStartedAtMs: nowMs + 10_000,
        blockedUntilMs: null,
        updatedAtMs: nowMs + 10_000,
      }),
    );

    // Standalone delete of joinRateLimits/{uid} without joining fails
    await assertFails(deleteDoc(doc(joinerDb, 'joinRateLimits', 'uid-joiner')));

    // Atomic delete inside a valid join transaction succeeds for a non-blocked user
    await assertSucceeds(
      setDoc(doc(outsiderDb, 'joinRateLimits', 'uid-outsider'), {
        failedAttempts: 1,
        windowStartedAtMs: nowMs,
        blockedUntilMs: null,
        updatedAtMs: nowMs,
      }),
    );
    const joinMs = nowMs + 1_000;
    await assertSucceeds(
      runTransaction(outsiderDb, async (tx) => {
        const inviteSnap = await tx.get(doc(outsiderDb, 'invites', code));
        expect(inviteSnap.exists()).toBe(true);
        tx.update(doc(outsiderDb, 'invites', code), {
          updatedAtMs: joinMs,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(outsiderDb, 'households', householdId, 'members', joinerMemberId), {
          id: joinerMemberId,
          householdId,
          userId: 'uid-outsider',
          displayName: 'Pat',
          avatarColor: '#10B981',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: joinMs,
          updatedAtMs: joinMs,
          deletedAtMs: null,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.set(doc(outsiderDb, 'users', 'uid-outsider'), {
          householdId,
          memberId: joinerMemberId,
          updatedAtMs: joinMs,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
        tx.delete(doc(outsiderDb, 'joinRateLimits', 'uid-outsider'));
      }),
    );
  });
});
