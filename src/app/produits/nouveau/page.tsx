import type { Metadata } from "next";
import { actionProduit } from "#app/actions.ts";
import { ChampsProduit } from "#ui/ChampsProduit.tsx";
import { Formulaire } from "#ui/Formulaire.tsx";

export const metadata: Metadata = { title: "Créer un produit" };

export default function NouveauProduit() {
  return (
    <>
      <h1>Créer un produit</h1>
      <section className="carte">
        <Formulaire action={actionProduit.bind(null, null)} bouton="Créer le produit">
          <ChampsProduit />
        </Formulaire>
      </section>
    </>
  );
}
