import type { Metadata } from "next";
import Link from "next/link";
import { correspond } from "#catalogue/produits.ts";
import { aujourdhui } from "#core/dates.ts";
import { base } from "#db/client.ts";
import { lignesValorisees } from "#tableau-de-bord/synthese.ts";
import { Filtres, lireFiltres } from "#ui/Filtres.tsx";
import { ImportCsv } from "#ui/ImportCsv.tsx";
import { TableCollection } from "#ui/TableCollection.tsx";

export const metadata: Metadata = { title: "Collection" };

export default async function Collection({ searchParams }: PageProps<"/collection">) {
  const filtres = lireFiltres(await searchParams);
  const toutes = lignesValorisees(base(), aujourdhui());
  const lignes = toutes.filter((l) => correspond(l.produit, filtres));
  return (
    <>
      <div className="entete">
        <h1>Collection</h1>
        <div className="rangee">
          {toutes.length > 0 && (
            <a href="/collection/export" download>
              Exporter en CSV
            </a>
          )}
          <Link href="/collection/nouvelle" className="bouton principal">
            Ajouter un article
          </Link>
        </div>
      </div>
      <Filtres page="/collection" valeurs={filtres} />
      {lignes.length === 0 ? (
        <p className="carte vide">{toutes.length ? "Aucun article trouvé." : "Ta collection est vide."}</p>
      ) : (
        <div className="carte">
          <TableCollection lignes={lignes} />
        </div>
      )}
      <ImportCsv />
    </>
  );
}
