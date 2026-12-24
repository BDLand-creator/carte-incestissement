import { and, eq } from "drizzle-orm";
import { SOURCE_CARDMARKET } from "../core/calculs.ts";
import type { Lecture } from "../core/saisie.ts";
import { sansAccents } from "../core/texte.ts";
import type { Licence, SourceValeur } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import { catalogueCardmarket, produit, relevePrix, type Identifiants } from "../db/schema.ts";
import { creerProduit, lireProduit, trouverIdentique, type SaisieProduit } from "./produits.ts";

const LIMITE = 100;

/** Produits scellés d'une licence. */
export function chercherCatalogue(db: Db, licence: Licence, q: string) {
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  if (!mots.length) return { complet: true, entrees: [] };
  const trouves = db
    .select()
    .from(catalogueCardmarket)
    .where(and(eq(catalogueCardmarket.licence, licence), eq(catalogueCardmarket.genre, "scelle")))
    .all()
    .filter((e) => {
      const nom = sansAccents(e.nom);
      return mots.every((m) => nom.includes(m));
    })
    // Les noms les plus courts d'abord : « Booster Box » avant « 6 Booster Box Case ».
    .sort((a, b) => a.nom.length - b.nom.length || a.nom.localeCompare(b.nom));
  return { complet: trouves.length <= LIMITE, entrees: trouves.slice(0, LIMITE) };
}

export const lireEntree = (db: Db, id: number) =>
  db.select().from(catalogueCardmarket).where(eq(catalogueCardmarket.id, id)).get();

const memeLien = (a: Identifiants, b: Identifiants) =>
  a.cardmarket?.id === b.cardmarket?.id && a.cardmarket?.serie === b.cardmarket?.serie;

/** Change ou retire le lien. Les relevés automatiques de l'ancien lien partent avec lui. */
export function relier(db: Db, produitId: number, ids: Identifiants) {
  db.transaction((tx) => {
    const p = tx.select().from(produit).where(eq(produit.id, produitId)).get();
    if (!p) return;
    if (!memeLien(p.identifiantsExternes, ids))
      tx.delete(relevePrix)
        .where(and(eq(relevePrix.produitId, produitId), eq(relevePrix.source, SOURCE_CARDMARKET)))
        .run();
    tx.update(produit)
      .set({ identifiantsExternes: ids, sourceValeur: "cardmarket" })
      .where(eq(produit.id, produitId))
      .run();
  });
}

/** Crée le produit relié, ou relie celui qui existe déjà sous ce nom et dans cette langue. */
export function creerProduitRelie(db: Db, p: SaisieProduit, ids: Identifiants): Lecture<number> {
  const existant = trouverIdentique(db, p);
  if (existant?.identifiantsExternes.cardmarket && !memeLien(existant.identifiantsExternes, ids))
    return { ok: false, erreurs: { general: "Ce produit existe déjà, relié à une autre fiche Cardmarket" } };
  const r = existant ? { ok: true as const, valeur: existant.id } : creerProduit(db, p);
  if (r.ok && !(existant && memeLien(existant.identifiantsExternes, ids))) relier(db, r.valeur, ids);
  return r;
}

export function choisirSourceValeur(db: Db, produitId: number, choix: SourceValeur) {
  if (lireProduit(db, produitId)) db.update(produit).set({ sourceValeur: choix }).where(eq(produit.id, produitId)).run();
}

export const produitsRelies = (db: Db) =>
  db
    .select()
    .from(produit)
    .all()
    .flatMap((p) => (p.identifiantsExternes.cardmarket ? [{ ...p, lien: p.identifiantsExternes.cardmarket }] : []));
