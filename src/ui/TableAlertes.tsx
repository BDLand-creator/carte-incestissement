import Link from "next/link";
import { decrireRegle, estVariation } from "#alertes/regles.ts";
import type { LigneAlerte } from "#alertes/alertes.ts";
import { actionActiverAlerte, actionSupprimerAlerte } from "#app/actions.ts";
import { afficherEcart, afficherEuros, afficherVariation } from "#core/argent.ts";
import { afficherDate } from "#core/dates.ts";
import { ETATS, LANGUES, LICENCES } from "#core/types.ts";
import { Inconnu, Origine } from "./Affichage.tsx";
import { BoutonAction } from "./BoutonAction.tsx";
import { BoutonSupprimer } from "./BoutonSupprimer.tsx";
import { Vignette } from "./Vignette.tsx";

function etat({ alerte: a, situation: s }: LigneAlerte) {
  if (!a.active) return "En pause";
  if (s.prix === null) return "Attend un premier prix";
  if (s.atteinte === null) return "Attend un relevé plus ancien";
  if (!s.atteinte) return "En veille";
  return a.envoyee ? "Atteinte, email envoyé" : "Atteinte, email à envoyer";
}

export function TableAlertes({ lignes, sansProduit = false }: { lignes: LigneAlerte[]; sansProduit?: boolean }) {
  return (
    <div className="defile">
      <table>
        <thead>
          <tr>
            {!sansProduit && <th>Produit</th>}
            <th>Alerte</th>
            <th className="nombre">Prix actuel</th>
            <th className="nombre">Écart</th>
            <th>Situation</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => {
            const { alerte: a, produit: p, situation: s } = l;
            const regle = decrireRegle(a);
            return (
              <tr key={a.id}>
                {!sansProduit && (
                  <td>
                    <div className="avec-image">
                      <Vignette url={p.image} />
                      <span>
                        <Link href={`/produits/${p.id}`}>{p.nom}</Link>
                        <small>{[LICENCES[p.licence], p.extension, LANGUES[p.langue]].filter(Boolean).join(" · ")}</small>
                      </span>
                    </div>
                  </td>
                )}
                <td>
                  {regle}
                  <small>{ETATS[a.etat]}</small>
                </td>
                <td className="nombre">
                  {s.prix ? afficherEuros(s.prix.montant) : <Inconnu />}
                  {s.prix && <Origine prix={s.prix} />}
                </td>
                <td className="nombre">
                  {estVariation(a.condition) ? (
                    <>
                      {s.ratio === null ? <Inconnu /> : afficherVariation(s.ratio)}
                      {s.ancien && <small>depuis le {afficherDate(s.ancien.date)}</small>}
                    </>
                  ) : s.prix ? (
                    afficherEcart(s.prix.montant - a.seuil)
                  ) : (
                    <Inconnu />
                  )}
                </td>
                <td>
                  {etat(l)}
                  {a.dernierEnvoi && <small>Dernier email le {MOMENT.format(new Date(a.dernierEnvoi))}</small>}
                </td>
                <td>
                  <div className="rangee fin">
                    <BoutonAction
                      action={actionActiverAlerte.bind(null, a.id, !a.active)}
                      libelle={a.active ? "Mettre en pause" : "Reprendre"}
                      attente="…"
                      description={`${p.nom}, ${regle}`}
                    />
                    <BoutonSupprimer
                      action={actionSupprimerAlerte.bind(null, a.id)}
                      question={`Supprimer l'alerte « ${regle} » de ${p.nom} ?`}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const MOMENT = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });
