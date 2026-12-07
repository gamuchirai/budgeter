CREATE TABLE `budget_alert_dismissals` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`month_key` text NOT NULL,
	`dismissed_tier` text NOT NULL,
	`updated_at_ms` integer NOT NULL
);
