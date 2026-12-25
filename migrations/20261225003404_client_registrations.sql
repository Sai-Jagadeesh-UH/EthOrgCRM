CREATE TABLE `client_registrations` (
	`account_id` text PRIMARY KEY NOT NULL,
	`registered_by` text NOT NULL,
	`registered_at` integer NOT NULL,
	`invite_status` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
