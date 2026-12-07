/// <reference types="jest" />
import {
  categories,
  households,
  loans,
  members,
  receipts,
  transactions,
} from '../../../src/db/schema';
import {
  getLatestCategoryForType,
  getTransactionDetail,
  listActivityTransactions,
} from '../../../src/features/transactions/queries';
import {
  createTransaction,
  updateTransaction,
} from '../../../src/features/transactions/repository';
import { generateUuid } from '../../../src/lib/uuid';
import { createTestSqliteDb } from '../../helpers/sqlite-test-db';

describe('transactions/queries & repository hardening', () => {
  let testDb: ReturnType<typeof createTestSqliteDb>;
  let householdId: string;
  let memberAId: string;
  let memberBId: string;
  let deletedMemberId: string;
  let catGroceriesId: string;
  let catSalaryId: string;
  let deletedCatId: string;
  let loanId: string;

  beforeEach(() => {
    testDb = createTestSqliteDb();
    const now = Date.now();
    householdId = generateUuid();
    memberAId = generateUuid();
    memberBId = generateUuid();
    deletedMemberId = generateUuid();
    catGroceriesId = generateUuid();
    catSalaryId = generateUuid();
    deletedCatId = generateUuid();
    loanId = generateUuid();

    testDb.db
      .insert(households)
      .values({
        id: householdId,
        name: 'Miller Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'ABCD23',
        inviteCodeUpdatedAtMs: now,
        createdAtMs: now,
        updatedAtMs: now,
        deletedAtMs: null,
      })
      .run();

    testDb.db
      .insert(members)
      .values([
        {
          id: memberAId,
          householdId,
          userId: 'uid-a',
          displayName: 'Alex',
          avatarColor: '#3B28CC',
          role: 'admin',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        },
        {
          id: memberBId,
          householdId,
          userId: 'uid-b',
          displayName: 'Sam',
          avatarColor: '#F26D5B',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now + 1,
          updatedAtMs: now + 1,
          deletedAtMs: null,
        },
        {
          id: deletedMemberId,
          householdId,
          userId: 'uid-old',
          displayName: 'GhostUser',
          avatarColor: '#6B7280',
          role: 'member',
          alert80PctEnabled: true,
          billDueAlertsEnabled: true,
          createdAtMs: now + 2,
          updatedAtMs: now + 2,
          deletedAtMs: now + 3,
        },
      ])
      .run();

    testDb.db
      .insert(categories)
      .values([
        {
          id: catGroceriesId,
          householdId,
          name: 'Groceries',
          kind: 'expense',
          icon: '🛒',
          colorToken: 'emerald',
          isDefault: true,
          sortOrder: 1,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        },
        {
          id: catSalaryId,
          householdId,
          name: 'Salary',
          kind: 'income',
          icon: '💰',
          colorToken: 'emerald',
          isDefault: true,
          sortOrder: 1,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: null,
        },
        {
          id: deletedCatId,
          householdId,
          name: 'HiddenCat',
          kind: 'expense',
          icon: '🚫',
          colorToken: 'coral',
          isDefault: false,
          sortOrder: 2,
          createdAtMs: now,
          updatedAtMs: now,
          deletedAtMs: now + 1,
        },
      ])
      .run();

    testDb.db
      .insert(loans)
      .values({
        id: loanId,
        householdId,
        name: 'Car Loan',
        lender: 'Bank',
        icon: '🚗',
        originalPrincipalCents: 1_000_000,
        interestRateBps: 500,
        minimumPaymentCents: 35000,
        dueDayOfMonth: 15,
        reminderDismissedMonth: null,
        createdAtMs: now,
        updatedAtMs: now,
        deletedAtMs: null,
      })
      .run();
  });

  afterEach(() => {
    testDb.close();
  });

  it('rejects reassigning updateTransaction to an inactive or missing memberId with NOT_FOUND', () => {
    const created = createTransaction(
      {
        householdId,
        actorMemberId: memberAId,
        type: 'expense',
        categoryId: catGroceriesId,
        loanId: null,
        amountCents: 2500,
        title: 'Market',
        occurredAtMs: Date.now(),
      },
      testDb.db,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const badMember = updateTransaction(
      {
        householdId,
        transactionId: created.value.id,
        memberId: deletedMemberId,
      },
      testDb.db,
    );
    expect(badMember.ok).toBe(false);
    if (!badMember.ok) {
      expect(badMember.error.code).toBe('NOT_FOUND');
    }

    const validReassign = updateTransaction(
      {
        householdId,
        transactionId: created.value.id,
        memberId: memberBId,
      },
      testDb.db,
    );
    expect(validReassign.ok).toBe(true);
    if (validReassign.ok) {
      expect(validReassign.value.memberId).toBe(memberBId);
      expect(validReassign.value.createdByMemberId).toBe(memberAId);
    }
  });

  it('escapes LIKE wildcards, filters by type/member/receipt, paginates >50 rows, and hides soft-deleted joins from search', () => {
    const now = Date.now();
    // Insert 52 expenses + 1 income + 1 loan_payment + 1 soft-deleted join row
    const rows = [];
    for (let i = 0; i < 52; i += 1) {
      rows.push({
        id: generateUuid(),
        householdId,
        memberId: memberAId,
        createdByMemberId: memberAId,
        categoryId: catGroceriesId,
        loanId: null,
        type: 'expense' as const,
        amountCents: 1000 + i,
        title: i === 0 ? '100% Organic_Store' : `Item ${i}`,
        note: null,
        occurredAtMs: now - i * 1000,
        hasReceipt: i === 1,
        createdAtMs: now - i,
        updatedAtMs: now - i,
        deletedAtMs: null,
      });
    }
    const deletedJoinTxId = generateUuid();
    rows.push(
      {
        id: generateUuid(),
        householdId,
        memberId: memberBId,
        createdByMemberId: memberAId,
        categoryId: catSalaryId,
        loanId: null,
        type: 'income' as const,
        amountCents: 500000,
        title: 'Paycheck',
        note: 'Monthly',
        occurredAtMs: now + 1000,
        hasReceipt: false,
        createdAtMs: now + 1000,
        updatedAtMs: now + 1000,
        deletedAtMs: null,
      },
      {
        id: generateUuid(),
        householdId,
        memberId: memberAId,
        createdByMemberId: memberAId,
        categoryId: null,
        loanId,
        type: 'loan_payment' as const,
        amountCents: 35000,
        title: 'Car Loan Payment',
        note: null,
        occurredAtMs: now + 2000,
        hasReceipt: false,
        createdAtMs: now + 2000,
        updatedAtMs: now + 2000,
        deletedAtMs: null,
      },
      {
        id: deletedJoinTxId,
        householdId,
        memberId: deletedMemberId,
        createdByMemberId: memberAId,
        categoryId: deletedCatId,
        loanId: null,
        type: 'expense' as const,
        amountCents: 4200,
        title: 'Legacy Entry',
        note: null,
        occurredAtMs: now + 3000,
        hasReceipt: false,
        createdAtMs: now + 3000,
        updatedAtMs: now + 3000,
        deletedAtMs: null,
      },
    );
    testDb.db.insert(transactions).values(rows).run();

    // Pagination > 50
    const page1 = listActivityTransactions({ householdId, limit: 50, offset: 0 }, testDb.db);
    expect(page1.ok).toBe(true);
    if (!page1.ok) return;
    expect(page1.value.items.length).toBe(50);
    expect(page1.value.hasMore).toBe(true);

    const legacyItem = page1.value.items.find((i) => i.id === deletedJoinTxId);
    expect(legacyItem?.categoryOrLoanLabel).toBe('Uncategorized');
    expect(legacyItem?.memberDisplayName).toBe('Former member');

    const page2 = listActivityTransactions({ householdId, limit: 50, offset: 50 }, testDb.db);
    expect(page2.ok).toBe(true);
    if (page2.ok) {
      expect(page2.value.items.length).toBe(5);
      expect(page2.value.hasMore).toBe(false);
    }

    // Escaped LIKE search for '%' and '_'
    const pctSearch = listActivityTransactions({ householdId, searchQuery: '100%' }, testDb.db);
    expect(pctSearch.ok).toBe(true);
    if (pctSearch.ok) {
      expect(pctSearch.value.items.map((i) => i.title)).toEqual(['100% Organic_Store']);
    }

    // Soft-deleted joins must not match search
    const hiddenCatSearch = listActivityTransactions(
      { householdId, searchQuery: 'HiddenCat' },
      testDb.db,
    );
    expect(hiddenCatSearch.ok).toBe(true);
    if (hiddenCatSearch.ok) {
      expect(hiddenCatSearch.value.items).toHaveLength(0);
    }

    // Filter by has_receipt
    const receiptRes = listActivityTransactions(
      { householdId, filter: 'has_receipt' },
      testDb.db,
    );
    expect(receiptRes.ok).toBe(true);
    if (receiptRes.ok) {
      expect(receiptRes.value.items).toHaveLength(1);
    }

    // Filter by memberId
    const samRes = listActivityTransactions({ householdId, memberId: memberBId }, testDb.db);
    expect(samRes.ok).toBe(true);
    if (samRes.ok) {
      expect(samRes.value.items.map((i) => i.title)).toEqual(['Paycheck']);
    }
  });

  it('loads transaction detail with receipt summary and resolves latest category', () => {
    const now = Date.now();
    const txId = generateUuid();
    testDb.db
      .insert(transactions)
      .values({
        id: txId,
        householdId,
        memberId: memberBId,
        createdByMemberId: memberAId,
        categoryId: catGroceriesId,
        loanId: null,
        type: 'expense',
        amountCents: 4525,
        title: 'Trader Joes',
        note: 'Weekly groceries',
        occurredAtMs: now,
        hasReceipt: true,
        createdAtMs: now,
        updatedAtMs: now,
        deletedAtMs: null,
      })
      .run();

    testDb.db
      .insert(receipts)
      .values({
        id: generateUuid(),
        householdId,
        transactionId: txId,
        merchant: 'Trader Joes #12',
        purchasedAtMs: now,
        currencyCode: 'USD',
        totalCents: 4525,
        taxCents: 325,
        lineItemsJson: JSON.stringify([{ name: 'Milk' }, { name: 'Bread' }]),
        storagePath: null,
        localImageUri: null,
        ocrRawText: null,
        createdAtMs: now,
        updatedAtMs: now,
        deletedAtMs: null,
      })
      .run();

    const detail = getTransactionDetail({ householdId, transactionId: txId }, testDb.db);
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.value.creatorDisplayName).toBe('Alex');
      expect(detail.value.memberDisplayName).toBe('Sam');
      expect(detail.value.receipt).toEqual(
        expect.objectContaining({
          merchant: 'Trader Joes #12',
          lineItemCount: 2,
          totalCents: 4525,
          taxCents: 325,
        }),
      );
    }

    const latestExpenseCat = getLatestCategoryForType(
      { householdId, kind: 'expense' },
      testDb.db,
    );
    expect(latestExpenseCat.ok).toBe(true);
    if (latestExpenseCat.ok) {
      expect(latestExpenseCat.value).toBe(catGroceriesId);
    }
  });
});
