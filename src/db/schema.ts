import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const households = sqliteTable('households', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  baseCurrency: text('base_currency').notNull(),
  budgetResetDay: integer('budget_reset_day').notNull(),
  inviteCode: text('invite_code').notNull(),
  inviteCodeUpdatedAtMs: integer('invite_code_updated_at_ms').notNull(),
  envelopeModeEnabledAtMs: integer('envelope_mode_enabled_at_ms'),
  loanEnvelopeCategoryId: text('loan_envelope_category_id'),
  createdAtMs: integer('created_at_ms').notNull(),
  updatedAtMs: integer('updated_at_ms').notNull(),
  deletedAtMs: integer('deleted_at_ms'),
});

export const members = sqliteTable(
  'members',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    userId: text('user_id').notNull(),
    displayName: text('display_name').notNull(),
    avatarColor: text('avatar_color').notNull(),
    role: text('role', { enum: ['admin', 'member'] }).notNull(),
    alert80PctEnabled: integer('alert_80_pct_enabled', { mode: 'boolean' })
      .notNull()
      .default(true),
    billDueAlertsEnabled: integer('bill_due_alerts_enabled', { mode: 'boolean' })
      .notNull()
      .default(true),
    createdAtMs: integer('created_at_ms').notNull(),
    updatedAtMs: integer('updated_at_ms').notNull(),
    deletedAtMs: integer('deleted_at_ms'),
  },
  (table) => [
    uniqueIndex('idx_members_user_id_active')
      .on(table.userId)
      .where(sql`${table.deletedAtMs} IS NULL`),
    index('idx_members_household_id').on(table.householdId),
  ],
);

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    name: text('name').notNull(),
    kind: text('kind', { enum: ['expense', 'income'] }).notNull(),
    icon: text('icon').notNull(),
    colorToken: text('color_token').notNull(),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    isLoanEnvelope: integer('is_loan_envelope', { mode: 'boolean' }).notNull().default(false),
    sortOrder: integer('sort_order').notNull(),
    createdAtMs: integer('created_at_ms').notNull(),
    updatedAtMs: integer('updated_at_ms').notNull(),
    deletedAtMs: integer('deleted_at_ms'),
  },
  (table) => [
    uniqueIndex('idx_categories_household_kind_name_active')
      .on(table.householdId, table.kind, table.name)
      .where(sql`${table.deletedAtMs} IS NULL`),
    index('idx_categories_household_id').on(table.householdId),
  ],
);

export const budgets = sqliteTable(
  'budgets',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    categoryId: text('category_id').notNull(),
    monthKey: text('month_key').notNull(),
    limitCents: integer('limit_cents').notNull(),
    createdAtMs: integer('created_at_ms').notNull(),
    updatedAtMs: integer('updated_at_ms').notNull(),
    deletedAtMs: integer('deleted_at_ms'),
  },
  (table) => [
    uniqueIndex('idx_budgets_household_category_month_active')
      .on(table.householdId, table.categoryId, table.monthKey)
      .where(sql`${table.deletedAtMs} IS NULL`),
    index('idx_budgets_household_month').on(table.householdId, table.monthKey),
  ],
);

export const loans = sqliteTable(
  'loans',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    name: text('name').notNull(),
    lender: text('lender'),
    icon: text('icon').notNull().default('💳'),
    originalPrincipalCents: integer('original_principal_cents').notNull(),
    interestRateBps: integer('interest_rate_bps'),
    minimumPaymentCents: integer('minimum_payment_cents'),
    dueDayOfMonth: integer('due_day_of_month').notNull(),
    reminderDismissedMonth: text('reminder_dismissed_month'),
    createdAtMs: integer('created_at_ms').notNull(),
    updatedAtMs: integer('updated_at_ms').notNull(),
    deletedAtMs: integer('deleted_at_ms'),
  },
  (table) => [index('idx_loans_household_id').on(table.householdId)],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    memberId: text('member_id').notNull(),
    createdByMemberId: text('created_by_member_id').notNull(),
    categoryId: text('category_id'),
    loanId: text('loan_id'),
    type: text('type', { enum: ['expense', 'income', 'loan_payment'] }).notNull(),
    amountCents: integer('amount_cents').notNull(),
    title: text('title').notNull(),
    note: text('note'),
    occurredAtMs: integer('occurred_at_ms').notNull(),
    hasReceipt: integer('has_receipt', { mode: 'boolean' }).notNull().default(false),
    createdAtMs: integer('created_at_ms').notNull(),
    updatedAtMs: integer('updated_at_ms').notNull(),
    deletedAtMs: integer('deleted_at_ms'),
  },
  (table) => [
    index('idx_transactions_household_occurred').on(table.householdId, table.occurredAtMs),
    index('idx_transactions_household_category_occurred').on(
      table.householdId,
      table.categoryId,
      table.occurredAtMs,
    ),
    index('idx_transactions_loan_id').on(table.loanId),
  ],
);

export const receipts = sqliteTable(
  'receipts',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    transactionId: text('transaction_id').notNull(),
    merchant: text('merchant').notNull(),
    purchasedAtMs: integer('purchased_at_ms'),
    currencyCode: text('currency_code').notNull(),
    totalCents: integer('total_cents').notNull(),
    taxCents: integer('tax_cents'),
    lineItemsJson: text('line_items_json').notNull(),
    storagePath: text('storage_path'),
    localImageUri: text('local_image_uri'),
    ocrRawText: text('ocr_raw_text'),
    createdAtMs: integer('created_at_ms').notNull(),
    updatedAtMs: integer('updated_at_ms').notNull(),
    deletedAtMs: integer('deleted_at_ms'),
  },
  (table) => [
    uniqueIndex('idx_receipts_transaction_id_active')
      .on(table.transactionId)
      .where(sql`${table.deletedAtMs} IS NULL`),
    index('idx_receipts_household_id').on(table.householdId),
  ],
);

