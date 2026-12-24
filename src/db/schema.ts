import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { cles, ETATS, LANGUES, LICENCES, SOURCES_VALEUR, TYPES, type Etat } from "../core/types.ts";

// Montants en centimes. Dates en texte AAAA-MM-JJ.

export type LienCardmarket = {
  id: number;
  /** État auquel le prix s'applique : « scelle » pour le scellé, « a-la-piece » pour une carte. */
  etat: Etat;
  /** Cardmarket donne deux séries de prix par carte : la version normale et la reverse. */
  serie: "normal" | "reverse";
};
export type Identifiants = { cardmarket?: LienCardmarket; tcgdex?: string };

export const produit = sqliteTable(
  "produit",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    nom: text("nom").notNull(),
    licence: text("licence", { enum: cles(LICENCES) }).notNull(),
    extension: text("extension").notNull().default(""),
    type: text("type", { enum: cles(TYPES) }).notNull(),
    langue: text("langue", { enum: cles(LANGUES) }).notNull(),
    dateSortie: text("date_sortie"),
    prixPublic: integer("prix_public"),
    identifiantsExternes: text("identifiants_externes", { mode: "json" })
      .$type<Identifiants>()
      .notNull()
      .default({}),
    sourceValeur: text("source_valeur", { enum: cles(SOURCES_VALEUR) }).notNull().default("cardmarket"),
  },
  (t) => [uniqueIndex("produit_unique").on(t.nom, t.licence, t.extension, t.type, t.langue)],
);

export const possession = sqliteTable(
  "possession",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    produitId: integer("produit_id")
      .notNull()
      .references(() => produit.id, { onDelete: "restrict" }),
    quantite: integer("quantite").notNull(),
    etat: text("etat", { enum: cles(ETATS) }).notNull(),
    /** Prix unitaire. null : prix d'achat inconnu. */
    prixAchat: integer("prix_achat"),
    /** Frais pour toute la ligne. */
    frais: integer("frais").notNull().default(0),
    dateAchat: text("date_achat"),
    vendeur: text("vendeur").notNull().default(""),
    stockage: text("stockage").notNull().default(""),
  },
  (t) => [
    index("possession_produit").on(t.produitId),
    check("possession_quantite", sql`${t.quantite} > 0`),
  ],
);

export const relevePrix = sqliteTable(
  "releve_prix",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    produitId: integer("produit_id")
      .notNull()
      .references(() => produit.id, { onDelete: "cascade" }),
    etat: text("etat", { enum: cles(ETATS) }).notNull(),
    source: text("source").notNull(),
    date: text("date").notNull(),
    prixBas: integer("prix_bas"),
    tendance: integer("tendance"),
    moyenne30: integer("moyenne_30j"),
    devise: text("devise").notNull().default("EUR"),
  },
  (t) => [
    // Un seul relevé par jour pour un produit, un état et une source.
    uniqueIndex("releve_unique").on(t.produitId, t.etat, t.source, t.date),
    check(
      "releve_un_prix",
      sql`${t.prixBas} is not null or ${t.tendance} is not null or ${t.moyenne30} is not null`,
    ),
  ],
);

/** Utilisée à partir de l'étape 4. */
export const alerte = sqliteTable("alerte", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  produitId: integer("produit_id")
    .notNull()
    .references(() => produit.id, { onDelete: "cascade" }),
  condition: text("condition", {
    enum: ["seuil-haut", "seuil-bas", "variation", "prix-cible"],
  }).notNull(),
  /** Centimes, ou centièmes de pour cent pour « variation ». */
  seuil: integer("seuil").notNull(),
  dernierEnvoi: text("dernier_envoi"),
});

/** Pas encore d'écran de saisie. */
export const vente = sqliteTable("vente", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  possessionId: integer("possession_id")
    .notNull()
    .references(() => possession.id, { onDelete: "restrict" }),
  prix: integer("prix").notNull(),
  frais: integer("frais").notNull().default(0),
  port: integer("port").notNull().default(0),
  date: text("date").notNull(),
});

/** Une seule ligne, id = 1. */
export const reglage = sqliteTable("reglage", {
  id: integer("id").primaryKey(),
  /** Centièmes de pour cent. */
  commission: integer("commission"),
  port: integer("port"),
  emballage: integer("emballage"),
});

/** Produits scellés du catalogue Cardmarket, avec leur dernier prix connu. */
export const catalogueCardmarket = sqliteTable("catalogue_cardmarket", {
  id: integer("id").primaryKey(),
  licence: text("licence", { enum: cles(LICENCES) }).notNull(),
  nom: text("nom").notNull(),
  categorie: text("categorie").notNull(),
  tendance: integer("tendance"),
  prixBas: integer("prix_bas"),
});

/** Dernière version intégrée de chaque fichier téléchargé. */
export const fichierSource = sqliteTable("fichier_source", {
  url: text("url").primaryKey(),
  etag: text("etag"),
  /** Date des données, donnée par le fichier. */
  date: text("date").notNull(),
});

/** Journal des relevés automatiques. */
export const passage = sqliteTable("passage", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Date et heure ISO. */
  moment: text("moment").notNull(),
  dateFichier: text("date_fichier"),
  misAJour: integer("mis_a_jour").notNull().default(0),
  sansPrix: integer("sans_prix").notNull().default(0),
  erreur: text("erreur"),
});

export type EntreeCatalogue = typeof catalogueCardmarket.$inferSelect;
export type Produit = typeof produit.$inferSelect;
export type Possession = typeof possession.$inferSelect;
