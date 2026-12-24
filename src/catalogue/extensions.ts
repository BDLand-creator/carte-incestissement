import { and, eq, isNotNull } from "drizzle-orm";
import type { Licence } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import { catalogueCardmarket } from "../db/schema.ts";

/** Édition précisée par Cardmarket à la fin du nom. */
const EDITION = /\s*\((Non-English|Japanese|OCG|Asia[^)]*|Pre-Errata)\)/g;

/** « Romance Dawn Booster Box (Non-English) » : extension Romance Dawn, édition Non-English. */
function decomposer(nom: string) {
  const edition = [...nom.matchAll(EDITION)].map((m) => m[1]!).join(", ");
  const racine = /^(.+?)(?: Sleeved| Special Edition| Hobby)? Booster(?: Box)?$/.exec(nom.replace(EDITION, "").trim());
  return racine ? { nom: racine[1]!, edition } : null;
}

/** Nom d'une extension d'après ses produits scellés. null si rien de sûr n'en ressort. */
export function nommerExtension(produits: string[]): string | null {
  const trouves = produits.flatMap((p) => decomposer(p) ?? []);
  const court = trouves.map((t) => t.nom).sort((a, b) => a.length - b.length)[0];
  if (court === undefined) {
    // Un deck, un coffret : l'extension porte le nom de son seul produit.
    return new Set(produits).size === 1 ? produits[0]! : null;
  }
  // « Romance Dawn Box Promotion » accompagne « Romance Dawn ». Un nom sans rapport rend le résultat douteux.
  if (!trouves.every((t) => t.nom.toLowerCase().startsWith(court.toLowerCase()))) return null;
  const editions = [...new Set(trouves.filter((t) => t.nom === court).map((t) => t.edition))].sort();
  return editions.includes("") ? court : `${court} (${editions.join(" / ")})`;
}

/** Cardmarket ne publie que le numéro des extensions : leur nom est déduit du scellé. */
export function nomsExtensions(db: Db, licence: Licence) {
  const t = catalogueCardmarket;
  const lignes = db
    .select({ nom: t.nom, extension: t.extension })
    .from(t)
    .where(and(eq(t.licence, licence), eq(t.genre, "scelle"), isNotNull(t.extension)))
    .all();
  const parExtension = Map.groupBy(lignes, (l) => l.extension!);
  return (id: number | null) => {
    const produits = id === null ? undefined : parExtension.get(id);
    return (produits && nommerExtension(produits.map((p) => p.nom))) ?? (id === null ? "" : `Extension n° ${id}`);
  };
}
