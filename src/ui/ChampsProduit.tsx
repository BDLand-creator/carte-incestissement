import { centiemesEnTexte } from "#core/argent.ts";
import { LANGUES, LICENCES, TYPES } from "#core/types.ts";
import type { Produit } from "#db/schema.ts";
import { Champ, Montant, Selection } from "./Formulaire.tsx";

export function ChampsProduit({ produit: p }: { produit?: Produit }) {
  return (
    <>
      <Champ nom="nom" label="Nom" defaultValue={p?.nom} large autoFocus={!p} />
      <Selection nom="licence" label="Licence" options={LICENCES} defaultValue={p?.licence} />
      <Champ nom="extension" label="Extension" defaultValue={p?.extension} aide="Facultatif" />
      <Selection nom="type" label="Type" options={TYPES} defaultValue={p?.type} />
      <Selection
        nom="langue"
        label="Langue"
        options={LANGUES}
        defaultValue={p?.langue}
        aide="Chaque langue est un produit distinct. Ignoré pour le Lego."
      />
      <Champ nom="dateSortie" label="Date de sortie" type="date" defaultValue={p?.dateSortie ?? ""} aide="Facultatif" />
      <Montant nom="prixPublic" label="Prix public (€)" defaultValue={centiemesEnTexte(p?.prixPublic)} aide="Facultatif" />
    </>
  );
}
