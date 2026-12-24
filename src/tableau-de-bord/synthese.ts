import { listerPossessions } from "../collection/possessions.ts";
import { bilanLigne, prixActuel, prixAnterieur, relevesRetenus, sommeConnue } from "../core/calculs.ts";
import type { Db } from "../db/client.ts";
import { indexerReleves } from "../prix/releves.ts";
import { lireReglages } from "../reglages/reglages.ts";

export const PERIODES = [
  { jours: 7, libelle: "7 jours" },
  { jours: 30, libelle: "30 jours" },
  { jours: 365, libelle: "1 an" },
] as const;

/** Chaque ligne de la collection avec son prix et son bilan à une date. */
export function lignesValorisees(db: Db, date: string) {
  const releves = indexerReleves(db);
  const frais = lireReglages(db);
  return listerPossessions(db).map((l) => {
    const historique = relevesRetenus(releves(l.produit.id, l.possession.etat), l.produit.sourceValeur);
    return { ...l, historique, bilan: bilanLigne(l.possession, prixActuel(historique, date), frais) };
  });
}

export type LigneValorisee = ReturnType<typeof lignesValorisees>[number];

/**
 * Évolution à périmètre constant : seules comptent les lignes dont le prix est connu
 * aux deux dates, avec la quantité d'aujourd'hui. Un achat récent ne passe donc pas pour une hausse.
 */
export function evolution(lignes: LigneValorisee[], jours: number, date: string) {
  let avant = 0;
  let maintenant = 0;
  let comparees = 0;
  for (const { possession: o, historique, bilan } of lignes) {
    const ancien = bilan.prix && prixAnterieur(historique, bilan.prix, jours, date);
    if (ancien === null) continue;
    avant += ancien.montant * o.quantite;
    maintenant += bilan.valeur!;
    comparees++;
  }
  return {
    comparees,
    ecart: comparees ? maintenant - avant : null,
    ratio: avant > 0 ? (maintenant - avant) / avant : null,
  };
}

export function repartition<K extends string>(lignes: LigneValorisee[], cle: (l: LigneValorisee) => K) {
  const groupes = new Map<K, LigneValorisee[]>();
  for (const l of lignes) groupes.set(cle(l), [...(groupes.get(cle(l)) ?? []), l]);
  const total = sommeConnue(lignes.map((l) => l.bilan.valeur));
  return [...groupes]
    .map(([k, ls]) => {
      const valeur = sommeConnue(ls.map((l) => l.bilan.valeur));
      return {
        cle: k,
        lignes: ls.length,
        sansPrix: ls.filter((l) => l.bilan.valeur === null).length,
        investi: sommeConnue(ls.map((l) => l.bilan.investi)),
        valeur,
        part: valeur !== null && total ? valeur / total : null,
      };
    })
    .sort((a, b) => (b.valeur ?? -1) - (a.valeur ?? -1));
}

export function synthese(db: Db, date: string) {
  const lignes = lignesValorisees(db, date);
  const compter = (test: (l: LigneValorisee) => boolean) => lignes.filter(test).length;
  return {
    lignes: lignes.length,
    unites: lignes.reduce((n, l) => n + l.possession.quantite, 0),
    sansPrix: compter((l) => l.bilan.valeur === null),
    sansPrixAchat: compter((l) => l.bilan.investi === null),
    /** Lignes dont le prix d'achat et la valeur sont connus : base de la plus-value. */
    avecPlusValue: compter((l) => l.bilan.brute !== null),
    investi: sommeConnue(lignes.map((l) => l.bilan.investi)),
    investiCompare: sommeConnue(lignes.map((l) => (l.bilan.brute === null ? null : l.bilan.investi))),
    valeur: sommeConnue(lignes.map((l) => l.bilan.valeur)),
    brute: sommeConnue(lignes.map((l) => l.bilan.brute)),
    nette: sommeConnue(lignes.map((l) => l.bilan.nette)),
    fraisSaisis: Object.values(lireReglages(db)).every((v) => v !== null),
    evolutions: PERIODES.map((p) => ({ ...p, ...evolution(lignes, p.jours, date) })),
    parLicence: repartition(lignes, (l) => l.produit.licence),
    parLangue: repartition(lignes, (l) => l.produit.langue),
  };
}
