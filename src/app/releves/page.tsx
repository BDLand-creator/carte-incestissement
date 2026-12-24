import type { Metadata } from "next";
import Link from "next/link";
import { actionRelever } from "#app/actions.ts";
import { afficherDate } from "#core/dates.ts";
import { LANGUES, LICENCES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { etatReleves } from "#prix/automatique.ts";
import { Inconnu } from "#ui/Affichage.tsx";
import { BoutonAction } from "#ui/BoutonAction.tsx";

export const metadata: Metadata = { title: "Relevés" };

const moment = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

export default function Releves() {
  const e = etatReleves(base());
  const sansPrix = e.licences.flatMap((l) => l.sansPrix);
  return (
    <>
      <div className="entete">
        <h1>Relevés automatiques</h1>
        <BoutonAction action={actionRelever.bind(null, null)} libelle="Relever maintenant" attente="Relevé en cours…" />
      </div>
      {e.erreurs.length > 0 && (
        <p className="erreur" role="alert">
          Le dernier relevé a échoué. {e.erreurs.join(". ")}. Les prix déjà enregistrés n&apos;ont pas changé.
        </p>
      )}
      <section className="carte">
        {e.licences.length === 0 ? (
          <p>Aucun relevé tant que tu n&apos;as pas de produit : chaque licence est suivie dès son premier produit.</p>
        ) : (
          <div className="defile">
            <table>
              <thead>
                <tr>
                  <th>Licence</th>
                  <th>Prix Cardmarket du</th>
                  <th className="nombre">Produits reliés</th>
                  <th className="nombre">Sans prix ce jour-là</th>
                </tr>
              </thead>
              <tbody>
                {e.licences.map((l) => (
                  <tr key={l.licence}>
                    <td>{LICENCES[l.licence]}</td>
                    <td>{l.date ? afficherDate(l.date) : <Inconnu />}</td>
                    <td className="nombre">{l.relies}</td>
                    <td className="nombre">{l.sansPrix.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="note">
        L&apos;appli vérifie à son lancement, puis toutes les heures, si les prix du jour sont parus. Un jour sans
        lancer ni l&apos;appli ni la commande <code>npm run releve</code> n&apos;a pas de prix, et ne se rattrape pas.
      </p>

      {sansPrix.length > 0 && (
        <section className="carte">
          <h2>Produits sans prix</h2>
          <ul className="choix">
            {sansPrix.map((p) => (
              <li key={p.id}>
                <Link href={`/produits/${p.id}`}>{p.nom}</Link>
                <small>{[LICENCES[p.licence], p.extension, LANGUES[p.langue]].filter(Boolean).join(" · ")}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="carte">
        <h2>Journal</h2>
        {e.journal.length === 0 ? (
          <p>Aucun relevé pour l&apos;instant.</p>
        ) : (
          <div className="defile">
            <table>
              <thead>
                <tr>
                  <th>Relevé le</th>
                  <th>Licence</th>
                  <th>Prix du</th>
                  <th className="nombre">Mis à jour</th>
                  <th className="nombre">Sans prix</th>
                  <th>Erreur</th>
                </tr>
              </thead>
              <tbody>
                {e.journal.map((p) => (
                  <tr key={p.id}>
                    <td>{moment.format(new Date(p.moment))}</td>
                    <td>{LICENCES[p.licence ?? "pokemon"]}</td>
                    <td>{p.dateFichier && afficherDate(p.dateFichier)}</td>
                    <td className="nombre">{p.erreur ? "" : p.misAJour}</td>
                    <td className="nombre">{p.erreur ? "" : p.sansPrix}</td>
                    <td className="erreur">{p.erreur}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
