import type { Metadata } from "next";
import Link from "next/link";
import { actionChoisirScelle, actionDisplay } from "#app/actions.ts";
import { listerProduits } from "#catalogue/produits.ts";
import { afficherEuros, centiemesEnTexte } from "#core/argent.ts";
import { afficherDate } from "#core/dates.ts";
import { EDITIONS, LANGUES, LICENCES, type LangueCarte } from "#core/types.ts";
import { base } from "#db/client.ts";
import { pageCardmarket } from "#sources/cardmarket.ts";
import { dollarEnEuro } from "#sources/taux.ts";
import { afficherRapport, NIVEAUX } from "#strategie/estimation.ts";
import { classerDisplays } from "#strategie/index.ts";
import { Inconnu } from "#ui/Affichage.tsx";
import { BoutonAction } from "#ui/BoutonAction.tsx";
import { Formulaire, Montant, Selection } from "#ui/Formulaire.tsx";
import { trouver } from "#ui/trouver.ts";

export const metadata: Metadata = { title: "Potentiel d'une display" };

const dollars = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD" });
const EDITIONS_CHOIX = { inconnue: "Je ne sais pas", ...EDITIONS };

export default async function FicheDisplay({ params }: PageProps<"/strategie/[id]">) {
  const dollar = await dollarEnEuro();
  const l = trouver((await params).id, (id) => classerDisplays(base(), dollar).find((x) => x.id === id));
  const e = l.estimation;
  const suivis = listerProduits(base()).filter((p) => p.identifiantsExternes.cardmarket?.id === l.id);
  const { points } = l.suivi;
  const max = Math.max(...points.map((p) => p.montant));
  return (
    <>
      <div className="entete">
        <div className="identite">
          <h1>{l.nom}</h1>
          <p className="note">
            {LICENCES[l.licence]}
            {l.suivi.sortie && ` · sortie américaine le ${afficherDate(l.suivi.sortie)}`} ·{" "}
            <a href={pageCardmarket(l.licence, l.id)} target="_blank" rel="noreferrer">
              fiche Cardmarket
            </a>
          </p>
        </div>
        <Link href="/strategie">Retour au classement</Link>
      </div>

      <section className="carte">
        <h2>Potentiel</h2>
        <div className="chiffres">
          <div>
            <h3>Priorité</h3>
            <strong>{NIVEAUX[e.niveau]}</strong>
            <small>confiance {e.confiance}</small>
          </div>
          <div>
            <h3>Prix actuel</h3>
            <strong>{l.prix === null ? <Inconnu /> : afficherEuros(l.prix)}</strong>
            <small>Cardmarket, toutes langues, tendance</small>
          </div>
          <div>
            <h3>Depuis le prix de départ</h3>
            <strong>{e.depuisDepart === null ? <Inconnu /> : afficherRapport(e.depuisDepart)}</strong>
            {l.prixDepart !== null && <small>départ {afficherEuros(l.prixDepart)}, saisi</small>}
          </div>
        </div>
        <ul>
          {e.raisons.map((r) => (
            <li key={r}>{r}</li>
          ))}
          {e.groupe && (
            <li>
              Dans ce groupe, la moitié des displays a fait entre {afficherRapport(e.groupe.quartBas)} et {afficherRapport(e.groupe.quartHaut)} en
              un an
            </li>
          )}
        </ul>
        <p className="note">Constat sur le passé, avant frais de vente. Rien ne garantit la suite.</p>
      </section>

      <section className="carte">
        <h2>Ce que tu sais de cette display</h2>
        <Formulaire action={actionDisplay.bind(null, l.id)} bouton="Enregistrer">
          <Montant nom="prixDepart" label="Prix de départ (€)" aide="Prix public à la sortie" defaultValue={centiemesEnTexte(l.prixDepart)} />
          <Selection nom="edition" label="Édition" options={EDITIONS_CHOIX} defaultValue={l.edition ?? "inconnue"} />
        </Formulaire>
      </section>

      <section className="carte">
        <h2>Acheter</h2>
        {suivis.map((p) => (
          <p key={p.id}>
            <Link href={`/produits/${p.id}/offres`}>Chercher le meilleur prix en {LANGUES[p.langue].toLowerCase()}</Link>
          </p>
        ))}
        <div className="rangee">
          {(["fr", "en"] as LangueCarte[])
            .filter((langue) => !suivis.some((p) => p.langue === langue))
            .map((langue) => (
              <BoutonAction
                key={langue}
                action={actionChoisirScelle.bind(null, l.id, langue, null)}
                libelle={`Suivre en ${LANGUES[langue].toLowerCase()}`}
                attente="Ajout…"
              />
            ))}
        </div>
      </section>

      <section className="carte">
        <h2>Ventes américaines, un relevé par trimestre</h2>
        {points.length === 0 ? (
          <p>Aucun relevé.</p>
        ) : (
          <div className="defile">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th className="colonne-barre">Prix des ventes récentes</th>
                  <th className="nombre">Depuis le premier relevé</th>
                </tr>
              </thead>
              <tbody>
                {points.toReversed().map((p) => (
                  <tr key={p.date}>
                    <td>{afficherDate(p.date)}</td>
                    <td>
                      <div className="barre">
                        <span style={{ width: `${(p.montant / max) * 65}%` }} />
                        {dollars.format(p.montant / 100)}
                      </div>
                    </td>
                    <td className="nombre">{p === points[0] ? "" : afficherRapport(p.montant / points[0]!.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="note">Prix de marché TCGplayer de l&apos;édition anglaise, conservés par TCGCSV. Avant février 2024, aucune archive.</p>
      </section>
    </>
  );
}
