import type { Metadata } from "next";
import { lireConfigEmail } from "#alertes/email.ts";
import { actionEmailTest, actionLivraison, actionReglages } from "#app/actions.ts";
import { centiemesEnTexte } from "#core/argent.ts";
import { base } from "#db/client.ts";
import { clesManquantes } from "#offres/index.ts";
import { lireLivraison, lireReglages, PAYS } from "#reglages/reglages.ts";
import { BoutonAction } from "#ui/BoutonAction.tsx";
import { Champ, Formulaire, Montant, Selection } from "#ui/Formulaire.tsx";

export const metadata: Metadata = { title: "Réglages" };

const SITES = [
  {
    source: "cardtrader",
    nom: "CardTrader",
    lien: "https://www.cardtrader.com/en/docs/api/full/reference",
    aide: "Jeton à copier depuis les réglages de ton compte CardTrader.",
  },
  {
    source: "ebay",
    nom: "eBay",
    lien: "https://developer.ebay.com/my/keys",
    aide: "Compte développeur, puis clés de production. eBay peut refuser l'accès aux annonces.",
  },
  {
    source: "web",
    nom: "Recherche web (Brave)",
    lien: "https://api-dashboard.search.brave.com",
    aide: "Couvre les boutiques et les pages Leboncoin, Vinted et Wallapop connues de Brave. Une recherche consomme jusqu'à 6 requêtes.",
  },
] as const;

export default function Reglages() {
  const livraison = lireLivraison(base());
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

      <section className="carte" id="livraison">
        <h2>Livraison</h2>
        <p>eBay s&apos;en sert pour calculer le port et ne montrer que les annonces livrables chez toi.</p>
        <Formulaire action={actionLivraison} bouton="Enregistrer la livraison">
          <Selection nom="pays" label="Pays" options={PAYS} defaultValue={livraison.pays} />
          <Champ nom="codePostal" label="Code postal" inputMode="numeric" defaultValue={livraison.codePostal} />
        </Formulaire>
      </section>

      <section className="carte" id="sites">
        <h2>Sites interrogés pour le meilleur prix</h2>
        <p>
          Chaque clé est facultative et s&apos;ajoute au fichier <code>.env</code>. Relance l&apos;appli ensuite. Sans clé, les liens de
          recherche marchent quand même.
        </p>
        <div className="defile">
          <table>
            <thead>
              <tr>
                <th>Site</th>
                <th>État</th>
                <th>Où trouver la clé</th>
              </tr>
            </thead>
            <tbody>
              {SITES.map((s) => {
                const manque = clesManquantes(s.source);
                return (
                  <tr key={s.source}>
                    <td>{s.nom}</td>
                    <td>{manque.length ? <>Il manque <code>{manque.join(", ")}</code></> : "Clé présente"}</td>
                    <td>
                      <a href={s.lien} target="_blank" rel="noreferrer">
                        Page du site
                      </a>
                      <small>{s.aide}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
