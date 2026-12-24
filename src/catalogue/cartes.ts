import path from "node:path";
import { and, asc, eq, sql } from "drizzle-orm";
import { mots, sansAccents } from "../core/texte.ts";
import type { LangueCarte, Licence } from "../core/types.ts";
import { cheminBase, type Db } from "../db/client.ts";
import { catalogueCardmarket, type Identifiants, type LienCardmarket } from "../db/schema.ts";
import { aSesCartes, type Guide } from "../sources/cardmarket.ts";
import { chercherCartesMagic, lireCarteMagic } from "../sources/scryfall.ts";
import { chercherCartes, lireCarte } from "../sources/tcgdex.ts";
import { ErreurSource } from "../sources/telechargement.ts";
import { cleYgo, indexYgo, type IndexYgo } from "../sources/ygoprodeck.ts";
import { nomsExtensions } from "./extensions.ts";

/** Recherche et fiche d'une carte, de la même forme pour toutes les licences. */

export type Resultat = { id: string; nom: string; detail: string; image: string | null };
export type Resultats = {
  complet: boolean;
  /** Les images existent pour cette licence : l'absence d'une image se montre. */
  illustre: boolean;
  avis: string | null;
  cartes: Resultat[];
};

export type Version = {
  /** Désigne la version d'un affichage à l'autre. */
  cle: string;
  libelle: string;
  /** Nom et extension du produit à créer. */
  nom: string;
  extension: string;
  lien: LienCardmarket | null;
};

export type Fiche = {
  titre: string;
  details: string[];
  dateSortie: string | null;
  image: string | null;
  ids: Identifiants;
  versions: Version[];
};

const LIMITE = 60;

const memoire = globalThis as typeof globalThis & { indexYgo?: () => Promise<IndexYgo> };
export const chargerYgo = () =>
  (memoire.indexYgo ??= indexYgo(path.join(path.dirname(cheminBase()), "cache")))();

/** Une carte par nom : ses versions se choisissent sur sa fiche. */
async function chercherDansCardmarket(db: Db, licence: Licence, q: string, langue: LangueCarte, ygo: typeof chargerYgo): Promise<Resultats> {
  const t = catalogueCardmarket;
  const cherches = mots(q);
  let avis: string | null = null;
  let traduire: (nom: string) => string | null = () => null;
  if (licence === "yugioh" && langue === "fr")
    try {
      const { parNom } = await ygo();
      traduire = (nom) => parNom.get(cleYgo(nom))?.fr ?? null;
    } catch (e) {
      if (!(e instanceof ErreurSource)) throw e;
      avis = `Noms français indisponibles : ${e.message}. Cherche le nom anglais.`;
    }
  const trouves = db
    .select({ id: sql<number>`min(${t.id})`, nom: t.nom, fiches: sql<number>`count(*)` })
    .from(t)
    .where(and(eq(t.licence, licence), eq(t.genre, "carte")))
    .groupBy(t.nom)
    .all()
    .flatMap((c) => {
      const traduit = traduire(c.nom);
      const dans = (nom: string | null) => nom !== null && cherches.every((m) => sansAccents(nom).includes(m));
      if (!dans(c.nom) && !dans(traduit)) return [];
      const fiches = c.fiches > 1 ? `${c.fiches} fiches` : "1 fiche";
      return [{ id: String(c.id), nom: traduit ?? c.nom, detail: traduit ? `${c.nom} · ${fiches}` : fiches, image: null }];
    })
    .sort((a, b) => a.nom.length - b.nom.length || a.nom.localeCompare(b.nom));
  return { complet: trouves.length <= LIMITE, illustre: false, avis, cartes: trouves.slice(0, LIMITE) };
}

export async function rechercher(db: Db, licence: Licence, q: string, langue: LangueCarte, ygo = chargerYgo): Promise<Resultats> {
  if (aSesCartes(licence)) return chercherDansCardmarket(db, licence, q, langue, ygo);
  const r = licence === "magic" ? await chercherCartesMagic(q, langue) : await chercherCartes(q, langue);
  return {
    complet: r.complet,
    illustre: true,
    avis: null,
    cartes: r.cartes.map((c) => ({ id: c.id, nom: `${c.nom} ${c.numero}`, detail: c.extension, image: c.image })),
  };
}

async function lireDansCardmarket(db: Db, licence: Licence, id: string, langue: LangueCarte, guide: Guide | null, ygo: typeof chargerYgo): Promise<Fiche | null> {
  const t = catalogueCardmarket;
  const carte = /^\d{1,15}$/.test(id) ? db.select().from(t).where(eq(t.id, Number(id))).get() : undefined;
  if (carte?.licence !== licence || carte.genre !== "carte") return null;
  const fiches = db
    .select()
    .from(t)
    .where(and(eq(t.licence, licence), eq(t.genre, "carte"), eq(t.nom, carte.nom)))
    .orderBy(asc(t.id))
    .all();

  let nom = carte.nom;
  const ids: Identifiants = {};
  if (licence === "yugioh") {
    // Sans YGOPRODeck, la carte garde son nom anglais.
    const connue = await ygo().then((i) => i.parNom.get(cleYgo(carte.nom)), (e) => {
      if (!(e instanceof ErreurSource)) throw e;
    });
    if (connue) ids.ygoprodeck = connue.id;
    if (langue === "fr" && connue?.fr) nom = connue.fr;
  }

  const nomExtension = nomsExtensions(db, licence);
  const parExtension = Map.groupBy(fiches, (f) => nomExtension(f.extension));
  const versions = fiches.flatMap((f) => {
    const extension = nomExtension(f.extension);
    const soeurs = parExtension.get(extension)!;
    const rang = soeurs.length > 1 ? `version ${soeurs.indexOf(f) + 1}` : null;
    // Dragon Ball range souvent le prix d'une carte dans la série foil, parfois dans les deux.
    // Un prix bas sans tendance ne suffit pas : la série normale en porte un même pour une carte toujours foil.
    const series = (["normal", "foil"] as const).filter(
      (s) => licence === "dragon-ball" && guide && guide.prix(f.id, s).tendance !== null,
    );
    return (series.length ? series : (["normal"] as const)).map((serie): Version => {
      const precisions = [rang, serie === "foil" ? "foil" : null].filter((x) => x !== null).join(", ");
      return {
        cle: `${f.id}-${serie}`,
        libelle: [extension, precisions].filter(Boolean).join(", "),
        nom: precisions ? `${nom} (${precisions})` : nom,
        extension,
        lien: { id: f.id, etat: "a-la-piece", serie },
      };
    });
  });
  return { titre: nom, details: nom === carte.nom ? [] : [carte.nom], dateSortie: null, image: null, ids, versions };
}

export async function lireFiche(db: Db, licence: Licence, id: string, langue: LangueCarte, guide: Guide | null, ygo = chargerYgo): Promise<Fiche | null> {
  if (aSesCartes(licence)) return lireDansCardmarket(db, licence, id, langue, guide, ygo);
  const c = licence === "magic" ? await lireCarteMagic(id) : await lireCarte(id, langue);
  if (!c) return null;
  return {
    titre: c.nom,
    details: [c.extension, c.rarete ?? ""].filter(Boolean),
    dateSortie: c.dateSortie,
    image: c.image,
    ids: licence === "magic" ? { scryfall: c.id } : { tcgdex: c.id },
    versions: c.versions.map((v, i) => ({
      cle: String(i),
      libelle: v.libelle,
      nom: v.courante ? c.nom : `${c.nom} (${v.libelle})`,
      extension: c.extension,
      lien: v.lien,
    })),
  };
}
