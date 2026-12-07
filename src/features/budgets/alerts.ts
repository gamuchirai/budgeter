import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import { budgetAlertDismissals } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';

export type BudgetAlertTier = 'warning' | 'over';

const dismissBudgetAlertInputSchema = z.object({
  householdId: z.string().min(1),
  monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM'),
  tier: z.enum(['warning', 'over']),
});

export type DismissBudgetAlertInput = z.input<typeof dismissBudgetAlertInputSchema>;

/**
 * Persists a local-only dismissal for the Budgets alert banner in
 * `budget_alert_dismissals`, ensuring `'warning'` never overwrites `'over'`.
 */
export function dismissBudgetAlertBanner(
  rawInput: DismissBudgetAlertInput,
  dbInstance: HearthDatabase = db,
): Result<void, StorageError> {
  const parsed = dismissBudgetAlertInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid alert dismissal input',
    );
  }
  const { householdId, monthKey, tier } = parsed.data;
  const id = `${householdId}_${monthKey}`;

  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(budgetAlertDismissals)
        .where(eq(budgetAlertDismissals.id, id))
        .get();

      if (existing && existing.dismissedTier === 'over' && tier === 'warning') {
        return ok(undefined);
      }

      const updatedAtMs = existing ? nextMonotonicTimestamp(existing.updatedAtMs) : Date.now();

      if (existing) {
        tx.update(budgetAlertDismissals)
          .set({
            dismissedTier: tier,
            updatedAtMs,
          })
          .where(eq(budgetAlertDismissals.id, id))
          .run();
      } else {
        tx.insert(budgetAlertDismissals)
          .values({
            id,
            householdId,
            monthKey,
            dismissedTier: tier,
            updatedAtMs,
          })
          .run();
      }

      return ok(undefined);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to dismiss budget alert banner');
  }
}
