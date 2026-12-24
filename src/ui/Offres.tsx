"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { afficherEuros } from "#core/argent.ts";
import type { Produit } from "#db/schema.ts";
import type { OffreSignalee, Resultat, ResultatRecherche } from "#offres/index.ts";
import { coutTotal, filtrer, type FiltresOffres } from "#offres/regles.ts";
import type { PageWeb } from "#offres/types.ts";

const LANGUES = { fr: "Français", en: "Anglais", ja: "Japonais", autre: "Autre langue" };
const pays = new Intl.DisplayNames("fr", { type: "region" });
const nomPays = (code: string) => {
  try {
    return pays.of(code) ?? code;
  } catch {
    return code;
  }
};

function Annonces({ offres }: { offres: OffreSignalee[] }) {
  return (
    <div className="defile">
      <table className="annonces">
        <thead>
          <tr>
            <th>Annonce</th>
            <th>Vendeur</th>
            <th>État</th>
            <th>Langue</th>
            <th className="nombre">Coût total</th>
          </tr>
        </thead>
        <tbody>
          {offres.map((o) => {
            const total = coutTotal(o);
            const v = o.vendeur;
            return (
              <tr key={o.id}>
                <td>
                  <a href={o.url} target="_blank" rel="noreferrer">
                    {o.titre}
                  </a>
                  {o.risques.length > 0 && (
                    <ul className="risques">
                      {o.risques.map((r) => (
                        <li key={r}>⚠ {r}</li>
                      ))}
                    </ul>
                  )}
                </td>
                <td>
                  {v.nom || "Nom inconnu"}
                  <small>
                    {[
                      v.pays ? nomPays(v.pays) : "Pays inconnu",
                      v.professionnel === null ? "" : v.professionnel ? "professionnel" : "particulier",
                      v.evaluations === null ? "note inconnue" : v.evaluations === 0 ? "aucun avis" : `${v.positives?.toLocaleString("fr-FR") ?? "?"} % positifs sur ${v.evaluations.toLocaleString("fr-FR")} avis`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </small>
                </td>
                <td>{o.etat || <span className="inconnu">non précisé</span>}</td>
                <td>
                  {o.langue ? LANGUES[o.langue] : <span className="inconnu">non précisée</span>}
                  {o.langueDuTitre && <small>lue dans le titre</small>}
                </td>
                <td className="nombre">
                  <strong>{afficherEuros(total.montant)}</strong>
                  <small>
                    prix {afficherEuros(o.prix)}
                    {o.prixOrigine && ` (${o.prixOrigine})`}
                  </small>
                  <small>{o.port === null ? "+ port inconnu" : `port ${o.port ? afficherEuros(o.port) : "gratuit"}`}</small>
                  {o.frais === null && <small>+ frais acheteur à vérifier</small>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Bloc<T>({ titre, note, r, children }: { titre: string; note: string; r: Resultat<T>; children: (trouves: T[]) => ReactNode }) {
  return (
    <section className="carte">
      <h2>{titre}</h2>
      {r.etat === "sans-cle" && (
        <p>
          Pas interrogé : il manque <code>{r.manque.join(", ")}</code>. <Link href="/reglages#sites">Voir les réglages</Link>
        </p>
      )}
      {r.etat === "erreur" && (
        <p className="erreur" role="alert">
          {r.message}
        </p>
      )}
      {r.etat === "ok" && (
        <>
          <p className="note">{note}</p>
          {children(r.trouves)}
        </>
      )}
    </section>
  );
}

export function Offres({ produit, chercher }: { produit: Produit; chercher: () => Promise<ResultatRecherche | null> }) {
  const [etat, lancer, enCours] = useActionState<{ r?: ResultatRecherche; erreur?: string }>(async () => {
    try {
      return { r: (await chercher()) ?? undefined };
    } catch {
      return { erreur: "La recherche n'a pas abouti. Réessaie." };
    }
  }, {});
  const [f, setF] = useState<FiltresOffres>({ langue: "mienne", pays: "tous", neuf: produit.type !== "carte" });
  const { r, erreur } = etat;

  const annonces = (trouves: OffreSignalee[]) => {
    const gardees = filtrer(trouves, produit, f);
    const cachees = trouves.length - gardees.length;
    return (
      <>
        {gardees.length ? <Annonces offres={gardees as OffreSignalee[]} /> : <p>Aucune annonce{trouves.length ? " avec ces filtres" : ""}.</p>}
        {cachees > 0 && (
          <p className="note">
            {cachees} annonce{cachees > 1 ? "s" : ""} cachée{cachees > 1 ? "s" : ""} par les filtres.
          </p>
        )}
      </>
    );
  };

  return (
    <>
      <section className="carte">
        <h2>Comparer les annonces</h2>
        <form action={lancer} className="rangee">
          <button type="submit" className="principal" disabled={enCours}>
            {enCours ? "Recherche en cours…" : "Chercher le meilleur prix"}
          </button>
          <span role="status" className={erreur ? "erreur" : undefined}>
            {erreur ?? (r && !enCours && `Relevé le ${new Date(r.moment).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}`)}
          </span>
        </form>
        {r && (
          <div className="rangee">
            {produit.langue !== "aucune" && (
              <label className="case">
                <input type="checkbox" checked={f.langue === "toutes"} onChange={(e) => setF({ ...f, langue: e.target.checked ? "toutes" : "mienne" })} />
                Montrer les autres langues
              </label>
            )}
            <label className="case">
              <input type="checkbox" checked={f.neuf} onChange={(e) => setF({ ...f, neuf: e.target.checked })} />
              Cacher les occasions
            </label>
            <label className="case">
              Pays du vendeur
              <select value={f.pays} onChange={(e) => setF({ ...f, pays: e.target.value as FiltresOffres["pays"] })}>
                <option value="tous">Tous</option>
                <option value="FR">France</option>
                <option value="ES">Espagne</option>
                <option value="UE">Union européenne</option>
              </select>
            </label>
          </div>
        )}
        <p className="note">Les résultats ne sont pas enregistrés : relance la recherche pour les revoir.</p>
      </section>
      {r && (
        <>
          <Bloc titre="CardTrader" note="CardTrader ne donne ni le port ni ses frais dans cette liste : vérifie le total dans le panier." r={r.cardtrader}>
            {annonces}
          </Bloc>
          <Bloc titre="eBay" note="Annonces à prix fixe de France et d'Espagne, livrables chez toi, du coût total le plus bas au plus haut." r={r.ebay}>
            {annonces}
          </Bloc>
          <Bloc<PageWeb>
            titre="Ailleurs sur le web"
            note="Pages trouvées par Brave : boutiques, Leboncoin, Vinted, Wallapop. Elles peuvent être anciennes, et un prix lu dans un extrait n'est pas vérifié."
            r={r.web}
          >
            {(pages) =>
              pages.length ? (
                <ul className="choix">
                  {pages.map((w) => (
                    <li key={w.url}>
                      <a href={w.url} target="_blank" rel="noreferrer">
                        {w.titre}
                      </a>
                      {w.prix !== null && <> · {afficherEuros(w.prix)}, à vérifier</>}
                      <small>
                        {w.site}
                        {w.extrait && ` · ${w.extrait}`}
                      </small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Aucune page trouvée.</p>
              )
            }
          </Bloc>
        </>
      )}
    </>
  );
}
