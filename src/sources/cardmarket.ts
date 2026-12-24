import { z } from "zod";
import { dateValide } from "../core/dates.ts";
import type { Licence, TypeProduit } from "../core/types.ts";
import type { LienCardmarket } from "../db/schema.ts";
import { ErreurSource } from "./telechargement.ts";

/**
 * Fichiers publics de Cardmarket : prix du jour et catalogue du scellé.
 * Ils n'indiquent ni la langue, ni le nom de l'extension.
 */

/** Numéro du jeu chez Cardmarket. Les autres licences arrivent à l'étape 3. */
const JEUX: Partial<Record<Licence, number>> = { pokemon: 6 };

export const LICENCES_CARDMARKET = Object.keys(JEUX) as Licence[];

const RACINE = "https://downloads.s3.cardmarket.com/productCatalog";

export const urls = (licence: Licence) => ({
  prix: `${RACINE}/priceGuide/price_guide_${JEUX[licence]}.json`,
  catalogue: `${RACINE}/productList/products_nonsingles_${JEUX[licence]}.json`,
});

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
      }),
    )
    .min(1),
});

const schemaCatalogue = z.object({
  version: z.literal(1),
  createdAt: date,
  products: z
    .array(z.object({ idProduct: z.number().int(), name: z.string().min(1), categoryName: z.string() }))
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

export function lireGuide(texte: string) {
  const { createdAt, priceGuides } = lire(schemaPrix, texte, "des prix");
  const index = new Map(priceGuides.map((p) => [p.idProduct, p]));
  return {
    date: createdAt,
    prix(id: number, serie: LienCardmarket["serie"]) {
      const p = index.get(id);
      const s = serie === "reverse" ? "-holo" : "";
      return {
        prixBas: centimes(p?.[`low${s}`]),
        tendance: centimes(p?.[`trend${s}`]),
        moyenne30: centimes(p?.[`avg30${s}`]),
      };
    },
  };
}

export type Guide = ReturnType<typeof lireGuide>;

export function lireCatalogue(texte: string) {
  const { createdAt, products } = lire(schemaCatalogue, texte, "du catalogue");
  return {
    date: createdAt,
    produits: products
      .filter((p) => !p.categoryName.endsWith("Coins"))
      .map((p) => ({ id: p.idProduct, nom: p.name, categorie: p.categoryName.replace(/^Pokémon /, "") })),
  };
}

const TYPES_PAR_CATEGORIE: Record<string, TypeProduit> = {
  Display: "display",
  "Elite Trainer Boxes": "etb",
  Booster: "booster",
  "Box Set": "coffret",
  Tins: "coffret",
  Blisters: "coffret",
};

export const typeDeCategorie = (categorie: string): TypeProduit => TYPES_PAR_CATEGORIE[categorie] ?? "autre";