export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    id: text('id').primaryKey(),
    entityType: text('entity_type', {
      enum: [
        'household',
        'member',
        'category',
        'budget',
        'loan',
        'transaction',
        'receipt',
        'envelope_transfer',
        'envelope_split_rule',
      ],
    }).notNull(),
    entityId: text('entity_id').notNull(),
    householdId: text('household_id').notNull(),
    op: text('op', { enum: ['upsert', 'delete'] }).notNull(),
    payloadJson: text('payload_json').notNull(),
    clientUpdatedAtMs: integer('client_updated_at_ms').notNull(),
    attempts: integer('attempts').notNull().default(0),
    status: text('status', { enum: ['pending', 'in_flight', 'failed'] }).notNull(),
    lastError: text('last_error'),
    nextRetryAtMs: integer('next_retry_at_ms'),
    createdAtMs: integer('created_at_ms').notNull(),
  },
  (table) => [
    index('idx_sync_outbox_status_retry_created').on(
      table.status,
      table.nextRetryAtMs,
      table.createdAtMs,
    ),
  ],
);

export const syncState = sqliteTable('sync_state', {
  key: text('key').primaryKey(),
  cursorMs: integer('cursor_ms').notNull().default(0),
  lastSyncedAtMs: integer('last_synced_at_ms'),
  bootstrapComplete: integer('bootstrap_complete', { mode: 'boolean' }).notNull().default(false),
  schemaVersion: integer('schema_version').notNull().default(1),
});

export const authSessionState = sqliteTable('auth_session_state', {
  id: integer('id').primaryKey(),
  lastSignedInUid: text('last_signed_in_uid'),
  pendingMagicLinkEmail: text('pending_magic_link_email'),
  pendingMagicLinkSentAtMs: integer('pending_magic_link_sent_at_ms'),
  pendingInviteCode: text('pending_invite_code'),
  pendingInviteReceivedAtMs: integer('pending_invite_received_at_ms'),
  updatedAtMs: integer('updated_at_ms').notNull(),
});

export const budgetAlertDismissals = sqliteTable('budget_alert_dismissals', {
  id: text('id').primaryKey(),
  householdId: text('household_id').notNull(),
  monthKey: text('month_key').notNull(),
  dismissedTier: text('dismissed_tier', { enum: ['warning', 'over'] }).notNull(),
  updatedAtMs: integer('updated_at_ms').notNull(),
});

export const envelopeTransfers = sqliteTable(
  'envelope_transfers',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    memberId: text('member_id').notNull(),
    fromCategoryId: text('from_category_id'),
    toCategoryId: text('to_category_id'),
    amountCents: integer('amount_cents').notNull(),
    note: text('note'),
    occurredAtMs: integer('occurred_at_ms').notNull(),
    createdAtMs: integer('created_at_ms').notNull(),
    updatedAtMs: integer('updated_at_ms').notNull(),
    deletedAtMs: integer('deleted_at_ms'),
  },
  (table) => [
    index('idx_envelope_transfers_household_occurred').on(table.householdId, table.occurredAtMs),
  ],
);

export const envelopeSplitRules = sqliteTable(
  'envelope_split_rules',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id').notNull(),
    categoryId: text('category_id').notNull(),
    splitBasisPoints: integer('split_basis_points').notNull(),
    createdAtMs: integer('created_at_ms').notNull(),
    updatedAtMs: integer('updated_at_ms').notNull(),
    deletedAtMs: integer('deleted_at_ms'),
  },
  (table) => [
    uniqueIndex('idx_envelope_split_rules_household_category_active')
      .on(table.householdId, table.categoryId)
      .where(sql`${table.deletedAtMs} IS NULL`),
    index('idx_envelope_split_rules_household_id').on(table.householdId),
  ],
);

export type HouseholdRow = typeof households.$inferSelect;
export type NewHouseholdRow = typeof households.$inferInsert;
export type MemberRow = typeof members.$inferSelect;
export type NewMemberRow = typeof members.$inferInsert;
export type CategoryRow = typeof categories.$inferSelect;
export type NewCategoryRow = typeof categories.$inferInsert;
export type BudgetRow = typeof budgets.$inferSelect;
export type NewBudgetRow = typeof budgets.$inferInsert;
export type LoanRow = typeof loans.$inferSelect;
export type NewLoanRow = typeof loans.$inferInsert;
export type TransactionRow = typeof transactions.$inferSelect;
export type NewTransactionRow = typeof transactions.$inferInsert;
export type ReceiptRow = typeof receipts.$inferSelect;
export type NewReceiptRow = typeof receipts.$inferInsert;
export type SyncOutboxRow = typeof syncOutbox.$inferSelect;
export type NewSyncOutboxRow = typeof syncOutbox.$inferInsert;
export type SyncStateRow = typeof syncState.$inferSelect;
export type NewSyncStateRow = typeof syncState.$inferInsert;
export type AuthSessionStateRow = typeof authSessionState.$inferSelect;
export type NewAuthSessionStateRow = typeof authSessionState.$inferInsert;
export type BudgetAlertDismissalRow = typeof budgetAlertDismissals.$inferSelect;
export type NewBudgetAlertDismissalRow = typeof budgetAlertDismissals.$inferInsert;
export type EnvelopeTransferRow = typeof envelopeTransfers.$inferSelect;
export type NewEnvelopeTransferRow = typeof envelopeTransfers.$inferInsert;
export type EnvelopeSplitRuleRow = typeof envelopeSplitRules.$inferSelect;
export type NewEnvelopeSplitRuleRow = typeof envelopeSplitRules.$inferInsert;
