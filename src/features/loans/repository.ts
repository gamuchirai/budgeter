import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import { loans, type LoanRow } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { generateUuid } from '../../lib/uuid';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';
import { loanDocSchema } from '../sync/schemas';

const MAX_LOAN_CENTS = 9_999_999_999;
const MAX_APR_BPS = 10_000;

const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

const normalizedLenderSchema = z.preprocess(
  (value) => {
    if (typeof value !== 'string') {
      return value;
    }
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  },
  z.string().min(1).max(120, 'Lender must be 120 characters or fewer').nullable().optional(),
);

const createLoanInputSchema = z.object({
  householdId: z.string().min(1),
  name: z.string().trim().min(1).max(60),
  lender: normalizedLenderSchema,
  icon: z.string().trim().min(1).optional(),
  originalPrincipalCents: z.number().int().min(1).max(MAX_LOAN_CENTS),
  interestRateBps: z.number().int().min(0).max(MAX_APR_BPS).nullable().optional(),
  minimumPaymentCents: z.number().int().min(1).max(MAX_LOAN_CENTS).nullable().optional(),
  dueDayOfMonth: z.number().int().min(1).max(31),
});

const updateLoanInputSchema = z.object({
  householdId: z.string().min(1),
  loanId: z.string().min(1),
  name: z.string().trim().min(1).max(60).optional(),
  lender: normalizedLenderSchema,
  icon: z.string().trim().min(1).optional(),
  originalPrincipalCents: z.number().int().min(1).max(MAX_LOAN_CENTS).optional(),
  interestRateBps: z.number().int().min(0).max(MAX_APR_BPS).nullable().optional(),
  minimumPaymentCents: z.number().int().min(1).max(MAX_LOAN_CENTS).nullable().optional(),
  dueDayOfMonth: z.number().int().min(1).max(31).optional(),
  reminderDismissedMonth: monthKeySchema.nullable().optional(),
});

export type CreateLoanInput = z.input<typeof createLoanInputSchema>;
export type UpdateLoanInput = z.input<typeof updateLoanInputSchema>;

/** Creates a loan and enqueues an atomic `sync_outbox` upsert. */
export function createLoan(
  rawInput: CreateLoanInput,
  dbInstance: HearthDatabase = db,
): Result<LoanRow, StorageError> {
  const parsed = createLoanInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid loan input');
  }
  const input = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const nowMs = Date.now();
      const row: LoanRow = {
        id: generateUuid(),
        householdId: input.householdId,
        name: input.name,
        lender: input.lender ?? null,
        icon: input.icon ?? '💳',
        originalPrincipalCents: input.originalPrincipalCents,
        interestRateBps: input.interestRateBps ?? null,
        minimumPaymentCents: input.minimumPaymentCents ?? null,
        dueDayOfMonth: input.dueDayOfMonth,
        reminderDismissedMonth: null,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
      };
      const payload = loanDocSchema.parse(row);

      tx.insert(loans).values(row).run();

      enqueueOutbox(tx, {
        entityType: 'loan',
        entityId: row.id,
        householdId: row.householdId,
        op: 'upsert',
        payload,
        clientUpdatedAtMs: nowMs,
      });

      return ok(row);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to create loan');
  }
}

/** Updates an active loan and enqueues an atomic `sync_outbox` upsert. */
export function updateLoan(
  rawInput: UpdateLoanInput,
  dbInstance: HearthDatabase = db,
): Result<LoanRow, StorageError> {
  const parsed = updateLoanInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr('VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid loan input');
  }
  const input = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(loans)
        .where(
          and(
            eq(loans.id, input.loanId),
            eq(loans.householdId, input.householdId),
            isNull(loans.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Loan not found.');
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const updated: LoanRow = {
        ...existing,
        name: input.name ?? existing.name,
        lender: input.lender !== undefined ? input.lender : existing.lender,
        icon: input.icon ?? existing.icon,
        originalPrincipalCents: input.originalPrincipalCents ?? existing.originalPrincipalCents,
        interestRateBps:
          input.interestRateBps !== undefined ? input.interestRateBps : existing.interestRateBps,
        minimumPaymentCents:
          input.minimumPaymentCents !== undefined
            ? input.minimumPaymentCents
            : existing.minimumPaymentCents,
        dueDayOfMonth: input.dueDayOfMonth ?? existing.dueDayOfMonth,
        reminderDismissedMonth:
          input.reminderDismissedMonth !== undefined
            ? input.reminderDismissedMonth
            : existing.reminderDismissedMonth,
        updatedAtMs,
      };
      const payload = loanDocSchema.parse(updated);

      tx.update(loans)
        .set({
          name: updated.name,
          lender: updated.lender,
          icon: updated.icon,
          originalPrincipalCents: updated.originalPrincipalCents,
          interestRateBps: updated.interestRateBps,
          minimumPaymentCents: updated.minimumPaymentCents,
          dueDayOfMonth: updated.dueDayOfMonth,
          reminderDismissedMonth: updated.reminderDismissedMonth,
          updatedAtMs: updated.updatedAtMs,
        })
        .where(eq(loans.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'loan',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'upsert',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(updated);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to update loan');
  }
}

/** Soft-deletes a loan and enqueues an atomic `sync_outbox` delete tombstone. */
export function softDeleteLoan(
  params: { readonly householdId: string; readonly loanId: string },
  dbInstance: HearthDatabase = db,
): Result<LoanRow, StorageError> {
  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(loans)
        .where(
          and(
            eq(loans.id, params.loanId),
            eq(loans.householdId, params.householdId),
            isNull(loans.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Loan not found.');
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const deleted: LoanRow = {
        ...existing,
        updatedAtMs,
        deletedAtMs: updatedAtMs,
      };
      const payload = loanDocSchema.parse(deleted);

      tx.update(loans)
        .set({
          updatedAtMs: deleted.updatedAtMs,
          deletedAtMs: deleted.deletedAtMs,
        })
        .where(eq(loans.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'loan',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'delete',
        payload,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(deleted);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to delete loan');
  }
}
