CREATE TABLE `catalogue_cardmarket` (
	`id` integer PRIMARY KEY NOT NULL,
	`licence` text NOT NULL,
	`nom` text NOT NULL,
	`categorie` text NOT NULL,
	`tendance` integer,
	`prix_bas` integer
);
--> statement-breakpoint
CREATE TABLE `fichier_source` (
	`url` text PRIMARY KEY NOT NULL,
	`etag` text,
	`date` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `passage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`moment` text NOT NULL,
	`date_fichier` text,
	`mis_a_jour` integer DEFAULT 0 NOT NULL,
	`sans_prix` integer DEFAULT 0 NOT NULL,
	`erreur` text
);
--> statement-breakpoint
ALTER TABLE `produit` ADD `source_valeur` text DEFAULT 'cardmarket' NOT NULL;