import { sansAccents } from "../core/texte.ts";
import type { Produit } from "../db/schema.ts";
import type { LangueOffre, Offre } from "./types.ts";

/** Somme de ce qui est connu. `complet` : ni port ni frais inconnus. */
export const coutTotal = (o: Offre) => ({
  montant: o.prix + (o.port ?? 0) + (o.frais ?? 0),
  complet: o.port !== null && o.frais !== null,
});

export const trier = (offres: Offre[]) =>
  offres.toSorted((a, b) => coutTotal(a).montant - coutTotal(b).montant || a.titre.localeCompare(b.titre));

const LANGUES: [LangueOffre, RegExp][] = [
  ["fr", /\b(fr|vf|francais|francaise|french|frances)\b/],
  ["ja", /\b(jp|jap|jpn|japonais|japonaise|japanese|japones|japonesa|japan)\b/],
  ["en", /\b(en|eng|anglais|anglaise|english|ingles|inglesa)\b/],
  ["autre", /\b(es|esp|espagnol|espanol|espanola|spanish|castellano|de|deutsch|allemand|german|aleman|it|ita|italien|italiano|italian|coreen|koreen|korean|coreano|chinois|chinese|chino|portugais|portuguese|portugues)\b/],
];
/** Mots courants en français ou en espagnol, qui ne désignent une langue qu'en majuscules. */
const COURTS = /(?<![\p{L}\p{N}])(EN|ES|DE|IT)(?![\p{L}\p{N}])/gu;

/** Langue annoncée par un titre. null si rien ne l'indique, ou si plusieurs langues y figurent. */
export function langueDuTitre(titre: string): LangueOffre | null {
  // « Display EN stock » : un titre tout en majuscules ne permet pas de trancher.
  const majuscules = titre === titre.toUpperCase();
  const courts = new Set(majuscules ? [] : [...titre.matchAll(COURTS)].map((m) => m[1]!.toLowerCase()));
  const t = sansAccents(titre).replace(/\b(en|es|de|it)\b/g, (m) => (courts.has(m) ? m : " "));
  const trouvees = LANGUES.filter(([, r]) => r.test(t)).map(([l]) => l);
  return trouvees.length === 1 ? trouvees[0]! : null;
}

export const bonneLangue = (o: Offre, p: Produit) => o.langue === null || p.langue === "aucune" || o.langue === p.langue;

const UE = new Set("AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split(" "));
export const dansUE = (pays: string) => UE.has(pays);

const VIDE = /\b(vide|vides|empty|vacia|vacio|ouvert|ouverte|opened|abierta|sans booster|boite seule|box only|no packs)\b/;
const COPIE = /\b(proxy|proxies|fake|custom|orica|replica|replique|fan ?made|reseal|resealed|rescelle)\b/;

/** En dessous de cette part du prix de repère, une annonce est anormalement basse. */
const TROP_BAS = 0.6;
const RISQUE_RESCELLE = 0.8;

/** Raisons de se méfier d'une offre. Vide : rien d'anormal dans ce que le site indique. */
export function risques(o: Offre, p: Produit, repere: number | null): string[] {
  const { vendeur: v } = o;
  const t = sansAccents(o.titre);
  const part = repere ? o.prix / o.lot / repere : null;
  const scelle = p.type !== "carte" && p.licence !== "lego";
  const r: string[] = [];
  if (part !== null && part < TROP_BAS) r.push(`Prix anormalement bas : ${Math.round((1 - part) * 100)} % sous le repère`);
  if (scelle && VIDE.test(t)) r.push("Le titre parle d'une boîte vide ou ouverte");
  if (COPIE.test(t)) r.push("Le titre parle d'une copie ou d'un produit rescellé");
  if (v.evaluations !== null && v.evaluations < 10) r.push(v.evaluations === 0 ? "Vendeur sans historique" : "Vendeur avec peu d'historique");
  if (v.positives !== null && v.evaluations !== 0 && v.positives < 95) r.push(`Seulement ${v.positives.toLocaleString("fr-FR")} % d'évaluations positives`);
  if (scelle && v.professionnel === false && part !== null && part >= TROP_BAS && part < RISQUE_RESCELLE)
    r.push("Particulier et prix bas : demande des photos du film plastique");
  if (v.pays && !dansUE(v.pays)) r.push("Hors Union européenne : TVA et douane en plus");
  if (o.lot > 1) r.push(`Vendu par lot de ${o.lot}`);
  return r;
}

/** Premier prix en euros d'un texte : « 129,90 € », « 1 299 € », « €45.00 ». */
export function prixDuTexte(texte: string): number | null {
  const nombre = String.raw`(\d{1,3}(?:[ .\u00a0\u202f]\d{3})+|\d{1,6})(?:[.,](\d{2}))?(?!\d)`;
  const m = new RegExp(String.raw`(?<![\d.,])${nombre}\s?(?:€|EUR\b)|€\s?${nombre}`).exec(texte);
  if (!m) return null;
  const centimes = Number((m[1] ?? m[3])!.replace(/\D/g, "")) * 100 + Number(m[2] ?? m[4] ?? 0);
  return centimes || null;
}

export type FiltresOffres = { langue: "mienne" | "toutes"; pays: "tous" | "FR" | "ES" | "UE"; neuf: boolean };

export function filtrer(offres: Offre[], p: Produit, f: FiltresOffres) {
  return offres.filter((o) => {
    if (f.langue === "mienne" && !bonneLangue(o, p)) return false;
    if (f.neuf && o.neuf === false) return false;
    const { pays } = o.vendeur;
    // Un pays inconnu reste affiché : le cacher ferait rater une offre.
    if (f.pays === "tous" || pays === null) return true;
    return f.pays === "UE" ? dansUE(pays) : pays === f.pays;
  });
}
