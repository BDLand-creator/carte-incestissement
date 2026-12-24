import { z } from "zod";
import { decouperRecherche } from "../core/texte.ts";
import type { LangueCarte } from "../core/types.ts";
import type { LienCardmarket } from "../db/schema.ts";
import { demander, ErreurSource, lireJson, reseau, type Requete } from "./telechargement.ts";

/** Fiches des cartes Magic, imprimées, dans chaque langue. Sans compte. */

const API = "https://api.scryfall.com";
const LIMITE = 60;

const images = z.object({ normal: z.string() }).nullish();
const schemaCarte = z.object({
  id: z.string(),
  name: z.string(),
  printed_name: z.string().nullish(),
  lang: z.string(),
  set: z.string(),
  set_name: z.string(),
  collector_number: z.string(),
  rarity: z.string(),
  released_at: z.string(),
  cardmarket_id: z.number().int().nullish(),
  finishes: z.array(z.string()),
  image_status: z.string(),
  image_uris: images,
  card_faces: z.array(z.object({ printed_name: z.string().nullish(), image_uris: images })).nullish(),
});
type CarteScryfall = z.output<typeof schemaCarte>;

async function obtenir<S extends z.ZodType>(chemin: string, schema: S, requete: Requete): Promise<z.output<S> | null> {
  const r = await demander(`${API}/${chemin}`, requete, { Accept: "application/json" });
  if (r.status === 404) return null;
  const lu = schema.safeParse(await lireJson(r, "Scryfall"));
  if (!lu.success) throw new ErreurSource("Le format de Scryfall a changé");
  return lu.data;
}

function nom(c: CarteScryfall) {
  const faces = c.card_faces?.flatMap((f) => f.printed_name ?? []) ?? [];
  return c.printed_name ?? (faces.length ? faces.join(" // ") : c.name);
}

function image(c: CarteScryfall) {
  if (c.image_status === "missing" || c.image_status === "placeholder") return null;
  return c.image_uris?.normal ?? c.card_faces?.[0]?.image_uris?.normal ?? null;
}

export async function chercherCartesMagic(q: string, langue: LangueCarte, requete: Requete = reseau) {
  const { nom: cherche, numero } = decouperRecherche(q);
  // Les guillemets et opérateurs de Scryfall sont retirés de la saisie.
  const mots = cherche.split(/[^\p{L}\p{N}\p{M}',-]+/u).filter((m) => /[\p{L}\p{N}]/u.test(m));
  if (!mots.length) return { complet: true, cartes: [] };
  const criteres = [`lang:${langue}`, "game:paper", ...mots.map((m) => `name:"${m}"`), ...(numero ? [`cn:"${numero}"`] : [])];
  const suite = new URLSearchParams({ q: criteres.join(" "), unique: "prints", order: "released" });
  const r = await obtenir(
    `cards/search?${suite}`,
    z.object({ total_cards: z.number(), data: z.array(schemaCarte) }),
    requete,
  );
  if (!r) return { complet: true, cartes: [] };
  return {
    complet: r.total_cards <= LIMITE,
    cartes: r.data
      .slice(0, LIMITE)
      .map((c) => ({ id: c.id, nom: nom(c), numero: c.collector_number, extension: c.set_name, image: image(c) })),
  };
}

const FINITIONS: Record<string, { libelle: string; serie: LienCardmarket["serie"] | null }> = {
  nonfoil: { libelle: "Normale", serie: "normal" },
  foil: { libelle: "Foil", serie: "foil" },
  // Cardmarket ne dit pas à laquelle de ses deux séries appartient cette finition.
  etched: { libelle: "Foil gravée", serie: null },
};

export async function lireCarteMagic(id: string, requete: Requete = reseau) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const c = await obtenir(`cards/${id}`, schemaCarte, requete);
  if (!c) return null;
  // Seule la version anglaise porte le numéro Cardmarket, commun à toutes les langues.
  const anglaise =
    c.cardmarket_id || c.lang === "en"
      ? c
      : await obtenir(`cards/${encodeURIComponent(c.set)}/${encodeURIComponent(c.collector_number)}/en`, schemaCarte, requete);
  const fiche = anglaise?.cardmarket_id;
  return {
    id: c.id,
    nom: `${nom(c)} ${c.collector_number}`,
    extension: c.set_name,
    rarete: c.rarity,
    dateSortie: c.released_at,
    image: image(c),
    versions: c.finishes.map((f) => {
      const { libelle, serie } = FINITIONS[f] ?? { libelle: f, serie: null };
      return {
        libelle,
        courante: f === "nonfoil" || c.finishes.length === 1,
        lien: fiche && serie ? ({ id: fiche, etat: "a-la-piece", serie } satisfies LienCardmarket) : null,
      };
    }),
  };
}
