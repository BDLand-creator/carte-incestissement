import { afficherEcart, INCONNU } from "#core/argent.ts";
import { BASES, type PrixRetenu } from "#core/calculs.ts";
import { afficherDate } from "#core/dates.ts";

/** Écart signé : le signe porte l'information, la couleur la renforce. */
export function Ecart({ centimes }: { centimes: number | null }) {
  const ton = centimes === null ? "inconnu" : centimes > 0 ? "hausse" : centimes < 0 ? "baisse" : "";
  return <span className={ton}>{afficherEcart(centimes)}</span>;
}

export const Inconnu = () => <span className="inconnu">{INCONNU}</span>;

/** Origine d'un prix, affichée partout où le prix apparaît. */
export const Origine = ({ prix }: { prix: PrixRetenu }) => (
  <small>
    {prix.source}, {BASES[prix.base]}, {afficherDate(prix.date)}
  </small>
);
