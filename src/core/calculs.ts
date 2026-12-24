import { ilYA } from "./dates.ts";
import type { Etat, SourceValeur } from "./types.ts";

export type Base = "tendance" | "moyenne30" | "prixBas";

export const BASES: Record<Base, string> = {
  tendance: "tendance",
  moyenne30: "moyenne 30 j",
  prixBas: "prix bas",
};

export type Releve = {
  id: number;
  produitId: number;
  etat: Etat;
  source: string;
  date: string;
  prixBas: number | null;
  tendance: number | null;
  moyenne30: number | null;
};

/**
 * Source des relevés automatiques. Le nom porte la réserve sur les langues, pour
 * qu'elle s'affiche partout où le prix apparaît.
 */
export const SOURCE_CARDMARKET = "Cardmarket, toutes langues";

/**
 * Relevés à prendre en compte selon le choix fait sur la fiche. Par défaut, Cardmarket
 * l'emporte, et les prix manuels ne servent que s'il n'a rien (« sans boîte » par exemple).
 */
export function relevesRetenus<R extends Releve>(releves: R[], choix: SourceValeur): R[] {
  const manuels = releves.filter((r) => r.source !== SOURCE_CARDMARKET);
  if (choix === "manuel" || manuels.length === releves.length) return manuels;
  return releves.filter((r) => r.source === SOURCE_CARDMARKET);
}

export type PrixRetenu = { montant: number; base: Base; source: string; date: string };

/** Prix qui sert à valoriser : la tendance, sinon la moyenne 30 j, sinon le prix bas. */
export function prixDuReleve(r: Omit<Releve, "id" | "produitId" | "etat">): PrixRetenu | null {
  for (const base of ["tendance", "moyenne30", "prixBas"] as const) {
    const montant = r[base];
    if (montant !== null) return { montant, base, source: r.source, date: r.date };
  }
  return null;
}

const plusRecent = (a: Releve, b: Releve) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1);

/** Dernier prix connu à une date. À date égale, le dernier relevé saisi l'emporte. */
export function prixActuel(releves: Releve[], date: string): PrixRetenu | null {
  const dernier = releves
    .filter((r) => r.date <= date && prixDuReleve(r) !== null)
    .sort(plusRecent)[0];
  return dernier ? prixDuReleve(dernier) : null;
}

/**
 * Prix `jours` plus tôt, comparable au prix actuel : même source et même base,
 * pour ne pas prendre un écart entre deux sites pour une hausse.
 * Renvoie null si le prix actuel date lui-même d'avant la période.
 */
export function prixAnterieur(
  releves: Releve[],
  actuel: PrixRetenu,
  jours: number,
  date: string,
): { montant: number; date: string } | null {
  const limite = ilYA(jours, date);
  if (actuel.date <= limite) return null;
  const ancien = releves
    .filter((r) => r.date <= limite && r.source === actuel.source && r[actuel.base] !== null)
    .sort(plusRecent)[0];
  return ancien ? { montant: ancien[actuel.base]!, date: ancien.date } : null;
}

export type FraisDeVente = {
  /** Centièmes de pour cent : 1250 = 12,5 %. */
  commission: number | null;
  /** Centimes, par unité vendue. */
  port: number | null;
  /** Centimes, par unité vendue. */
  emballage: number | null;
};

/** null tant qu'un des trois réglages manque. */
export function fraisDeVente(prixUnitaire: number, quantite: number, f: FraisDeVente): number | null {
  if (f.commission === null || f.port === null || f.emballage === null) return null;
  const commission = Math.round((prixUnitaire * quantite * f.commission) / 10_000);
  return commission + quantite * (f.port + f.emballage);
}

export type Ligne = {
  quantite: number;
  /** Prix unitaire payé, null s'il n'est pas connu. */
  prixAchat: number | null;
  /** Frais d'achat pour toute la ligne. */
  frais: number;
};

export type Bilan = {
  prix: PrixRetenu | null;
  investi: number | null;
  valeur: number | null;
  brute: number | null;
  nette: number | null;
};

export function bilanLigne(ligne: Ligne, prix: PrixRetenu | null, frais: FraisDeVente): Bilan {
  const investi = ligne.prixAchat === null ? null : ligne.prixAchat * ligne.quantite + ligne.frais;
  const valeur = prix && prix.montant * ligne.quantite;
  const brute = valeur === null || investi === null ? null : valeur - investi;
  const vente = prix && fraisDeVente(prix.montant, ligne.quantite, frais);
  const nette = brute === null || vente === null ? null : brute - vente;
  return { prix, investi, valeur, brute, nette };
}

/** Somme des valeurs connues. null si aucune ne l'est. */
export function sommeConnue(valeurs: (number | null)[]): number | null {
  const connues = valeurs.filter((v) => v !== null);
  return connues.length ? connues.reduce((a, b) => a + b, 0) : null;
}
