"use client";

import { useActionState } from "react";
import { actionImport } from "#app/actions.ts";
import type { ResultatImport } from "#collection/csv.ts";

const pluriel = (n: number, mot: string) => `${n} ${n > 1 ? mot.replaceAll(" ", "s ") + "s" : mot}`;

export function ImportCsv() {
  const [r, envoyer, enCours] = useActionState(
    (_: ResultatImport | null, d: FormData) => actionImport(d),
    null,
  );
  return (
    <details className="carte">
      <summary>Importer un fichier CSV</summary>
      <p>
        Le plus simple est de partir d&apos;un export. Colonnes obligatoires : nom, licence, type, quantite, etat, et
        langue pour les cartes. Les lignes déjà présentes à l&apos;identique sont ignorées. S&apos;il y a une erreur,
        rien n&apos;est importé.
      </p>
      <form action={envoyer} className="rangee">
        <input type="file" name="fichier" accept=".csv,text/csv" aria-label="Fichier CSV" />
        <button type="submit" disabled={enCours}>
          {enCours ? "Import…" : "Importer"}
        </button>
      </form>
      <div role="status">
        {r?.ok && (
          <p>
            {pluriel(r.ajoutees, "ligne ajoutée")}, {pluriel(r.ignorees, "ligne ignorée")} (déjà présentes),{" "}
            {pluriel(r.produitsCrees, "produit créé")}.
          </p>
        )}
        {r && !r.ok && (
          <div className="erreur">
            <p>Rien n&apos;a été importé.</p>
            <ul>
              {r.erreurs.slice(0, 20).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            {r.erreurs.length > 20 && <p>Et {r.erreurs.length - 20} autres erreurs.</p>}
          </div>
        )}
      </div>
    </details>
  );
}
