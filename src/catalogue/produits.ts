import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import * as s from "../core/saisie.ts";
import { sansAccents } from "../core/texte.ts";
import { LANGUES, LICENCES, TYPES } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import { possession, produit, type Produit } from "../db/schema.ts";

export const schemaProduit = z
  .object({
    nom: s.texteObligatoire(),
    licence: s.choix(LICENCES),
    extension: s.texteLibre(),
    type: s.choix(TYPES),
    langue: z.string().optional().default(""),
    dateSortie: s.dateFacultative,
    prixPublic: s.eurosFacultatifs,
  })
  .transform((p, ctx) => {
    // Le Lego n'a pas de langue ; une carte en a toujours une.
    if (p.licence === "lego") return { ...p, langue: "aucune" as const };
    const langue = s.choix(LANGUES).safeParse(p.langue);
    if (!langue.success || langue.data === "aucune") {
      const message = langue.success
        ? "Une carte a forcément une langue"
        : langue.error.issues[0]!.message;
      ctx.addIssue({ code: "custom", path: ["langue"], message });
      return z.NEVER;
    }
    return { ...p, langue: langue.data };
  });

export type SaisieProduit = z.output<typeof schemaProduit>;

export type Filtres = { q?: string; licence?: string; type?: string; langue?: string };

/** Chaque mot cherché doit figurer dans le nom ou l'extension, accents et casse ignorés. */
export function correspond(p: Produit, f: Filtres): boolean {
  if (f.licence && p.licence !== f.licence) return false;
  if (f.type && p.type !== f.type) return false;
  if (f.langue && p.langue !== f.langue) return false;
  const cible = sansAccents(`${p.nom} ${p.extension}`);
  return sansAccents(f.q ?? "").split(/\s+/).every((mot) => cible.includes(mot));
}

export function listerProduits(db: Db, filtres: Filtres = {}): Produit[] {
  return db
    .select()
    .from(produit)
    .orderBy(asc(produit.licence), asc(sql`${produit.nom} collate nocase`), asc(produit.langue))
    .all()
    .filter((p) => correspond(p, filtres));
}

export const lireProduit = (db: Db, id: number) =>
  db.select().from(produit).where(eq(produit.id, id)).get();

export function trouverIdentique(db: Db, p: SaisieProduit) {
  return db
    .select()
    .from(produit)
    .where(and(eq(produit.licence, p.licence), eq(produit.type, p.type), eq(produit.langue, p.langue)))
    .all()
    .find((x) => sansAccents(x.nom) === sansAccents(p.nom) && sansAccents(x.extension) === sansAccents(p.extension));
}

const DOUBLON = { ok: false as const, erreurs: { nom: "Ce produit existe déjà dans cette langue" } };

export function creerProduit(db: Db, p: SaisieProduit): s.Lecture<number> {
  if (trouverIdentique(db, p)) return DOUBLON;
  return { ok: true, valeur: db.insert(produit).values(p).returning({ id: produit.id }).get().id };
}

export function modifierProduit(db: Db, id: number, p: SaisieProduit): s.Lecture<number> {
  const autre = trouverIdentique(db, p);
  if (autre && autre.id !== id) return DOUBLON;
  db.update(produit).set(p).where(eq(produit.id, id)).run();
  return { ok: true, valeur: id };
}

/** Refuse si le produit est dans la collection. L'historique de prix part avec le produit. */
export function supprimerProduit(db: Db, id: number): boolean {
  return db.transaction((tx) => {
    if (tx.select({ id: possession.id }).from(possession).where(eq(possession.produitId, id)).get()) return false;
    tx.delete(produit).where(eq(produit.id, id)).run();
    return true;
  });
}

/** Recherches d'annonces choisies pour un produit. Vide : déduites de son nom. */
export const modifierRecherche = (db: Db, id: number, recherches: string[]) =>
  db.update(produit).set({ recherche: recherches.join("\n") || null }).where(eq(produit.id, id)).run();
