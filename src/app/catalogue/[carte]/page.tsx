import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { actionChoisirCarte } from "#app/actions.ts";
import { lireFiche } from "#catalogue/cartes.ts";
import { afficherEuros } from "#core/argent.ts";
import { prixDuReleve } from "#core/calculs.ts";
import { LANGUES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { guideEnCache, releveDuGuide } from "#prix/automatique.ts";
import { aSesCartes, pageCardmarket } from "#sources/cardmarket.ts";
import { ErreurSource } from "#sources/telechargement.ts";
import { Inconnu, Origine } from "#ui/Affichage.tsx";
import { BoutonAction } from "#ui/BoutonAction.tsx";
import { lireRecherche } from "#ui/recherche.ts";
import { Vignette } from "#ui/Vignette.tsx";

export const metadata: Metadata = { title: "Choisir une carte" };

export default async function ChoisirCarte({ params, searchParams }: PageProps<"/catalogue/[carte]">) {
  const { licence, langue, produit } = lireRecherche(await searchParams);
  const id = decodeURIComponent((await params).carte);
  const guide = guideEnCache(licence);
  let carte;
  try {
    carte = await lireFiche(base(), licence, id, langue, guide);
  } catch (e) {
    if (e instanceof ErreurSource)
      return (
        <p className="erreur" role="alert">
          Carte indisponible : {e.message}. Réessaie dans un moment.
        </p>
      );
    throw e;
  }
  if (!carte) notFound();
  return (
    <>
      <div>
        <h1>{carte.titre}</h1>
        <p className="note">{[...carte.details, LANGUES[langue]].join(" · ")}</p>
      </div>
      <section className={carte.image ? "carte fiche-carte" : "carte"}>
        {carte.image && <Vignette url={carte.image} className="proposee" />}
        <div>
          <h2>{produit ? `À quelle version correspond ${produit.nom} ?` : "Quelle version as-tu ?"}</h2>
          {aSesCartes(licence) && (
            <p className="note">
              Cardmarket ne publie ni la rareté ni l&apos;illustration des versions. Le lien ouvre sa page pour vérifier
              avant de choisir. Une édition «&nbsp;Non-English&nbsp;» a ses propres prix.
            </p>
          )}
          {!guide && <p className="note">Les prix s&apos;afficheront après le premier relevé de cette licence.</p>}
          <div className="defile">
            <table>
              <thead>
                <tr>
                  <th>Version</th>
                  <th className="nombre">Prix</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {carte.versions.map((v) => {
                  const retenu = v.lien && guide && prixDuReleve(releveDuGuide(guide, v.lien));
                  return (
                    <tr key={v.cle}>
                      <td>
                        {v.libelle}
                        <small>
                          {v.lien ? (
                            <a href={pageCardmarket(licence, v.lien.id)} target="_blank" rel="noreferrer">
                              Voir sur Cardmarket
                            </a>
                          ) : (
                            "Pas de lien Cardmarket : prix à saisir à la main"
                          )}
                        </small>
                      </td>
                      <td className="nombre">
                        {retenu ? afficherEuros(retenu.montant) : <Inconnu />}
                        {retenu && <Origine prix={retenu} />}
                      </td>
                      <td className="nombre">
                        <BoutonAction
                          action={actionChoisirCarte.bind(null, licence, id, v.cle, langue, produit?.id ?? null)}
                          libelle={produit ? "Relier" : "Choisir"}
                          attente="…"
                          description={v.libelle}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}
