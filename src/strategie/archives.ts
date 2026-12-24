import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { demander, ErreurSource, ranger, reseau, type Requete } from "../sources/telechargement.ts";

/**
 * Archives quotidiennes des prix TCGplayer, conservées par TCGCSV depuis le 8 février 2024.
 * Elles ne changent jamais : TCGCSV demande de ne pas télécharger deux fois la même.
 */

export const PREMIERE = "2024-02-08";

/** Une archive par trimestre suffit pour juger des années, et ménage leur serveur. */
export function datesArchives(jour: string): string[] {
  const dates = [PREMIERE];
  for (let annee = 2024; ; annee++)
    for (const mois of ["01", "04", "07", "10"]) {
      const date = `${annee}-${mois}-01`;
      if (date >= jour) return dates;
      if (date > PREMIERE) dates.push(date);
    }
}

export async function telechargerArchive(date: string, dossier: string, requete: Requete = reseau): Promise<Uint8Array> {
  const nom = `prices-${date}.ppmd.7z`;
  const chemin = path.join(dossier, nom);
  if (existsSync(chemin)) return readFileSync(chemin);
  const r = await demander(`https://tcgcsv.com/archive/tcgplayer/${nom}`, requete);
  if (!r.ok) throw new ErreurSource(`L'archive des prix du ${date} est introuvable`);
  let octets: Uint8Array;
  try {
    octets = new Uint8Array(await r.arrayBuffer());
  } catch {
    throw new ErreurSource("Le téléchargement de l'historique a été interrompu");
  }
  ranger(chemin, octets);
  return octets;
}

const schemaPrix = z.object({ results: z.array(z.object({ productId: z.number().int(), marketPrice: z.number().nullish() })) });

/** Prix des ventes récentes par produit, en centimes de dollar. */
export async function lireArchive(octets: Uint8Array, date: string, categories: number[]): Promise<Map<number, number>> {
  // Chargé à l'usage : le module pèse près de 2 Mo.
  const { default: SevenZip } = await import("7z-wasm");
  const z7 = await SevenZip({ print: () => {}, printErr: () => {} });
  const prix = new Map<number, number>();
  try {
    z7.FS.writeFile("archive.7z", octets);
    z7.callMain(["x", "archive.7z", "-osortie", "-y", ...categories.map((c) => `${date}/${c}`)]);
    const presentes = new Set(z7.FS.readdir(`sortie/${date}`));
    for (const c of categories.filter((x) => presentes.has(String(x))))
      for (const groupe of z7.FS.readdir(`sortie/${date}/${c}`)) {
        if (groupe.startsWith(".")) continue;
        const texte = z7.FS.readFile(`sortie/${date}/${c}/${groupe}/prices`, { encoding: "utf8" });
        for (const p of schemaPrix.parse(JSON.parse(texte)).results)
          if (p.marketPrice) prix.set(p.productId, Math.round(p.marketPrice * 100));
      }
  } catch {
    throw new ErreurSource(`L'archive des prix du ${date} est illisible`);
  }
  if (!prix.size) throw new ErreurSource(`L'archive des prix du ${date} est vide`);
  return prix;
}
