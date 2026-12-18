import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import * as fs from 'fs';
import * as path from 'path';

const describeWithEmulator = process.env.FIRESTORE_EMULATOR_HOST ? describe : describe.skip;

describeWithEmulator('Firestore Rules: envelope_transfers, envelope_split_rules, and loan_payment categoryId', () => {
  let testEnv: RulesTestEnvironment;
  const householdId = 'hh-env-1';
  const adminUid = 'uid-admin-1';
  const memberUid = 'uid-member-1';

  beforeAll(async () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: 'hearth-env-rules-test',
      firestore: { rules },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', adminUid), {
        householdId,
        memberId: 'mem-admin',
        role: 'admin',
        status: 'active',
        updatedAtMs: 1000,
      });
      await setDoc(doc(db, 'households', householdId, 'members', 'mem-admin'), {
        id: 'mem-admin',
        householdId,
        userId: adminUid,
        displayName: 'Admin',
        avatarColor: '#3B28CC',
        role: 'admin',
        alert80PctEnabled: true,
        billDueAlertsEnabled: true,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        deletedAtMs: null,
      });

      await setDoc(doc(db, 'users', memberUid), {
        householdId,
        memberId: 'mem-member',
        role: 'member',
        status: 'active',
        updatedAtMs: 1000,
      });
      await setDoc(doc(db, 'households', householdId, 'members', 'mem-member'), {
        id: 'mem-member',
        householdId,
        userId: memberUid,
        displayName: 'Member',
        avatarColor: '#F26D5B',
        role: 'member',
        alert80PctEnabled: true,
        billDueAlertsEnabled: true,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        deletedAtMs: null,
      });
    });
  });

  it('allows active members to create and soft-delete own envelope_transfers, forbids spoofing or hard delete', async () => {
    const memberDb = testEnv.authenticatedContext(memberUid).firestore();
    const transferRef = doc(memberDb, 'households', householdId, 'envelope_transfers', 'tr-1');

    // Spoofing another memberId fails
    await assertFails(
      setDoc(doc(memberDb, 'households', householdId, 'envelope_transfers', 'tr-spoof'), {
        id: 'tr-spoof',
        householdId,
        memberId: 'mem-admin',
        fromCategoryId: null,
        toCategoryId: 'cat-1',
        amountCents: 1000,
        note: null,
        occurredAtMs: 2000,
        createdAtMs: 2000,
        updatedAtMs: 2000,
        deletedAtMs: null,
      }),
    );

    // Valid member create succeeds
    await assertSucceeds(
      setDoc(transferRef, {
        id: 'tr-1',
        householdId,
        memberId: 'mem-member',
        fromCategoryId: null,
        toCategoryId: 'cat-1',
        amountCents: 1000,
        note: 'Split',
        occurredAtMs: 2000,
        createdAtMs: 2000,
        updatedAtMs: 2000,
        deletedAtMs: null,
      }),
    );

    // Soft delete succeeds
    await assertSucceeds(
      updateDoc(transferRef, {
        updatedAtMs: 3000,
        deletedAtMs: 3000,
      }),
    );

    // Hard delete fails
    await assertFails(deleteDoc(transferRef));
  });

  it('restricts envelope_split_rules and isLoanEnvelope categories to admins', async () => {
    const adminDb = testEnv.authenticatedContext(adminUid).firestore();
    const memberDb = testEnv.authenticatedContext(memberUid).firestore();
    const ruleId = `${householdId}_cat-1`;

    await assertFails(
      setDoc(doc(memberDb, 'households', householdId, 'envelope_split_rules', ruleId), {
        id: ruleId,
        householdId,
        categoryId: 'cat-1',
        splitBasisPoints: 5000,
        createdAtMs: 2000,
        updatedAtMs: 2000,
        deletedAtMs: null,
      }),
    );

    await assertSucceeds(
      setDoc(doc(adminDb, 'households', householdId, 'envelope_split_rules', ruleId), {
        id: ruleId,
        householdId,
        categoryId: 'cat-1',
        splitBasisPoints: 5000,
        createdAtMs: 2000,
        updatedAtMs: 2000,
        deletedAtMs: null,
      }),
    );

    // Non-admin cannot create isLoanEnvelope: true category
    await assertFails(
      setDoc(doc(memberDb, 'households', householdId, 'categories', 'cat-loan'), {
        id: 'cat-loan',
        householdId,
        name: 'Debt',
        kind: 'expense',
        icon: '💳',
        colorToken: '#3B28CC',
        isDefault: true,
        isLoanEnvelope: true,
        sortOrder: 999,
        createdAtMs: 2000,
        updatedAtMs: 2000,
        deletedAtMs: null,
      }),
    );
  });

  it('allows loan_payment transactions with non-null categoryId', async () => {
    const memberDb = testEnv.authenticatedContext(memberUid).firestore();
    await assertSucceeds(
      setDoc(doc(memberDb, 'households', householdId, 'transactions', 'tx-loan-1'), {
        id: 'tx-loan-1',
        householdId,
        memberId: 'mem-member',
        createdByMemberId: 'mem-member',
        categoryId: `${householdId}_loan_envelope`,
        loanId: 'loan-1',
        type: 'loan_payment',
        amountCents: 5000,
        title: 'Car Loan',
        note: null,
        occurredAtMs: 2000,
        hasReceipt: false,
        createdAtMs: 2000,
        updatedAtMs: 2000,
        deletedAtMs: null,
      }),
    );
  });
});
