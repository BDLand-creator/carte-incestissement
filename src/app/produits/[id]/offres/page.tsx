import type { Metadata } from "next";
import Link from "next/link";
import { actionChercherOffres, actionRecherches } from "#app/actions.ts";
import { lireProduit } from "#catalogue/produits.ts";
import { afficherEuros } from "#core/argent.ts";
import { ETATS, LANGUES, LICENCES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { etatRecherche, prixDeRepere } from "#offres/index.ts";
import { lienCardmarket, liensDeRecherche } from "#offres/liens.ts";
import { recherchesDe } from "#offres/mots.ts";
import { Inconnu, Origine } from "#ui/Affichage.tsx";
import { Formulaire, TexteLong } from "#ui/Formulaire.tsx";
import { Offres } from "#ui/Offres.tsx";
import { trouver } from "#ui/trouver.ts";

export const metadata: Metadata = { title: "Meilleur prix" };

export default async function MeilleurPrix({ params }: PageProps<"/produits/[id]/offres">) {
  const p = trouver((await params).id, (id) => lireProduit(base(), id));
  const recherches = await recherchesDe(p);
  const repere = prixDeRepere(base(), p);
  const cardmarket = lienCardmarket(p);
  return (
    <>
      <div className="entete">
        <div className="identite">
          <h1>Meilleur prix</h1>
          <p className="note">
            <Link href={`/produits/${p.id}`}>{p.nom}</Link> · {[LICENCES[p.licence], p.extension, LANGUES[p.langue]].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="chiffres">
          <div>
            <h2>Prix de repère, {ETATS[etatRecherche(p)].toLowerCase()}</h2>
            <strong>{repere ? afficherEuros(repere.montant) : <Inconnu />}</strong>
            {repere && <Origine prix={repere} />}
          </div>
        </div>
      </div>

      <section className="carte">
        <h2>Ouvrir la recherche sur chaque site</h2>
        <p>
          Leboncoin et Vinted n&apos;autorisent pas une appli à lire leurs annonces. Enregistre la recherche une fois
          ouverte : le site te préviendra des nouvelles annonces.
        </p>
        {recherches.map((q) => (
          <div key={q}>
            <h3>{q}</h3>
            <div className="liens">
              {liensDeRecherche(q, repere?.montant ?? null).map((l) => (
                <a key={l.nom} href={l.url} target="_blank" rel="noreferrer" className="bouton" aria-label={`${l.nom} : ${q}`}>
                  {l.nom}
                </a>
              ))}
            </div>
          </div>
        ))}
        {cardmarket && (
          <p>
            <a href={cardmarket} target="_blank" rel="noreferrer">
              Offres sur la fiche Cardmarket
            </a>
          </p>
        )}
        <details>
          <summary>Changer les mots cherchés</summary>
          <Formulaire key={recherches.join("\n")} action={actionRecherches.bind(null, p.id)} bouton="Enregistrer les recherches">
            <TexteLong
              nom="recherche"
              label="Une recherche par ligne, 4 au plus"
              aide="Vide : recherches déduites du nom du produit"
              defaultValue={recherches.join("\n")}
            />
          </Formulaire>
        </details>
      </section>

      <Offres produit={p} chercher={actionChercherOffres.bind(null, p.id)} />
    </>
  );
}
