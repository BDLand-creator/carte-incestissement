import { sansAccents } from "../core/texte.ts";
import type { Produit } from "../db/schema.ts";
import { nomsFrancais } from "../sources/tcgdex.ts";
import { siRapide } from "../sources/telechargement.ts";

const MAX = 4;

const JEUX = {
  pokemon: "Pokémon",
  "one-piece": "One Piece",
  yugioh: "Yu-Gi-Oh",
  magic: "Magic",
  "dragon-ball": "Dragon Ball Fusion World",
  lego: "Lego",
} as const;

/** Façons d'écrire le type d'un produit scellé, d'après les annonces françaises et anglaises. */
const TYPES: Partial<Record<Produit["type"], { fr: string[]; en: string[] }>> = {
  display: { fr: ["display"], en: ["booster box", "display"] },
  etb: { fr: ["coffret dresseur élite", "ETB"], en: ["elite trainer box", "ETB"] },
  booster: { fr: ["booster"], en: ["booster"] },
};

const SUFFIXES = /\s+(?:sleeved booster|booster box|elite trainer box|booster)$/i;

/** Sans précision entre parenthèses ou crochets : les vendeurs ne les écrivent pas. */
const nettoyer = (nom: string) => nom.replace(/\s*[([][^)\]]*[)\]]/g, "").trim();

function recherchesCarte(p: Produit): string[] {
  const code = /\(([A-Z]{1,4}\d*-[A-Z]?\d+)\)/.exec(p.nom)?.[1];
  const nom = nettoyer(p.nom);
  if (code) return [`${nom} ${code}`, code];
  // « Bulbizarre 001/78 » se cherche tel quel, un numéro seul n'aide pas.
  if (/\d+\/\d+$/.test(nom)) return [nom];
  const foil = /\(.*foil.*\)/i.test(p.nom) ? " foil" : "";
  return [`${nom.replace(/\s+\d+[a-z]?$/, "")} ${JEUX[p.licence]}${foil}`];
}

/** Recherches proposées pour un produit. L'utilisateur peut les remplacer sur la page des offres. */
export async function recherchesParDefaut(p: Produit, francais = nomsFrancais): Promise<string[]> {
  if (p.type === "carte") return recherchesCarte(p);
  const nom = nettoyer(p.nom);
  const type = TYPES[p.type];
  const extension = nom.replace(SUFFIXES, "");
  if (!type || extension === nom) return [nom];
  const avec = (e: string, types: string[]) => types.map((t) => `${e} ${t}`);
  const liste = avec(extension, type.en);
  if (p.licence === "pokemon" && p.langue === "fr") {
    // Sans réponse de TCGdex, les noms anglais suffisent : la recherche ne doit pas échouer pour ça.
    const traduit = (await siRapide(francais()))?.get(sansAccents(extension));
    if (traduit) liste.unshift(...avec(traduit, type.fr));
  }
  return [...new Set(liste)].slice(0, MAX);
}

/** Recherches saisies, une par ligne. */
export const lireRecherches = (texte: string) =>
  [...new Set(texte.split("\n").map((l) => l.trim()).filter(Boolean))].slice(0, MAX);

export const recherchesDe = async (p: Produit) => (p.recherche ? lireRecherches(p.recherche) : recherchesParDefaut(p));
