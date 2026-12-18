CREATE TABLE `envelope_split_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`category_id` text NOT NULL,
	`split_basis_points` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_envelope_split_rules_household_category_active` ON `envelope_split_rules` (`household_id`,`category_id`) WHERE "envelope_split_rules"."deleted_at_ms" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_envelope_split_rules_household_id` ON `envelope_split_rules` (`household_id`);--> statement-breakpoint
CREATE TABLE `envelope_transfers` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`member_id` text NOT NULL,
	`from_category_id` text,
	`to_category_id` text,
	`amount_cents` integer NOT NULL,
	`note` text,
	`occurred_at_ms` integer NOT NULL,
	`created_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL,
	`deleted_at_ms` integer
);
--> statement-breakpoint
CREATE INDEX `idx_envelope_transfers_household_occurred` ON `envelope_transfers` (`household_id`,`occurred_at_ms`);--> statement-breakpoint
ALTER TABLE `categories` ADD `is_loan_envelope` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `households` ADD `envelope_mode_enabled_at_ms` integer;--> statement-breakpoint
ALTER TABLE `households` ADD `loan_envelope_category_id` text;