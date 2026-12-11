CREATE TABLE `laser_sends` (
	`id` text PRIMARY KEY NOT NULL,
	`device_id` text NOT NULL,
	`creator` text NOT NULL,
	`project` text NOT NULL,
	`sheets` integer NOT NULL,
	`ok` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `laser_sends_time` ON `laser_sends` (`created_at`);
