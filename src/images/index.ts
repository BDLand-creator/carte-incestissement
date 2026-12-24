import { and, eq, isNull } from "drizzle-orm";
import { aujourdhui, ilYA } from "../core/dates.ts";
import type { Licence } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import { catalogueImage, fichierSource, groupeImage, produit } from "../db/schema.ts";
import { CATEGORIES, listerGroupes, listerImages } from "../sources/tcgcsv.ts";
import { ErreurSource, reseau, type Requete } from "../sources/telechargement.ts";
import { illustrer } from "./choix.ts";

/** Liste locale des images disponibles, tenue à jour une fois par jour, comme TCGCSV. */

const cle = (licence: Licence) => `images:${licence}`;

/** Date de la dernière mise à jour complète, null si la liste n'est pas encore prête. */
export const dateImages = (db: Db, licence: Licence) =>
  db.select().from(fichierSource).where(eq(fichierSource.url, cle(licence))).get()?.date ?? null;

/** Licences dont les cartes prennent leur image ici, retrouvée par leur numéro. */
const CARTES_NUMEROTEES: Licence[] = ["one-piece", "dragon-ball"];

/** Les groupes récents ou à paraître reçoivent encore des images sans toujours changer de version. */
const JOURS_RECENT = 60;

async function synchroniser(db: Db, licence: Licence, requete: Requete) {
  const jour = aujourdhui();
  for (const categorie of CATEGORIES[licence] ?? []) {
    const groupes = await listerGroupes(categorie, requete);
    const connus = new Map(db.select().from(groupeImage).all().map((g) => [g.id, g.version]));
    for (const g of groupes) {
      const recent = g.publishedOn.slice(0, 10) > ilYA(JOURS_RECENT, jour);
      const version = recent ? `${g.modifiedOn} ${jour}` : g.modifiedOn;
      if (connus.get(g.groupId) === version) continue;
      const images = (await listerImages(categorie, g.groupId, requete)).filter((i) => i.numero === null || CARTES_NUMEROTEES.includes(licence));
      // Groupe par groupe : une interruption ne fait pas tout recommencer.
      db.transaction((tx) => {
        tx.delete(catalogueImage).where(eq(catalogueImage.groupe, g.groupId)).run();
        for (const i of images) {
          const ligne = { ...i, licence, groupe: g.groupId, nomGroupe: g.name, japonais: categorie.japonais };
          tx.insert(catalogueImage).values(ligne).onConflictDoUpdate({ target: catalogueImage.id, set: ligne }).run();
        }
        tx.insert(groupeImage)
          .values({ id: g.groupId, version })
          .onConflictDoUpdate({ target: groupeImage.id, set: { version } })
          .run();
      });
    }
  }
  db.insert(fichierSource)
    .values({ url: cle(licence), date: jour })
    .onConflictDoUpdate({ target: fichierSource.url, set: { date: jour } })
    .run();
  const sansImage = db.select().from(produit).where(and(eq(produit.licence, licence), isNull(produit.image))).all();
  for (const p of sansImage) await illustrer(db, p);
}

const memoire = globalThis as typeof globalThis & {
  imagesEnCours?: Map<Licence, Promise<void>>;
  imagesErreurs?: Map<Licence, string>;
};

/** Raison du dernier échec, null si la dernière mise à jour a réussi. */
export const erreurImages = (licence: Licence) => memoire.imagesErreurs?.get(licence) ?? null;

/** Met la liste à jour si elle ne l'a pas été aujourd'hui. Une panne est notée, puis retentée au passage suivant. */
export function actualiserImages(db: Db, licence: Licence, requete: Requete = reseau): Promise<void> {
  const enCours = (memoire.imagesEnCours ??= new Map<Licence, Promise<void>>());
  const deja = enCours.get(licence);
  if (deja) return deja;
  if (!CATEGORIES[licence] || dateImages(db, licence) === aujourdhui()) return Promise.resolve();
  const erreurs = (memoire.imagesErreurs ??= new Map<Licence, string>());
  const travail = synchroniser(db, licence, requete)
    .then(
      () => void erreurs.delete(licence),
      (e) => {
        if (!(e instanceof ErreurSource)) console.error(e);
        erreurs.set(licence, e instanceof ErreurSource ? e.message : "erreur interne, voir le terminal");
      },
    )
    .finally(() => enCours.delete(licence));
  enCours.set(licence, travail);
  return travail;
}
