import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export type Requete = typeof fetch;

/** Pause minimale entre deux requêtes vers un même site, en millisecondes. */
const PAUSE = 100;
const PAUSES: Record<string, number> = {
  "api.scryfall.com": 600,
  // Une de leurs pages limite la liste des offres à un appel par seconde.
  "api.cardtrader.com": 1000,
  "api.search.brave.com": 1100,
};
const prochaine = new Map<string, number>();

/** `fetch`, sans dépasser le rythme accepté par chaque site. */
export const reseau: Requete = async (url, init) => {
  const site = new URL(String(url)).hostname;
  const depart = Math.max(Date.now(), prochaine.get(site) ?? 0);
  prochaine.set(site, depart + (PAUSES[site] ?? PAUSE));
  await new Promise((r) => setTimeout(r, depart - Date.now()));
  const entetes = new Headers(init?.headers);
  // Scryfall et TCGCSV refusent les programmes qui ne s'annoncent pas.
  entetes.set("User-Agent", "CollectionTracker/1.0");
  if (!entetes.has("Accept")) entetes.set("Accept", "*/*");
  return fetch(url, { ...init, headers: entetes });
};

/** Erreur dont le message peut être montré tel quel. */
export class ErreurSource extends Error {}

export async function demander(url: string, requete: Requete, entetes: Record<string, string> = {}, corps?: string) {
  const site = new URL(url).hostname;
  let r: Response;
  try {
    r = await requete(url, { ...(corps === undefined ? {} : { method: "POST", body: corps }), headers: entetes, signal: AbortSignal.timeout(60_000), cache: "no-store" });
  } catch (e) {
    const delai = e instanceof Error && e.name === "TimeoutError";
    throw new ErreurSource(delai ? `${site} n'a pas répondu à temps` : `${site} est injoignable`);
  }
  if (r.status === 401 || r.status === 403) throw new ErreurSource(`${site} refuse l'accès (${r.status})`);
  if (r.status === 429) throw new ErreurSource(`${site} : trop de demandes, réessaie plus tard`);
  if (!r.ok && r.status !== 304 && r.status !== 404) throw new ErreurSource(`${site} a répondu ${r.status}`);
  return r;
}

/** null si la réponse échoue ou tarde : une information secondaire ne doit pas bloquer une page. */
export const siRapide = <T>(travail: Promise<T>, delai = 5000): Promise<T | null> =>
  Promise.race([travail.catch(() => null), new Promise<null>((r) => setTimeout(r, delai, null).unref())]);

export async function lireCorps(r: Response, site: string): Promise<string> {
  try {
    return await r.text();
  } catch {
    throw new ErreurSource(`Le téléchargement depuis ${site} a été interrompu`);
  }
}

export async function lireJson(r: Response, site: string): Promise<unknown> {
  const texte = await lireCorps(r, site);
  try {
    return JSON.parse(texte);
  } catch {
    throw new ErreurSource(`La réponse de ${site} est illisible`);
  }
}

/** Écrit un fichier d'un seul coup : une coupure ne laisse jamais de fichier à moitié écrit. */
export function ranger(chemin: string, contenu: string | Uint8Array) {
  mkdirSync(path.dirname(chemin), { recursive: true });
  const temporaire = `${chemin}.${process.pid}.tmp`;
  writeFileSync(temporaire, contenu);
  renameSync(temporaire, chemin);
}

/**
 * Copie locale des fichiers téléchargés. Un fichier n'est téléchargé que s'il a changé
 * depuis la version `etag`, et n'est rangé qu'une fois lu sans erreur.
 */
export function cache(dossier: string, requete: Requete = reseau) {
  const chemin = (url: string) => path.join(dossier, path.basename(new URL(url).pathname));
  return {
    async actualiser<T>(url: string, etag: string | null, lire: (texte: string) => T) {
      const connu = etag !== null && existsSync(chemin(url));
      const r = await demander(url, requete, connu ? { "If-None-Match": etag } : {});
      if (r.status === 304) return { modifie: false as const };
      if (!r.ok) throw new ErreurSource(`Fichier introuvable : ${url}`);
      const texte = await lireCorps(r, new URL(url).hostname);
      const contenu = lire(texte);
      ranger(chemin(url), texte);
      return { modifie: true as const, contenu, etag: r.headers.get("etag") };
    },
    lire<T>(url: string, lire: (texte: string) => T): T | null {
      return existsSync(chemin(url)) ? lire(readFileSync(chemin(url), "utf8")) : null;
    },
  };
}

export type Cache = ReturnType<typeof cache>;
