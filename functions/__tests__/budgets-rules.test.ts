import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import * as fs from 'fs';
import * as path from 'path';

const describeWithEmulator = process.env.FIRESTORE_EMULATOR_HOST ? describe : describe.skip;

describeWithEmulator('Firestore Rules: budgets restore and LWW createdAtMs', () => {
  let testEnv: RulesTestEnvironment;
  const householdId = 'hh-rules-1';
  const categoryId = 'cat-1';
  const monthKey = '2026-12';
  const budgetId = `${householdId}_${categoryId}_${monthKey}`;
  const memberUid = 'uid-member-1';

  beforeAll(async () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: 'hearth-rules-test',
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
      await setDoc(doc(db, 'users', memberUid), {
        householdId,
        memberId: 'mem-1',
        role: 'admin',
        status: 'active',
        updatedAtMs: 1000,
      });
      await setDoc(doc(db, 'households', householdId, 'members', 'mem-1'), {
        id: 'mem-1',
        householdId,
        userId: memberUid,
        displayName: 'Alex',
        avatarColor: '#3B28CC',
        role: 'admin',
        alert80PctEnabled: true,
        billDueAlertsEnabled: true,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        deletedAtMs: null,
      });
    });
  });

  it('allows restoring a soft-deleted budget and lowering createdAtMs, while blocking tombstone updates', async () => {
    const db = testEnv.authenticatedContext(memberUid).firestore();
    const budgetRef = doc(db, 'households', householdId, 'budgets', budgetId);

    // Seed soft-deleted budget
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'households', householdId, 'budgets', budgetId), {
        id: budgetId,
        householdId,
        categoryId,
        monthKey,
        limitCents: 50000,
        createdAtMs: 2000,
        updatedAtMs: 3000,
        deletedAtMs: 3000,
      });
    });

    // Updating a deleted budget while keeping deletedAtMs != null is denied
    await assertFails(
      updateDoc(budgetRef, {
        limitCents: 55000,
        updatedAtMs: 4000,
        deletedAtMs: 4000,
      }),
    );

    // Restoring deletedAtMs -> null with createdAtMs <= resource.data.createdAtMs succeeds
    await assertSucceeds(
      updateDoc(budgetRef, {
        limitCents: 60000,
        createdAtMs: 1500,
        updatedAtMs: 5000,
        deletedAtMs: null,
      }),
    );

    // Increasing createdAtMs is denied
    await assertFails(
      updateDoc(budgetRef, {
        createdAtMs: 2500,
        updatedAtMs: 6000,
      }),
    );
  });
});
