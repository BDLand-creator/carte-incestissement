import { centiemesEnTexte } from "#core/argent.ts";
import { aujourdhui } from "#core/dates.ts";
import { ETATS, type TypeProduit } from "#core/types.ts";
import type { Possession } from "#db/schema.ts";
import { Champ, Montant, Selection } from "./Formulaire.tsx";

export const etatParDefaut = (type: TypeProduit) =>
  type === "carte" || type === "minifig" ? "a-la-piece" : "scelle";

export function ChampsPossession({ possession: o, type }: { possession?: Possession; type: TypeProduit }) {
  return (
    <>
      <Champ nom="quantite" label="Quantité" inputMode="numeric" defaultValue={o?.quantite ?? 1} />
      <Selection nom="etat" label="État" options={ETATS} defaultValue={o?.etat ?? etatParDefaut(type)} />
      <Montant
        nom="prixAchat"
        label="Prix d'achat à l'unité (€)"
        defaultValue={centiemesEnTexte(o?.prixAchat)}
        aide="Laisse vide si tu ne le connais plus"
      />
      <Montant
        nom="frais"
        label="Frais d'achat (€)"
        defaultValue={o ? centiemesEnTexte(o.frais) : ""}
        aide="Port et commissions, pour toute la quantité"
      />
      <Champ
        nom="dateAchat"
        label="Date d'achat"
        type="date"
        max={aujourdhui()}
        defaultValue={o ? (o.dateAchat ?? "") : aujourdhui()}
      />
      <Champ nom="vendeur" label="Vendeur" defaultValue={o?.vendeur} />
      <Champ nom="stockage" label="Lieu de stockage" defaultValue={o?.stockage} />
    </>
  );
}
