import { and, asc, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';

import { db, type HearthDatabase } from '../../db/client';
import { categories, loans, members, receipts, transactions } from '../../db/schema';
import { ok, storageErr, type Result, type StorageError } from '../../lib/result';
import { colors } from '../../theme/tokens';
import { toStorageFailure } from '../sync/outbox';

export type ActivityFilterType = 'all' | 'expense' | 'income' | 'loan_payment' | 'has_receipt';

export interface ActivityTransactionItem {
  readonly id: string;
  readonly type: 'expense' | 'income' | 'loan_payment';
  readonly amountCents: number;
  readonly title: string;
  readonly note: string | null;
  readonly occurredAtMs: number;
  readonly createdAtMs: number;
  readonly hasReceipt: boolean;
  readonly categoryId: string | null;
  readonly loanId: string | null;
  readonly memberId: string;
  readonly createdByMemberId: string;
  readonly icon: string;
  readonly categoryColorToken?: string | null;
  readonly categoryOrLoanLabel: string;
  readonly memberDisplayName: string;
  readonly memberInitial: string;
  readonly memberColor: string;
}

export interface ActivityPage {
  readonly items: readonly ActivityTransactionItem[];
  readonly hasMore: boolean;
}

export interface ListActivityTransactionsParams {
  readonly householdId: string;
  readonly searchQuery?: string;
  readonly filter?: ActivityFilterType;
  readonly hasReceiptOnly?: boolean;
  readonly memberId?: string | null;
  readonly limit?: number;
  readonly offset?: number;
}

export interface TransactionDetailReceipt {
  readonly id: string;
  readonly merchant: string | null;
  readonly purchasedAtMs: number | null;
  readonly currencyCode: string;
  readonly totalCents: number | null;
  readonly taxCents: number | null;
  readonly lineItemCount: number;
}

export interface TransactionDetail {
  readonly id: string;
  readonly householdId: string;
  readonly type: 'expense' | 'income' | 'loan_payment';
  readonly amountCents: number;
  readonly title: string;
  readonly note: string | null;
  readonly occurredAtMs: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly hasReceipt: boolean;
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  readonly categoryIcon: string | null;
  readonly loanId: string | null;
  readonly loanName: string | null;
  readonly loanIcon: string | null;
  readonly memberId: string;
  readonly memberDisplayName: string;
  readonly memberInitial: string;
  readonly memberColor: string;
  readonly createdByMemberId: string;
  readonly creatorDisplayName: string;
  readonly receipt: TransactionDetailReceipt | null;
}

function escapeLikePattern(query: string): string {
  return query.replace(/[\\%_]/g, '\\$&');
}

function deriveMemberInitial(displayName: string | null | undefined): string {
  const initial = displayName?.trim().charAt(0);
  return initial ? initial.toUpperCase() : '?';
}

function parseLineItemCount(lineItemsJson: string | null | undefined): number {
  if (!lineItemsJson) {
    return 0;
  }
  try {
    const parsed: unknown = JSON.parse(lineItemsJson);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

/**
 * Lists paginated active household transactions for the Activity feed using
 * `LEFT JOIN` with `deletedAtMs IS NULL` inside each `ON` clause so soft-deleted
 * joins never match search and render clean fallback labels.
 */
export function listActivityTransactions(
  params: ListActivityTransactionsParams,
  dbInstance: HearthDatabase = db,
): Result<ActivityPage, StorageError> {
  const householdId = params.householdId?.trim();
  if (!householdId) {
    return storageErr('VALIDATION_ERROR', 'householdId is required.');
  }

  const rawLimit = params.limit ?? 50;
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.trunc(rawLimit))) : 50;
  const rawOffset = params.offset ?? 0;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.trunc(rawOffset)) : 0;
  const filter = params.filter ?? 'all';

  try {
    const conditions: SQL[] = [
      eq(transactions.householdId, householdId),
      isNull(transactions.deletedAtMs),
    ];

    if (filter === 'expense' || filter === 'income' || filter === 'loan_payment') {
      conditions.push(eq(transactions.type, filter));
    } else if (filter === 'has_receipt') {
      conditions.push(eq(transactions.hasReceipt, true));
    }
    if (params.hasReceiptOnly) {
      conditions.push(eq(transactions.hasReceipt, true));
    }

    const memberId = params.memberId?.trim();
    if (memberId) {
      conditions.push(eq(transactions.memberId, memberId));
    }

    const trimmedSearch = params.searchQuery?.trim();
    if (trimmedSearch) {
      const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
      const searchCond = or(
        sql`lower(${transactions.title}) LIKE lower(${pattern}) ESCAPE '\\'`,
        sql`lower(coalesce(${transactions.note}, '')) LIKE lower(${pattern}) ESCAPE '\\'`,
        sql`lower(coalesce(${categories.name}, '')) LIKE lower(${pattern}) ESCAPE '\\'`,
        sql`lower(coalesce(${loans.name}, '')) LIKE lower(${pattern}) ESCAPE '\\'`,
        sql`lower(coalesce(${members.displayName}, '')) LIKE lower(${pattern}) ESCAPE '\\'`,
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const rows = dbInstance
      .select({
        id: transactions.id,
        type: transactions.type,
        amountCents: transactions.amountCents,
        title: transactions.title,
        note: transactions.note,
        occurredAtMs: transactions.occurredAtMs,
        createdAtMs: transactions.createdAtMs,
        hasReceipt: transactions.hasReceipt,
        categoryId: transactions.categoryId,
        loanId: transactions.loanId,
        memberId: transactions.memberId,
        createdByMemberId: transactions.createdByMemberId,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColorToken: categories.colorToken,
        loanName: loans.name,
        loanIcon: loans.icon,
        memberDisplayName: members.displayName,
        memberColor: members.avatarColor,
      })
      .from(transactions)
      .leftJoin(
        categories,
        and(eq(transactions.categoryId, categories.id), isNull(categories.deletedAtMs)),
      )
      .leftJoin(loans, and(eq(transactions.loanId, loans.id), isNull(loans.deletedAtMs)))
      .leftJoin(members, and(eq(transactions.memberId, members.id), isNull(members.deletedAtMs)))
      .where(and(...conditions))
      .orderBy(desc(transactions.occurredAtMs), desc(transactions.createdAtMs), desc(transactions.id))
      .limit(limit + 1)
      .offset(offset)
      .all();

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;

    const items: ActivityTransactionItem[] = sliced.map((row) => {
      const isLoan = row.type === 'loan_payment';
      return {
        id: row.id,
        type: row.type,
        amountCents: row.amountCents,
        title: row.title,
        note: row.note,
        occurredAtMs: row.occurredAtMs,
        createdAtMs: row.createdAtMs,
        hasReceipt: row.hasReceipt,
        categoryId: row.categoryId,
        loanId: row.loanId,
        memberId: row.memberId,
        createdByMemberId: row.createdByMemberId,
        icon: isLoan ? (row.loanIcon ?? '💳') : (row.categoryIcon ?? '🧾'),
        categoryColorToken: isLoan ? null : (row.categoryColorToken ?? null),
        categoryOrLoanLabel: isLoan ? (row.loanName ?? 'Loan') : (row.categoryName ?? 'Uncategorized'),
        memberDisplayName: row.memberDisplayName ?? 'Former member',
        memberInitial: deriveMemberInitial(row.memberDisplayName),
        memberColor: row.memberColor ?? colors.textSecondary,
      };
    });

    return ok({ items, hasMore });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to list activity transactions');
  }
}

/**
 * Fetches full detail for an active transaction including active joins and
 * optional receipt summary metadata.
 */
export function getTransactionDetail(
  params: { readonly householdId: string; readonly transactionId: string },
  dbInstance: HearthDatabase = db,
): Result<TransactionDetail, StorageError> {
  const householdId = params.householdId?.trim();
  const transactionId = params.transactionId?.trim();
  if (!householdId || !transactionId) {
    return storageErr('VALIDATION_ERROR', 'householdId and transactionId are required.');
  }

  try {
    const row = dbInstance
      .select({
        id: transactions.id,
        householdId: transactions.householdId,
        type: transactions.type,
        amountCents: transactions.amountCents,
        title: transactions.title,
        note: transactions.note,
        occurredAtMs: transactions.occurredAtMs,
        createdAtMs: transactions.createdAtMs,
        updatedAtMs: transactions.updatedAtMs,
        hasReceipt: transactions.hasReceipt,
        categoryId: transactions.categoryId,
        loanId: transactions.loanId,
        memberId: transactions.memberId,
        createdByMemberId: transactions.createdByMemberId,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColorToken: categories.colorToken,
        loanName: loans.name,
        loanIcon: loans.icon,
        memberDisplayName: members.displayName,
        memberColor: members.avatarColor,
        receiptId: receipts.id,
        receiptMerchant: receipts.merchant,
        receiptPurchasedAtMs: receipts.purchasedAtMs,
        receiptCurrencyCode: receipts.currencyCode,
        receiptTotalCents: receipts.totalCents,
        receiptTaxCents: receipts.taxCents,
        receiptLineItemsJson: receipts.lineItemsJson,
      })
      .from(transactions)
      .leftJoin(
        categories,
        and(eq(transactions.categoryId, categories.id), isNull(categories.deletedAtMs)),
      )
      .leftJoin(loans, and(eq(transactions.loanId, loans.id), isNull(loans.deletedAtMs)))
      .leftJoin(members, and(eq(transactions.memberId, members.id), isNull(members.deletedAtMs)))
      .leftJoin(
        receipts,
        and(eq(receipts.transactionId, transactions.id), isNull(receipts.deletedAtMs)),
      )
      .where(
        and(
          eq(transactions.id, transactionId),
          eq(transactions.householdId, householdId),
          isNull(transactions.deletedAtMs),
        ),
      )
      .get();

    if (!row) {
      return storageErr('NOT_FOUND', 'Transaction not found.');
    }

    let creatorDisplayName = row.memberDisplayName ?? 'Former member';
    if (row.createdByMemberId !== row.memberId) {
      const creator = dbInstance
        .select({ displayName: members.displayName })
        .from(members)
        .where(
          and(
            eq(members.id, row.createdByMemberId),
            eq(members.householdId, householdId),
            isNull(members.deletedAtMs),
          ),
        )
        .get();
      creatorDisplayName = creator?.displayName ?? 'Former member';
    }

    const receipt: TransactionDetailReceipt | null = row.receiptId
      ? {
          id: row.receiptId,
          merchant: row.receiptMerchant,
          purchasedAtMs: row.receiptPurchasedAtMs,
          currencyCode: row.receiptCurrencyCode ?? 'USD',
          totalCents: row.receiptTotalCents,
          taxCents: row.receiptTaxCents,
          lineItemCount: parseLineItemCount(row.receiptLineItemsJson),
        }
      : null;

    return ok({
      id: row.id,
      householdId: row.householdId,
      type: row.type,
      amountCents: row.amountCents,
      title: row.title,
      note: row.note,
      occurredAtMs: row.occurredAtMs,
      createdAtMs: row.createdAtMs,
      updatedAtMs: row.updatedAtMs,
      hasReceipt: row.hasReceipt,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      categoryIcon: row.categoryIcon,
      loanId: row.loanId,
      loanName: row.loanName,
      loanIcon: row.loanIcon,
      memberId: row.memberId,
      memberDisplayName: row.memberDisplayName ?? 'Former member',
      memberInitial: deriveMemberInitial(row.memberDisplayName),
      memberColor: row.memberColor ?? colors.textSecondary,
      createdByMemberId: row.createdByMemberId,
      creatorDisplayName,
      receipt,
    });
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to load transaction detail');
  }
}

/**
 * Returns the most recently used active category ID for `kind`, falling back to
 * the first active category ordered by `sortOrder ASC, name ASC`.
 */
export function getLatestCategoryForType(
  params: { readonly householdId: string; readonly kind: 'expense' | 'income' },
  dbInstance: HearthDatabase = db,
): Result<string | null, StorageError> {
  const householdId = params.householdId?.trim();
  if (!householdId) {
    return storageErr('VALIDATION_ERROR', 'householdId is required.');
  }

  try {
    const recentTx = dbInstance
      .select({ categoryId: categories.id })
      .from(transactions)
      .innerJoin(
        categories,
        and(
          eq(transactions.categoryId, categories.id),
          eq(categories.householdId, householdId),
          eq(categories.kind, params.kind),
          isNull(categories.deletedAtMs),
        ),
      )
      .where(
        and(
          eq(transactions.householdId, householdId),
          eq(transactions.type, params.kind),
          isNull(transactions.deletedAtMs),
        ),
      )
      .orderBy(desc(transactions.createdAtMs))
      .limit(1)
      .get();

    if (recentTx) {
      return ok(recentTx.categoryId);
    }

    const fallback = dbInstance
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.householdId, householdId),
          eq(categories.kind, params.kind),
          isNull(categories.deletedAtMs),
        ),
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name))
      .limit(1)
      .get();

    return ok(fallback?.id ?? null);
  } catch (cause) {
    return toStorageFailure(cause, 'Failed to resolve default category');
  }
}
