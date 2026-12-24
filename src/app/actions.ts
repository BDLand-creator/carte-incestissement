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
import {
  choisirSourceValeur,
  creerProduitRelie,
  lireEntree,
  relier,
} from "#catalogue/liens.ts";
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
import { relever, releverProduit } from "#prix/automatique.ts";
import { enregistrerReleve, schemaReleve, supprimerReleve } from "#prix/releves.ts";
import { enregistrerReglages, schemaReglages } from "#reglages/reglages.ts";
import { lireCarte, type LangueCarte } from "#sources/tcgdex.ts";
import { typeDeCategorie } from "#sources/cardmarket.ts";
import { ErreurSource } from "#sources/telechargement.ts";
import type { Identifiants } from "#db/schema.ts";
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

/** Relie un produit existant, ou en crée un à partir de `saisie`. */
function enregistrerLien(
  relierA: number | null,
  ids: Identifiants,
  saisie: Record<string, string>,
): EtatFormulaire & { id?: number } {
  let id = relierA;
  if (id !== null) {
    if (!lireProduit(base(), id)) return DISPARU;
    relier(base(), id, ids);
  } else {
    const p = lire(schemaProduit, saisie);
    if (!p.ok) return { erreurs: { general: Object.values(p.erreurs).join(". ") } };
    const r = creerProduitRelie(base(), p.valeur, ids);
    if (!r.ok) return r;
    id = r.valeur;
  }
  releverProduit(base(), id);
  actualiser();
  return { id };
}

export async function actionChoisirScelle(
  idCardmarket: number,
  langue: LangueCarte,
  relierA: number | null,
): Promise<EtatFormulaire> {
  const e = lireEntree(base(), idCardmarket);
  if (!e) return DISPARU;
  const r = enregistrerLien(
    relierA,
    { cardmarket: { id: e.id, etat: "scelle", serie: "normal" } },
    { nom: e.nom, licence: e.licence, type: typeDeCategorie(e.categorie), langue },
  );
  if (r.erreurs) return r;
  redirect(`/produits/${r.id}`);
}

export async function actionChoisirCarte(
  idTcgdex: string,
  version: number,
  langue: LangueCarte,
  relierA: number | null,
): Promise<EtatFormulaire> {
  let carte;
  try {
    carte = await lireCarte(idTcgdex, langue);
  } catch (e) {
    if (e instanceof ErreurSource) return { erreurs: { general: e.message } };
    throw e;
  }
  const v = carte?.versions[version];
  if (!carte || !v) return DISPARU;
  const r = enregistrerLien(
    relierA,
    { tcgdex: carte.id, ...(v.lien ? { cardmarket: v.lien } : {}) },
    {
      nom: v.courante ? carte.nom : `${carte.nom} (${v.libelle})`,
      extension: carte.extension,
      licence: "pokemon",
      type: "carte",
      langue,
      dateSortie: carte.dateSortie ?? "",
    },
  );
  if (r.erreurs) return r;
  redirect(`/produits/${r.id}`);
}

export async function actionDelier(produitId: number) {
  const p = lireProduit(base(), produitId);
  if (!p) return;
  const { cardmarket: _, ...reste } = p.identifiantsExternes;
  relier(base(), produitId, reste);
  actualiser();
}

export async function actionSourceValeur(produitId: number, _: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const choix = d.get("sourceValeur");
  if (choix !== "cardmarket" && choix !== "manuel") return { erreurs: { sourceValeur: "Choix inconnu" } };
  choisirSourceValeur(base(), produitId, choix);
  actualiser();
  return { message: "Choix enregistré" };
}

export async function actionRelever(): Promise<EtatFormulaire> {
  const p = await relever(base());
  actualiser();
  if (p?.erreur) return { erreurs: { general: p.erreur } };
  return { message: p ? `${p.misAJour} prix mis à jour` : "Rien de nouveau chez Cardmarket" };
}
