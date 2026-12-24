import type { Metadata } from "next";
import Link from "next/link";
import { listerAlertes } from "#alertes/alertes.ts";
import {
  actionCreerAlerte,
  actionDelier,
  actionReleve,
  actionSourceValeur,
  actionSupprimerProduit,
  actionSupprimerReleve,
} from "#app/actions.ts";
import { lireProduit } from "#catalogue/produits.ts";
import { afficherEuros } from "#core/argent.ts";
import { prixActuel, relevesRetenus } from "#core/calculs.ts";
import { afficherDate, aujourdhui } from "#core/dates.ts";
import { CONDITIONS, ETATS, LANGUES, LICENCES, SOURCES_VALEUR, TYPES, type Etat } from "#core/types.ts";
import { base } from "#db/client.ts";
import { listerReleves } from "#prix/releves.ts";
import { LICENCES_CARDMARKET, pageCardmarket } from "#sources/cardmarket.ts";
import { lignesValorisees } from "#tableau-de-bord/synthese.ts";
import { Inconnu, Origine } from "#ui/Affichage.tsx";
import { BoutonSupprimer } from "#ui/BoutonSupprimer.tsx";
import { etatParDefaut } from "#ui/ChampsPossession.tsx";
import { Champ, Formulaire, Montant, Selection } from "#ui/Formulaire.tsx";
import { TableAlertes } from "#ui/TableAlertes.tsx";
import { TableCollection } from "#ui/TableCollection.tsx";
import { Vignette } from "#ui/Vignette.tsx";
import { trouver } from "#ui/trouver.ts";

export const metadata: Metadata = { title: "Fiche produit" };

const SOURCES = ["Cardmarket", "eBay", "CardTrader", "BrickLink", "Leboncoin", "Vinted"];

