import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export type Requete = typeof fetch;

/** Erreur dont le message peut être montré tel quel. */
export class ErreurSource extends Error {}

export async function demander(url: string, requete: Requete, entetes: Record<string, string> = {}) {
  const site = new URL(url).hostname;
  let r: Response;
  try {
    r = await requete(url, { headers: entetes, signal: AbortSignal.timeout(60_000), cache: "no-store" });
  } catch (e) {
    const delai = e instanceof Error && e.name === "TimeoutError";
    throw new ErreurSource(delai ? `${site} n'a pas répondu à temps` : `${site} est injoignable`);
  }
  if (!r.ok && r.status !== 304 && r.status !== 404) throw new ErreurSource(`${site} a répondu ${r.status}`);
  return r;
}

export async function lireCorps(r: Response, site: string): Promise<string> {
  try {
    return await r.text();
  } catch {
    throw new ErreurSource(`Le téléchargement depuis ${site} a été interrompu`);
  }
}

/**
 * Copie locale des fichiers téléchargés. Un fichier n'est téléchargé que s'il a changé
 * depuis la version `etag`, et n'est rangé qu'une fois lu sans erreur.
 */
export function cache(dossier: string, requete: Requete = fetch) {
  const chemin = (url: string) => path.join(dossier, path.basename(new URL(url).pathname));
  return {
    async actualiser<T>(url: string, etag: string | null, lire: (texte: string) => T) {
      const connu = etag !== null && existsSync(chemin(url));
      const r = await demander(url, requete, connu ? { "If-None-Match": etag } : {});
      if (r.status === 304) return { modifie: false as const };
      if (!r.ok) throw new ErreurSource(`Fichier introuvable : ${url}`);
      const texte = await lireCorps(r, new URL(url).hostname);
      const contenu = lire(texte);
      mkdirSync(dossier, { recursive: true });
      const temporaire = `${chemin(url)}.${process.pid}.tmp`;
      writeFileSync(temporaire, texte);
      renameSync(temporaire, chemin(url));
      return { modifie: true as const, contenu, etag: r.headers.get("etag") };
    },
    lire<T>(url: string, lire: (texte: string) => T): T | null {
      return existsSync(chemin(url)) ? lire(readFileSync(chemin(url), "utf8")) : null;
    },
  };
}

export type Cache = ReturnType<typeof cache>;
