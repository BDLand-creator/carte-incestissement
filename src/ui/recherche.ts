import { lireProduit } from "#catalogue/produits.ts";
import { LANGUES, type LangueCarte, type Licence } from "#core/types.ts";
import { base } from "#db/client.ts";
import { LICENCES_CARDMARKET } from "#sources/cardmarket.ts";
import { trouver } from "./trouver.ts";

const { aucune: _, ...LANGUES_CARTES } = LANGUES;
export { LANGUES_CARTES };

const estLangue = (l: unknown): l is LangueCarte => typeof l === "string" && l in LANGUES_CARTES;

/** Paramètres d'adresse communs aux pages du catalogue. `relier` : produit existant à relier. */
export function lireRecherche(params: Record<string, string | string[] | undefined>) {
  const produit = params.relier === undefined ? null : trouver(params.relier, (id) => lireProduit(base(), id));
  const demandee = [params.langue ?? produit?.langue].flat()[0];
  const langue: LangueCarte = estLangue(demandee) ? demandee : "fr";
  const licence: Licence =
    LICENCES_CARDMARKET.find((l) => l === (produit?.licence ?? [params.licence].flat()[0])) ?? "pokemon";
  return {
    licence,
    q: ([params.q].flat()[0] ?? "").trim().slice(0, 100),
    genre: [params.genre].flat()[0] === "carte" ? ("carte" as const) : ("scelle" as const),
    langue,
    produit,
  };
}