export default async function FicheProduit({ params }: PageProps<"/produits/[id]">) {
  const p = trouver((await params).id, (id) => lireProduit(base(), id));
  const jour = aujourdhui();
  const lien = p.identifiantsExternes.cardmarket;
  const releves = listerReleves(base(), p.id);
  const lignes = lignesValorisees(base(), jour).filter((l) => l.produit.id === p.id);

  const alertes = listerAlertes(base(), jour, p.id);
  const etatPropose = lignes[0]?.possession.etat ?? etatParDefaut(p.type);

  // Un prix par état possédé ou relevé.
  const etats = (Object.keys(ETATS) as Etat[]).filter(
    (e) => releves.some((r) => r.etat === e) || lignes.some((l) => l.possession.etat === e),
  );
  const montant = (n: number | null) => (n === null ? "" : afficherEuros(n));

  return (
    <>
      <div className="entete">
        {p.image && <Vignette url={p.image} alt={`Image de ${p.nom}`} className="grande" />}
        <div className="identite">
          <h1>{p.nom}</h1>
          <p className="note">
            {[LICENCES[p.licence], p.extension, TYPES[p.type], LANGUES[p.langue]].filter(Boolean).join(" · ")}
            {p.dateSortie && ` · sortie le ${afficherDate(p.dateSortie)}`}
            {p.prixPublic !== null && ` · prix public ${afficherEuros(p.prixPublic)}`}
          </p>
        </div>
        <div className="rangee">
          {LICENCES_CARDMARKET.includes(p.licence) && (
            <Link href={`/produits/${p.id}/image`}>{p.image ? "Changer l'image" : "Choisir une image"}</Link>
          )}
          <Link href={`/produits/${p.id}/offres`}>Chercher le meilleur prix</Link>
          <Link href={`/produits/${p.id}/modifier`}>Modifier</Link>
          {lignes.length === 0 && (
            <BoutonSupprimer
              action={actionSupprimerProduit.bind(null, p.id)}
              question={`Supprimer « ${p.nom} », son historique de prix et ses alertes ?`}
            />
          )}
          <Link href={`/collection/nouvelle?produit=${p.id}`} className="bouton principal">
            Ajouter à ma collection
          </Link>
        </div>
      </div>

      <section className="carte">
        <h2>Prix actuel</h2>
        {etats.length === 0 ? (
          <p>
            <Inconnu /> : aucun prix saisi pour l&apos;instant.
          </p>
        ) : (
          <div className="chiffres">
            {etats.map((e) => {
              const connus = releves.filter((r) => r.etat === e && r.devise === "EUR");
              const prix = prixActuel(relevesRetenus(connus, p.sourceValeur), jour);
              return (
                <div key={e}>
                  <h3>{ETATS[e]}</h3>
                  <strong>{prix ? afficherEuros(prix.montant) : <Inconnu />}</strong>
                  {prix && <Origine prix={prix} />}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {LICENCES_CARDMARKET.includes(p.licence) && (
        <section className="carte">
          <h2>Relevé automatique</h2>
          {lien ? (
            <>
              <p>
                Relié à la{" "}
                <a href={pageCardmarket(p.licence, lien.id)} target="_blank" rel="noreferrer">
                  fiche Cardmarket n° {lien.id}
                </a>
                {lien.serie !== "normal" && `, version ${lien.serie}`}. Le prix est relevé chaque jour pour l&apos;état «&nbsp;
                {ETATS[lien.etat]}&nbsp;». Cardmarket ne sépare pas les langues dans ses prix : saisis les tiens et choisis-les
                ci-dessous si l&apos;écart compte pour ce produit.
              </p>
              <Formulaire action={actionSourceValeur.bind(null, p.id)} bouton="Enregistrer le choix">
                <Selection
                  key={p.sourceValeur}
                  nom="sourceValeur"
                  label="Prix qui donne sa valeur au produit"
                  options={SOURCES_VALEUR}
                  defaultValue={p.sourceValeur}
                />
              </Formulaire>
              <div className="rangee">
                <Link href={`/catalogue?relier=${p.id}&genre=${p.type === "carte" ? "carte" : "scelle"}`}>
                  Changer de fiche
                </Link>
                <BoutonSupprimer
                  action={actionDelier.bind(null, p.id)}
                  question="Retirer le lien et supprimer les prix relevés automatiquement pour ce produit ?"
                  libelle="Retirer le lien"
                />
              </div>
            </>
          ) : (
            <p>
              Ce produit n&apos;est pas relié à Cardmarket : ses prix se saisissent à la main.{" "}
              <Link href={`/catalogue?relier=${p.id}&genre=${p.type === "carte" ? "carte" : "scelle"}`}>
                Le relier
              </Link>
            </p>
          )}
        </section>
      )}

      <section className="carte">
        <h2>Dans ma collection</h2>
        {lignes.length === 0 ? <p>Tu ne possèdes pas ce produit.</p> : <TableCollection lignes={lignes} sansProduit />}
      </section>

      <section className="carte" id="alertes">
        <h2>Alertes par email</h2>
        {alertes.length > 0 && <TableAlertes lignes={alertes} sansProduit />}
        <Formulaire action={actionCreerAlerte.bind(null, p.id)} bouton="Créer l'alerte" viderApres>
          <Selection
            nom="condition"
            label="Condition"
            options={CONDITIONS}
            defaultValue={lignes.length ? "seuil-haut" : "prix-cible"}
          />
          <Champ
            nom="seuil"
            label="Seuil"
            inputMode="decimal"
            aide="En euros, ou en % pour une variation, à la hausse comme à la baisse"
          />
          <Selection nom="etat" label="État" options={ETATS} defaultValue={etatPropose} />
        </Formulaire>
        <p className="note">
          Le seuil se compare au prix actuel affiché en haut de cette fiche : un prix de repère, pas une annonce.
          Pour un prix d&apos;achat cible, l&apos;appli cherche aussi chaque jour des annonces sur eBay et CardTrader, si leurs clés sont{" "}
          <Link href="/reglages#sites">configurées</Link>.
        </p>
      </section>

      <section className="carte">
        <h2>Saisir un prix</h2>
        <Formulaire action={actionReleve.bind(null, p.id)} bouton="Enregistrer le prix" viderApres>
          <Selection
            nom="etat"
            label="État"
            options={ETATS}
            defaultValue={etatPropose}
          />
          <Champ
            nom="source"
            label="Source"
            suggestions={SOURCES}
            aide={p.licence === "lego" ? undefined : "Un prix Cardmarket peut mélanger plusieurs langues"}
          />
          <Champ nom="date" label="Date" type="date" max={jour} defaultValue={jour} />
          <Montant nom="tendance" label="Tendance (€)" aide="Prix retenu en priorité" />
          <Montant nom="moyenne30" label="Moyenne 30 j (€)" aide="Retenue s'il n'y a pas de tendance" />
          <Montant nom="prixBas" label="Prix bas (€)" aide="Retenu en dernier" />
        </Formulaire>
        <p className="note">Un second prix le même jour, pour le même état et la même source, remplace le premier.</p>
      </section>

      <section className="carte">
        <h2>Historique des prix</h2>
        {releves.length === 0 ? (
          <p>Aucun relevé.</p>
        ) : (
          <div className="defile">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Source</th>
                  <th>État</th>
                  <th className="nombre">Tendance</th>
                  <th className="nombre">Moyenne 30 j</th>
                  <th className="nombre">Prix bas</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {releves.map((r) => (
                  <tr key={r.id}>
                    <td>{afficherDate(r.date)}</td>
                    <td>{r.source}</td>
                    <td>{ETATS[r.etat]}</td>
                    <td className="nombre">{montant(r.tendance)}</td>
                    <td className="nombre">{montant(r.moyenne30)}</td>
                    <td className="nombre">{montant(r.prixBas)}</td>
                    <td className="nombre">
                      <BoutonSupprimer
                        action={actionSupprimerReleve.bind(null, r.id)}
                        question={`Supprimer le relevé ${r.source} du ${afficherDate(r.date)} ?`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
