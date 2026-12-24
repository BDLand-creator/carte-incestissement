import { z } from "zod";
import type { Licence } from "../core/types.ts";
import { demander, ErreurSource, lireJson, reseau, type Requete } from "./telechargement.ts";

/**
 * TCGCSV recopie chaque jour le catalogue de TCGplayer. On n'y prend que les images :
 * ses prix sont ceux du marché américain.
 */

const API = "https://tcgcsv.com/tcgplayer";

export type Categorie = { numero: number; japonais: boolean };

export const CATEGORIES: Partial<Record<Licence, Categorie[]>> = {
  pokemon: [
    { numero: 3, japonais: false },
    { numero: 85, japonais: true },
  ],
  "one-piece": [{ numero: 68, japonais: false }],
  yugioh: [{ numero: 2, japonais: false }],
  magic: [{ numero: 1, japonais: false }],
  "dragon-ball": [{ numero: 80, japonais: false }],
};

async function obtenir<S extends z.ZodType>(chemin: string, schema: S, requete: Requete): Promise<z.output<S>[]> {
  const r = await demander(`${API}/${chemin}`, requete);
  const lu = z.object({ results: z.array(schema) }).safeParse(r.ok ? await lireJson(r, "TCGCSV") : null);
  if (!lu.success) throw new ErreurSource("Le format de TCGCSV a changé");
  return lu.data.results;
}

const groupe = z.object({ groupId: z.number().int(), name: z.string(), publishedOn: z.string(), modifiedOn: z.string() });

export const listerGroupes = (c: Categorie, requete: Requete = reseau) => obtenir(`${c.numero}/groups`, groupe, requete);

const produit = z.object({
  productId: z.number().int(),
  name: z.string(),
  imageUrl: z.string().nullish(),
  imageCount: z.number().nullish(),
  extendedData: z.array(z.object({ name: z.string(), value: z.string() })),
});

/** Produits illustrés d'un groupe. Une carte sans numéro est laissée de côté, pour ne pas passer pour du scellé. */
export async function listerImages(c: Categorie, idGroupe: number, requete: Requete = reseau) {
  const produits = await obtenir(`${c.numero}/${idGroupe}/products`, produit, requete);
  return produits.flatMap((p) => {
    const numero = p.extendedData.find((d) => d.name === "Number")?.value.trim().toUpperCase() ?? null;
    if (!p.imageUrl || !p.imageCount || (!numero && p.extendedData.some((d) => d.name === "Rarity"))) return [];
    return [{ id: p.productId, nom: p.name, numero, url: p.imageUrl }];
  });
}
