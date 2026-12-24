import path from "node:path";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { produitsRelies } from "../catalogue/liens.ts";
import { SOURCE_CARDMARKET } from "../core/calculs.ts";
import { aujourdhui, ilYA } from "../core/dates.ts";
import { LICENCES, type Licence } from "../core/types.ts";
import { cheminBase, type Db } from "../db/client.ts";
import { catalogueCardmarket, fichierSource, passage, produit, relevePrix, type EntreeCatalogue, type LienCardmarket } from "../db/schema.ts";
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

type Genre = EntreeCatalogue["genre"];

/** N'écrit que ce qui a changé : le fichier des cartes Yu-Gi-Oh! compte près de 90 000 lignes. */
function rangerCatalogue(db: Db, licence: Licence, genre: Genre, produits: ReturnType<ReturnType<typeof lireCatalogue>>["produits"]) {
  const t = catalogueCardmarket;
  const connus = new Map(
    db.select({ id: t.id, nom: t.nom, categorie: t.categorie, extension: t.extension }).from(t).where(eq(t.licence, licence)).all().map((e) => [e.id, e]),
  );
  const ecrire = db
    .insert(t)
    .values({
      id: sql.placeholder("id"),
      licence,
      genre,
      nom: sql.placeholder("nom"),
      categorie: sql.placeholder("categorie"),
      extension: sql.placeholder("extension"),
    })
    .onConflictDoUpdate({
      target: t.id,
      set: { nom: sql`excluded.nom`, categorie: sql`excluded.categorie`, extension: sql`excluded.extension` },
    })
    .prepare();
  for (const p of produits) {
    const e = connus.get(p.id);
    if (e?.nom !== p.nom || e.categorie !== p.categorie || e.extension !== p.extension) ecrire.run(p);
  }
}

/** Les cartes nouvelles arrivent avec les extensions : inutile de recharger 15 Mo chaque jour. */
const JOURS_CARTES = 7;

