CREATE TABLE `catalogue_image` (
	`id` integer PRIMARY KEY NOT NULL,
	`licence` text NOT NULL,
	`groupe` integer NOT NULL,
	`nom_groupe` text NOT NULL,
	`nom` text NOT NULL,
	`numero` text,
	`japonais` integer NOT NULL,
	`url` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `image_numero` ON `catalogue_image` (`licence`,`numero`);--> statement-breakpoint
CREATE INDEX `image_groupe` ON `catalogue_image` (`groupe`);--> statement-breakpoint
CREATE TABLE `groupe_image` (
	`id` integer PRIMARY KEY NOT NULL,
	`version` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `catalogue_cardmarket` ADD `genre` text DEFAULT 'scelle' NOT NULL;--> statement-breakpoint
ALTER TABLE `catalogue_cardmarket` ADD `extension` integer;--> statement-breakpoint
CREATE INDEX `catalogue_nom` ON `catalogue_cardmarket` (`licence`,`genre`,`nom`);--> statement-breakpoint
ALTER TABLE `passage` ADD `licence` text;--> statement-breakpoint
ALTER TABLE `produit` ADD `image` text;