import type { Metadata } from "next";
import Link from "next/link";
import { actionChoisirScelle, actionRelever } from "#app/actions.ts";
import { rechercher } from "#catalogue/cartes.ts";
import { chercherCatalogue } from "#catalogue/liens.ts";
import { afficherEuros } from "#core/argent.ts";
import { afficherDate, aujourdhui } from "#core/dates.ts";
import { LICENCES, type LangueCarte, type Licence } from "#core/types.ts";
import { base } from "#db/client.ts";
import { datePrix } from "#prix/automatique.ts";
import { aSesCartes, LICENCES_CARDMARKET } from "#sources/cardmarket.ts";
import { ErreurSource } from "#sources/telechargement.ts";
import { Inconnu } from "#ui/Affichage.tsx";
import { BoutonAction } from "#ui/BoutonAction.tsx";
import { LANGUES_CARTES, lireRecherche } from "#ui/recherche.ts";
import { Vignette } from "#ui/Vignette.tsx";

export const metadata: Metadata = { title: "Catalogue" };

const AIDES: Partial<Record<Licence, string>> = {
  pokemon: "cherche le nom dans la langue choisie, avec le numéro si tu l'as, par exemple « Dracaufeu 199 »",
  magic: "cherche le nom dans la langue choisie, avec le numéro si tu l'as, par exemple « Foudre 117 »",
  yugioh: "cherche le nom français ou anglais. En japonais, cherche le nom anglais",
  "one-piece": "cherche le numéro ou le nom anglais, par exemple « OP01-001 » ou « Zoro »",
  "dragon-ball": "cherche le numéro ou le nom anglais, par exemple « FB01-139 » ou « Son Goku »",
};

export default async function Catalogue({ searchParams }: PageProps<"/catalogue">) {
  const { licence, q, genre, langue, produit } = lireRecherche(await searchParams);
  const relierA = produit?.id ?? null;
  const recherche = { licence, q, langue, relierA };
  return (
    <>
      <div>
        <h1>{produit ? `Relier ${produit.nom}` : "Catalogue"}</h1>
        <p className="note">
          {produit
            ? "Choisis la fiche Cardmarket dont ce produit suivra le prix."
            : "Choisis un produit : sa fiche est créée et son prix relevé chaque jour."}
        </p>
      </div>
      <form action="/catalogue" className="filtres" role="search" key={`${licence}/${q}/${genre}/${langue}`}>
        {produit ? (
          <input type="hidden" name="relier" value={produit.id} />
        ) : (
          <select name="licence" defaultValue={licence} aria-label="Licence">
            {LICENCES_CARDMARKET.map((l) => (
              <option key={l} value={l}>
                {LICENCES[l]}
              </option>
            ))}
          </select>
        )}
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
        Scellé : cherche le nom anglais, par exemple «&nbsp;Booster Box&nbsp;». Cartes {LICENCES[licence]} : {AIDES[licence]}.
      </p>
      <Telechargement licence={licence} />
      {q && (genre === "scelle" ? <Scelle {...recherche} /> : <Cartes {...recherche} />)}
    </>
  );
}

/** Le catalogue d'une licence se télécharge à la demande, puis chaque jour dès qu'elle a un produit. */
function Telechargement({ licence }: { licence: Licence }) {
  const date = datePrix(base(), licence);
  if (date === null)
    return (
      <section className="carte vide">
        <p>Le catalogue {LICENCES[licence]} n&apos;est pas encore téléchargé.</p>
        <BoutonAction action={actionRelever.bind(null, licence)} libelle="Télécharger" attente="Téléchargement…" />
      </section>
    );
  if (date >= aujourdhui()) return null;
  return (
    <div className="rangee note">
      Prix et produits du {afficherDate(date)}.
      <BoutonAction action={actionRelever.bind(null, licence)} libelle="Actualiser" attente="Actualisation…" />
    </div>
  );
}

type Recherche = { licence: Licence; q: string; langue: LangueCarte; relierA: number | null };

function Scelle({ licence, q, langue, relierA }: Recherche) {
  const date = datePrix(base(), licence);
  if (!date) return null;
  const { entrees, complet } = chercherCatalogue(base(), licence, q);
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
      <p className="note">Prix Cardmarket, toutes langues, du {afficherDate(date)}.</p>
    </section>
  );
}

async function Cartes({ licence, q, langue, relierA }: Recherche) {
  if (aSesCartes(licence) && datePrix(base(), licence) === null) return null;
  let r;
  try {
    r = await rechercher(base(), licence, q, langue);
  } catch (e) {
    if (e instanceof ErreurSource)
      return (
        <p className="erreur" role="alert">
          Recherche impossible : {e.message}. Réessaie dans un moment.
        </p>
      );
    throw e;
  }
  const suite = new URLSearchParams({ licence, langue, ...(relierA === null ? {} : { relier: String(relierA) }) });
  const adresse = (id: string) => `/catalogue/${encodeURIComponent(id)}?${suite}`;
  return (
    <>
      {r.avis && <p className="erreur">{r.avis}</p>}
      {r.cartes.length === 0 ? (
        <p className="carte vide">Aucune carte trouvée.</p>
      ) : (
        <section className="carte">
          {!r.complet && <p className="note">Seules les 60 premières cartes sont affichées. Précise ta recherche.</p>}
          {r.illustre ? (
            <ul className="vignettes">
              {r.cartes.map((c) => (
                <li key={c.id}>
                  <Link href={adresse(c.id)} prefetch={false}>
                    <Vignette url={c.image} className="proposee" />
                    {c.nom}
                  </Link>
                  <small>{c.detail}</small>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="choix">
              {r.cartes.map((c) => (
                <li key={c.id}>
                  <Link href={adresse(c.id)} prefetch={false}>
                    {c.nom}
                  </Link>
                  <small>{c.detail}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
