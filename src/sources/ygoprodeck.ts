import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { sansAccents } from "../core/texte.ts";
import { demander, ErreurSource, lireJson, ranger, reseau, type Requete } from "./telechargement.ts";

/**
 * Noms français et illustrations des cartes Yu-Gi-Oh!. YGOPRODeck demande de garder ses données
 * chez soi : la liste entière est téléchargée une fois par semaine, et la recherche se fait ici.
 */

const API = "https://db.ygoprodeck.com/api/v7/cardinfo.php";
const SEMAINE = 7 * 86_400_000;

const schemaApi = z.object({
  data: z
    .array(
      z.object({
        id: z.number().int(),
        name: z.string(),
        name_en: z.string().optional(),
        card_images: z.array(z.object({ image_url: z.string() })),
      }),
    )
    .min(1),
});

const schemaIndex = z.array(
  z.object({ id: z.number(), en: z.string(), fr: z.string().nullable(), images: z.array(z.string()) }),
);
export type CarteYgo = z.output<typeof schemaIndex>[number];

/** Cardmarket et YGOPRODeck n'écrivent pas la ponctuation de la même façon. */
export const cleYgo = (nom: string) => sansAccents(nom).replace(/[^\p{L}\p{N}]/gu, "");

async function lister(requete: Requete, langue?: "fr") {
  const r = await demander(langue ? `${API}?language=${langue}` : API, requete);
  const lu = schemaApi.safeParse(r.ok ? await lireJson(r, "YGOPRODeck") : null);
  if (!lu.success) throw new ErreurSource("Le format de YGOPRODeck a changé");
  return lu.data.data;
}

async function telecharger(requete: Requete): Promise<CarteYgo[]> {
  const [en, fr] = await Promise.all([lister(requete), lister(requete, "fr")]);
  const traductions = new Map(fr.map((c) => [c.id, c.name]));
  return en.map((c) => ({
    id: c.id,
    en: c.name,
    fr: traductions.get(c.id) ?? null,
    images: c.card_images.map((i) => i.image_url),
  }));
}

export type IndexYgo = { cartes: CarteYgo[]; parNom: Map<string, CarteYgo> };

export function indexYgo(dossier: string, requete: Requete = reseau) {
  const fichier = path.join(dossier, "ygoprodeck.json");
  let memoire: { expire: number; index: Promise<IndexYgo> } | null = null;

  async function charger(): Promise<IndexYgo> {
    const age = existsSync(fichier) ? Date.now() - statSync(fichier).mtimeMs : Infinity;
    const lire = () => schemaIndex.parse(JSON.parse(readFileSync(fichier, "utf8")));
    let cartes;
    if (age < SEMAINE) cartes = lire();
    else
      try {
        cartes = await telecharger(requete);
        ranger(fichier, JSON.stringify(cartes));
      } catch (e) {
        // Une liste ancienne vaut mieux que rien.
        if (!(e instanceof ErreurSource) || age === Infinity) throw e;
        cartes = lire();
      }
    return { cartes, parNom: new Map(cartes.map((c) => [cleYgo(c.en), c])) };
  }

  return () => {
    if (memoire && memoire.expire > Date.now()) return memoire.index;
    const index = charger();
    memoire = { expire: Date.now() + SEMAINE / 7, index };
    index.catch(() => (memoire = null));
    return index;
  };
}
