import { z } from "zod";
import { sansAccents } from "../core/texte.ts";
import type { Langue } from "../core/types.ts";
import type { LienCardmarket } from "../db/schema.ts";
import { demander, ErreurSource, lireCorps, type Requete } from "./telechargement.ts";

/** Fiches des cartes Pokémon, avec leur numéro de produit Cardmarket. Sans compte. */

const API = "https://api.tcgdex.net/v2";
const LIMITE = 60;

export type LangueCarte = Exclude<Langue, "aucune">;

async function obtenir<S extends z.ZodType>(chemin: string, schema: S, requete: Requete): Promise<z.output<S> | null> {
  const r = await demander(`${API}/${chemin}`, requete);
  if (r.status === 404) return null;
  let json: unknown;
  try {
    json = JSON.parse(await lireCorps(r, "TCGdex"));
  } catch (e) {
    if (e instanceof ErreurSource) throw e;
    throw new ErreurSource("La réponse de TCGdex est illisible");
  }
  const lu = schema.safeParse(json);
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

/** "dracaufeu 199" ou "dracaufeu 199/165" : le dernier mot, s'il contient un chiffre, est le numéro. */
export function decouperRecherche(q: string): { nom: string; numero: string | null } {
  const mots = q.trim().split(/\s+/);
  const dernier = mots.at(-1) ?? "";
  if (mots.length < 2 || !/^[a-z]{0,4}\d+[a-z]?(\/\S*)?$/i.test(dernier)) return { nom: mots.join(" "), numero: null };
  return { nom: mots.slice(0, -1).join(" "), numero: dernier.split("/")[0]! };
}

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
export function rechercheCartes(requete: Requete = fetch) {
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
    const mots = sansAccents(nom).split(/[\s\-·・]+/).filter(Boolean);
    const trouvees = (await charger(langue)).filter((c) => {
      if (numero && sansZeros(c.numero) !== sansZeros(numero)) return false;
      const carte = sansAccents(c.nom);
      return mots.every((m) => carte.includes(m));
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

export async function lireCarte(id: string, langue: LangueCarte, requete: Requete = fetch) {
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
