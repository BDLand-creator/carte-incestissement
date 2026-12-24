import type { Metadata } from "next";
import Link from "next/link";
import { actionActualiserStrategie } from "#app/actions.ts";
import { afficherEuros, lireEuros } from "#core/argent.ts";
import { afficherDate } from "#core/dates.ts";
import { sansAccents } from "#core/texte.ts";
import { EDITIONS, LICENCES, type Licence } from "#core/types.ts";
import { base } from "#db/client.ts";
import { dollarEnEuro } from "#sources/taux.ts";
import { afficherRapport, NIVEAUX, PART_DISPLAY, PART_LICENCE, periode, repartir, type Niveau } from "#strategie/estimation.ts";
import {
  avancement,
  classerDisplays,
  erreursStrategie,
  LICENCES_STRATEGIE,
  licencesConnues,
  licencesPretes,
  sansHistorique,
  type LigneDisplay,
} from "#strategie/index.ts";
import { Inconnu } from "#ui/Affichage.tsx";
import { Actualisation } from "#ui/Actualisation.tsx";
import { BoutonAction } from "#ui/BoutonAction.tsx";

export const metadata: Metadata = { title: "Stratégie" };

const PAGE = 40;
const part = (n: number) => `${Math.round(n * 100)} %`;

function Edition({ l }: { l: LigneDisplay }) {
  if (l.edition) return <>{EDITIONS[l.edition]}</>;
  return l.estimation.editionSupposee ? (
    <>
      Sans doute arrêtée<small>d&apos;après son âge, à confirmer</small>
    </>
  ) : (
    <Inconnu />
  );
}

function Historique({ l }: { l: Pick<LigneDisplay, "estimation"> }) {
  const h = l.estimation.historique;
  if (!h) return <Inconnu />;
  return (
    <>
      {afficherRapport(h.rapport)}
      <small>
        {periode(h)}
        {h.depuisSortie && ", depuis la sortie"}
      </small>
    </>
  );
}

