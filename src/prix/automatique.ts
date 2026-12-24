import path from "node:path";
import { and, desc, eq, lt } from "drizzle-orm";
import { produitsRelies } from "../catalogue/liens.ts";
import { SOURCE_CARDMARKET } from "../core/calculs.ts";
import { aujourdhui } from "../core/dates.ts";
import type { Licence } from "../core/types.ts";
import { cheminBase, type Db } from "../db/client.ts";
import { catalogueCardmarket, fichierSource, passage, relevePrix, type LienCardmarket } from "../db/schema.ts";
import { LICENCES_CARDMARKET, lireCatalogue, lireGuide, urls, type Guide } from "../sources/cardmarket.ts";
import { cache, ErreurSource, type Cache } from "../sources/telechargement.ts";
import { enregistrerReleve } from "./releves.ts";

export type Passage = typeof passage.$inferSelect;

export const cacheParDefaut = () => cache(path.join(path.dirname(cheminBase()), "cache"));

const fichier = (db: Db, url: string) => db.select().from(fichierSource).where(eq(fichierSource.url, url)).get();

function noterFichier(db: Db, url: string, etag: string | null, date: string) {
  db.insert(fichierSource)
    .values({ url, etag, date })
    .onConflictDoUpdate({ target: fichierSource.url, set: { etag, date } })
    .run();
}

/** Enregistre le prix du jour des produits reliés. */
function appliquer(db: Db, guide: Guide, produits: ReturnType<typeof produitsRelies>) {
  let misAJour = 0;
  for (const p of produits) {
    const prix = guide.prix(p.lien.id, p.lien.serie);
    if (prix.tendance === null && prix.moyenne30 === null && prix.prixBas === null) continue;
    enregistrerReleve(db, p.id, { ...prix, etat: p.lien.etat, source: SOURCE_CARDMARKET, date: guide.date });
    misAJour++;
  }
  return { misAJour, sansPrix: produits.length - misAJour };
}

async function releverLicence(db: Db, licence: Licence, c: Cache) {
  const u = urls(licence);
  const connus = { prix: fichier(db, u.prix), catalogue: fichier(db, u.catalogue) };
  // Les deux fichiers sont lus et vérifiés avant de toucher à la base.
  const [prix, catalogue] = await Promise.all([
    c.actualiser(u.prix, connus.prix?.etag ?? null, lireGuide),
    c.actualiser(u.catalogue, connus.catalogue?.etag ?? null, lireCatalogue),
  ]);
  if (!prix.modifie && !catalogue.modifie) return null;

  const guide = prix.modifie ? prix.contenu : c.lire(u.prix, lireGuide);
  if (!guide) throw new ErreurSource("Le fichier des prix a disparu du cache");
  return db.transaction((tx) => {
    const t = tx as unknown as Db;
    if (catalogue.modifie) {
      for (const p of catalogue.contenu.produits)
        t.insert(catalogueCardmarket)
          .values({ ...p, licence })
          .onConflictDoUpdate({ target: catalogueCardmarket.id, set: { nom: p.nom, categorie: p.categorie } })
          .run();
      noterFichier(t, u.catalogue, catalogue.etag, catalogue.contenu.date);
    }
    const entrees = t.select().from(catalogueCardmarket).where(eq(catalogueCardmarket.licence, licence)).all();
    for (const e of entrees) {
      const { tendance, prixBas } = guide.prix(e.id, "normal");
      if (tendance !== e.tendance || prixBas !== e.prixBas)
        t.update(catalogueCardmarket).set({ tendance, prixBas }).where(eq(catalogueCardmarket.id, e.id)).run();
    }
    if (prix.modifie) noterFichier(t, u.prix, prix.etag, guide.date);
    return { dateFichier: guide.date, ...appliquer(t, guide, produitsRelies(t).filter((p) => p.licence === licence)) };
  });
}

const JOURNAL_MAX = 200;

function journaliser(db: Db, p: Partial<Passage>): Passage {
  const ligne = db.insert(passage).values({ ...p, moment: new Date().toISOString() }).returning().get();
  db.delete(passage).where(lt(passage.id, ligne.id - JOURNAL_MAX)).run();
  return ligne;
}

// Partagé entre les pages et la tâche de fond, qui ne chargent pas le même exemplaire du module.
const memoire = globalThis as typeof globalThis & { releveEnCours?: Promise<Passage | null> };

/**
 * Télécharge les fichiers s'ils ont changé et enregistre les prix du jour.
 * Renvoie null si rien n'a changé. Une erreur est journalisée, jamais levée.
 */
export function relever(db: Db, c: Cache = cacheParDefaut()): Promise<Passage | null> {
  return (memoire.releveEnCours ??= (async () => {
    try {
      const bilans = [];
      for (const l of LICENCES_CARDMARKET) bilans.push(await releverLicence(db, l, c));
      const faits = bilans.filter((b) => b !== null);
      if (!faits.length) return null;
      return journaliser(db, {
        dateFichier: faits.map((b) => b.dateFichier).sort().at(-1),
        misAJour: faits.reduce((n, b) => n + b.misAJour, 0),
        sansPrix: faits.reduce((n, b) => n + b.sansPrix, 0),
      });
    } catch (e) {
      if (!(e instanceof ErreurSource)) console.error(e);
      return journaliser(db, { erreur: e instanceof ErreurSource ? e.message : "Erreur interne, voir le terminal" });
    } finally {
      memoire.releveEnCours = undefined;
    }
  })());
}

/** Prix du dernier fichier téléchargé, pour un produit qui n'est pas encore relié. */
export function guideEnCache(licence: Licence, c: Cache = cacheParDefaut()) {
  const guide = c.lire(urls(licence).prix, lireGuide);
  return (
    guide && {
      releve: (id: number, serie: LienCardmarket["serie"]) => ({
        ...guide.prix(id, serie),
        source: SOURCE_CARDMARKET,
        date: guide.date,
      }),
    }
  );
}

/** Premier prix d'un produit qu'on vient de relier, pris dans le fichier déjà téléchargé. */
export function releverProduit(db: Db, produitId: number, c: Cache = cacheParDefaut()) {
  const p = produitsRelies(db).find((x) => x.id === produitId);
  if (!p || !LICENCES_CARDMARKET.includes(p.licence)) return;
  const guide = c.lire(urls(p.licence).prix, lireGuide);
  if (guide) appliquer(db, guide, [p]);
}

export function etatReleves(db: Db) {
  const journal = db.select().from(passage).orderBy(desc(passage.id)).limit(30).all();
  const dates = LICENCES_CARDMARKET.map((l) => fichier(db, urls(l).prix)?.date);
  const date = dates.includes(undefined) ? null : (dates as string[]).sort()[0]!;
  const relies = produitsRelies(db);
  const aJour = new Set(
    date === null
      ? []
      : db
          .select({ id: relevePrix.produitId })
          .from(relevePrix)
          .where(and(eq(relevePrix.source, SOURCE_CARDMARKET), eq(relevePrix.date, date)))
          .all()
          .map((r) => r.id),
  );
  return {
    journal,
    /** Date des derniers prix intégrés. */
    date,
    erreur: journal[0]?.erreur ?? null,
    relies: relies.length,
    sansPrix: relies.filter((p) => !aJour.has(p.id)),
  };
}

/** Inutile d'interroger Cardmarket si les prix du jour sont déjà là : le fichier change une fois par jour. */
export const releveNecessaire = (db: Db, jour = aujourdhui()) => {
  const { date } = etatReleves(db);
  return date === null || date < jour;
};
