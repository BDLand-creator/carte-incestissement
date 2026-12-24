import Link from "next/link";
import type { Filtres as F } from "#catalogue/produits.ts";
import { LANGUES, LICENCES, TYPES } from "#core/types.ts";

const LISTES = [
  ["licence", "Toutes les licences", LICENCES],
  ["type", "Tous les types", TYPES],
  ["langue", "Toutes les langues", LANGUES],
] as const;

/** Une valeur répétée dans l'adresse (?q=a&q=b) arrive sous forme de tableau. */
export function lireFiltres(params: Record<string, string | string[] | undefined>): F {
  const un = (k: string) => [params[k]].flat()[0] || undefined;
  return { q: un("q"), licence: un("licence"), type: un("type"), langue: un("langue") };
}

export function Filtres({ page, valeurs }: { page: string; valeurs: F }) {
  const actifs = Object.values(valeurs).some(Boolean);
  return (
    <form action={page} className="filtres" role="search" key={JSON.stringify(valeurs)}>
      <input type="search" name="q" defaultValue={valeurs.q} placeholder="Nom ou extension" aria-label="Rechercher" />
      {LISTES.map(([nom, tous, dico]) => (
        <select key={nom} name={nom} defaultValue={valeurs[nom] ?? ""} aria-label={tous}>
          <option value="">{tous}</option>
          {Object.entries(dico).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      ))}
      <button type="submit">Filtrer</button>
      {actifs && <Link href={page}>Tout afficher</Link>}
    </form>
  );
}