export default async function Strategie({ searchParams }: PageProps<"/strategie">) {
  const params = await searchParams;
  const un = (k: string) => [params[k]].flat()[0]?.trim() ?? "";
  const enCours = avancement();
  const connues = licencesConnues(base());
  const pretes = licencesPretes(base());
  const manquantes = LICENCES_STRATEGIE.filter((l) => !pretes.includes(l));
  const erreurs = erreursStrategie();

  const dollar = connues.length ? await dollarEnEuro() : null;
  const licence = connues.find((l) => l === un("licence")) ?? "";
  const niveau = un("niveau") in NIVEAUX ? (un("niveau") as Niveau) : "";
  const q = un("q");
  const saisi = un("budget");
  const budget = saisi ? lireEuros(saisi) : null;
  const toutes = classerDisplays(base(), dollar);
  const deLicence = toutes.filter((l) => !licence || l.licence === licence);
  const lignes = deLicence.filter(
    (l) => (!niveau || l.estimation.niveau === niveau) && sansAccents(q).split(/\s+/).every((m) => sansAccents(l.nom).includes(m)),
  );
  const visibles = un("tout") ? lignes : lignes.slice(0, PAGE);
  const plan = budget ? repartir(deLicence, budget) : null;
  const reste = sansHistorique(base(), licence ? [licence] : connues);
  const lienTout = `/strategie?${new URLSearchParams({ budget: saisi, licence, niveau, q, tout: "1" })}`;

  return (
    <>
      <h1>Displays à acheter</h1>
      {(enCours || manquantes.length > 0 || erreurs.length > 0) && (
        <section className="carte">
          <h2>Historique des ventes</h2>
          {enCours ? (
            <p role="status">
              Téléchargement en cours. {LICENCES[enCours.licence]} : {enCours.etape}.
              <Actualisation />
            </p>
          ) : (
            <>
              {manquantes.length > 0 && (
                <>
                  <p>
                    À télécharger pour {manquantes.map((l) => LICENCES[l]).join(", ")} : environ 40 Mo en tout la première fois, puis une archive
                    par trimestre.
                  </p>
                  <div className="rangee">
                    <BoutonAction action={actionActualiserStrategie.bind(null, null)} libelle="Tout télécharger" attente="Lancement…" />
                    {manquantes.map((l) => (
                      <BoutonAction key={l} action={actionActualiserStrategie.bind(null, l)} libelle={LICENCES[l]} attente="Lancement…" />
                    ))}
                  </div>
                </>
              )}
              {erreurs.map((e) => (
                <p key={e} className="erreur" role="alert">
                  {e}
                </p>
              ))}
            </>
          )}
        </section>
      )}

      {connues.length > 0 && (
        <>
          <section className="carte">
            <h2>Répartir un budget</h2>
            <form action="/strategie" className="filtres" key={`${saisi}/${licence}`}>
              <input name="budget" defaultValue={saisi} inputMode="decimal" placeholder="Budget en euros" aria-label="Budget en euros" />
              <select name="licence" defaultValue={licence} aria-label="Licence">
                <option value="">Toutes les licences</option>
                {connues.map((l: Licence) => (
                  <option key={l} value={l}>
                    {LICENCES[l]}
                  </option>
                ))}
              </select>
              <button type="submit" className="principal">
                Proposer
              </button>
            </form>
            {saisi && !budget && <p className="erreur">Montant en euros attendu, par exemple 500</p>}
            {plan &&
              (plan.achats.length === 0 ? (
                <p>Aucune display de priorité haute ou moyenne ne rentre dans ce budget.</p>
              ) : (
                <>
                  <div className="defile">
                    <table>
                      <thead>
                        <tr>
                          <th>Display</th>
                          <th className="nombre">Ventes américaines</th>
                          <th className="nombre">Quantité</th>
                          <th className="nombre">Prix unitaire</th>
                          <th className="nombre">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {plan.achats.map(({ ligne: l, quantite }) => (
                          <tr key={l.id}>
                            <td>
                              <Link href={`/strategie/${l.id}`}>{l.nom}</Link>
                              <small>
                                {LICENCES[l.licence]}, priorité {NIVEAUX[l.estimation.niveau].toLowerCase()}, confiance {l.estimation.confiance}
                              </small>
                            </td>
                            <td className="nombre">
                              <Historique l={l} />
                            </td>
                            <td className="nombre">{quantite}</td>
                            <td className="nombre">{afficherEuros(l.prix)}</td>
                            <td className="nombre">{afficherEuros(l.prix * quantite)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p>
                    Total : {afficherEuros(plan.total)}. Reste {afficherEuros(plan.reste)} pour le port, non compris.
                  </p>
                  <p className="note">
                    {plan.concentre
                      ? "Budget trop petit pour répartir : une seule display, la mieux classée qui rentre."
                      : `Au plus ${part(PART_DISPLAY)} du budget par display et ${part(PART_LICENCE)} par licence.`}{" "}
                    Prix de tendance Cardmarket, toutes langues : cherche une annonce dans ta langue avant de décider.
                  </p>
                </>
              ))}
          </section>

          <section className="carte">
            <h2>Classement</h2>
            <p>
              La priorité vient de ce qu&apos;ont fait, un an plus tard, les displays de la même licence au même âge. Les seules ventes passées
              accessibles sont américaines, éditions anglaises, depuis février 2024. Cette période a été très favorable, surtout pour One Piece,
              Dragon Ball et Pokémon : ne compte pas sur les mêmes hausses.
            </p>
            {dollar === null && (
              <p className="erreur">Taux de change indisponible : les écarts douteux entre prix européens et américains ne sont pas signalés.</p>
            )}
            <form action="/strategie" className="filtres" role="search" key={`${q}/${niveau}/${licence}`}>
              <input type="hidden" name="budget" value={saisi} />
              <input type="hidden" name="licence" value={licence} />
              <input type="search" name="q" defaultValue={q} placeholder="Nom anglais" aria-label="Rechercher une display" />
              <select name="niveau" defaultValue={niveau} aria-label="Priorité">
                <option value="">Toutes les priorités</option>
                {Object.entries(NIVEAUX).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button type="submit">Filtrer</button>
            </form>
            <div className="defile">
              <table>
                <thead>
                  <tr>
                    <th>Display</th>
                    <th>Priorité</th>
                    <th>Édition</th>
                    <th className="nombre">Prix actuel</th>
                    <th className="nombre">Depuis le prix de départ</th>
                    <th className="nombre">Ventes américaines</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((l) => {
                    const e = l.estimation;
                    return (
                      <tr key={l.id}>
                        <td>
                          <Link href={`/strategie/${l.id}`}>{l.nom}</Link>
                          <small>
                            {LICENCES[l.licence]}
                            {l.suivi.sortie && `, sortie américaine le ${afficherDate(l.suivi.sortie)}`}
                          </small>
                          <details>
                            <summary>Pourquoi</summary>
                            <ul>
                              {e.raisons.map((r) => (
                                <li key={r}>{r}</li>
                              ))}
                            </ul>
                          </details>
                        </td>
                        <td>
                          {NIVEAUX[e.niveau]}
                          {e.niveau !== "inconnue" && <small>confiance {e.confiance}</small>}
                        </td>
                        <td>
                          <Edition l={l} />
                        </td>
                        <td className="nombre">{l.prix === null ? <Inconnu /> : afficherEuros(l.prix)}</td>
                        <td className="nombre">
                          {e.depuisDepart !== null ? (
                            <>
                              {afficherRapport(e.depuisDepart)}
                              <small>départ {afficherEuros(l.prixDepart!)}, saisi</small>
                            </>
                          ) : (
                            <>
                              <Inconnu />
                              <small>
                                <Link href={`/strategie/${l.id}`}>saisir le prix de départ</Link>
                              </small>
                            </>
                          )}
                        </td>
                        <td className="nombre">
                          <Historique l={l} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {lignes.length === 0 && <p>Aucune display avec ces filtres.</p>}
            {visibles.length < lignes.length && (
              <p>
                <Link href={lienTout}>Afficher les {lignes.length} displays</Link>
              </p>
            )}
            <p className="note">
              {reste} fiches Cardmarket ne sont pas classées : éditions japonaises, chinoises ou coréennes, cartons, lots, ou displays dont le nom
              ne correspond à aucun produit américain. Ce classement est indicatif et ne constitue pas un conseil financier.
            </p>
          </section>
        </>
      )}
    </>
  );
}
