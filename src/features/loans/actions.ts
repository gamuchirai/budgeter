import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { db, type HearthDatabase } from '../../db/client';
import {
  households,
  members,
  type LoanRow,
  type TransactionRow,
} from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { useAppStore } from '../../store/app-store';
import { resolveOrProvisionLoanEnvelopeCategoryId } from '../envelopes/repository';
import { syncEngine } from '../sync/engine';
import { toStorageFailure } from '../sync/outbox';
import { useSyncStore } from '../sync/store';
import {
  createTransaction,
  createTransactionWithShortfallTransfer,
  type ShortfallCoverOption,
} from '../transactions/repository';
import { createLoan, softDeleteLoan, updateLoan } from './repository';

function readCurrentFirebaseUid(): string | null {
  try {
    return getAuth(getApp()).currentUser?.uid ?? null;
  } catch {
    return null;
  }
}

function notifyLoanMutation(householdId: string, uid: string | null): void {
  useAppStore.getState().bumpDataRevision();
  useSyncStore.getState().refreshCountsFromDb();
  if (uid) {
    void syncEngine.flushOutbox(householdId);
  }
}

/**
 * Resolves the active `actorMemberId` for a household.
 * When `uid` is present (signed-in user), requires a matching active member row
 * and never falls back to another household member.
 * Falls back to the first active member strictly when `uid === null` (unauthenticated local dev mode).
 */
export function resolveActorMemberId(
  params: {
    readonly householdId: string;
    readonly uid?: string | null;
  },
  dbInstance: HearthDatabase = db,
): Result<string, StorageError> {
  try {
    const activeMembers = dbInstance
      .select()
      .from(members)
      .where(and(eq(members.householdId, params.householdId), isNull(members.deletedAtMs)))
      .orderBy(asc(members.createdAtMs))
      .all();

    if (activeMembers.length === 0) {
      return storageErr('FORBIDDEN', 'No active household member found.');
    }

    const uid = params.uid !== undefined ? params.uid : readCurrentFirebaseUid();
    const trimmedUid = uid?.trim() ?? '';

    if (trimmedUid.length > 0) {
      const matched = activeMembers.find((m) => m.userId === trimmedUid);
      if (!matched) {
        return storageErr(
          'FORBIDDEN',
          'Signed-in user is not an active member of this household.',
        );
      }
      return ok(matched.id);
    }

    // Pre-auth local dev fallback only when currentUser === null
    return ok(activeMembers[0].id);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to resolve active household member');
  }
}

/** Logs a `loan_payment` transaction, bumps `dataRevision`, and flushes outbox if signed in. */
export function logLoanPayment(
  params: {
    readonly householdId: string;
    readonly loanId: string;
    readonly loanName: string;
    readonly amountCents: number;
    readonly memberId: string;
    readonly isExtraPrincipal: boolean;
    readonly occurredAtMs: number;
    readonly uid?: string | null;
    readonly shortfallCover?: ShortfallCoverOption;
  },
  dbInstance: HearthDatabase = db,
): Result<TransactionRow, StorageError> {
  const uid = params.uid !== undefined ? params.uid : readCurrentFirebaseUid();
  const actorRes = resolveActorMemberId(
    { householdId: params.householdId, uid },
    dbInstance,
  );
  if (!actorRes.ok) {
    return actorRes;
  }

  const title = params.isExtraPrincipal ? `${params.loanName} (Extra)` : params.loanName;

  let resolvedCategoryId: string | null = null;
  try {
    resolvedCategoryId = dbInstance.transaction((tx) => {
      const household = tx
        .select()
        .from(households)
        .where(and(eq(households.id, params.householdId), isNull(households.deletedAtMs)))
        .get();
      if (!household) {
        return null;
      }
      return resolveOrProvisionLoanEnvelopeCategoryId(tx, household);
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to resolve loan payment envelope');
  }

  if (params.shortfallCover !== undefined) {
    const res = createTransactionWithShortfallTransfer(
      {
        householdId: params.householdId,
        actorMemberId: actorRes.value,
        memberId: params.memberId,
        type: 'loan_payment',
        categoryId: resolvedCategoryId,
        loanId: params.loanId,
        amountCents: params.amountCents,
        title,
        note: null,
        occurredAtMs: params.occurredAtMs,
        shortfallCover: params.shortfallCover,
      },
      dbInstance,
    );
    if (!res.ok) {
      return res;
    }
    notifyLoanMutation(params.householdId, uid);
    return ok(res.value.transaction);
  }

  const txRes = createTransaction(
    {
      householdId: params.householdId,
      actorMemberId: actorRes.value,
      memberId: params.memberId,
      type: 'loan_payment',
      categoryId: resolvedCategoryId,
      loanId: params.loanId,
      amountCents: params.amountCents,
      title,
      note: null,
      occurredAtMs: params.occurredAtMs,
    },
    dbInstance,
  );

  if (txRes.ok) {
    notifyLoanMutation(params.householdId, uid);
  }

  return txRes;
}

/** Creates or updates a loan from `LoanFormModal`, bumps `dataRevision`, and flushes outbox. */
export function saveLoanFromForm(
  params: {
    readonly householdId: string;
    readonly loanId?: string | null;
    readonly name: string;
    readonly lender: string | null;
    readonly icon: string;
    readonly originalPrincipalCents: number;
    readonly minimumPaymentCents: number | null;
    readonly interestRateBps: number | null;
    readonly dueDayOfMonth: number;
    readonly uid?: string | null;
  },
  dbInstance: HearthDatabase = db,
): Result<LoanRow, StorageError> {
  const uid = params.uid !== undefined ? params.uid : readCurrentFirebaseUid();
  const actorRes = resolveActorMemberId(
    { householdId: params.householdId, uid },
    dbInstance,
  );
  if (!actorRes.ok) {
    return actorRes;
  }

  const loanRes = params.loanId
    ? updateLoan(
        {
          householdId: params.householdId,
          loanId: params.loanId,
          name: params.name,
          lender: params.lender,
          icon: params.icon,
          originalPrincipalCents: params.originalPrincipalCents,
          minimumPaymentCents: params.minimumPaymentCents,
          interestRateBps: params.interestRateBps,
          dueDayOfMonth: params.dueDayOfMonth,
        },
        dbInstance,
      )
    : createLoan(
        {
          householdId: params.householdId,
          name: params.name,
          lender: params.lender,
          icon: params.icon,
          originalPrincipalCents: params.originalPrincipalCents,
          minimumPaymentCents: params.minimumPaymentCents,
          interestRateBps: params.interestRateBps,
          dueDayOfMonth: params.dueDayOfMonth,
        },
        dbInstance,
      );

  if (loanRes.ok) {
    notifyLoanMutation(params.householdId, uid);
  }

  return loanRes;
}

/** Soft-deletes a loan, bumps `dataRevision`, and flushes outbox if signed in. */
export function deleteLoanAndRefresh(
  params: {
    readonly householdId: string;
    readonly loanId: string;
    readonly uid?: string | null;
  },
  dbInstance: HearthDatabase = db,
): Result<LoanRow, StorageError> {
  const uid = params.uid !== undefined ? params.uid : readCurrentFirebaseUid();
  const actorRes = resolveActorMemberId(
    { householdId: params.householdId, uid },
    dbInstance,
  );
  if (!actorRes.ok) {
    return actorRes;
  }

  const deleteRes = softDeleteLoan(
    { householdId: params.householdId, loanId: params.loanId },
    dbInstance,
  );

  if (deleteRes.ok) {
    notifyLoanMutation(params.householdId, uid);
  }

  return deleteRes;
}
