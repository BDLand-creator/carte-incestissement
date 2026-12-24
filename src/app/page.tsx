import Link from "next/link";
import { afficherEuros, afficherVariation } from "#core/argent.ts";
import { afficherDate, aujourdhui } from "#core/dates.ts";
import { LANGUES, LICENCES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { etatReleves } from "#prix/automatique.ts";
import { synthese } from "#tableau-de-bord/synthese.ts";
import { Ecart, Inconnu } from "#ui/Affichage.tsx";
import { EtatEmail } from "#ui/EtatEmail.tsx";
import { Repartition } from "#ui/Repartition.tsx";

export default function TableauDeBord() {
  const s = synthese(base(), aujourdhui());
  const releves = etatReleves(base());
  // La plus ancienne : aucun prix affiché n'est plus vieux que cette date.
  const datePrix = releves.licences.flatMap((l) => (l.relies > 0 && l.date) || []).sort()[0];

  if (s.lignes === 0)
    return (
      <>
        <h1>Tableau de bord</h1>
        <EtatEmail />
        <section className="carte vide">
          <p>Ta collection est vide. Cherche un produit Pokémon dans le catalogue ou crée-le à la main, puis ajoute-le à ta collection.</p>
          <div className="rangee">
            <Link href="/catalogue" className="bouton principal">
              Chercher dans le catalogue
            </Link>
            <Link href="/produits/nouveau">Créer un produit à la main</Link>
            <Link href="/collection">Importer un fichier CSV</Link>
          </div>
        </section>
      </>
    );

  const partielle = s.avecPlusValue < s.lignes;
  return (
    <>
      <div>
        <h1>Tableau de bord</h1>
        {datePrix && releves.licences.some((l) => l.relies > 0) && (
          <p className="note">
            Prix Cardmarket du {afficherDate(datePrix)}. <Link href="/releves">Voir les relevés</Link>
          </p>
        )}
      </div>
      {releves.erreurs.length > 0 && (
        <p className="erreur" role="alert">
          Le dernier relevé a échoué. {releves.erreurs.join(". ")}. <Link href="/releves">Réessayer</Link>
        </p>
      )}
      <EtatEmail />

      <section className="carte chiffres">
        <div className="vedette">
          <h2>Valeur actuelle</h2>
          <strong>{s.valeur === null ? <Inconnu /> : afficherEuros(s.valeur)}</strong>
          <small>
            {s.unites} article{s.unites > 1 && "s"} en {s.lignes} ligne{s.lignes > 1 && "s"}.
            {s.sansPrix > 0 &&
              (s.sansPrix > 1 ? ` ${s.sansPrix} lignes sans prix, non comptées.` : " 1 ligne sans prix, non comptée.")}
          </small>
        </div>
        <div>
          <h2>Investi, frais compris</h2>
          <strong>{s.investi === null ? <Inconnu /> : afficherEuros(s.investi)}</strong>
          {s.sansPrixAchat > 0 && (
            <small>
              {s.sansPrixAchat} ligne{s.sansPrixAchat > 1 && "s"} sans prix d&apos;achat, non comptée
              {s.sansPrixAchat > 1 && "s"}
            </small>
          )}
        </div>
        <div>
          <h2>Plus-value brute</h2>
          <strong>
            <Ecart centimes={s.brute} />
          </strong>
          {s.brute !== null && !!s.investiCompare && (
            <small>
              {afficherVariation(s.brute / s.investiCompare)}
              {partielle && ` pour ${afficherEuros(s.investiCompare)} investis`}
            </small>
          )}
        </div>
        <div>
          <h2>Plus-value nette</h2>
          <strong>
            <Ecart centimes={s.nette} />
          </strong>
          <small>
            {s.fraisSaisis ? (
              "Après frais de vente, port et emballage"
            ) : (
              <Link href="/reglages">Saisis tes frais de vente</Link>
            )}
          </small>
        </div>
      </section>

      {partielle && (
        <p className="note">
          Les plus-values portent sur {s.avecPlusValue} ligne{s.avecPlusValue > 1 && "s"} sur {s.lignes} : celles dont le
          prix d&apos;achat et le prix actuel sont connus.
        </p>
      )}

      <section className="carte">
        <h2>Évolution de la valeur</h2>
        <div className="chiffres">
          {s.evolutions.map((e) => (
            <div key={e.jours}>
              <h3>{e.libelle}</h3>
              <strong>
                <Ecart centimes={e.ecart} />
              </strong>
              <small>
                {e.comparees === 0
                  ? "Pas de relevé assez ancien"
                  : `${e.ratio === null ? "" : `${afficherVariation(e.ratio)}, `}${e.comparees} ligne${e.comparees > 1 ? "s" : ""} sur ${s.lignes} comparée${e.comparees > 1 ? "s" : ""}`}
              </small>
            </div>
          ))}
        </div>
      </section>

      <div className="deux">
        <Repartition titre="Par licence" colonne="Licence" libelles={LICENCES} parts={s.parLicence} />
        <Repartition titre="Par langue" colonne="Langue" libelles={LANGUES} parts={s.parLangue} />
      </div>
    </>
  );
}
