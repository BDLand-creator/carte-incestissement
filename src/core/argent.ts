/** Tous les montants sont des entiers, en centimes. */

const NOMBRE = /^(\d{1,9})(?:[.,](\d{1,2}))?$/;

/** "1 234,5" -> 123450. Renvoie null si la saisie n'est pas un nombre positif à 2 décimales au plus. */
function enCentiemes(saisie: string, symbole: string): number | null {
  const m = NOMBRE.exec(saisie.replace(/\s/g, "").replace(symbole, ""));
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

export const lireEuros = (saisie: string) => enCentiemes(saisie, "€");

/** "12,5" -> 1250 (centièmes de pour cent). */
export const lirePourcent = (saisie: string) => enCentiemes(saisie, "%");

/** 123450 -> "1234,50", pour les champs de formulaire et le CSV. */
export function centiemesEnTexte(n: number | null | undefined): string {
  if (n == null) return "";
  const abs = Math.abs(n);
  return `${n < 0 ? "-" : ""}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const eurosSignes = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  signDisplay: "exceptZero",
});
const pourcent = new Intl.NumberFormat("fr-FR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

export const INCONNU = "inconnu";

export const afficherEuros = (c: number | null) => (c === null ? INCONNU : euros.format(c / 100));
export const afficherEcart = (c: number | null) => (c === null ? INCONNU : eurosSignes.format(c / 100));
/** Reçoit un ratio : 0.12 -> "+12,0 %". */
export const afficherVariation = (r: number | null) => (r === null ? INCONNU : pourcent.format(r));
