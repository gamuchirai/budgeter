import { and, desc, eq, gte, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { db, type HearthDatabase } from '../../db/client';
import {
  categories,
  envelopeTransfers,
  households,
  loans,
  members,
  receipts,
  transactions,
  type EnvelopeTransferRow,
  type ReceiptRow,
  type TransactionRow,
} from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { generateUuid } from '../../lib/uuid';
import {
  computeLedgerAtTimestamp,
  insertEnvelopeTransferInTx,
  resolveOrProvisionLoanEnvelopeCategoryId,
} from '../envelopes/repository';
import { deleteReceiptFile } from '../receipts/files';
import { enqueueOutbox, nextMonotonicTimestamp, toStorageFailure } from '../sync/outbox';
import { stripReceiptLocalFields, transactionDocSchema } from '../sync/schemas';

const createTransactionInputSchema = z.object({
  householdId: z.string().min(1),
  actorMemberId: z.string().min(1),
  memberId: z.string().min(1).optional(),
  type: z.enum(['expense', 'income', 'loan_payment']),
  categoryId: z.string().min(1).nullable().optional(),
  loanId: z.string().min(1).nullable().optional(),
  amountCents: z.number().int().positive(),
  title: z.string().trim().min(1).max(120),
  note: z.string().trim().min(1).max(1000).nullable().optional(),
  occurredAtMs: z.number().int(),
});

const updateTransactionInputSchema = z.object({
  householdId: z.string().min(1),
  transactionId: z.string().min(1),
  memberId: z.string().min(1).optional(),
  type: z.enum(['expense', 'income', 'loan_payment']).optional(),
  categoryId: z.string().min(1).nullable().optional(),
  loanId: z.string().min(1).nullable().optional(),
  amountCents: z.number().int().positive().optional(),
  title: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().min(1).max(1000).nullable().optional(),
  occurredAtMs: z.number().int().optional(),
});

export interface ListTransactionsFilter {
  readonly householdId: string;
  readonly startMs?: number;
  readonly endMs?: number;
  readonly type?: 'expense' | 'income' | 'loan_payment';
  readonly memberId?: string;
  readonly categoryId?: string;
  readonly loanId?: string;
  readonly hasReceipt?: boolean;
  readonly limit?: number;
  readonly offset?: number;
}

export type CreateTransactionInput = z.input<typeof createTransactionInputSchema>;
export type UpdateTransactionInput = z.input<typeof updateTransactionInputSchema>;

/** Lists active transactions matching optional period/type/member/receipt filters. */
export function listTransactions(
  filter: ListTransactionsFilter,
  dbInstance: HearthDatabase = db,
): Result<TransactionRow[], StorageError> {
  try {
    const conditions = [
      eq(transactions.householdId, filter.householdId),
      isNull(transactions.deletedAtMs),
    ];

    if (filter.startMs !== undefined) {
      conditions.push(gte(transactions.occurredAtMs, filter.startMs));
    }
    if (filter.endMs !== undefined) {
      conditions.push(lt(transactions.occurredAtMs, filter.endMs));
    }
    if (filter.type !== undefined) {
      conditions.push(eq(transactions.type, filter.type));
    }
    if (filter.memberId !== undefined) {
      conditions.push(eq(transactions.memberId, filter.memberId));
    }
    if (filter.categoryId !== undefined) {
      conditions.push(eq(transactions.categoryId, filter.categoryId));
    }
    if (filter.loanId !== undefined) {
      conditions.push(eq(transactions.loanId, filter.loanId));
    }
    if (filter.hasReceipt !== undefined) {
      conditions.push(eq(transactions.hasReceipt, filter.hasReceipt));
    }

    const limit = Math.max(1, Math.min(filter.limit ?? 50, 200));
    const offset = Math.max(0, filter.offset ?? 0);

    const rows = dbInstance
      .select()
      .from(transactions)
      .where(and(...conditions))
      .orderBy(desc(transactions.occurredAtMs), desc(transactions.createdAtMs))
      .limit(limit)
      .offset(offset)
      .all();

    return ok(rows);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to list transactions');
  }
}

/**
 * Creates a transaction (`expense`, `income`, or `loan_payment`) after checking
 * actor membership and category/loan invariants, enqueueing an atomic `sync_outbox`
 * entry in the same SQLite transaction.
 */
export function createTransaction(
  rawInput: CreateTransactionInput,
  dbInstance: HearthDatabase = db,
): Result<TransactionRow, StorageError> {
  const parsed = createTransactionInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid transaction input',
    );
  }
  const input = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const actor = tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, input.actorMemberId),
            eq(members.householdId, input.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();

      if (!actor) {
        return storageErr('FORBIDDEN', 'Active household membership is required.');
      }

      const memberId = input.memberId ?? input.actorMemberId;
      if (memberId !== actor.id) {
        const assignedMember = tx
          .select()
          .from(members)
          .where(
            and(
              eq(members.id, memberId),
              eq(members.householdId, input.householdId),
              isNull(members.deletedAtMs),
            ),
          )
          .get();

        if (!assignedMember) {
          return storageErr('NOT_FOUND', 'Assigned household member not found.');
        }
      }

      const categoryId = input.categoryId ?? null;
      const loanId = input.loanId ?? null;

      if (input.type === 'loan_payment') {
        if (!loanId) {
          return storageErr(
            'VALIDATION_ERROR',
            'loan_payment transactions require loanId.',
          );
        }
        const loan = tx
          .select()
          .from(loans)
          .where(
            and(
              eq(loans.id, loanId),
              eq(loans.householdId, input.householdId),
              isNull(loans.deletedAtMs),
            ),
          )
          .get();
        if (!loan) {
          return storageErr('NOT_FOUND', 'Active loan not found.');
        }
        if (categoryId !== null) {
          const category = tx
            .select()
            .from(categories)
            .where(
              and(
                eq(categories.id, categoryId),
                eq(categories.householdId, input.householdId),
                eq(categories.kind, 'expense'),
                isNull(categories.deletedAtMs),
              ),
            )
            .get();
          if (!category) {
            return storageErr('NOT_FOUND', 'Active expense envelope not found for loan payment.');
          }
        }
      } else {
        if (!categoryId || loanId !== null) {
          return storageErr(
            'VALIDATION_ERROR',
            `${input.type} transactions require categoryId and null loanId.`,
          );
        }
        const category = tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.id, categoryId),
              eq(categories.householdId, input.householdId),
              isNull(categories.deletedAtMs),
            ),
          )
          .get();
        if (!category) {
          return storageErr('NOT_FOUND', 'Active category not found.');
        }
        if (category.kind !== input.type) {
          return storageErr(
            'VALIDATION_ERROR',
            `Category kind '${category.kind}' does not match transaction type '${input.type}'.`,
          );
        }
      }

      const nowMs = Date.now();
      const row: TransactionRow = {
        id: generateUuid(),
        householdId: input.householdId,
        memberId,
        createdByMemberId: actor.id,
        categoryId,
        loanId,
        type: input.type,
        amountCents: input.amountCents,
        title: input.title,
        note: input.note ?? null,
        occurredAtMs: input.occurredAtMs,
        hasReceipt: false,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
      };

      const payloadCheck = transactionDocSchema.safeParse(row);
      if (!payloadCheck.success) {
        return storageErr(
          'VALIDATION_ERROR',
          payloadCheck.error.issues[0]?.message ?? 'Invalid transaction payload',
        );
      }

      tx.insert(transactions).values(row).run();

      enqueueOutbox(tx, {
        entityType: 'transaction',
        entityId: row.id,
        householdId: row.householdId,
        op: 'upsert',
        payload: payloadCheck.data,
        clientUpdatedAtMs: nowMs,
      });

      return ok(row);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to create transaction');
  }
}

