import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { cheminBase } from "../db/client.ts";
import { demander, ErreurSource, ranger, reseau, type Requete } from "../sources/telechargement.ts";

/** Seuls sites d'où l'appli accepte de télécharger une image. */
const SITES = ["assets.tcgdex.net", "cards.scryfall.io", "images.ygoprodeck.com", "tcgplayer-cdn.tcgplayer.com"];
const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const TAILLE_MAX = 5_000_000;

/** Extension du fichier, ou null si l'adresse n'est pas une image d'un site connu. */
function extensionDe(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const u = new URL(url);
  const ext = path.extname(u.pathname).toLowerCase();
  return u.protocol === "https:" && !u.port && !u.username && SITES.includes(u.hostname) && ext in TYPES ? ext : null;
}

export const imageAcceptee = (url: string) => extensionDe(url) !== null;

export const dossierImages = () => path.join(path.dirname(cheminBase()), "images");

const enCours = new Map<string, Promise<Uint8Array<ArrayBuffer> | null>>();

async function telecharger(url: string, fichier: string, requete: Requete) {
  const r = await demander(url, requete);
  const octets = r.ok ? new Uint8Array(await r.arrayBuffer()) : new Uint8Array();
  // Une page d'erreur ne doit pas être gardée à la place de l'image.
  if (!r.headers.get("content-type")?.startsWith("image/") || !octets.length || octets.length > TAILLE_MAX) return null;
  ranger(fichier, octets);
  return octets;
}

/** Image gardée sur ce PC, téléchargée une seule fois. null si elle est introuvable ou refusée. */
export async function obtenirImage(url: string, dossier = dossierImages(), requete: Requete = reseau) {
  const ext = extensionDe(url);
  if (!ext) return null;
  const fichier = path.join(dossier, createHash("sha256").update(url).digest("hex").slice(0, 32) + ext);
  const type = TYPES[ext]!;
  if (existsSync(fichier)) return { octets: new Uint8Array(readFileSync(fichier)), type };
  let travail = enCours.get(fichier);
  if (!travail) {
    travail = telecharger(url, fichier, requete).finally(() => enCours.delete(fichier));
    enCours.set(fichier, travail);
  }
  try {
    const octets = await travail;
    return octets && { octets, type };
  } catch (e) {
    if (e instanceof ErreurSource) return null;
    throw e;
  }
}
