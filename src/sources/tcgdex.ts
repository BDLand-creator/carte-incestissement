import { z } from "zod";
import { decouperRecherche, mots, sansAccents } from "../core/texte.ts";
import type { LangueCarte } from "../core/types.ts";
import type { LienCardmarket } from "../db/schema.ts";
import { demander, ErreurSource, lireJson, reseau, type Requete } from "./telechargement.ts";

/** Fiches des cartes Pokémon, avec leur numéro de produit Cardmarket. Sans compte. */

const API = "https://api.tcgdex.net/v2";
const LIMITE = 60;

async function obtenir<S extends z.ZodType>(chemin: string, schema: S, requete: Requete): Promise<z.output<S> | null> {
  const r = await demander(`${API}/${chemin}`, requete);
  if (r.status === 404) return null;
  const lu = schema.safeParse(await lireJson(r, "TCGdex"));
  if (!lu.success) throw new ErreurSource("Le format de TCGdex a changé");
  return lu.data;
}

const resume = z.object({
  id: z.string(),
  localId: z.coerce.string(),
  name: z.string(),
  image: z.string().optional(),
});

const nomExtension = z.object({ id: z.string(), name: z.string() });

const sansZeros = (n: string) => n.toLowerCase().replace(/^([a-z]*)0+(?=\d)/, "$1");

type Resume = { id: string; nom: string; numero: string; extension: string; image: string | null };

async function telechargerIndex(langue: LangueCarte, requete: Requete): Promise<Resume[]> {
  const [cartes, extensions, pocket] = await Promise.all([
    obtenir(`${langue}/cards`, z.array(resume).min(1), requete),
    obtenir(`${langue}/sets`, z.array(nomExtension), requete),
    obtenir(`${langue}/series/tcgp`, z.object({ sets: z.array(z.object({ id: z.string() })) }), requete),
  ]);
  if (!cartes) throw new ErreurSource("La liste des cartes de TCGdex est introuvable");
  const noms = new Map(extensions?.map((e) => [e.id, e.name]));
  const numeriques = new Set(pocket?.sets.map((s) => s.id));
  return cartes.flatMap((c) => {
    const extension = c.id.slice(0, -(c.localId.length + 1));
    // Les cartes du jeu mobile TCG Pocket n'existent pas en vrai.
    if (numeriques.has(extension)) return [];
    return [
      {
        id: c.id,
        nom: c.name,
        numero: c.localId,
        extension: noms.get(extension) ?? "",
        image: c.image ? `${c.image}/low.webp` : null,
      },
    ];
  });
}

const JOUR = 86_400_000;

/**
 * La recherche se fait ici et non chez TCGdex, qui distingue « evoli » d'« Évoli » et
 * demande de garder les réponses en mémoire. La liste est rechargée une fois par jour.
 */
export function rechercheCartes(requete: Requete = reseau) {
  const index = new Map<LangueCarte, { expire: number; cartes: Promise<Resume[]> }>();

  function charger(langue: LangueCarte) {
    const connu = index.get(langue);
    if (connu && connu.expire > Date.now()) return connu.cartes;
    const cartes = telechargerIndex(langue, requete);
    index.set(langue, { expire: Date.now() + JOUR, cartes });
    cartes.catch(() => index.delete(langue));
    return cartes;
  }

  return async (q: string, langue: LangueCarte) => {
    const { nom, numero } = decouperRecherche(q);
    const cherches = mots(nom);
    const trouvees = (await charger(langue)).filter((c) => {
      if (numero && sansZeros(c.numero) !== sansZeros(numero)) return false;
      const carte = sansAccents(c.nom);
      return cherches.every((m) => carte.includes(m));
    });
    return { complet: trouvees.length <= LIMITE, cartes: trouvees.slice(0, LIMITE) };
  };
}

export const chercherCartes = rechercheCartes();

const schemaCarte = resume.extend({
  rarity: z.string().nullish(),
  set: z.object({ id: z.string(), name: z.string(), cardCount: z.object({ official: z.number() }).optional() }),
  pricing: z.object({ cardmarket: z.object({ idProduct: z.number().optional() }).nullish() }).nullish(),
  variants_detailed: z
    .array(
      z.object({
        type: z.string(),
        subtype: z.string().nullish(),
        foil: z.string().nullish(),
        stamp: z.array(z.string()).nullish(),
        size: z.string().nullish(),
        thirdParty: z.object({ cardmarket: z.number().optional() }).nullish(),
      }),
    )
    .nullish(),
});

export type Version = { libelle: string; courante: boolean; lien: LienCardmarket | null };

function versions(c: z.output<typeof schemaCarte>): Version[] {
  const general = c.pricing?.cardmarket?.idProduct;
  const liste = (c.variants_detailed ?? []).map((v): Version => {
    const type = v.type.charAt(0).toUpperCase() + v.type.slice(1);
    const taille = v.size && v.size.toLowerCase() !== "standard" ? v.size : null;
    const details = [v.subtype, v.foil, ...(v.stamp ?? []), taille].filter(Boolean);
    // Le numéro général de la carte ne vaut que pour ses versions ordinaires.
    const id = v.thirdParty?.cardmarket ?? (details.length ? undefined : general);
    return {
      libelle: [type, ...details].join(", "),
      courante: details.length === 0 && type !== "Reverse",
      lien: id ? { id, etat: "a-la-piece", serie: type === "Reverse" ? "reverse" : "normal" } : null,
    };
  });
  if (liste.length === 0)
    return [
      { libelle: "Normal", courante: true, lien: general ? { id: general, etat: "a-la-piece", serie: "normal" } : null },
    ];
  return liste;
}

export async function lireCarte(id: string, langue: LangueCarte, requete: Requete = reseau) {
  const c = await obtenir(`${langue}/cards/${encodeURIComponent(id)}`, schemaCarte, requete);
  if (!c) return null;
  const extension = await obtenir(
    `${langue}/sets/${encodeURIComponent(c.set.id)}`,
    z.object({ releaseDate: z.string().nullish() }),
    requete,
  );
  const total = c.set.cardCount?.official;
  return {
    id: c.id,
    // Le numéro distingue les cartes du même nom dans une extension.
    nom: `${c.name} ${c.localId}${total ? `/${total}` : ""}`,
    extension: c.set.name,
    rarete: c.rarity ?? null,
    dateSortie: extension?.releaseDate ?? null,
    image: c.image ? `${c.image}/low.webp` : null,
    versions: versions(c),
  };
}

export type Carte = NonNullable<Awaited<ReturnType<typeof lireCarte>>>;

let traductions: { expire: number; noms: Promise<Map<string, string>> } | null = null;

/** Nom français des extensions, retrouvé par leur nom anglais sans accents ni majuscules. */
export function nomsFrancais(requete: Requete = reseau): Promise<Map<string, string>> {
  if (traductions && traductions.expire > Date.now()) return traductions.noms;
  const noms = Promise.all(["en", "fr"].map((l) => obtenir(`${l}/sets`, z.array(nomExtension), requete))).then(([en, fr]) => {
    const traduits = new Map(fr?.map((e) => [e.id, e.name]));
    return new Map(en?.flatMap((e) => (traduits.has(e.id) ? [[sansAccents(e.name), traduits.get(e.id)!] as const] : [])));
  });
  noms.catch(() => (traductions = null));
  traductions = { expire: Date.now() + JOUR, noms };
  return noms;
}
