CREATE TABLE `envoi` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`moment` text NOT NULL,
	`contenu` text NOT NULL,
	`erreur` text
);
--> statement-breakpoint
ALTER TABLE `alerte` ADD `etat` text DEFAULT 'scelle' NOT NULL;--> statement-breakpoint
ALTER TABLE `alerte` ADD `active` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `alerte` ADD `envoyee` integer DEFAULT false NOT NULL;