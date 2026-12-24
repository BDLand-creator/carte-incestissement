import { afficherDate } from "../core/dates.ts";
import type { Edition, Licence } from "../core/types.ts";

/**
 * Classement des displays. Rien n'est prédit : l'appli montre ce qu'ont fait, un an plus tard,
 * les displays de la même licence au même âge.
 */

export type Point = { date: string; montant: number };
export type Suivi = { id: number; licence: Licence; sortie: string | null; /** Du plus ancien au plus récent. */ points: Point[] };

const JOUR = 86_400_000;
const jours = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / JOUR;
export const annees = (a: string, b: string) => jours(a, b) / 365.25;

export function quantile(valeurs: number[], q: number): number {
  const v = valeurs.toSorted((a, b) => a - b);
  const i = (v.length - 1) * q;
  const bas = Math.floor(i);
  return v[bas]! + (v[Math.ceil(i)]! - v[bas]!) * (i - bas);
}
const mediane = (v: number[]) => quantile(v, 0.5);

/** Évolution ramenée à un an exactement : 1.2 pour +20 %. null si les points ne sont pas espacés d'environ un an. */
function surUnAn(points: Point[], i: number, sens: 1 | -1): number | null {
  const p = points[i]!;
  let mieux: { ecart: number; autre: Point } | null = null;
  for (const autre of points) {
    const ecart = Math.abs(sens * jours(p.date, autre.date) - 365);
    if (ecart <= 55 && (!mieux || ecart < mieux.ecart)) mieux = { ecart, autre };
  }
  if (!mieux) return null;
  const { autre } = mieux;
  const rapport = sens === 1 ? autre.montant / p.montant : p.montant / autre.montant;
  return rapport ** (365 / Math.abs(jours(p.date, autre.date)));
}

type Observation = { id: number; age: number | null; /** Année d'avant. */ avant: number | null; /** Année d'après. */ apres: number };

const observer = (s: Suivi): Observation[] =>
  s.points.flatMap((p, i) => {
    const apres = surUnAn(s.points, i, 1);
    if (apres === null) return [];
    const age = s.sortie && s.sortie <= p.date ? annees(s.sortie, p.date) : null;
    return [{ id: s.id, age, avant: surUnAn(s.points, i, -1), apres }];
  });

function rangs(v: number[]): number[] {
  const ordre = [...v.keys()].sort((a, b) => v[a]! - v[b]!);
  const r = new Array<number>(v.length);
  ordre.forEach((i, rang) => (r[i] = rang));
  return r;
}

/** Corrélation des rangs, de -1 à 1. */
export function correlation(a: number[], b: number[]): number {
  const [x, y] = [rangs(a), rangs(b)];
  const m = (a.length - 1) / 2;
  let commun = 0;
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    commun += (x[i]! - m) * (y[i]! - m);
    total += (x[i]! - m) ** 2;
  }
  return total ? commun / total : 0;
}

/** Nombre de displays sous lequel un groupe ne dit rien. */
const GROUPE_MIN = 5;
const CORRELATION_MIN = 20;
/** Âges comparables : 1 an avec 0,5 à 1,7 ; 8 ans avec 5,7 à 11,1. */
const ECART_AGE = 0.3;

export type Groupe = {
  /** Displays observés. */
  taille: number;
  memeAge: boolean;
  /** Évolution sur l'année suivante. */
  mediane: number;
  quartBas: number;
  quartHaut: number;
  /** Part des displays qui ont monté. */
  enHausse: number;
};

/** Un display compte une fois, quel que soit son nombre de relevés. */
function resumerGroupe(obs: Observation[], memeAge: boolean): Groupe | null {
  const parDisplay = [...Map.groupBy(obs, (o) => o.id).values()].map((l) => mediane(l.map((o) => o.apres)));
  if (parDisplay.length < GROUPE_MIN) return null;
  return {
    taille: parDisplay.length,
    memeAge,
    mediane: mediane(parDisplay),
    quartBas: quantile(parDisplay, 0.25),
    quartHaut: quantile(parDisplay, 0.75),
    enHausse: parDisplay.filter((r) => r > 1).length / parDisplay.length,
  };
}

