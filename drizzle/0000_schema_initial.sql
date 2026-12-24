CREATE TABLE `alerte` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`produit_id` integer NOT NULL,
	`condition` text NOT NULL,
	`seuil` integer NOT NULL,
	`dernier_envoi` text,
	FOREIGN KEY (`produit_id`) REFERENCES `produit`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `possession` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`produit_id` integer NOT NULL,
	`quantite` integer NOT NULL,
	`etat` text NOT NULL,
	`prix_achat` integer,
	`frais` integer DEFAULT 0 NOT NULL,
	`date_achat` text,
	`vendeur` text DEFAULT '' NOT NULL,
	`stockage` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`produit_id`) REFERENCES `produit`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "possession_quantite" CHECK("possession"."quantite" > 0)
);
--> statement-breakpoint
CREATE INDEX `possession_produit` ON `possession` (`produit_id`);--> statement-breakpoint
CREATE TABLE `produit` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nom` text NOT NULL,
	`licence` text NOT NULL,
	`extension` text DEFAULT '' NOT NULL,
	`type` text NOT NULL,
	`langue` text NOT NULL,
	`date_sortie` text,
	`prix_public` integer,
	`identifiants_externes` text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `produit_unique` ON `produit` (`nom`,`licence`,`extension`,`type`,`langue`);--> statement-breakpoint
CREATE TABLE `reglage` (
	`id` integer PRIMARY KEY NOT NULL,
	`commission` integer,
	`port` integer,
	`emballage` integer
);
--> statement-breakpoint
CREATE TABLE `releve_prix` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`produit_id` integer NOT NULL,
	`etat` text NOT NULL,
	`source` text NOT NULL,
	`date` text NOT NULL,
	`prix_bas` integer,
	`tendance` integer,
	`moyenne_30j` integer,
	`devise` text DEFAULT 'EUR' NOT NULL,
	FOREIGN KEY (`produit_id`) REFERENCES `produit`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "releve_un_prix" CHECK("releve_prix"."prix_bas" is not null or "releve_prix"."tendance" is not null or "releve_prix"."moyenne_30j" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `releve_unique` ON `releve_prix` (`produit_id`,`etat`,`source`,`date`);--> statement-breakpoint
CREATE TABLE `vente` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`possession_id` integer NOT NULL,
	`prix` integer NOT NULL,
	`frais` integer DEFAULT 0 NOT NULL,
	`port` integer DEFAULT 0 NOT NULL,
	`date` text NOT NULL,
	FOREIGN KEY (`possession_id`) REFERENCES `possession`(`id`) ON UPDATE no action ON DELETE restrict
);
