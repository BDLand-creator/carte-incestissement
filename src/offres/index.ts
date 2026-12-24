import { prixActuel, relevesRetenus } from "../core/calculs.ts";
import { aujourdhui } from "../core/dates.ts";
import type { Etat } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import type { Produit } from "../db/schema.ts";
import { indexerReleves } from "../prix/releves.ts";
import { lireLivraison } from "../reglages/reglages.ts";
import { chercherWeb } from "../sources/brave.ts";
import { chercherCardtrader } from "../sources/cardtrader.ts";
import { chercherEbay } from "../sources/ebay.ts";
import { enEuros } from "../sources/taux.ts";
import { ErreurSource, reseau } from "../sources/telechargement.ts";
import { recherchesDe } from "./mots.ts";
import { risques, trier } from "./regles.ts";
import type { Contexte, Demande, Offre, PageWeb } from "./types.ts";

export const CLES = {
  cardtrader: ["CARDTRADER_JETON"],
  ebay: ["EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET"],
  web: ["BRAVE_CLE"],
} as const;
export type Source = keyof typeof CLES;

export const clesManquantes = (source: Source, env: Contexte["env"] = process.env) => CLES[source].filter((c) => !env[c]?.trim());

export const contexteParDefaut = (): Contexte => ({ env: process.env, requete: reseau, enEuros });

export type OffreSignalee = Offre & { risques: string[] };

export type Resultat<T> =
  | { etat: "ok"; trouves: T[] }
  | { etat: "sans-cle"; manque: string[] }
  | { etat: "erreur"; message: string };

/** Une source absente ou en panne n'empêche pas les autres de répondre. */
async function interroger<T>(source: Source, c: Contexte, chercher: () => Promise<T[]>): Promise<Resultat<T>> {
  const manque = clesManquantes(source, c.env);
  if (manque.length) return { etat: "sans-cle", manque };
  try {
    return { etat: "ok", trouves: await chercher() };
  } catch (e) {
    if (!(e instanceof ErreurSource)) console.error(e);
    return { etat: "erreur", message: e instanceof ErreurSource ? e.message : "Erreur interne, voir le terminal" };
  }
}

export const etatRecherche = (p: Produit): Etat => p.identifiantsExternes.cardmarket?.etat ?? (p.type === "carte" ? "a-la-piece" : "scelle");

/** Prix de repère pour juger une annonce : celui qui valorise le produit. */
export const prixDeRepere = (db: Db, p: Produit, etat = etatRecherche(p), jour = aujourdhui()) =>
  prixActuel(relevesRetenus(indexerReleves(db)(p.id, etat), p.sourceValeur), jour);

export async function preparer(db: Db, p: Produit, repere = prixDeRepere(db, p)?.montant ?? null): Promise<Demande> {
  return { produit: p, recherches: await recherchesDe(p), livraison: lireLivraison(db), repere };
}

const signaler = (d: Demande, offres: Offre[]): OffreSignalee[] =>
  trier(offres).map((o) => ({ ...o, risques: risques(o, d.produit, d.repere) }));

export const interrogerCardtrader = (db: Db, d: Demande, c: Contexte) =>
  interroger("cardtrader", c, async () => signaler(d, await chercherCardtrader(db, d, c)));

export const interrogerEbay = (d: Demande, c: Contexte) => interroger("ebay", c, async () => signaler(d, await chercherEbay(d, c)));

export type ResultatRecherche = {
  moment: string;
  repere: number | null;
  cardtrader: Resultat<OffreSignalee>;
  ebay: Resultat<OffreSignalee>;
  web: Resultat<PageWeb>;
};

/** Interroge toutes les sources. Rien n'est enregistré : les conditions d'eBay et de Brave limitent la conservation. */
export async function chercherOffres(db: Db, p: Produit, c: Contexte = contexteParDefaut()): Promise<ResultatRecherche> {
  const d = await preparer(db, p);
  const [cardtrader, ebay, web] = await Promise.all([
    interrogerCardtrader(db, d, c),
    interrogerEbay(d, c),
    interroger("web", c, () => chercherWeb(d, c)),
  ]);
  return { moment: new Date().toISOString(), repere: d.repere, cardtrader, ebay, web };
}
