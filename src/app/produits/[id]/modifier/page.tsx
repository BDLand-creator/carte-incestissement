import type { Metadata } from "next";
import { actionProduit } from "#app/actions.ts";
import { lireProduit } from "#catalogue/produits.ts";
import { base } from "#db/client.ts";
import { ChampsProduit } from "#ui/ChampsProduit.tsx";
import { Formulaire } from "#ui/Formulaire.tsx";
import { trouver } from "#ui/trouver.ts";

export const metadata: Metadata = { title: "Modifier un produit" };

export default async function ModifierProduit({ params }: PageProps<"/produits/[id]/modifier">) {
  const p = trouver((await params).id, (id) => lireProduit(base(), id));
  return (
    <>
      <h1>Modifier {p.nom}</h1>
      <section className="carte">
        <Formulaire action={actionProduit.bind(null, p.id)} bouton="Enregistrer">
          <ChampsProduit produit={p} />
        </Formulaire>
      </section>
    </>
  );
}