export type ShortfallCoverOption =
  | { readonly kind: 'none' }
  | { readonly kind: 'ready_to_assign' }
  | { readonly kind: 'category'; readonly sourceCategoryId: string };

export interface CreateTransactionWithShortfallResult {
  readonly transaction: TransactionRow;
  readonly transfer: EnvelopeTransferRow | null;
}

/**
 * Atomically creates an `expense`, `income`, or `loan_payment` transaction and,
 * when `shortfallCover` is requested and the target envelope lacks sufficient
 * balance, creates the covering `envelope_transfers` row in the same SQLite
 * transaction.
 */
export function createTransactionWithShortfallTransfer(
  rawInput: CreateTransactionInput & { readonly shortfallCover?: ShortfallCoverOption },
  dbInstance: HearthDatabase = db,
): Result<CreateTransactionWithShortfallResult, StorageError> {
  const { shortfallCover = { kind: 'none' }, ...txInput } = rawInput;
  const parsed = createTransactionInputSchema.safeParse(txInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid transaction input',
    );
  }
  const input = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const household = tx
        .select()
        .from(households)
        .where(and(eq(households.id, input.householdId), isNull(households.deletedAtMs)))
        .get();
      if (!household) {
        return storageErr('NOT_FOUND', 'Active household not found.');
      }

      const actor = tx
        .select()
        .from(members)
        .where(
          and(
            eq(members.id, input.actorMemberId),
            eq(members.householdId, input.householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();
      if (!actor) {
        return storageErr('FORBIDDEN', 'Active household membership is required.');
      }

      const memberId = input.memberId ?? input.actorMemberId;
      if (memberId !== actor.id) {
        const assignedMember = tx
          .select()
          .from(members)
          .where(
            and(
              eq(members.id, memberId),
              eq(members.householdId, input.householdId),
              isNull(members.deletedAtMs),
            ),
          )
          .get();
        if (!assignedMember) {
          return storageErr('NOT_FOUND', 'Assigned household member not found.');
        }
      }

      let categoryId = input.categoryId ?? null;
      const loanId = input.loanId ?? null;
      const nowMs = Date.now();

      if (input.type === 'loan_payment') {
        if (!loanId) {
          return storageErr('VALIDATION_ERROR', 'loan_payment transactions require loanId.');
        }
        const loan = tx
          .select()
          .from(loans)
          .where(
            and(
              eq(loans.id, loanId),
              eq(loans.householdId, input.householdId),
              isNull(loans.deletedAtMs),
            ),
          )
          .get();
        if (!loan) {
          return storageErr('NOT_FOUND', 'Active loan not found.');
        }
        if (categoryId === null) {
          categoryId = resolveOrProvisionLoanEnvelopeCategoryId(tx, household, nowMs);
        } else {
          const category = tx
            .select()
            .from(categories)
            .where(
              and(
                eq(categories.id, categoryId),
                eq(categories.householdId, input.householdId),
                eq(categories.kind, 'expense'),
                isNull(categories.deletedAtMs),
              ),
            )
            .get();
          if (!category) {
            return storageErr('NOT_FOUND', 'Active expense envelope not found.');
          }
        }
      } else {
        if (!categoryId || loanId !== null) {
          return storageErr(
            'VALIDATION_ERROR',
            `${input.type} transactions require categoryId and null loanId.`,
          );
        }
        const category = tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.id, categoryId),
              eq(categories.householdId, input.householdId),
              isNull(categories.deletedAtMs),
            ),
          )
          .get();
        if (!category) {
          return storageErr('NOT_FOUND', 'Active category not found.');
        }
        if (category.kind !== input.type) {
          return storageErr(
            'VALIDATION_ERROR',
            `Category kind '${category.kind}' does not match transaction type '${input.type}'.`,
          );
        }
      }

      let transfer: EnvelopeTransferRow | null = null;
      if ((input.type === 'expense' || input.type === 'loan_payment') && categoryId !== null) {
        const ledger = computeLedgerAtTimestamp(tx, household, input.occurredAtMs);
        const targetEnvelope = ledger.envelopes.find((e) => e.category.id === categoryId);
        const availableCents = targetEnvelope?.availableCents ?? 0;
        const shortfallCents = Math.max(0, input.amountCents - availableCents);

        if (shortfallCents > 0) {
          if (shortfallCover.kind === 'none') {
            return storageErr(
              'VALIDATION_ERROR',
              `Envelope is short by ${shortfallCents} cents. Cover the shortfall before saving.`,
            );
          }

          if (shortfallCover.kind === 'ready_to_assign') {
            if (ledger.readyToAssignCents < shortfallCents) {
              return storageErr(
                'VALIDATION_ERROR',
                'Insufficient Ready to Assign cash to cover this shortfall.',
              );
            }
            transfer = insertEnvelopeTransferInTx(tx, {
              householdId: input.householdId,
              memberId: actor.id,
              fromCategoryId: null,
              toCategoryId: categoryId,
              amountCents: shortfallCents,
              note: `Shortfall cover for ${input.title}`,
              occurredAtMs: input.occurredAtMs,
              nowMs,
            });
          } else {
            if (shortfallCover.sourceCategoryId === categoryId) {
              return storageErr(
                'VALIDATION_ERROR',
                'Source envelope must differ from the spending envelope.',
              );
            }
            const sourceEnvelope = ledger.envelopes.find(
              (e) => e.category.id === shortfallCover.sourceCategoryId,
            );
            if (!sourceEnvelope) {
              return storageErr('NOT_FOUND', 'Cover source envelope not found.');
            }
            if (sourceEnvelope.availableCents < shortfallCents) {
              return storageErr(
                'VALIDATION_ERROR',
                `Insufficient balance in ${sourceEnvelope.category.name} to cover shortfall.`,
              );
            }
            transfer = insertEnvelopeTransferInTx(tx, {
              householdId: input.householdId,
              memberId: actor.id,
              fromCategoryId: shortfallCover.sourceCategoryId,
              toCategoryId: categoryId,
              amountCents: shortfallCents,
              note: `Shortfall cover for ${input.title}`,
              occurredAtMs: input.occurredAtMs,
              nowMs,
            });
          }
        }
      }

      const txNowMs = transfer ? nowMs + 1 : nowMs;
      const row: TransactionRow = {
        id: generateUuid(),
        householdId: input.householdId,
        memberId,
        createdByMemberId: actor.id,
        categoryId,
        loanId,
        type: input.type,
        amountCents: input.amountCents,
        title: input.title,
        note: input.note ?? null,
        occurredAtMs: input.occurredAtMs,
        hasReceipt: false,
        createdAtMs: txNowMs,
        updatedAtMs: txNowMs,
        deletedAtMs: null,
      };

      const payloadCheck = transactionDocSchema.safeParse(row);
      if (!payloadCheck.success) {
        return storageErr(
          'VALIDATION_ERROR',
          payloadCheck.error.issues[0]?.message ?? 'Invalid transaction payload',
        );
      }

      tx.insert(transactions).values(row).run();

      enqueueOutbox(tx, {
        entityType: 'transaction',
        entityId: row.id,
        householdId: row.householdId,
        op: 'upsert',
        payload: payloadCheck.data,
        clientUpdatedAtMs: txNowMs,
      });

      return ok({ transaction: row, transfer });
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to create transaction');
  }
}

