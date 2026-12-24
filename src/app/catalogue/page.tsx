import type { Metadata } from "next";
import Link from "next/link";
import { actionChoisirScelle, actionRelever } from "#app/actions.ts";
import { catalogueVide, chercherCatalogue } from "#catalogue/liens.ts";
import { afficherEuros } from "#core/argent.ts";
import { afficherDate } from "#core/dates.ts";
import { base } from "#db/client.ts";
import { etatReleves } from "#prix/automatique.ts";
import { chercherCartes, type LangueCarte } from "#sources/tcgdex.ts";
import { ErreurSource } from "#sources/telechargement.ts";
import { Inconnu } from "#ui/Affichage.tsx";
import { BoutonAction } from "#ui/BoutonAction.tsx";
import { LANGUES_CARTES, lireRecherche } from "#ui/recherche.ts";

export const metadata: Metadata = { title: "Catalogue Pokémon" };

export default async function Catalogue({ searchParams }: PageProps<"/catalogue">) {
  const { q, genre, langue, produit } = lireRecherche(await searchParams);
  return (
    <>
      <div>
        <h1>{produit ? `Relier ${produit.nom}` : "Catalogue Pokémon"}</h1>
        <p className="note">
          {produit
            ? "Choisis la fiche Cardmarket dont ce produit suivra le prix."
            : "Choisis un produit : sa fiche est créée et son prix relevé chaque jour."}
        </p>
      </div>
      <form action="/catalogue" className="filtres" role="search" key={`${q}/${genre}/${langue}`}>
        {produit && <input type="hidden" name="relier" value={produit.id} />}
        <select name="genre" defaultValue={genre} aria-label="Genre">
          <option value="scelle">Produits scellés</option>
          <option value="carte">Cartes à l&apos;unité</option>
        </select>
        <select name="langue" defaultValue={langue} aria-label="Langue du produit">
          {Object.entries(LANGUES_CARTES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input type="search" name="q" defaultValue={q} placeholder="Nom" aria-label="Nom" autoFocus />
        <button type="submit">Chercher</button>
      </form>
      <p className="note">
        Scellé : cherche le nom anglais, par exemple «&nbsp;Surging Sparks Booster Box&nbsp;». Cartes : cherche le nom dans la langue
        choisie, avec le numéro si tu l&apos;as, par exemple «&nbsp;Dracaufeu 199&nbsp;».
      </p>
      {genre === "scelle" ? (
        <Scelle q={q} langue={langue} relierA={produit?.id ?? null} />
      ) : (
        q && <Cartes q={q} langue={langue} relierA={produit?.id ?? null} />
      )}
    </>
  );
}

type Recherche = { q: string; langue: LangueCarte; relierA: number | null };

function Scelle({ q, langue, relierA }: Recherche) {
  if (catalogueVide(base()))
    return (
      <section className="carte vide">
        <p>Le catalogue Cardmarket n&apos;est pas encore téléchargé.</p>
        <BoutonAction action={actionRelever} libelle="Télécharger" attente="Téléchargement…" />
      </section>
    );
  if (!q) return null;
  const { entrees, complet } = chercherCatalogue(base(), q);
  const { date } = etatReleves(base());
  if (!entrees.length) return <p className="carte vide">Aucun produit scellé trouvé.</p>;
  return (
    <section className="carte">
      {!complet && <p className="note">Seuls les 100 premiers résultats sont affichés. Précise ta recherche.</p>}
      <div className="defile">
        <table>
          <thead>
            <tr>
              <th>Produit</th>
              <th>Catégorie</th>
              <th className="nombre">Tendance</th>
              <th className="nombre">Prix bas</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entrees.map((e) => (
              <tr key={e.id}>
                <td>{e.nom}</td>
                <td>{e.categorie}</td>
                <td className="nombre">{e.tendance === null ? <Inconnu /> : afficherEuros(e.tendance)}</td>
                <td className="nombre">{e.prixBas === null ? <Inconnu /> : afficherEuros(e.prixBas)}</td>
                <td className="nombre">
                  <BoutonAction
                    action={actionChoisirScelle.bind(null, e.id, langue, relierA)}
                    libelle={relierA === null ? "Choisir" : "Relier"}
                    attente="…"
                    description={e.nom}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {date && <p className="note">Prix Cardmarket, toutes langues, du {afficherDate(date)}.</p>}
    </section>
  );
}

async function Cartes({ q, langue, relierA }: Recherche) {
  let r;
  try {
    r = await chercherCartes(q, langue);
  } catch (e) {
    if (e instanceof ErreurSource)
      return (
        <p className="erreur" role="alert">
          Recherche impossible : {e.message}. Réessaie dans un moment.
        </p>
      );
    throw e;
  }
  if (!r.cartes.length) return <p className="carte vide">Aucune carte trouvée.</p>;
  const suite = new URLSearchParams({ langue, ...(relierA === null ? {} : { relier: String(relierA) }) });
  return (
    <section className="carte">
      {!r.complet && <p className="note">Seules les 60 premières cartes sont affichées. Ajoute le numéro.</p>}
      <ul className="vignettes">
        {r.cartes.map((c) => (
          <li key={c.id}>
            <Link href={`/catalogue/${encodeURIComponent(c.id)}?${suite}`} prefetch={false}>
              {/* Image servie par TCGdex. */}
              {c.image ? <img src={c.image} alt="" loading="lazy" width={245} height={337} /> : <span className="sans-image" />}
              {c.nom} {c.numero}
            </Link>
            <small>{c.extension}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