/** Compare chaque display à ceux de sa licence. */
export function comparateur(suivis: Suivi[]) {
  const parLicence = new Map(
    [...Map.groupBy(suivis, (s) => s.licence)].map(([licence, liste]) => {
      const obs = liste.flatMap(observer);
      const avecPasse = obs.filter((o) => o.avant !== null);
      const assez = new Set(avecPasse.map((o) => o.id)).size >= CORRELATION_MIN;
      const lien = assez ? correlation(avecPasse.map((o) => o.avant!), avecPasse.map((o) => o.apres)) : null;
      return [licence, { obs, lien }] as const;
    }),
  );
  return {
    /** Ce que la hausse d'une année disait de la suivante. null : trop peu de displays. */
    lien: (licence: Licence) => parLicence.get(licence)?.lien ?? null,
    groupe(s: Suivi, jour: string): Groupe | null {
      const autres = (parLicence.get(s.licence)?.obs ?? []).filter((o) => o.id !== s.id);
      if (s.sortie) {
        const age = Math.log1p(Math.max(0, annees(s.sortie, jour)));
        const memeAge = autres.filter((o) => o.age !== null && Math.abs(Math.log1p(o.age) - age) <= ECART_AGE);
        const g = resumerGroupe(memeAge, true);
        if (g) return g;
      }
      return resumerGroupe(autres, false);
    },
  };
}

export const NIVEAUX = { haute: "Haute", moyenne: "Moyenne", faible: "Faible", verifier: "Prix à vérifier", inconnue: "Inconnue" } as const;
export type Niveau = keyof typeof NIVEAUX;

/** Écart entre le prix européen et l'américain au-delà duquel l'un des deux est douteux. */
const ECART_PRIX = 2;
/** Âge au-delà duquel une display n'est en général plus imprimée. Une supposition, affichée comme telle. */
const ANS_ARRET = 3;

export type Entree = {
  suivi: Suivi;
  /** Tendance Cardmarket, en centimes d'euro. */
  prix: number | null;
  prixDepart: number | null;
  edition: Edition | null;
};

const pourcent = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" });
export const afficherRapport = (r: number) => pourcent.format(r - 1);

export function estimer(e: Entree, comparer: ReturnType<typeof comparateur>, dollarEnEuro: number | null, jour: string) {
  const { suivi: s, prix } = e;
  const premier = s.points[0];
  const dernier = s.points.at(-1);
  const groupe = comparer.groupe(s, jour);
  const anneePassee = s.points.length ? surUnAn(s.points, s.points.length - 1, -1) : null;
  const age = s.sortie && s.sortie <= jour ? annees(s.sortie, jour) : null;
  const lien = comparer.lien(s.licence);
  const poids = Math.max(0, lien ?? 0);
  // Sa propre hausse ne compte qu'autant qu'elle a compté par le passé dans cette licence.
  const rythme = groupe && (anneePassee === null ? groupe.mediane : groupe.mediane ** (1 - poids) * anneePassee ** poids);

  const enEuros = dernier && dollarEnEuro ? dernier.montant * dollarEnEuro : null;
  const ecart = prix !== null && enEuros ? prix / enEuros : null;
  const douteux = ecart !== null && (ecart > ECART_PRIX || ecart < 1 / ECART_PRIX);

  let niveau: Niveau = "inconnue";
  if (rythme !== null && groupe && prix !== null && dernier) {
    niveau = rythme >= 1.25 && groupe.quartBas >= 1 ? "haute" : rythme >= 1.08 ? "moyenne" : "faible";
    if (e.edition === "en-cours" && niveau !== "faible") niveau = niveau === "haute" ? "moyenne" : "faible";
    if (douteux) niveau = "verifier";
  }

  const depuisSortie = premier && s.sortie !== null && annees(s.sortie, premier.date) < 0.5;
  const raisons: string[] = [];
  if (groupe)
    raisons.push(
      `${groupe.taille} displays de la même licence${groupe.memeAge ? " au même âge" : ", tous âges confondus"} : ${afficherRapport(groupe.mediane)} en un an au milieu du groupe, ${Math.round(groupe.enHausse * 100)} % ont monté`,
    );
  else raisons.push("Trop peu de displays comparables pour situer celui-ci");
  if (anneePassee !== null) {
    const portee = lien === null ? "" : lien < 0.1 ? ", ce qui n'annonçait pas la suite dans cette licence" : ", un indice faible pour la suite";
    raisons.push(`Ventes américaines : ${afficherRapport(anneePassee)} sur la dernière année relevée${portee}`);
  } else if (s.points.length) raisons.push("Moins d'un an d'historique");
  else raisons.push("Aucun historique de ventes trouvé");
  if (e.edition === "arretee") raisons.push("Édition arrêtée : plus de réassort possible");
  else if (e.edition === "en-cours") raisons.push("Encore imprimée : un réassort peut faire baisser le prix, priorité baissée d'un cran");
  else if (age !== null && age >= ANS_ARRET) raisons.push(`Sortie il y a ${Math.floor(age)} ans : probablement plus imprimée, à confirmer`);
  if (douteux)
    raisons.push(`Prix européen ${ecart! > 1 ? "bien au-dessus" : "bien en dessous"} du prix américain : l'un des deux est douteux`);
  if (prix === null) raisons.push("Pas de prix Cardmarket");

  return {
    niveau,
    rythme,
    groupe,
    age,
    anneePassee,
    raisons,
    confiance: groupe?.memeAge && groupe.taille >= 10 && s.points.length >= 8 ? ("moyenne" as const) : ("faible" as const),
    /** Prix actuel comparé au prix de départ saisi. */
    depuisDepart: prix !== null && e.prixDepart ? prix / e.prixDepart : null,
    /** Ventes américaines, du premier au dernier relevé. */
    historique:
      premier && dernier && premier !== dernier
        ? { rapport: dernier.montant / premier.montant, de: premier.date, a: dernier.date, depuisSortie: Boolean(depuisSortie) }
        : null,
    editionSupposee: e.edition === null && age !== null && age >= ANS_ARRET,
  };
}