/** Updates an active transaction and enqueues an atomic `sync_outbox` upsert. */
export function updateTransaction(
  rawInput: UpdateTransactionInput,
  dbInstance: HearthDatabase = db,
): Result<TransactionRow, StorageError> {
  const parsed = updateTransactionInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return storageErr(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid transaction update input',
    );
  }
  const input = parsed.data;

  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.id, input.transactionId),
            eq(transactions.householdId, input.householdId),
            isNull(transactions.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Transaction not found.');
      }

      if (input.memberId !== undefined) {
        const targetMember = tx
          .select()
          .from(members)
          .where(
            and(
              eq(members.id, input.memberId),
              eq(members.householdId, input.householdId),
              isNull(members.deletedAtMs),
            ),
          )
          .get();
        if (!targetMember) {
          return storageErr('NOT_FOUND', 'Active member not found.');
        }
      }

      const nextType = input.type ?? existing.type;
      const nextCategoryId =
        input.categoryId !== undefined ? input.categoryId : existing.categoryId;
      const nextLoanId = input.loanId !== undefined ? input.loanId : existing.loanId;

      if (nextType === 'loan_payment') {
        if (!nextLoanId) {
          return storageErr(
            'VALIDATION_ERROR',
            'loan_payment transactions require loanId.',
          );
        }
        const loan = tx
          .select()
          .from(loans)
          .where(
            and(
              eq(loans.id, nextLoanId),
              eq(loans.householdId, input.householdId),
              isNull(loans.deletedAtMs),
            ),
          )
          .get();
        if (!loan) {
          return storageErr('NOT_FOUND', 'Active loan not found.');
        }
        if (nextCategoryId !== null) {
          const category = tx
            .select()
            .from(categories)
            .where(
              and(
                eq(categories.id, nextCategoryId),
                eq(categories.householdId, input.householdId),
                eq(categories.kind, 'expense'),
                isNull(categories.deletedAtMs),
              ),
            )
            .get();
          if (!category) {
            return storageErr('NOT_FOUND', 'Active expense envelope not found.');
          }
        }
      } else {
        if (!nextCategoryId || nextLoanId !== null) {
          return storageErr(
            'VALIDATION_ERROR',
            `${nextType} transactions require categoryId and null loanId.`,
          );
        }
        const category = tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.id, nextCategoryId),
              eq(categories.householdId, input.householdId),
              isNull(categories.deletedAtMs),
            ),
          )
          .get();
        if (!category) {
          return storageErr('NOT_FOUND', 'Active category not found.');
        }
        if (category.kind !== nextType) {
          return storageErr(
            'VALIDATION_ERROR',
            `Category kind '${category.kind}' does not match transaction type '${nextType}'.`,
          );
        }
      }

      const nextAmountCents = input.amountCents ?? existing.amountCents;
      const nextOccurredAtMs = input.occurredAtMs ?? existing.occurredAtMs;

      if (nextType === 'expense' || nextType === 'loan_payment') {
        const household = tx
          .select()
          .from(households)
          .where(and(eq(households.id, input.householdId), isNull(households.deletedAtMs)))
          .get();
        const hasTransfers =
          tx
            .select({ id: envelopeTransfers.id })
            .from(envelopeTransfers)
            .where(
              and(
                eq(envelopeTransfers.householdId, input.householdId),
                isNull(envelopeTransfers.deletedAtMs),
              ),
            )
            .limit(1)
            .get() !== undefined;

        if (household && (household.envelopeModeEnabledAtMs !== null || hasTransfers)) {
          const targetCategoryId =
            nextType === 'loan_payment'
              ? (nextCategoryId ?? resolveOrProvisionLoanEnvelopeCategoryId(tx, household))
              : nextCategoryId;
          if (targetCategoryId) {
            const ledger = computeLedgerAtTimestamp(tx, household, nextOccurredAtMs);
            const envelope = ledger.envelopes.find((e) => e.category.id === targetCategoryId);
            if (envelope) {
              const wasSameTarget =
                (existing.type === 'expense' || existing.type === 'loan_payment') &&
                (existing.categoryId ?? targetCategoryId) === targetCategoryId;
              const projectedAvailable = wasSameTarget
                ? envelope.availableCents + existing.amountCents - nextAmountCents
                : envelope.availableCents - nextAmountCents;
              if (projectedAvailable < 0 && projectedAvailable < envelope.availableCents) {
                return storageErr(
                  'VALIDATION_ERROR',
                  `Insufficient balance in ${envelope.category.name} for this update.`,
                );
              }
            }
          }
        }
      }

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const updated: TransactionRow = {
        ...existing,
        memberId: input.memberId ?? existing.memberId,
        type: nextType,
        categoryId: nextCategoryId,
        loanId: nextLoanId,
        amountCents: nextAmountCents,
        title: input.title ?? existing.title,
        note: input.note !== undefined ? input.note : existing.note,
        occurredAtMs: nextOccurredAtMs,
        updatedAtMs,
      };

      const payloadCheck = transactionDocSchema.safeParse(updated);
      if (!payloadCheck.success) {
        return storageErr(
          'VALIDATION_ERROR',
          payloadCheck.error.issues[0]?.message ?? 'Invalid transaction payload',
        );
      }

      tx.update(transactions)
        .set({
          memberId: updated.memberId,
          type: updated.type,
          categoryId: updated.categoryId,
          loanId: updated.loanId,
          amountCents: updated.amountCents,
          title: updated.title,
          note: updated.note,
          occurredAtMs: updated.occurredAtMs,
          updatedAtMs: updated.updatedAtMs,
        })
        .where(eq(transactions.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'transaction',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'upsert',
        payload: payloadCheck.data,
        clientUpdatedAtMs: updatedAtMs,
      });

      return ok(updated);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to update transaction');
  }
}

