/** Les dates sont des chaînes AAAA-MM-JJ : elles se comparent directement avec < et >. */

export function dateValide(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Date du jour dans le fuseau de l'ordinateur. */
export function aujourdhui(maintenant = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, "0");
  return `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`;
}

export function ilYA(jours: number, date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - jours);
  return d.toISOString().slice(0, 10);
}

/** "2026-01-31" -> "31/01/2026" */
export const afficherDate = (s: string) => s.split("-").reverse().join("/");

/** Accepte AAAA-MM-JJ et JJ/MM/AAAA (Excel). */
export function lireDate(s: string): string | null {
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  const iso = fr ? `${fr[3]}-${fr[2]!.padStart(2, "0")}-${fr[1]!.padStart(2, "0")}` : s.trim();
  return dateValide(iso) ? iso : null;
}
