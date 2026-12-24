import type { Metadata } from "next";
import Link from "next/link";
import { listerAlertes, listerEnvois, listerSuivis } from "#alertes/alertes.ts";
import { afficherEuros } from "#core/argent.ts";
import { ETATS, LANGUES, LICENCES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { Inconnu, Origine } from "#ui/Affichage.tsx";
import { EtatEmail } from "#ui/EtatEmail.tsx";
import { TableAlertes } from "#ui/TableAlertes.tsx";
import { Vignette } from "#ui/Vignette.tsx";

export const metadata: Metadata = { title: "Alertes" };

const moment = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

export default function Alertes() {
  const alertes = listerAlertes(base());
  const suivis = listerSuivis(base());
  const envois = listerEnvois(base());
  const parProduit = new Map<number, number>();
  for (const { produit: p } of alertes) parProduit.set(p.id, (parProduit.get(p.id) ?? 0) + 1);

  return (
    <>
      <h1>Alertes</h1>
      <EtatEmail />

      <section className="carte">
        {alertes.length === 0 ? (
          <p>
            Aucune alerte. Elles se créent sur la fiche d&apos;un produit : ouvre-la depuis ta{" "}
            <Link href="/collection">collection</Link> ou tes <Link href="/produits">produits</Link>.
          </p>
        ) : (
          <TableAlertes lignes={alertes} />
        )}
      </section>
      <p className="note">
        Une alerte part une seule fois, puis se réarme quand le prix repasse de l&apos;autre côté du seuil. La vérification a
        lieu toutes les heures tant que l&apos;appli tourne, après chaque prix saisi et avec <code>npm run releve</code>.
      </p>

      <section className="carte">
        <h2>Suivis sans les posséder</h2>
        {suivis.length === 0 ? (
          <p>
            Aucun. Choisis un produit dans le <Link href="/catalogue">catalogue</Link> sans l&apos;ajouter à ta collection : son
            prix sera relevé et il apparaîtra ici.
          </p>
        ) : (
          <div className="defile">
            <table>
              <thead>
                <tr>
                  <th>Produit</th>
                  <th className="nombre">Prix actuel</th>
                  <th className="nombre">Alertes</th>
                </tr>
              </thead>
              <tbody>
                {suivis.map(({ produit: p, prix }) => (
                  <tr key={p.id}>
                    <td>
                      <div className="avec-image">
                        <Vignette url={p.image} />
                        <span>
                          <Link href={`/produits/${p.id}`}>{p.nom}</Link>
                          <small>{[LICENCES[p.licence], p.extension, LANGUES[p.langue]].filter(Boolean).join(" · ")}</small>
                        </span>
                      </div>
                    </td>
                    <td className="nombre">
                      {prix.length === 0 && <Inconnu />}
                      {prix.map((x) => (
                        <div key={x.etat}>
                          {prix.length > 1 && `${ETATS[x.etat]} : `}
                          {afficherEuros(x.montant)}
                          <Origine prix={x} />
                        </div>
                      ))}
                    </td>
                    <td className="nombre">
                      {parProduit.get(p.id) ?? (
                        <Link href={`/produits/${p.id}#alertes`} aria-label={`Ajouter une alerte : ${p.nom}`}>
                          Ajouter
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {envois.length > 0 && (
        <section className="carte">
          <h2>Derniers emails</h2>
          <div className="defile">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Contenu</th>
                  <th>Résultat</th>
                </tr>
              </thead>
              <tbody>
                {envois.map((e) => (
                  <tr key={e.id}>
                    <td>{moment.format(new Date(e.moment))}</td>
                    <td className="lignes">{e.contenu}</td>
                    <td className={e.erreur ? "erreur" : undefined}>{e.erreur ?? "Envoyé"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
