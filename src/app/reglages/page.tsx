import type { Metadata } from "next";
import { actionReglages } from "#app/actions.ts";
import { centiemesEnTexte } from "#core/argent.ts";
import { base } from "#db/client.ts";
import { lireReglages } from "#reglages/reglages.ts";
import { Champ, Formulaire, Montant } from "#ui/Formulaire.tsx";

export const metadata: Metadata = { title: "Réglages" };

export default function Reglages() {
  const r = lireReglages(base());
  return (
    <>
      <h1>Réglages</h1>
      <section className="carte">
        <h2>Frais de vente</h2>
        <p>
          Ils servent à calculer la plus-value nette, qui reste inconnue tant que les trois ne sont pas remplis. Mets 0
          si un frais ne s&apos;applique pas, par exemple si l&apos;acheteur paie le port.
        </p>
        <Formulaire action={actionReglages} bouton="Enregistrer">
          <Champ
            nom="commission"
            label="Commission de la plateforme (%)"
            inputMode="decimal"
            defaultValue={centiemesEnTexte(r.commission)}
          />
          <Montant nom="port" label="Port par article (€)" defaultValue={centiemesEnTexte(r.port)} />
          <Montant nom="emballage" label="Emballage par article (€)" defaultValue={centiemesEnTexte(r.emballage)} />
        </Formulaire>
      </section>
    </>
  );
}
