import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { cles, CONDITIONS, ETATS, LANGUES, LICENCES, SOURCES_VALEUR, TYPES, type Etat } from "../core/types.ts";

// Montants en centimes. Dates en texte AAAA-MM-JJ.

export type LienCardmarket = {
  id: number;
  /** État auquel le prix s'applique : « scelle » pour le scellé, « a-la-piece » pour une carte. */
  etat: Etat;
  /** Cardmarket donne deux séries de prix par fiche : la version normale, et la reverse (Pokémon) ou la foil. */
  serie: "normal" | "reverse" | "foil";
};
export type Identifiants = { cardmarket?: LienCardmarket; tcgdex?: string; scryfall?: string; ygoprodeck?: number };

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
    /** Adresse d'origine de l'image. null : pas encore cherchée. Vide : retirée par l'utilisateur. */
    image: text("image"),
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

export const alerte = sqliteTable("alerte", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  produitId: integer("produit_id")
    .notNull()
    .references(() => produit.id, { onDelete: "cascade" }),
  etat: text("etat", { enum: cles(ETATS) }).notNull().default("scelle"),
  condition: text("condition", { enum: cles(CONDITIONS) }).notNull(),
  /** Centimes, ou centièmes de pour cent pour une variation. */
  seuil: integer("seuil").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  /** L'email est parti et le prix n'est pas encore repassé de l'autre côté du seuil. */
  envoyee: integer("envoyee", { mode: "boolean" }).notNull().default(false),
  /** Date et heure ISO. */
  dernierEnvoi: text("dernier_envoi"),
});

/** Journal des emails. */
export const envoi = sqliteTable("envoi", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Date et heure ISO. */
  moment: text("moment").notNull(),
  contenu: text("contenu").notNull(),
  erreur: text("erreur"),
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

/** Catalogue Cardmarket : le scellé, et les cartes des licences qui n'ont pas d'autre source de fiches. */
export const catalogueCardmarket = sqliteTable(
  "catalogue_cardmarket",
  {
    id: integer("id").primaryKey(),
    licence: text("licence", { enum: cles(LICENCES) }).notNull(),
    genre: text("genre", { enum: ["scelle", "carte"] }).notNull().default("scelle"),
    nom: text("nom").notNull(),
    categorie: text("categorie").notNull(),
    /** Numéro d'extension. Cardmarket ne publie pas son nom. */
    extension: integer("extension"),
    /** Dernier prix connu, tenu à jour pour le scellé seulement. */
    tendance: integer("tendance"),
    prixBas: integer("prix_bas"),
  },
  (t) => [index("catalogue_nom").on(t.licence, t.genre, t.nom)],
);

/** Images proposées par TCGCSV : le scellé, et les cartes numérotées. */
export const catalogueImage = sqliteTable(
  "catalogue_image",
  {
    id: integer("id").primaryKey(),
    licence: text("licence", { enum: cles(LICENCES) }).notNull(),
    groupe: integer("groupe").notNull(),
    nomGroupe: text("nom_groupe").notNull(),
    nom: text("nom").notNull(),
    /** Numéro de la carte, null pour le scellé. */
    numero: text("numero"),
    japonais: integer("japonais", { mode: "boolean" }).notNull(),
    url: text("url").notNull(),
  },
  (t) => [index("image_numero").on(t.licence, t.numero), index("image_groupe").on(t.groupe)],
);

/** Version déjà lue de chaque groupe de TCGCSV. */
export const groupeImage = sqliteTable("groupe_image", {
  id: integer("id").primaryKey(),
  version: text("version").notNull(),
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
  /** null pour les relevés d'avant l'étape 3, tous Pokémon. */
  licence: text("licence", { enum: cles(LICENCES) }),
  dateFichier: text("date_fichier"),
  misAJour: integer("mis_a_jour").notNull().default(0),
  sansPrix: integer("sans_prix").notNull().default(0),
  erreur: text("erreur"),
});

export type EntreeCatalogue = typeof catalogueCardmarket.$inferSelect;
export type Produit = typeof produit.$inferSelect;
export type Possession = typeof possession.$inferSelect;
