import { afficherEuros, afficherVariation } from "../core/argent.ts";
import { BASES, prixActuel, prixAnterieur, relevesRetenus, type PrixRetenu, type Releve } from "../core/calculs.ts";
import { afficherDate } from "../core/dates.ts";
import { CONDITIONS, type Condition, type SourceValeur } from "../core/types.ts";

export type Regle = { condition: Condition; /** Centimes, ou centièmes de pour cent. */ seuil: number };

const JOURS: Partial<Record<Condition, number>> = { "variation-7": 7, "variation-30": 30 };
export const estVariation = (c: Condition) => c in JOURS;

export type Situation = {
  prix: PrixRetenu | null;
  /** Prix de comparaison d'une variation. */
  ancien: { montant: number; date: string } | null;
  /** Variation du prix : 0.12 pour +12 %. */
  ratio: number | null;
  /** null : on ne peut pas savoir, faute de prix. */
  atteinte: boolean | null;
};

/** Compare le prix retenu, celui qui valorise la collection, à la condition. */
export function evaluer({ condition, seuil }: Regle, releves: Releve[], choix: SourceValeur, date: string): Situation {
  const historique = relevesRetenus(releves, choix);
  const prix = prixActuel(historique, date);
  const rien = { prix, ancien: null, ratio: null };
  if (!prix) return { ...rien, atteinte: null };
  const jours = JOURS[condition];
  if (jours === undefined)
    return { ...rien, atteinte: condition === "seuil-haut" ? prix.montant >= seuil : prix.montant <= seuil };
  const ancien = prixAnterieur(historique, prix, jours, date);
  if (!ancien || ancien.montant === 0) return { ...rien, atteinte: null };
  const ecart = prix.montant - ancien.montant;
  return {
    prix,
    ancien,
    ratio: ecart / ancien.montant,
    // En entiers : une variation d'exactement 10 % doit atteindre un seuil de 10 %.
    atteinte: Math.abs(ecart) * 10_000 >= seuil * ancien.montant,
  };
}

const pourcent = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 2 });

/** « Seuil haut : 230,00 € », « Variation sur 7 jours : 10 % ou plus » */
export const decrireRegle = ({ condition, seuil }: Regle) =>
  `${CONDITIONS[condition]} : ${estVariation(condition) ? `${pourcent.format(seuil / 10_000)} ou plus` : afficherEuros(seuil)}`;

export type AEnvoyer = {
  regle: Regle;
  situation: Situation;
  nom: string;
  /** Licence, extension, langue et état. */
  detail: string;
  lien: string | null;
};

function resultat({ situation: { prix, ancien, ratio } }: AEnvoyer) {
  const montant = afficherEuros(prix!.montant);
  return ancien
    ? `${montant}, soit ${afficherVariation(ratio)} depuis le ${afficherDate(ancien.date)} (${afficherEuros(ancien.montant)})`
    : montant;
}

/** Un seul email pour toutes les alertes d'une vérification. */
export function composer(alertes: AEnvoyer[]) {
  const [seule] = alertes;
  return {
    sujet: alertes.length === 1 ? `${seule!.nom} : ${afficherEuros(seule!.situation.prix!.montant)}` : `${alertes.length} alertes de prix`,
    texte: `${alertes
      .map((a) => {
        const { source, base, date } = a.situation.prix!;
        return [
          a.nom,
          a.detail,
          `Prix : ${resultat(a)}`,
          decrireRegle(a.regle),
          `Source : ${source}, ${BASES[base]}, ${afficherDate(date)}`,
          ...(a.lien ? [a.lien] : []),
        ].join("\n");
      })
      .join("\n\n")}\n\n--\nPrix de repère, pas une annonce. Chaque alerte se réarme quand le prix repasse de l'autre côté du seuil.\n`,
  };
}
