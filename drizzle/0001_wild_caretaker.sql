CREATE TABLE `auth_session_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_signed_in_uid` text,
	`pending_magic_link_email` text,
	`pending_magic_link_sent_at_ms` integer,
	`pending_invite_code` text,
	`pending_invite_received_at_ms` integer,
	`updated_at_ms` integer NOT NULL
);
