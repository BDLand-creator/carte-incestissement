"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  creerProduit,
  lireProduit,
  modifierProduit,
  schemaProduit,
  supprimerProduit,
} from "#catalogue/produits.ts";
import { importerCsv, type ResultatImport } from "#collection/csv.ts";
import {
  creerPossession,
  lirePossession,
  modifierPossession,
  schemaPossession,
  supprimerPossession,
} from "#collection/possessions.ts";
import { lire } from "#core/saisie.ts";
import { base } from "#db/client.ts";
import { enregistrerReleve, schemaReleve, supprimerReleve } from "#prix/releves.ts";
import { enregistrerReglages, schemaReglages } from "#reglages/reglages.ts";
import type { EtatFormulaire } from "#ui/Formulaire.tsx";

const champs = (d: FormData) => Object.fromEntries([...d].filter(([, v]) => typeof v === "string"));
const actualiser = () => revalidatePath("/", "layout");
const DISPARU = { erreurs: { general: "Cet élément n'existe plus. Recharge la page." } };

/** id null : création. */
export async function actionProduit(id: number | null, _: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const saisie = lire(schemaProduit, champs(d));
  if (!saisie.ok) return saisie;
  if (id !== null && !lireProduit(base(), id)) return DISPARU;
  const r = id === null ? creerProduit(base(), saisie.valeur) : modifierProduit(base(), id, saisie.valeur);
  if (!r.ok) return r;
  actualiser();
  redirect(`/produits/${r.valeur}`);
}

export async function actionSupprimerProduit(id: number) {
  if (!supprimerProduit(base(), id)) return;
  actualiser();
  redirect("/produits");
}

export async function actionAjouterPossession(
  produitId: number,
  _: EtatFormulaire,
  d: FormData,
): Promise<EtatFormulaire> {
  const saisie = lire(schemaPossession, champs(d));
  if (!saisie.ok) return saisie;
  if (!lireProduit(base(), produitId)) return DISPARU;
  creerPossession(base(), produitId, saisie.valeur);
  actualiser();
  redirect(`/produits/${produitId}`);
}

export async function actionModifierPossession(id: number, _: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const saisie = lire(schemaPossession, champs(d));
  if (!saisie.ok) return saisie;
  if (!lirePossession(base(), id)) return DISPARU;
  modifierPossession(base(), id, saisie.valeur);
  actualiser();
  redirect("/collection");
}

export async function actionSupprimerPossession(id: number) {
  supprimerPossession(base(), id);
  actualiser();
}

export async function actionReleve(produitId: number, _: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const saisie = lire(schemaReleve, champs(d));
  if (!saisie.ok) return saisie;
  if (!lireProduit(base(), produitId)) return DISPARU;
  enregistrerReleve(base(), produitId, saisie.valeur);
  actualiser();
  return { message: "Prix enregistré" };
}

export async function actionSupprimerReleve(id: number) {
  supprimerReleve(base(), id);
  actualiser();
}

export async function actionReglages(_: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const saisie = lire(schemaReglages, champs(d));
  if (!saisie.ok) return saisie;
  enregistrerReglages(base(), saisie.valeur);
  actualiser();
  return { message: "Réglages enregistrés" };
}

export async function actionImport(d: FormData): Promise<ResultatImport> {
  const fichier = d.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { ok: false, erreurs: ["Choisis un fichier CSV"] };
  const octets = await fichier.arrayBuffer();
  let texte: string;
  try {
    texte = new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    // Excel enregistre par défaut ses CSV en Windows-1252.
    texte = new TextDecoder("windows-1252").decode(octets);
  }
  const r = importerCsv(base(), texte);
  if (r.ok) actualiser();
  return r;
}
