import { afficherEuros } from "#core/argent.ts";
import type { repartition } from "#tableau-de-bord/synthese.ts";
import { Inconnu } from "./Affichage.tsx";

const part = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });

export function Repartition({
  titre,
  colonne,
  libelles,
  parts,
}: {
  titre: string;
  colonne: string;
  libelles: Record<string, string>;
  parts: ReturnType<typeof repartition>;
}) {
  return (
    <section className="carte">
      <h2>{titre}</h2>
      <div className="defile">
        <table>
          <thead>
            <tr>
              <th>{colonne}</th>
              <th className="colonne-barre">Part de la valeur</th>
              <th className="nombre">Valeur</th>
              <th className="nombre">Investi</th>
            </tr>
          </thead>
          <tbody>
            {parts.map((p) => (
              <tr key={p.cle}>
                <td>
                  {libelles[p.cle]}
                  {p.sansPrix > 0 && <small>{`${p.sansPrix} sur ${p.lignes} sans prix`}</small>}
                </td>
                <td>
                  {p.part === null ? (
                    <Inconnu />
                  ) : (
                    <div className="barre">
                      <span style={{ width: `${p.part * 70}%` }} />
                      {part.format(p.part)}
                    </div>
                  )}
                </td>
                <td className="nombre">{p.valeur === null ? <Inconnu /> : afficherEuros(p.valeur)}</td>
                <td className="nombre">{p.investi === null ? <Inconnu /> : afficherEuros(p.investi)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
