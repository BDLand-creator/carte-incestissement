CREATE TABLE `cote_us` (
	`tcgplayer` integer NOT NULL,
	`date` text NOT NULL,
	`montant` integer NOT NULL,
	PRIMARY KEY(`tcgplayer`, `date`)
);
--> statement-breakpoint
CREATE TABLE `display` (
	`id` integer PRIMARY KEY NOT NULL,
	`tcgplayer` integer,
	`sortie` text,
	`prix_depart` integer,
	`edition` text
);
--> statement-breakpoint
CREATE TABLE `extension_cardtrader` (
	`id` integer PRIMARY KEY NOT NULL,
	`lue_le` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fiche_cardtrader` (
	`cardmarket` integer NOT NULL,
	`fiche` integer NOT NULL,
	PRIMARY KEY(`cardmarket`, `fiche`)
);
--> statement-breakpoint
ALTER TABLE `alerte` ADD `offre_envoyee` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `alerte` ADD `offre_verifiee_le` text;--> statement-breakpoint
ALTER TABLE `produit` ADD `recherche` text;--> statement-breakpoint
ALTER TABLE `reglage` ADD `pays` text DEFAULT 'FR' NOT NULL;--> statement-breakpoint
ALTER TABLE `reglage` ADD `code_postal` text DEFAULT '' NOT NULL;