export type Estimation = ReturnType<typeof estimer>;

const ORDRE: Niveau[] = ["haute", "moyenne", "faible", "verifier", "inconnue"];

export const classer = <L extends { estimation: Estimation; prix: number | null }>(lignes: L[]): L[] =>
  lignes.toSorted(
    (a, b) =>
      ORDRE.indexOf(a.estimation.niveau) - ORDRE.indexOf(b.estimation.niveau) ||
      (b.estimation.rythme ?? 0) - (a.estimation.rythme ?? 0) ||
      (a.prix ?? Infinity) - (b.prix ?? Infinity),
  );

/** Parts maximales du budget, pour ne pas tout miser au même endroit. */
export const PART_DISPLAY = 1 / 3;
export const PART_LICENCE = 0.4;
const DISPLAYS_MAX = 8;

/**
 * Répartition d'un budget, dans l'ordre du classement : d'abord des displays différentes,
 * puis des exemplaires supplémentaires.
 */
export function repartir<L extends { id: number; licence: Licence; prix: number | null; estimation: Estimation }>(classees: L[], budget: number) {
  const eligibles = classees.flatMap((l) =>
    (l.estimation.niveau === "haute" || l.estimation.niveau === "moyenne") && l.prix !== null && l.prix <= budget ? [{ ...l, prix: l.prix }] : [],
  );
  const plusieursLicences = new Set(eligibles.map((l) => l.licence)).size > 1;
  const achats = new Map<number, { ligne: (typeof eligibles)[number]; quantite: number }>();
  const parLicence = new Map<Licence, number>();
  let reste = budget;
  const acheter = (l: (typeof eligibles)[number]) => {
    const achat = achats.get(l.id);
    if (achat) achat.quantite++;
    else achats.set(l.id, { ligne: l, quantite: 1 });
    parLicence.set(l.licence, (parLicence.get(l.licence) ?? 0) + l.prix);
    reste -= l.prix;
  };
  for (let achete = true; achete; ) {
    achete = false;
    for (const l of eligibles) {
      if (!achats.has(l.id) && achats.size >= DISPLAYS_MAX) continue;
      const quantite = (achats.get(l.id)?.quantite ?? 0) + 1;
      if (l.prix > reste || quantite * l.prix > budget * PART_DISPLAY) continue;
      if (plusieursLicences && (parLicence.get(l.licence) ?? 0) + l.prix > budget * PART_LICENCE) continue;
      acheter(l);
      achete = true;
    }
  }
  const concentre = achats.size === 0 && eligibles.length > 0;
  // Petit budget : une seule display, la mieux classée qui rentre.
  if (concentre) acheter(eligibles[0]!);
  return { achats: [...achats.values()], total: budget - reste, reste, concentre };
}

export const periode = (h: { de: string; a: string }) => `du ${afficherDate(h.de)} au ${afficherDate(h.a)}`;
