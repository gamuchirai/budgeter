import { db, type HearthDatabase } from '../../db/client';
import { type LoanRow } from '../../db/schema';
import { type Result, type StorageError } from '../../lib/result';
import { useAppStore } from '../../store/app-store';
import { updateLoan } from '../loans/repository';

export interface DismissLoanReminderInput {
  readonly householdId: string;
  readonly loanId: string;
  readonly monthKey: string;
}

/**
 * Persists a household-wide loan reminder dismissal for `monthKey` (`YYYY-MM`)
 * and increments `useAppStore.dataRevision` on success.
 */
export function dismissLoanReminder(
  input: DismissLoanReminderInput,
  dbInstance: HearthDatabase = db,
): Result<LoanRow, StorageError> {
  const result = updateLoan(
    {
      householdId: input.householdId,
      loanId: input.loanId,
      reminderDismissedMonth: input.monthKey,
    },
    dbInstance,
  );

  if (result.ok) {
    useAppStore.getState().bumpDataRevision();
  }

  return result;
}
