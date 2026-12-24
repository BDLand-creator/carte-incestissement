import { and, eq, isNull, ne, or } from "drizzle-orm";
import { expedier } from "../alertes/alertes.ts";
import { envoyeur, type Envoyer } from "../alertes/email.ts";
import { decrireRegle } from "../alertes/regles.ts";
import { afficherEuros } from "../core/argent.ts";
import { aujourdhui } from "../core/dates.ts";
import { ETATS } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import { alerte, produit } from "../db/schema.ts";
import { clesManquantes, contexteParDefaut, interrogerCardtrader, interrogerEbay, preparer, prixDeRepere, type OffreSignalee } from "./index.ts";
import { bonneLangue, coutTotal } from "./regles.ts";
import type { Contexte } from "./types.ts";

/** Recherche quotidienne d'annonces pour les produits qui ont un prix d'achat cible. */

const PAR_SITE = 5;

const decrire = (o: OffreSignalee) => {
  const { montant, complet } = coutTotal(o);
  const pays = o.vendeur.pays ? `, ${o.vendeur.pays}` : "";
  return [
    `${afficherEuros(montant)}${complet ? "" : " + port ou frais à vérifier"} · ${o.titre}${pays}`,
    ...(o.langue === null ? ["  Langue non précisée"] : []),
    ...o.risques.map((r) => `  Attention : ${r}`),
    `  ${o.url}`,
  ].join("\n");
};

export type BilanOffres = { cherches: number; signales: number; erreurs: string[] };

async function verifier(db: Db, envoyer: Envoyer | null, c: Contexte, jour: string): Promise<BilanOffres> {
  const bilan: BilanOffres = { cherches: 0, signales: 0, erreurs: [] };
  // Sans site à interroger ou sans email, chercher consommerait les quotas pour rien.
  if (!envoyer || (clesManquantes("ebay", c.env).length && clesManquantes("cardtrader", c.env).length)) return bilan;
  const dues = db
    .select({ alerte, produit })
    .from(alerte)
    .innerJoin(produit, eq(alerte.produitId, produit.id))
    .where(and(eq(alerte.condition, "prix-cible"), alerte.active, or(isNull(alerte.offreVerifieeLe), ne(alerte.offreVerifieeLe, jour))))
    .all();
  for (const { alerte: a, produit: p } of dues) {
    // Une boîte ouverte ou un set sans boîte ne se distinguent pas dans les annonces.
    if (a.etat === "sans-boite") continue;
    const d = await preparer(db, p, prixDeRepere(db, p, a.etat, jour)?.montant ?? a.seuil);
    const reponses = [
      { site: "CardTrader", r: await interrogerCardtrader(db, d, c) },
      { site: "eBay", r: await interrogerEbay(d, c) },
    ];
    bilan.cherches++;
    let suspectes = 0;
    const blocs: string[] = [];
    let echec = false;
    for (const { site, r } of reponses) {
      if (r.etat === "erreur") {
        bilan.erreurs.push(`${p.nom}, ${site} : ${r.message}`);
        echec = true;
      }
      if (r.etat !== "ok") continue;
      const sous = r.trouves.filter(
        (o) => bonneLangue(o, p) && (a.etat !== "scelle" || o.neuf !== false) && coutTotal(o).montant / o.lot <= a.seuil,
      );
      const sures = sous.filter((o) => !o.risques.some((x) => /anormalement|titre parle/.test(x)));
      suspectes += sous.length - sures.length;
      if (sures.length) blocs.push(`${site}\n${sures.slice(0, PAR_SITE).map(decrire).join("\n")}`);
    }
    const noter = (offreEnvoyee: boolean) =>
      db.update(alerte).set({ offreEnvoyee, offreVerifieeLe: jour }).where(eq(alerte.id, a.id)).run();
    if (!blocs.length) {
      // Une source en panne ne prouve pas que l'annonce a disparu.
      noter(echec && a.offreEnvoyee);
      continue;
    }
    if (a.offreEnvoyee) {
      noter(true);
      continue;
    }
    const texte = [
      `${p.nom}, ${ETATS[a.etat]}`,
      decrireRegle(a),
      ...blocs,
      ...(suspectes ? [`${suspectes} annonce${suspectes > 1 ? "s" : ""} au prix ou au titre suspect, à voir dans l'appli.`] : []),
      "--\nAnnonces relevées aujourd'hui, elles peuvent avoir changé. Pas de nouvel email pour ce produit tant qu'il reste une annonce sous ton prix.\n",
    ].join("\n\n");
    // Le journal ne garde aucune donnée des sites, seulement le nom du produit.
    const erreur = await expedier(db, envoyer, { sujet: `Annonce sous ton prix : ${p.nom}`, texte }, `${p.nom}, annonce sous ${afficherEuros(a.seuil)}`);
    if (erreur) {
      bilan.erreurs.push(erreur);
      break;
    }
    noter(true);
    bilan.signales++;
  }
  return bilan;
}

// Partagé entre les pages et la tâche de fond, qui ne chargent pas le même exemplaire du module.
const memoire = globalThis as typeof globalThis & { offresEnCours?: Promise<BilanOffres> };

/** Au plus une fois par jour et par produit. */
export function verifierOffres(
  db: Db,
  envoyer: Envoyer | null = envoyeur(),
  c: Contexte = contexteParDefaut(),
  jour = aujourdhui(),
): Promise<BilanOffres> {
  memoire.offresEnCours ??= verifier(db, envoyer, c, jour).finally(() => delete memoire.offresEnCours);
  return memoire.offresEnCours;
}
