import type { Metadata } from "next";
import Link from "next/link";
import { listerProduits } from "#catalogue/produits.ts";
import { LANGUES, LICENCES, TYPES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { Filtres, lireFiltres } from "#ui/Filtres.tsx";

export const metadata: Metadata = { title: "Produits" };

export default async function Produits({ searchParams }: PageProps<"/produits">) {
  const filtres = lireFiltres(await searchParams);
  const produits = listerProduits(base(), filtres);
  return (
    <>
      <div className="entete">
        <h1>Produits</h1>
        <div className="rangee">
          <Link href="/produits/nouveau">Créer à la main</Link>
          <Link href="/catalogue" className="bouton principal">
            Chercher dans le catalogue
          </Link>
        </div>
      </div>
      <Filtres page="/produits" valeurs={filtres} />
      {produits.length === 0 ? (
        <p className="carte vide">Aucun produit trouvé.</p>
      ) : (
        <div className="carte defile">
          <table>
            <thead>
              <tr>
                <th>Produit</th>
                <th>Licence</th>
                <th>Type</th>
                <th>Langue</th>
              </tr>
            </thead>
            <tbody>
              {produits.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/produits/${p.id}`}>{p.nom}</Link>
                    {p.extension && <small>{p.extension}</small>}
                  </td>
                  <td>{LICENCES[p.licence]}</td>
                  <td>{TYPES[p.type]}</td>
                  <td>{LANGUES[p.langue]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
