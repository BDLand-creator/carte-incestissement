import { lireProduit } from "#catalogue/produits.ts";
import type { Langue } from "#core/types.ts";
import { LANGUES } from "#core/types.ts";
import { base } from "#db/client.ts";
import type { LangueCarte } from "#sources/tcgdex.ts";
import { trouver } from "./trouver.ts";

const { aucune: _, ...LANGUES_CARTES } = LANGUES;
export { LANGUES_CARTES };

const estLangue = (l: unknown): l is Exclude<Langue, "aucune"> => typeof l === "string" && l in LANGUES_CARTES;

/** Paramètres d'adresse communs aux pages du catalogue. `relier` : produit existant à relier. */
export function lireRecherche(params: Record<string, string | string[] | undefined>) {
  const produit = params.relier === undefined ? null : trouver(params.relier, (id) => lireProduit(base(), id));
  const demandee = [params.langue ?? produit?.langue].flat()[0];
  const langue: LangueCarte = estLangue(demandee) ? demandee : "fr";
  return {
    q: ([params.q].flat()[0] ?? "").trim().slice(0, 100),
    genre: [params.genre].flat()[0] === "carte" ? ("carte" as const) : ("scelle" as const),
    langue,
    produit,
  };
}
