import type { Metadata } from "next";
import { actionModifierPossession } from "#app/actions.ts";
import { lirePossession } from "#collection/possessions.ts";
import { base } from "#db/client.ts";
import { ChampsPossession } from "#ui/ChampsPossession.tsx";
import { Formulaire } from "#ui/Formulaire.tsx";
import { trouver } from "#ui/trouver.ts";

export const metadata: Metadata = { title: "Modifier un article" };

export default async function ModifierPossession({ params }: PageProps<"/collection/[id]/modifier">) {
  const { possession, produit } = trouver((await params).id, (id) => lirePossession(base(), id));
  return (
    <>
      <h1>Modifier {produit.nom}</h1>
      <section className="carte">
        <Formulaire action={actionModifierPossession.bind(null, possession.id)} bouton="Enregistrer">
          <ChampsPossession possession={possession} type={produit.type} />
        </Formulaire>
      </section>
    </>
  );
}
