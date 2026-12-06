CREATE TABLE `budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`category_id` text NOT NULL,
	`month_key` text NOT NULL,
	`limit_cents` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_budgets_household_category_month_active` ON `budgets` (`household_id`,`category_id`,`month_key`) WHERE "budgets"."deleted_at_ms" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_budgets_household_month` ON `budgets` (`household_id`,`month_key`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`icon` text NOT NULL,
	`color_token` text NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`sort_order` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_categories_household_kind_name_active` ON `categories` (`household_id`,`kind`,`name`) WHERE "categories"."deleted_at_ms" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_categories_household_id` ON `categories` (`household_id`);--> statement-breakpoint
CREATE TABLE `households` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`base_currency` text NOT NULL,
	`budget_reset_day` integer NOT NULL,
	`invite_code` text NOT NULL,
	`invite_code_updated_at_ms` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE TABLE `loans` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`lender` text,
	`icon` text DEFAULT '💳' NOT NULL,
	`original_principal_cents` integer NOT NULL,
	`interest_rate_bps` integer,
	`minimum_payment_cents` integer,
	`due_day_of_month` integer NOT NULL,
	`reminder_dismissed_month` text,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE INDEX `idx_loans_household_id` ON `loans` (`household_id`);--> statement-breakpoint
CREATE TABLE `members` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`user_id` text NOT NULL,
	`display_name` text NOT NULL,
	`avatar_color` text NOT NULL,
	`role` text NOT NULL,
	`alert_80_pct_enabled` integer DEFAULT true NOT NULL,
	`bill_due_alerts_enabled` integer DEFAULT true NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_members_user_id_active` ON `members` (`user_id`) WHERE "members"."deleted_at_ms" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_members_household_id` ON `members` (`household_id`);--> statement-breakpoint
CREATE TABLE `receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`transaction_id` text NOT NULL,
	`merchant` text NOT NULL,
	`purchased_at_ms` integer,
	`currency_code` text NOT NULL,
	`total_cents` integer NOT NULL,
	`tax_cents` integer,
	`line_items_json` text NOT NULL,
	`storage_path` text,
	`local_image_uri` text,
	`ocr_raw_text` text,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_receipts_transaction_id_active` ON `receipts` (`transaction_id`) WHERE "receipts"."deleted_at_ms" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_receipts_household_id` ON `receipts` (`household_id`);--> statement-breakpoint
CREATE TABLE `sync_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`household_id` text NOT NULL,
	`op` text NOT NULL,
	`payload_json` text NOT NULL,
	`client_updated_at_ms` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`last_error` text,
	`next_retry_at_ms` integer,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_sync_outbox_status_retry_created` ON `sync_outbox` (`status`,`next_retry_at_ms`,`created_at_ms`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`key` text PRIMARY KEY NOT NULL,
	`cursor_ms` integer DEFAULT 0 NOT NULL,
	`last_synced_at_ms` integer,
	`bootstrap_complete` integer DEFAULT false NOT NULL,
	`schema_version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`member_id` text NOT NULL,
	`created_by_member_id` text NOT NULL,
	`category_id` text,
	`loan_id` text,
	`type` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`title` text NOT NULL,
	`note` text,
	`occurred_at_ms` integer NOT NULL,
	`has_receipt` integer DEFAULT false NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE INDEX `idx_transactions_household_occurred` ON `transactions` (`household_id`,`occurred_at_ms`);--> statement-breakpoint
CREATE INDEX `idx_transactions_household_category_occurred` ON `transactions` (`household_id`,`category_id`,`occurred_at_ms`);--> statement-breakpoint
CREATE INDEX `idx_transactions_loan_id` ON `transactions` (`loan_id`);