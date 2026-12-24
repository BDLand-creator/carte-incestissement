import { z } from "zod";
import { dateValide } from "../core/dates.ts";
import type { Licence, TypeProduit } from "../core/types.ts";
import type { LienCardmarket } from "../db/schema.ts";
import { ErreurSource } from "./telechargement.ts";

/**
 * Fichiers publics de Cardmarket : prix du jour, catalogue du scellé et catalogue des cartes.
 * Ils n'indiquent ni la langue, ni le nom de l'extension.
 */

type Jeu = {
  numero: number;
  /** Nom du jeu dans les adresses du site. */
  site: string;
  /** Les fiches des cartes viennent du fichier Cardmarket, faute de source qui y soit reliée. */
  cartes?: true;
  /** Mention des produits à garder, quand Cardmarket range deux jeux ensemble. */
  mention?: string;
};

const JEUX: Partial<Record<Licence, Jeu>> = {
  pokemon: { numero: 6, site: "Pokemon" },
  "one-piece": { numero: 18, site: "OnePiece", cartes: true },
  yugioh: { numero: 3, site: "YuGiOh", cartes: true },
  magic: { numero: 1, site: "Magic" },
  "dragon-ball": { numero: 13, site: "DragonBallSuper", cartes: true, mention: "[Fusion World]" },
};

export const LICENCES_CARDMARKET = Object.keys(JEUX) as Licence[];

const RACINE = "https://downloads.s3.cardmarket.com/productCatalog";

function jeu(licence: Licence): Jeu {
  const j = JEUX[licence];
  if (!j) throw new Error(`Licence absente de Cardmarket : ${licence}`);
  return j;
}

export function urls(licence: Licence) {
  const { numero, cartes } = jeu(licence);
  return {
    prix: `${RACINE}/priceGuide/price_guide_${numero}.json`,
    scelle: `${RACINE}/productList/products_nonsingles_${numero}.json`,
    cartes: cartes ? `${RACINE}/productList/products_singles_${numero}.json` : null,
  };
}

export const aSesCartes = (licence: Licence) => JEUX[licence]?.cartes === true;

/** Page du produit sur le site. */
export const pageCardmarket = (licence: Licence, id: number) =>
  `https://www.cardmarket.com/fr/${jeu(licence).site}/Products?idProduct=${id}`;

const montant = z.number().nonnegative().nullish();
const date = z
  .string()
  .transform((s) => s.slice(0, 10))
  .refine(dateValide);

const schemaPrix = z.object({
  version: z.literal(1),
  createdAt: date,
  priceGuides: z
    .array(
      z.object({
        idProduct: z.number().int(),
        low: montant,
        trend: montant,
        avg30: montant,
        "low-holo": montant,
        "trend-holo": montant,
        "avg30-holo": montant,
        "low-foil": montant,
        "trend-foil": montant,
        "avg30-foil": montant,
      }),
    )
    .min(1),
});

const schemaCatalogue = z.object({
  version: z.literal(1),
  createdAt: date,
  products: z
    .array(z.object({ idProduct: z.number().int(), name: z.string().min(1), categoryName: z.string(), idExpansion: z.number().int().nullish() }))
    .min(1),
});

function lire<S extends z.ZodType>(schema: S, texte: string, nom: string): z.output<S> {
  let json: unknown;
  try {
    json = JSON.parse(texte);
  } catch {
    throw new ErreurSource(`Le fichier ${nom} de Cardmarket est illisible`);
  }
  const r = schema.safeParse(json);
  if (r.success) return r.data;
  const ou = r.error.issues[0]!.path.join(".");
  throw new ErreurSource(`Le format du fichier ${nom} de Cardmarket a changé (${ou})`);
}

/** Cardmarket écrit 0 ou null quand il n'a pas de prix. */
const centimes = (n: number | null | undefined) => (n ? Math.round(n * 100) : null);

const SUFFIXES = { normal: "", reverse: "-holo", foil: "-foil" } as const;

export function lireGuide(texte: string) {
  const { createdAt, priceGuides } = lire(schemaPrix, texte, "des prix");
  const index = new Map(priceGuides.map((p) => [p.idProduct, p]));
  return {
    date: createdAt,
    prix(id: number, serie: LienCardmarket["serie"]) {
      const p = index.get(id);
      const s = SUFFIXES[serie];
      return {
        prixBas: centimes(p?.[`low${s}`]),
        tendance: centimes(p?.[`trend${s}`]),
        moyenne30: centimes(p?.[`avg30${s}`]),
      };
    },
  };
}

export type Guide = ReturnType<typeof lireGuide>;

const JEU_DANS_CATEGORIE = /^(Pokémon|Magic( the Gathering)?|MtG|Yugioh|One Piece|Dragon Ball Super|DBS) /;

/** Lecteur du catalogue d'une licence, sans les jetons ni les billets de tournoi. */
export const lireCatalogue = (licence: Licence) => (texte: string) => {
  const { createdAt, products } = lire(schemaCatalogue, texte, "du catalogue");
  const { mention } = jeu(licence);
  return {
    date: createdAt,
    produits: products
      .filter((p) => !/(Coins|Event Tickets)$/.test(p.categoryName) && (!mention || p.name.includes(mention)))
      .map((p) => ({
        id: p.idProduct,
        nom: (mention ? p.name.replace(mention, "") : p.name).replaceAll('""', '"').replace(/\s+/g, " ").trim(),
        categorie: p.categoryName.replace(JEU_DANS_CATEGORIE, ""),
        extension: p.idExpansion || null,
      })),
  };
};

const TYPES_PAR_CATEGORIE: Record<string, TypeProduit> = {
  Display: "display",
  "Elite Trainer Boxes": "etb",
  "Booster Boxes": "display",
  Booster: "booster",
  Boosters: "booster",
  "Box Set": "coffret",
  Tins: "coffret",
  Blisters: "coffret",
  "Collector Tins": "coffret",
  "Special Edition": "coffret",
  Fatpack: "coffret",
  Intropack: "deck",
  "Starter Deck": "deck",
  "Starter Decks": "deck",
  "Structure Deck": "deck",
  "Preconstructed Decks": "deck",
};

export const typeDeCategorie = (categorie: string): TypeProduit => TYPES_PAR_CATEGORIE[categorie] ?? "autre";
