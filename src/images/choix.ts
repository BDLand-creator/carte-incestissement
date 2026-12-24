import { and, eq, isNull } from "drizzle-orm";
import { chargerYgo } from "../catalogue/cartes.ts";
import { mots, sansAccents } from "../core/texte.ts";
import type { Db } from "../db/client.ts";
import { catalogueCardmarket, catalogueImage, produit, type Produit } from "../db/schema.ts";
import { lireCarteMagic } from "../sources/scryfall.ts";
import { lireCarte } from "../sources/tcgdex.ts";
import { ErreurSource } from "../sources/telechargement.ts";
import { cleYgo } from "../sources/ygoprodeck.ts";
import { imageAcceptee } from "./fichiers.ts";

export type Candidat = { url: string; nom: string; detail: string };

const NUMERO = /\b[A-Z]{1,4}\d{0,2}-[A-Z]?\d{2,3}\b/;
/** Numéro imprimé sur une carte One Piece ou Dragon Ball : OP01-001. */
export const numeroDeCarte = (nom: string) => NUMERO.exec(nom.toUpperCase())?.[0] ?? null;

const EDITIONS = /\((non-english|japanese|ocg|asia[^)]*)\)/g;
const VIDES = new Set(["the", "of", "and", "pokemon", "magic", "yugioh", "tcg", "gathering"]);

/** Mots qui comptent dans le nom d'un produit scellé, que Cardmarket et TCGplayer écrivent différemment. */
export function motsScelle(nom: string): Set<string> {
  const t = sansAccents(nom).replace(EDITIONS, " ").replaceAll("booster pack", "booster").replaceAll("booster display", "booster box").replace(/['’]/g, "");
  return new Set(t.split(/[^\p{L}\p{N}]+/u).filter((m) => m && !VIDES.has(m)));
}

/** De 0 à 1. Une boîte passe après les autres boîtes quand on cherche un booster, et l'inverse. */
function ressemblance(a: Set<string>, b: Set<string>) {
  const communs = a.intersection(b).size;
  const note = communs / (a.size + b.size - communs);
  return a.has("box") === b.has("box") ? note : note * 0.6;
}

const LIMITE = 24;

export const illustreParSaFiche = (p: Produit) =>
  p.type === "carte" && (p.licence === "pokemon" || p.licence === "magic");

const enCandidat = (i: typeof catalogueImage.$inferSelect): Candidat => ({ url: i.url, nom: i.nom, detail: i.nomGroupe });

/** Pokémon et Magic : la fiche de la carte donne son image, dans sa langue. */
async function imageDeFiche(p: Produit): Promise<Candidat[]> {
  const { tcgdex, scryfall } = p.identifiantsExternes;
  if (p.langue === "aucune") return [];
  const fiche = tcgdex ? await lireCarte(tcgdex, p.langue) : scryfall ? await lireCarteMagic(scryfall) : null;
  return fiche?.image ? [{ url: fiche.image, nom: fiche.nom, detail: fiche.extension }] : [];
}

async function illustrationsYgo(p: Produit, q: string, ygo: typeof chargerYgo): Promise<Candidat[]> {
  const { cartes, parNom } = await ygo();
  const id = p.identifiantsExternes.ygoprodeck;
  const exacte = q ? undefined : (cartes.find((c) => c.id === id) ?? parNom.get(cleYgo(p.nom)));
  const cherches = mots(q || p.nom);
  const trouvees = exacte
    ? [exacte]
    : cartes.filter((c) => cherches.every((m) => sansAccents(`${c.en} ${c.fr ?? ""}`).includes(m)));
  return trouvees
    .flatMap((c) =>
      c.images.map((url, i) => ({
        url,
        nom: (p.langue === "fr" && c.fr) || c.en,
        detail: c.images.length > 1 ? `Illustration ${i + 1}` : "",
      })),
    )
    .slice(0, LIMITE);
}

/** Images proposées pour un produit. `q` remplace son nom dans la recherche. */
export async function candidats(db: Db, p: Produit, q = "", ygo = chargerYgo): Promise<Candidat[]> {
  if (p.type === "carte" && p.licence === "yugioh") return illustrationsYgo(p, q, ygo);
  if (illustreParSaFiche(p)) return imageDeFiche(p);
  const t = catalogueImage;
  if (p.type === "carte") {
    const numero = numeroDeCarte(q || p.nom);
    if (!numero) return [];
    return db.select().from(t).where(and(eq(t.licence, p.licence), eq(t.numero, numero))).all().map(enCandidat);
  }
  const cherches = motsScelle(q || p.nom);
  return db
    .select()
    .from(t)
    .where(and(eq(t.licence, p.licence), isNull(t.numero)))
    .all()
    .map((i) => ({ i, note: ressemblance(cherches, motsScelle(i.nom)), langue: i.japonais === (p.langue === "ja") }))
    .filter((x) => x.note >= 0.3)
    .sort((a, b) => Number(b.langue) - Number(a.langue) || b.note - a.note || a.i.nom.localeCompare(b.i.nom))
    .slice(0, LIMITE)
    .map((x) => enCandidat(x.i));
}

/** Image qui correspond à coup sûr, sinon null : l'utilisateur choisit. */
export async function imageSure(db: Db, p: Produit, ygo = chargerYgo): Promise<string | null> {
  if (p.type === "carte") {
    const trouvees = await candidats(db, p, "", ygo);
    if (trouvees.length !== 1) return null;
    if (p.licence === "yugioh" || illustreParSaFiche(p)) return trouvees[0]!.url;
    // Si Cardmarket a plusieurs fiches pour ce numéro, l'image peut être celle d'une autre version.
    const c = catalogueCardmarket;
    const numero = numeroDeCarte(p.nom);
    const fiches = db
      .select({ nom: c.nom })
      .from(c)
      .where(and(eq(c.licence, p.licence), eq(c.genre, "carte")))
      .all()
      .filter((f) => numeroDeCarte(f.nom) === numero);
    return fiches.length === 1 ? trouvees[0]!.url : null;
  }
  const t = catalogueImage;
  const cherches = motsScelle(p.nom);
  const exactes = db
    .select()
    .from(t)
    .where(and(eq(t.licence, p.licence), isNull(t.numero), eq(t.japonais, p.langue === "ja")))
    .all()
    .filter((i) => ressemblance(cherches, motsScelle(i.nom)) === 1);
  return exactes.length === 1 ? exactes[0]!.url : null;
}

/** Vide : l'utilisateur ne veut pas d'image. */
export function choisirImage(db: Db, produitId: number, url: string): boolean {
  if (url !== "" && !imageAcceptee(url)) return false;
  return db.update(produit).set({ image: url }).where(eq(produit.id, produitId)).run().changes > 0;
}

/** Donne une image à un produit qui n'en a pas encore : celle de sa fiche, sinon une image sûre. */
export async function illustrer(db: Db, p: Produit, imageFiche: string | null = null, ygo = chargerYgo) {
  if (p.image !== null) return;
  try {
    const url = imageFiche ?? (await imageSure(db, p, ygo));
    if (url) choisirImage(db, p.id, url);
  } catch (e) {
    // Une image manquante ne doit pas empêcher d'enregistrer un produit.
    if (!(e instanceof ErreurSource)) throw e;
  }
}
