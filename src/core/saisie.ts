import { z } from "zod";
import { lireEuros, lirePourcent } from "./argent.ts";
import { aujourdhui, lireDate } from "./dates.ts";
import { sansAccents } from "./texte.ts";
import { cles } from "./types.ts";

/** Champs communs aux formulaires et à l'import CSV. L'entrée est toujours du texte. */

const texte = z.string().optional().default("").transform((s) => s.trim());

export const texteLibre = (max = 200) =>
  texte.refine((s) => s.length <= max, `${max} caractères au maximum`);

export const texteObligatoire = (max = 200) =>
  texte
    .refine((s) => s !== "", "Champ obligatoire")
    .refine((s) => s.length <= max, `${max} caractères au maximum`);

function facultatif<T>(lire: (s: string) => T | null, message: string) {
  return texte.transform((s, ctx): T | null => {
    if (s === "") return null;
    const v = lire(s);
    if (v === null) ctx.addIssue({ code: "custom", message });
    return v;
  });
}

export const eurosFacultatifs = facultatif(lireEuros, "Montant invalide, par exemple 129,90");
export const pourcentFacultatif = facultatif((s) => {
  const v = lirePourcent(s);
  return v !== null && v <= 10_000 ? v : null;
}, "Pourcentage invalide, entre 0 et 100");
export const dateFacultative = facultatif(lireDate, "Date invalide");
export const datePasseeFacultative = dateFacultative.refine(
  (d) => d === null || d <= aujourdhui(),
  "La date est dans le futur",
);

export const quantite = texte.transform((s, ctx) => {
  const n = /^\d{1,6}$/.test(s) ? Number(s) : 0;
  if (n < 1) ctx.addIssue({ code: "custom", message: "Nombre entier à partir de 1" });
  return n;
});

const normaliser = (s: string) =>
  sansAccents(s).replace(/[^a-z0-9]+/g, " ").trim();

/** Accepte la clé ("a-la-piece") ou le libellé ("À la pièce"), sans tenir compte des accents ni de la casse. */
export function choix<T extends Record<string, string>>(dico: T) {
  return texte.transform((s, ctx): keyof T & string => {
    const cle = cles(dico).find((k) => normaliser(k) === normaliser(s) || normaliser(dico[k]!) === normaliser(s));
    if (cle === undefined) {
      ctx.addIssue({
        code: "custom",
        message: s === "" ? "Champ obligatoire" : `« ${s} » inconnu. Valeurs possibles : ${Object.values(dico).join(", ")}`,
      });
      return z.NEVER;
    }
    return cle;
  });
}

export type Erreurs = Record<string, string>;
export type Lecture<T> = { ok: true; valeur: T } | { ok: false; erreurs: Erreurs };

/** Première erreur de chaque champ, pour l'afficher à côté du champ. */
export function lire<S extends z.ZodType>(schema: S, entree: unknown): Lecture<z.output<S>> {
  const r = schema.safeParse(entree);
  if (r.success) return { ok: true, valeur: r.data };
  const erreurs: Erreurs = {};
  for (const i of r.error.issues) erreurs[String(i.path[0] ?? "general")] ??= i.message;
  return { ok: false, erreurs };
}
