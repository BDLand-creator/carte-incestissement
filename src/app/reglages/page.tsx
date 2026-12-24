import type { Metadata } from "next";
import { lireConfigEmail } from "#alertes/email.ts";
import { actionEmailTest, actionReglages } from "#app/actions.ts";
import { centiemesEnTexte } from "#core/argent.ts";
import { base } from "#db/client.ts";
import { lireReglages } from "#reglages/reglages.ts";
import { BoutonAction } from "#ui/BoutonAction.tsx";
import { Champ, Formulaire, Montant } from "#ui/Formulaire.tsx";

export const metadata: Metadata = { title: "Réglages" };

export default function Reglages() {
  const r = lireReglages(base());
  const { config, manque } = lireConfigEmail();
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

      <section className="carte" id="emails">
        <h2>Emails d&apos;alerte</h2>
        {config ? (
          <>
            <p>
              Envoyés par {config.adresse} à {config.destinataire}.
            </p>
            <BoutonAction action={actionEmailTest} libelle="Envoyer un email de test" attente="Envoi…" />
          </>
        ) : (
          <>
            <p>
              Pas encore configurés. Il manque {manque.join(" et ")} dans le fichier <code>.env</code>.
            </p>
            <ol>
              <li>
                Active la{" "}
                <a href="https://myaccount.google.com/signinoptions/two-step-verification" target="_blank" rel="noreferrer">
                  validation en deux étapes
                </a>{" "}
                de ton compte Google.
              </li>
              <li>
                Crée un{" "}
                <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">
                  mot de passe d&apos;application
                </a>
                .
              </li>
              <li>
                Dans le dossier de l&apos;appli, ouvre ou crée le fichier <code>.env</code> et ajoute ces deux lignes avec tes
                valeurs :
                <pre>{"GMAIL_ADRESSE=toi@gmail.com\nGMAIL_MOT_DE_PASSE=abcd efgh ijkl mnop"}</pre>
              </li>
              <li>Relance l&apos;appli, puis reviens ici envoyer un email de test.</li>
            </ol>
          </>
        )}
      </section>
    </>
  );
}
