import Link from "next/link";
import { actionSupprimerPossession } from "#app/actions.ts";
import { afficherEuros } from "#core/argent.ts";
import { afficherDate } from "#core/dates.ts";
import { ETATS, LANGUES, LICENCES } from "#core/types.ts";
import type { LigneValorisee } from "#tableau-de-bord/synthese.ts";
import { Ecart, Inconnu, Origine } from "./Affichage.tsx";
import { BoutonSupprimer } from "./BoutonSupprimer.tsx";
import { Vignette } from "./Vignette.tsx";

export function TableCollection({ lignes, sansProduit = false }: { lignes: LigneValorisee[]; sansProduit?: boolean }) {
  return (
    <div className="defile">
      <table>
        <thead>
          <tr>
            {!sansProduit && <th>Produit</th>}
            <th>État</th>
            <th className="nombre">Qté</th>
            <th>Achat</th>
            <th>Stockage</th>
            <th className="nombre">Investi</th>
            <th className="nombre">Valeur</th>
            <th className="nombre">Brute</th>
            <th className="nombre">Nette</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {lignes.map(({ possession: o, produit: p, bilan: b }) => (
            <tr key={o.id}>
              {!sansProduit && (
                <td>
                  <div className="avec-image">
                    <Vignette url={p.image} />
                    <span>
                      <Link href={`/produits/${p.id}`}>{p.nom}</Link>
                      <small>{[LICENCES[p.licence], p.extension, LANGUES[p.langue]].filter(Boolean).join(" · ")}</small>
                    </span>
                  </div>
                </td>
              )}
              <td>{ETATS[o.etat]}</td>
              <td className="nombre">{o.quantite}</td>
              <td>
                {o.dateAchat ? afficherDate(o.dateAchat) : <Inconnu />}
                {o.vendeur && <small>{o.vendeur}</small>}
              </td>
              <td>{o.stockage}</td>
              <td className="nombre">{b.investi === null ? <Inconnu /> : afficherEuros(b.investi)}</td>
              <td className="nombre">
                {b.valeur === null ? <Inconnu /> : afficherEuros(b.valeur)}
                {b.prix && <Origine prix={b.prix} />}
              </td>
              <td className="nombre">
                <Ecart centimes={b.brute} />
              </td>
              <td className="nombre">
                <Ecart centimes={b.nette} />
              </td>
              <td className="nombre">
                <Link href={`/collection/${o.id}/modifier`}>Modifier</Link>{" "}
                <BoutonSupprimer
                  action={actionSupprimerPossession.bind(null, o.id)}
                  question={`Retirer « ${p.nom} » (quantité : ${o.quantite}) de ta collection ?`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
