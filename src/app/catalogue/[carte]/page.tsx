import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { actionChoisirCarte } from "#app/actions.ts";
import { afficherEuros } from "#core/argent.ts";
import { prixDuReleve } from "#core/calculs.ts";
import { LANGUES } from "#core/types.ts";
import { guideEnCache } from "#prix/automatique.ts";
import { lireCarte } from "#sources/tcgdex.ts";
import { ErreurSource } from "#sources/telechargement.ts";
import { Inconnu, Origine } from "#ui/Affichage.tsx";
import { BoutonAction } from "#ui/BoutonAction.tsx";
import { lireRecherche } from "#ui/recherche.ts";

export const metadata: Metadata = { title: "Choisir une carte" };

export default async function ChoisirCarte({ params, searchParams }: PageProps<"/catalogue/[carte]">) {
  const { langue, produit } = lireRecherche(await searchParams);
  let carte;
  try {
    carte = await lireCarte(decodeURIComponent((await params).carte), langue);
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
  const guide = guideEnCache("pokemon");
  return (
    <>
      <div>
        <h1>{carte.nom}</h1>
        <p className="note">{[carte.extension, carte.rarete, LANGUES[langue]].filter(Boolean).join(" · ")}</p>
      </div>
      <section className="carte fiche-carte">
        {carte.image && <img src={carte.image} alt="" width={245} height={337} />}
        <div>
          <h2>{produit ? `À quelle version correspond ${produit.nom} ?` : "Quelle version as-tu ?"}</h2>
          <table>
            <thead>
              <tr>
                <th>Version</th>
                <th className="nombre">Prix</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {carte.versions.map((v, i) => {
                const prix = v.lien && guide?.releve(v.lien.id, v.lien.serie);
                const retenu = prix && prixDuReleve(prix);
                return (
                  <tr key={i}>
                    <td>
                      {v.libelle}
                      {!v.lien && <small>Pas de lien Cardmarket : prix à saisir à la main</small>}
                    </td>
                    <td className="nombre">
                      {retenu ? afficherEuros(retenu.montant) : <Inconnu />}
                      {retenu && <Origine prix={retenu} />}
                    </td>
                    <td className="nombre">
                      <BoutonAction
                        action={actionChoisirCarte.bind(null, carte.id, i, langue, produit?.id ?? null)}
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
      </section>
    </>
  );
}
