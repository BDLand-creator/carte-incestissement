import type { Metadata } from "next";
import Link from "next/link";
import { actionImage } from "#app/actions.ts";
import { lireProduit } from "#catalogue/produits.ts";
import { base } from "#db/client.ts";
import { candidats, illustreParSaFiche, type Candidat } from "#images/choix.ts";
import { actualiserImages, dateImages, erreurImages } from "#images/index.ts";
import { ErreurSource } from "#sources/telechargement.ts";
import { BoutonAction } from "#ui/BoutonAction.tsx";
import { trouver } from "#ui/trouver.ts";
import { Vignette } from "#ui/Vignette.tsx";

export const metadata: Metadata = { title: "Choisir une image" };

export default async function ChoisirImage({ params, searchParams }: PageProps<"/produits/[id]/image">) {
  const p = trouver((await params).id, (id) => lireProduit(base(), id));
  const q = ([(await searchParams).q].flat()[0] ?? "").trim().slice(0, 100);
  let images: Candidat[] = [];
  let erreur = null;
  try {
    images = await candidats(base(), p, q);
  } catch (e) {
    if (!(e instanceof ErreurSource)) throw e;
    erreur = e.message;
  }
  const parSaFiche = illustreParSaFiche(p);
  // Ces cartes ont leur propre source, toujours prête.
  const enPreparation = !parSaFiche && !(p.licence === "yugioh" && p.type === "carte") && dateImages(base(), p.licence) === null;
  const panne = enPreparation ? erreurImages(p.licence) : null;
  if (enPreparation) void actualiserImages(base(), p.licence);
  const numerotee = p.type === "carte" && (p.licence === "one-piece" || p.licence === "dragon-ball");
  return (
    <>
      <div className="entete">
        <div>
          <h1>Choisir une image</h1>
          <p className="note">{p.nom}</p>
        </div>
        <div className="rangee">
          <Link href={`/produits/${p.id}`}>Retour à la fiche</Link>
          {p.image && <BoutonAction action={actionImage.bind(null, p.id, "")} libelle="Retirer l'image" attente="…" />}
        </div>
      </div>
      {!parSaFiche && (
        <form action={`/produits/${p.id}/image`} className="filtres" role="search" key={q}>
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={numerotee ? "Numéro, par exemple OP01-001" : "Nom anglais"}
            aria-label={numerotee ? "Numéro de la carte" : "Nom anglais"}
          />
          <button type="submit">Chercher</button>
        </form>
      )}
      {enPreparation && (
        <p className="note" role="status">
          La liste des images de cette licence se télécharge en arrière-plan : une à cinq minutes la première fois.
          Recharge la page ensuite.{panne && ` Dernier essai en échec : ${panne}.`}
        </p>
      )}
      {erreur && (
        <p className="erreur" role="alert">
          Recherche impossible : {erreur}. Réessaie dans un moment.
        </p>
      )}
      {images.length === 0 ? (
        !erreur && (
          <p className="carte vide">
            {!parSaFiche ? (
              "Aucune image trouvée. Essaie un nom plus court."
            ) : p.identifiantsExternes.tcgdex || p.identifiantsExternes.scryfall ? (
              "La source de cette carte n'a pas son image."
            ) : (
              <>
                L&apos;image vient de la fiche de la carte :{" "}
                <Link href={`/catalogue?relier=${p.id}&genre=carte`}>relie-la d&apos;abord au catalogue</Link>.
              </>
            )}
          </p>
        )
      ) : (
        <section className="carte">
          {!parSaFiche && (
            <p className="note">
              Les images montrent l&apos;édition anglaise, ou japonaise pour le scellé Pokémon japonais. La tienne peut différer.
            </p>
          )}
          <ul className="vignettes">
            {images.map((i) => (
              <li key={i.url}>
                <Vignette url={i.url} className="proposee" />
                {i.nom}
                {i.detail && <small>{i.detail}</small>}
                <BoutonAction
                  action={actionImage.bind(null, p.id, i.url)}
                  libelle="Choisir"
                  attente="…"
                  description={`${i.nom} ${i.detail}`}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