async function releverLicence(db: Db, licence: Licence, c: Cache, complet: boolean) {
  const u = urls(licence);
  const connus = {
    prix: fichier(db, u.prix),
    scelle: fichier(db, u.scelle),
    cartes: u.cartes ? fichier(db, u.cartes) : undefined,
  };
  const recentes = !complet && connus.cartes !== undefined && connus.cartes.date > ilYA(JOURS_CARTES, aujourdhui());
  // Tous les fichiers sont lus et vérifiés avant de toucher à la base.
  const [prix, scelle, cartes] = await Promise.all([
    c.actualiser(u.prix, connus.prix?.etag ?? null, lireGuide),
    c.actualiser(u.scelle, connus.scelle?.etag ?? null, lireCatalogue(licence)),
    u.cartes && !recentes
      ? c.actualiser(u.cartes, connus.cartes?.etag ?? null, lireCatalogue(licence))
      : { modifie: false as const },
  ]);
  if (!prix.modifie && !scelle.modifie && !cartes.modifie) return null;

  const guide = prix.modifie ? prix.contenu : c.lire(u.prix, lireGuide);
  if (!guide) throw new ErreurSource("Le fichier des prix a disparu du cache");
  return db.transaction((tx) => {
    const t = tx as unknown as Db;
    if (scelle.modifie) {
      rangerCatalogue(t, licence, "scelle", scelle.contenu.produits);
      noterFichier(t, u.scelle, scelle.etag, scelle.contenu.date);
    }
    if (cartes.modifie && u.cartes) {
      rangerCatalogue(t, licence, "carte", cartes.contenu.produits);
      noterFichier(t, u.cartes, cartes.etag, cartes.contenu.date);
    }
    const entrees = t
      .select()
      .from(catalogueCardmarket)
      .where(and(eq(catalogueCardmarket.licence, licence), eq(catalogueCardmarket.genre, "scelle")))
      .all();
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

/** Licences à suivre chaque jour : celles qui ont au moins un produit. */
export function licencesSuivies(db: Db): Licence[] {
  const presentes = new Set(db.selectDistinct({ licence: produit.licence }).from(produit).all().map((p) => p.licence));
  return LICENCES_CARDMARKET.filter((l) => presentes.has(l));
}

// Partagé entre les pages et la tâche de fond, qui ne chargent pas le même exemplaire du module.
const memoire = globalThis as typeof globalThis & { relevesEnCours?: Map<Licence, Promise<Passage | null>> };

function releverUne(db: Db, licence: Licence, c: Cache, complet: boolean): Promise<Passage | null> {
  const enCours = (memoire.relevesEnCours ??= new Map<Licence, Promise<Passage | null>>());
  const deja = enCours.get(licence);
  if (deja) return deja;
  const travail = (async () => {
    try {
      const bilan = await releverLicence(db, licence, c, complet);
      return bilan && journaliser(db, { licence, ...bilan });
    } catch (e) {
      if (!(e instanceof ErreurSource)) console.error(e);
      const erreur = e instanceof ErreurSource ? e.message : "Erreur interne, voir le terminal";
      return journaliser(db, { licence, erreur });
    } finally {
      enCours.delete(licence);
    }
  })();
  enCours.set(licence, travail);
  return travail;
}

/**
 * Télécharge les fichiers qui ont changé et enregistre les prix du jour, licence par licence :
 * la panne de l'une ne prive pas les autres. Renvoie les passages journalisés, sans les licences
 * où rien n'a changé. Une erreur est journalisée, jamais levée.
 */
export async function relever(
  db: Db,
  c: Cache = cacheParDefaut(),
  { licences = licencesSuivies(db), complet = false }: { licences?: Licence[]; complet?: boolean } = {},
): Promise<Passage[]> {
  const passages = [];
  for (const l of licences) passages.push(await releverUne(db, l, c, complet));
  return passages.filter((p) => p !== null);
}

/** Bilan d'un relevé en une phrase, sans les erreurs. */
export function resumer(passages: Passage[]) {
  const faits = passages.filter((p) => !p.erreur);
  const n = faits.reduce((s, p) => s + p.misAJour, 0);
  return faits.length ? `${n} prix mis à jour` : null;
}

export const erreursDe = (passages: Passage[]) =>
  passages.flatMap((p) => (p.erreur ? [`${LICENCES[p.licence ?? "pokemon"]} : ${p.erreur}`] : []));

/** Dernier fichier des prix téléchargé pour une licence. */
export const guideEnCache = (licence: Licence, c: Cache = cacheParDefaut()) => c.lire(urls(licence).prix, lireGuide);

/** Prix d'une fiche qui n'est pas encore reliée. */
export const releveDuGuide = (guide: Guide, { id, serie }: LienCardmarket) => ({
  ...guide.prix(id, serie),
  source: SOURCE_CARDMARKET,
  date: guide.date,
});

/** Premier prix d'un produit qu'on vient de relier, pris dans le fichier déjà téléchargé. */
export function releverProduit(db: Db, produitId: number, c: Cache = cacheParDefaut()) {
  const p = produitsRelies(db).find((x) => x.id === produitId);
  if (!p || !LICENCES_CARDMARKET.includes(p.licence)) return;
  const guide = c.lire(urls(p.licence).prix, lireGuide);
  if (guide) appliquer(db, guide, [p]);
}

/** Date des derniers prix intégrés pour une licence. */
export const datePrix = (db: Db, licence: Licence) => fichier(db, urls(licence).prix)?.date ?? null;

export function etatReleves(db: Db) {
  const journal = db.select().from(passage).orderBy(desc(passage.id)).limit(50).all();
  const relies = produitsRelies(db);
  const licences = licencesSuivies(db).map((licence) => {
    const date = datePrix(db, licence);
    const siens = relies.filter((p) => p.licence === licence);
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
    const dernier = db
      .select()
      .from(passage)
      .where(eq(passage.licence, licence))
      .orderBy(desc(passage.id))
      .get();
    return {
      licence,
      date,
      erreur: dernier?.erreur ?? null,
      relies: siens.length,
      sansPrix: siens.filter((p) => !aJour.has(p.id)),
    };
  });
  return {
    journal,
    licences,
    erreurs: licences.flatMap((l) => (l.erreur ? [`${LICENCES[l.licence]} : ${l.erreur}`] : [])),
  };
}

/** Licences dont les prix du jour manquent. Le fichier de Cardmarket change une fois par jour. */
export const licencesARelever = (db: Db, jour = aujourdhui()) =>
  licencesSuivies(db).filter((l) => (datePrix(db, l) ?? "") < jour);
