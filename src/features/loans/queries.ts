import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { db, type HearthDatabase } from '../../db/client';
import { loans, transactions, type LoanRow } from '../../db/schema';
import { ok, type Result, type StorageError } from '../../lib/result';
import { toStorageFailure } from '../sync/outbox';

export interface LoanWithPayoff {
  readonly loan: LoanRow;
  readonly paidPrincipalCents: number;
  readonly remainingPrincipalCents: number;
}

/**
 * Lists active loans for a household with remaining principal computed dynamically
 * across all-time active `loan_payment` transactions:
 * `max(0, originalPrincipalCents - sum(all active loan_payment))`.
 */
export function listLoansWithRemainingPrincipal(
  householdId: string,
  dbInstance: HearthDatabase = db,
): Result<LoanWithPayoff[], StorageError> {
  try {
    const activeLoans = dbInstance
      .select()
      .from(loans)
      .where(and(eq(loans.householdId, householdId), isNull(loans.deletedAtMs)))
      .orderBy(asc(loans.dueDayOfMonth), asc(loans.name))
      .all();

    const paymentRows = dbInstance
      .select({
        loanId: transactions.loanId,
        paidCents: sql<number>`COALESCE(SUM(${transactions.amountCents}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.householdId, householdId),
          eq(transactions.type, 'loan_payment'),
          isNull(transactions.deletedAtMs),
        ),
      )
      .groupBy(transactions.loanId)
      .all();

    const paidByLoanId = new Map<string, number>();
    for (const row of paymentRows) {
      if (row.loanId) {
        paidByLoanId.set(row.loanId, Number(row.paidCents) || 0);
      }
    }

    const result: LoanWithPayoff[] = activeLoans.map((loan) => {
      const paidPrincipalCents = paidByLoanId.get(loan.id) ?? 0;
      return {
        loan,
        paidPrincipalCents,
        remainingPrincipalCents: Math.max(0, loan.originalPrincipalCents - paidPrincipalCents),
      };
    });

    return ok(result);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to query loan remaining principal');
  }
}