/**
 * Soft-deletes a transaction (and any linked active receipt, clearing
 * `hasReceipt`) and enqueues atomic `sync_outbox` tombstones.
 */
export function softDeleteTransaction(
  params: { readonly householdId: string; readonly transactionId: string },
  dbInstance: HearthDatabase = db,
): Result<TransactionRow, StorageError> {
  try {
    return dbInstance.transaction((tx) => {
      const existing = tx
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.id, params.transactionId),
            eq(transactions.householdId, params.householdId),
            isNull(transactions.deletedAtMs),
          ),
        )
        .get();

      if (!existing) {
        return storageErr('NOT_FOUND', 'Transaction not found.');
      }

      const linkedReceipt = tx
        .select()
        .from(receipts)
        .where(
          and(
            eq(receipts.transactionId, existing.id),
            eq(receipts.householdId, existing.householdId),
            isNull(receipts.deletedAtMs),
          ),
        )
        .get();

      const updatedAtMs = nextMonotonicTimestamp(existing.updatedAtMs);
      const deleted: TransactionRow = {
        ...existing,
        hasReceipt: false,
        updatedAtMs,
        deletedAtMs: updatedAtMs,
      };
      const txPayload = transactionDocSchema.parse(deleted);

      tx.update(transactions)
        .set({
          hasReceipt: false,
          updatedAtMs: deleted.updatedAtMs,
          deletedAtMs: deleted.deletedAtMs,
        })
        .where(eq(transactions.id, existing.id))
        .run();

      enqueueOutbox(tx, {
        entityType: 'transaction',
        entityId: existing.id,
        householdId: existing.householdId,
        op: 'delete',
        payload: txPayload,
        clientUpdatedAtMs: updatedAtMs,
      });

      if (linkedReceipt) {
        const receiptDeletedAtMs = nextMonotonicTimestamp(linkedReceipt.updatedAtMs, updatedAtMs);
        const deletedReceipt: ReceiptRow = {
          ...linkedReceipt,
          updatedAtMs: receiptDeletedAtMs,
          deletedAtMs: receiptDeletedAtMs,
        };
        const receiptPayload = stripReceiptLocalFields(deletedReceipt);

        tx.update(receipts)
          .set({
            updatedAtMs: deletedReceipt.updatedAtMs,
            deletedAtMs: deletedReceipt.deletedAtMs,
          })
          .where(eq(receipts.id, linkedReceipt.id))
          .run();

        enqueueOutbox(tx, {
          entityType: 'receipt',
          entityId: linkedReceipt.id,
          householdId: linkedReceipt.householdId,
          op: 'delete',
          payload: receiptPayload,
          clientUpdatedAtMs: receiptDeletedAtMs,
        });
      }

      if (linkedReceipt?.localImageUri) {
        void deleteReceiptFile(linkedReceipt.localImageUri);
      }

      return ok(deleted);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to delete transaction');
  }
}
