import { and, asc, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { listerProduits } from "../catalogue/produits.ts";
import { lireEuros, lirePourcent } from "../core/argent.ts";
import { prixActuel, relevesRetenus } from "../core/calculs.ts";
import { aujourdhui } from "../core/dates.ts";
import * as s from "../core/saisie.ts";
import { cles, CONDITIONS, ETATS, LANGUES, LICENCES } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import { alerte, envoi, possession, produit, type Produit } from "../db/schema.ts";
import { indexerReleves } from "../prix/releves.ts";
import { pageCardmarket } from "../sources/cardmarket.ts";
import { envoyeur, ErreurEmail, type Envoyer, type Message } from "./email.ts";
import { composer, decrireRegle, estVariation, evaluer } from "./regles.ts";

export const schemaAlerte = z
  .object({ etat: s.choix(ETATS), condition: s.choix(CONDITIONS), seuil: s.texteObligatoire(30) })
  .transform((a, ctx) => {
    const variation = estVariation(a.condition);
    const seuil = variation ? lirePourcent(a.seuil) : lireEuros(a.seuil);
    if (seuil) return { ...a, seuil };
    const message = variation ? "Variation en % attendue, par exemple 10" : "Montant en euros attendu, par exemple 129,90";
    ctx.addIssue({ code: "custom", path: ["seuil"], message });
    return z.NEVER;
  });

export type SaisieAlerte = z.output<typeof schemaAlerte>;

export function creerAlerte(db: Db, produitId: number, a: SaisieAlerte): s.Lecture<number> {
  const identique = db
    .select({ id: alerte.id })
    .from(alerte)
    .where(and(eq(alerte.produitId, produitId), eq(alerte.etat, a.etat), eq(alerte.condition, a.condition), eq(alerte.seuil, a.seuil)))
    .get();
  if (identique) return { ok: false, erreurs: { general: "Cette alerte existe déjà" } };
  return { ok: true, valeur: db.insert(alerte).values({ ...a, produitId }).returning({ id: alerte.id }).get().id };
}

/** Une alerte remise en marche repart de zéro : elle prévient si son seuil est atteint. */
export const activerAlerte = (db: Db, id: number, active: boolean) =>
  db.update(alerte).set(active ? { active, envoyee: false, offreEnvoyee: false, offreVerifieeLe: null } : { active }).where(eq(alerte.id, id)).run();

export const supprimerAlerte = (db: Db, id: number) => db.delete(alerte).where(eq(alerte.id, id)).run();

/** Toutes les alertes, ou celles d'un produit, avec leur situation au jour donné. */
export function listerAlertes(db: Db, jour = aujourdhui(), produitId?: number) {
  const releves = indexerReleves(db);
  return db
    .select({ alerte, produit })
    .from(alerte)
    .innerJoin(produit, eq(alerte.produitId, produit.id))
    .where(produitId === undefined ? undefined : eq(alerte.produitId, produitId))
    .orderBy(asc(sql`${produit.nom} collate nocase`), asc(alerte.id))
    .all()
    .map((l) => ({
      ...l,
      situation: evaluer(l.alerte, releves(l.produit.id, l.alerte.etat), l.produit.sourceValeur, jour),
    }));
}

export type LigneAlerte = ReturnType<typeof listerAlertes>[number];

export const enAttente = ({ alerte: a, situation }: LigneAlerte) => a.active && situation.atteinte === true && !a.envoyee;

/** Produits suivis sans être possédés, avec leur dernier prix par état. */
export function listerSuivis(db: Db, jour = aujourdhui()) {
  const possedes = new Set(db.selectDistinct({ id: possession.produitId }).from(possession).all().map((p) => p.id));
  const releves = indexerReleves(db);
  const prix = (p: Produit) =>
    cles(ETATS).flatMap((etat) => {
      const actuel = prixActuel(relevesRetenus(releves(p.id, etat), p.sourceValeur), jour);
      return actuel ? [{ etat, ...actuel }] : [];
    });
  return listerProduits(db)
    .filter((p) => !possedes.has(p.id))
    .map((p) => ({ produit: p, prix: prix(p) }));
}

const JOURNAL_MAX = 100;

export const listerEnvois = (db: Db, limite = 20) => db.select().from(envoi).orderBy(desc(envoi.id)).limit(limite).all();

/** Envoie, journalise, et renvoie l'erreur éventuelle. */
export async function expedier(db: Db, envoyer: Envoyer, m: Message, contenu: string): Promise<string | null> {
  let erreur: string | null = null;
  try {
    await envoyer(m);
  } catch (e) {
    if (!(e instanceof ErreurEmail)) console.error(e);
    erreur = e instanceof ErreurEmail ? e.message : "Erreur interne, voir le terminal";
  }
  // Le même échec répété à chaque vérification ne garde qu'une ligne.
  const [dernier] = listerEnvois(db, 1);
  if (erreur && dernier?.erreur === erreur && dernier.contenu === contenu) db.delete(envoi).where(eq(envoi.id, dernier.id)).run();
  const { id } = db.insert(envoi).values({ moment: new Date().toISOString(), contenu, erreur }).returning().get();
  db.delete(envoi).where(lt(envoi.id, id - JOURNAL_MAX)).run();
  return erreur;
}

export type Verification = {
  envoyees: number;
  /** Alertes atteintes dont l'email n'est pas parti. */
  enAttente: number;
  erreur: string | null;
};

async function verifier(db: Db, envoyer: Envoyer | null, jour: string): Promise<Verification> {
  const lignes = listerAlertes(db, jour);
  const rearmees = lignes.filter((l) => l.alerte.active && l.alerte.envoyee && l.situation.atteinte === false);
  if (rearmees.length)
    db.update(alerte).set({ envoyee: false }).where(inArray(alerte.id, rearmees.map((l) => l.alerte.id))).run();

  const dues = lignes.filter(enAttente);
  if (!dues.length) return { envoyees: 0, enAttente: 0, erreur: null };
  if (!envoyer) return { envoyees: 0, enAttente: dues.length, erreur: "L'email n'est pas configuré" };
  const message = composer(
    dues.map(({ alerte: a, produit: p, situation }) => ({
      regle: a,
      situation,
      nom: p.nom,
      detail: [LICENCES[p.licence], p.extension, p.langue === "aucune" ? "" : LANGUES[p.langue], ETATS[a.etat]].filter(Boolean).join(", "),
      lien: p.identifiantsExternes.cardmarket ? pageCardmarket(p.licence, p.identifiantsExternes.cardmarket.id) : null,
    })),
  );
  const contenu = dues.map((l) => `${l.produit.nom}, ${decrireRegle(l.alerte)}`).join("\n");
  const erreur = await expedier(db, envoyer, message, contenu);
  if (erreur) return { envoyees: 0, enAttente: dues.length, erreur };
  // Marquées après l'envoi seulement : en cas de coupure, mieux vaut un email en double qu'une alerte perdue.
  db.update(alerte)
    .set({ envoyee: true, dernierEnvoi: new Date().toISOString() })
    .where(inArray(alerte.id, dues.map((l) => l.alerte.id)))
    .run();
  return { envoyees: dues.length, enAttente: 0, erreur: null };
}

// Partagé entre les pages et la tâche de fond, qui ne chargent pas le même exemplaire du module.
const memoire = globalThis as typeof globalThis & { verificationAlertes?: Promise<unknown> };

/**
 * Envoie les alertes atteintes et réarme les autres. Les vérifications se suivent, pour
 * qu'une même alerte ne parte pas deux fois. Une erreur d'envoi est journalisée, jamais levée.
 */
export function verifierAlertes(db: Db, envoyer: Envoyer | null = envoyeur(), jour = aujourdhui()): Promise<Verification> {
  const suivante = (memoire.verificationAlertes ?? Promise.resolve()).then(() => verifier(db, envoyer, jour));
  memoire.verificationAlertes = suivante.catch(() => {});
  return suivante;
}

export const envoyerTest = (db: Db, envoyer: Envoyer) =>
  expedier(
    db,
    envoyer,
    { sujet: "Email de test", texte: "Les alertes de ta collection arriveront à cette adresse.\n" },
    "Email de test",
  );

/** Bilan en une phrase, null s'il n'y avait rien à envoyer. */
export function resumerVerification(v: Verification): string | null {
  const alertes = (n: number) => `${n} alerte${n > 1 ? "s" : ""}`;
  if (v.envoyees) return `${alertes(v.envoyees)} envoyée${v.envoyees > 1 ? "s" : ""} par email`;
  if (v.enAttente) return `${alertes(v.enAttente)} non envoyée${v.enAttente > 1 ? "s" : ""} : ${v.erreur}`;
  return null;
}
