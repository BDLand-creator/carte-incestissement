import type { Metadata } from "next";
import Link from "next/link";
import { actionRelever } from "#app/actions.ts";
import { afficherDate } from "#core/dates.ts";
import { LANGUES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { etatReleves } from "#prix/automatique.ts";
import { Inconnu } from "#ui/Affichage.tsx";
import { BoutonAction } from "#ui/BoutonAction.tsx";

export const metadata: Metadata = { title: "Relevés" };

const moment = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

export default function Releves() {
  const e = etatReleves(base());
  return (
    <>
      <div className="entete">
        <h1>Relevés automatiques</h1>
        <BoutonAction action={actionRelever} libelle="Relever maintenant" attente="Relevé en cours…" />
      </div>
      {e.erreur && (
        <p className="erreur" role="alert">
          Le dernier relevé a échoué : {e.erreur}. Les prix déjà enregistrés n&apos;ont pas changé.
        </p>
      )}
      <section className="carte chiffres">
        <div>
          <h2>Prix Cardmarket du</h2>
          <strong>{e.date ? afficherDate(e.date) : <Inconnu />}</strong>
        </div>
        <div>
          <h2>Produits reliés</h2>
          <strong>{e.relies}</strong>
        </div>
        <div>
          <h2>Sans prix ce jour-là</h2>
          <strong>{e.sansPrix.length}</strong>
        </div>
      </section>
      <p className="note">
        L&apos;appli vérifie à son lancement, puis toutes les heures, si les prix du jour sont parus. Un jour sans
        lancer ni l&apos;appli ni la commande <code>npm run releve</code> n&apos;a pas de prix, et ne se rattrape pas.
      </p>

      {e.sansPrix.length > 0 && (
        <section className="carte">
          <h2>Produits sans prix</h2>
          <ul className="choix">
            {e.sansPrix.map((p) => (
              <li key={p.id}>
                <Link href={`/produits/${p.id}`}>{p.nom}</Link>
                <small>{LANGUES[p.langue]}</small>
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
