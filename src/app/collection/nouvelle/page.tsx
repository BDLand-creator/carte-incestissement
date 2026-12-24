import type { Metadata } from "next";
import Link from "next/link";
import { actionAjouterPossession } from "#app/actions.ts";
import { lireProduit, listerProduits } from "#catalogue/produits.ts";
import { LANGUES, LICENCES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { ChampsPossession } from "#ui/ChampsPossession.tsx";
import { Filtres, lireFiltres } from "#ui/Filtres.tsx";
import { Formulaire } from "#ui/Formulaire.tsx";
import { trouver } from "#ui/trouver.ts";

export const metadata: Metadata = { title: "Ajouter à ma collection" };

export default async function NouvellePossession({ searchParams }: PageProps<"/collection/nouvelle">) {
  const params = await searchParams;

  if (params.produit === undefined) {
    const filtres = lireFiltres(params);
    const produits = listerProduits(base(), filtres);
    return (
      <>
        <h1>Quel produit ajoutes-tu ?</h1>
        <Filtres page="/collection/nouvelle" valeurs={filtres} />
        <section className="carte">
          {produits.length === 0 && <p>Aucun produit trouvé.</p>}
          <ul className="choix">
            {produits.map((p) => (
              <li key={p.id}>
                <Link href={`/collection/nouvelle?produit=${p.id}`}>{p.nom}</Link>
                <small>{[LICENCES[p.licence], p.extension, LANGUES[p.langue]].filter(Boolean).join(" · ")}</small>
              </li>
            ))}
          </ul>
          <p>
            Il n&apos;est pas dans la liste ? <Link href="/catalogue">Cherche-le dans le catalogue</Link> ou{" "}
            <Link href="/produits/nouveau">crée-le à la main</Link>.
          </p>
        </section>
      </>
    );
  }

  const p = trouver(params.produit, (id) => lireProduit(base(), id));
  return (
    <>
      <h1>Ajouter {p.nom}</h1>
      <p className="note">{[LICENCES[p.licence], p.extension, LANGUES[p.langue]].filter(Boolean).join(" · ")}</p>
      <section className="carte">
        <Formulaire action={actionAjouterPossession.bind(null, p.id)} bouton="Ajouter à ma collection">
          <ChampsPossession type={p.type} />
        </Formulaire>
      </section>
    </>
  );
}
