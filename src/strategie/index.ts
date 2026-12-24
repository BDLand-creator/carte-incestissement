import path from "node:path";
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { aujourdhui } from "../core/dates.ts";
import * as s from "../core/saisie.ts";
import { EDITIONS, LICENCES, type Licence } from "../core/types.ts";
import { cheminBase, type Db } from "../db/client.ts";
import { catalogueCardmarket, catalogueImage, coteUs, display, fichierSource } from "../db/schema.ts";
import { motsScelle } from "../images/choix.ts";
import { actualiserImages, dateImages, erreurImages } from "../images/index.ts";
import { datePrix, relever } from "../prix/automatique.ts";
import { CATEGORIES, listerGroupes } from "../sources/tcgcsv.ts";
import { ErreurSource, reseau, type Requete } from "../sources/telechargement.ts";
import { datesArchives, lireArchive, telechargerArchive } from "./archives.ts";
import { classer, comparateur, estimer, type Suivi } from "./estimation.ts";

const CATEGORIES_DISPLAY = ["Display", "Booster Boxes"];
/** Lots de quelques boosters, cartons, éditions non anglaises et formats annexes, que TCGplayer ne vend pas à l'identique. */
const EXCLUS = /\bcase\b|\bbundle\b|\((?:non-english|japanese|ocg|asia|korean)|jumbo/i;

const estDisplay = and(eq(catalogueCardmarket.genre, "scelle"), inArray(catalogueCardmarket.categorie, CATEGORIES_DISPLAY));

const anglais = (licence: Licence) => CATEGORIES[licence]?.filter((c) => !c.japonais) ?? [];
export const LICENCES_STRATEGIE = (Object.keys(CATEGORIES) as Licence[]).filter((l) => anglais(l).length);

/** Relie chaque display de Cardmarket au produit TCGplayer du même nom, seulement s'il est seul à le porter. */
export function relierDisplays(db: Db, licence: Licence, sorties: Map<number, string>) {
  const cle = (nom: string) => [...motsScelle(nom)].sort().join(" ");
  const t = catalogueImage;
  const americains = Map.groupBy(
    db.select().from(t).where(and(eq(t.licence, licence), isNull(t.numero), eq(t.japonais, false))).all(),
    (i) => cle(i.nom),
  );
  const displays = db.select().from(catalogueCardmarket).where(and(estDisplay, eq(catalogueCardmarket.licence, licence))).all();
  const parNom = Map.groupBy(displays.filter((d) => !EXCLUS.test(d.nom)), (d) => cle(d.nom));
  db.transaction((tx) => {
    for (const [nom, memes] of parNom) {
      const trouves = americains.get(nom);
      if (memes.length !== 1 || trouves?.length !== 1) continue;
      const lien = { tcgplayer: trouves[0]!.id, sortie: sorties.get(trouves[0]!.groupe) ?? null };
      tx.insert(display).values({ id: memes[0]!.id, ...lien }).onConflictDoUpdate({ target: display.id, set: lien }).run();
    }
  });
}

const cleCote = (licence: Licence, date: string) => `cote:${licence}:${date}`;

async function synchroniser(db: Db, licence: Licence, requete: Requete, dossier: string, avancer: (etape: string) => void) {
  if (datePrix(db, licence) === null) {
    avancer("catalogue Cardmarket");
    const [passage] = await relever(db, undefined, { licences: [licence], complet: true });
    if (passage?.erreur) throw new ErreurSource(passage.erreur);
  }
  avancer("liste des produits américains, une à cinq minutes la première fois");
  await actualiserImages(db, licence, requete);
  if (dateImages(db, licence) === null) throw new ErreurSource(erreurImages(licence) ?? "La liste des produits américains manque");
  const sorties = new Map<number, string>();
  for (const c of anglais(licence)) for (const g of await listerGroupes(c, requete)) sorties.set(g.groupId, g.publishedOn.slice(0, 10));
  relierDisplays(db, licence, sorties);

  const relies = new Set(
    db
      .select({ id: display.tcgplayer })
      .from(display)
      .innerJoin(catalogueCardmarket, eq(catalogueCardmarket.id, display.id))
      .where(eq(catalogueCardmarket.licence, licence))
      .all()
      .map((d) => d.id),
  );
  const jour = aujourdhui();
  const dates = datesArchives(jour);
  // Une display reliée depuis le dernier passage a besoin de tout l'historique, relu dans les copies locales.
  const signature = String(relies.size);
  for (const [i, date] of dates.entries()) {
    const url = cleCote(licence, date);
    if (db.select().from(fichierSource).where(eq(fichierSource.url, url)).get()?.etag === signature) continue;
    avancer(`historique des ventes, ${i + 1} sur ${dates.length}`);
    const prix = await lireArchive(await telechargerArchive(date, dossier, requete), date, anglais(licence).map((c) => c.numero));
    db.transaction((tx) => {
      for (const id of relies) {
        const montant = id === null ? undefined : prix.get(id);
        if (id === null || montant === undefined) continue;
        tx.insert(coteUs)
          .values({ tcgplayer: id, date, montant })
          .onConflictDoUpdate({ target: [coteUs.tcgplayer, coteUs.date], set: { montant } })
          .run();
      }
      tx.insert(fichierSource)
        .values({ url, etag: signature, date })
        .onConflictDoUpdate({ target: fichierSource.url, set: { etag: signature } })
        .run();
    });
  }
}

type Avancement = { licence: Licence; etape: string };
// Partagé entre les pages, qui ne chargent pas toujours le même exemplaire du module.
const memoire = globalThis as typeof globalThis & {
  strategie?: { enCours: Avancement | null; travail: Promise<void> | null; erreurs: Map<Licence, string> };
};
type Etat = NonNullable<typeof memoire.strategie>;
const etat = (): Etat => (memoire.strategie ??= { enCours: null, travail: null, erreurs: new Map() });

export const avancement = () => etat().enCours;
export const erreursStrategie = () => [...etat().erreurs].map(([l, e]) => `${LICENCES[l]} : ${e}`);

/** Télécharge ce qui manque, licence par licence. Une panne est notée et n'arrête pas les autres. */
export function actualiserStrategie(
  db: Db,
  licences: Licence[],
  requete: Requete = reseau,
  dossier = path.join(path.dirname(cheminBase()), "cache"),
): Promise<void> {
  const m = etat();
  if (m.travail) return m.travail;
  m.travail = (async () => {
    for (const licence of licences) {
      try {
        await synchroniser(db, licence, requete, dossier, (etape) => (m.enCours = { licence, etape }));
        m.erreurs.delete(licence);
      } catch (e) {
        if (!(e instanceof ErreurSource)) console.error(e);
        m.erreurs.set(licence, e instanceof ErreurSource ? e.message : "erreur interne, voir le terminal");
      }
    }
  })().finally(() => {
    m.enCours = null;
    m.travail = null;
  });
  return m.travail;
}

/** Licences dont l'historique est là jusqu'au dernier trimestre. */
export function licencesPretes(db: Db, jour = aujourdhui()): Licence[] {
  const derniere = datesArchives(jour).at(-1)!;
  const lues = new Set(db.select({ url: fichierSource.url }).from(fichierSource).all().map((f) => f.url));
  return LICENCES_STRATEGIE.filter((l) => lues.has(cleCote(l, derniere)));
}

/** Licences qui ont déjà un historique, même s'il manque le dernier trimestre. */
export const licencesConnues = (db: Db): Licence[] => {
  const lues = db.select({ url: fichierSource.url }).from(fichierSource).all().map((f) => f.url);
  return LICENCES_STRATEGIE.filter((l) => lues.some((u) => u.startsWith(cleCote(l, ""))));
};

/** Toutes les displays qui ont un historique, estimées et classées. */
export function classerDisplays(db: Db, dollarEnEuro: number | null, jour = aujourdhui()) {
  const points = Map.groupBy(db.select().from(coteUs).orderBy(asc(coteUs.date)).all(), (c) => c.tcgplayer);
  const lignes = db
    .select({ fiche: catalogueCardmarket, display })
    .from(display)
    .innerJoin(catalogueCardmarket, eq(catalogueCardmarket.id, display.id))
    .where(isNotNull(display.tcgplayer))
    .all()
    .map(({ fiche, display: d }) => {
      // Les prix de précommande, souvent spéculatifs, fausseraient la progression.
      const ventes = (points.get(d.tcgplayer!) ?? []).filter((p) => !d.sortie || p.date >= d.sortie);
      const suivi: Suivi = { id: fiche.id, licence: fiche.licence, sortie: d.sortie, points: ventes };
      return { id: fiche.id, nom: fiche.nom, licence: fiche.licence, prix: fiche.tendance, prixDepart: d.prixDepart, edition: d.edition, suivi };
    });
  const comparer = comparateur(lignes.map((l) => l.suivi));
  return classer(lignes.map((l) => ({ ...l, estimation: estimer(l, comparer, dollarEnEuro, jour) })));
}

export type LigneDisplay = ReturnType<typeof classerDisplays>[number];

/** Nombre de displays du catalogue sans historique relié, par licence. */
export function sansHistorique(db: Db, licences: Licence[]) {
  if (!licences.length) return 0;
  return db
    .select({ id: catalogueCardmarket.id })
    .from(catalogueCardmarket)
    .leftJoin(display, eq(display.id, catalogueCardmarket.id))
    .where(and(estDisplay, inArray(catalogueCardmarket.licence, licences), isNull(display.tcgplayer)))
    .all().length;
}

export const schemaDisplay = z.object({
  prixDepart: s.eurosFacultatifs,
  edition: z.union([z.literal("inconnue").transform(() => null), s.choix(EDITIONS)]),
});

export const enregistrerDisplay = (db: Db, id: number, d: z.output<typeof schemaDisplay>) =>
  db.update(display).set(d).where(eq(display.id, id)).run().changes > 0;
