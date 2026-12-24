"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  activerAlerte,
  creerAlerte,
  envoyerTest,
  resumerVerification,
  schemaAlerte,
  supprimerAlerte,
  verifierAlertes,
} from "#alertes/alertes.ts";
import { envoyeur } from "#alertes/email.ts";
import {
  creerProduit,
  lireProduit,
  modifierProduit,
  modifierRecherche,
  schemaProduit,
  supprimerProduit,
} from "#catalogue/produits.ts";
import { lireFiche } from "#catalogue/cartes.ts";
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
import type { LangueCarte, Licence } from "#core/types.ts";
import { base } from "#db/client.ts";
import { choisirImage, illustrer } from "#images/choix.ts";
import { actualiserImages } from "#images/index.ts";
import { erreursDe, guideEnCache, relever, releverProduit, resumer } from "#prix/automatique.ts";
import { enregistrerReleve, schemaReleve, supprimerReleve } from "#prix/releves.ts";
import { chercherOffres, type ResultatRecherche } from "#offres/index.ts";
import { lireRecherches } from "#offres/mots.ts";
import { enregistrerLivraison, enregistrerReglages, schemaLivraison, schemaReglages } from "#reglages/reglages.ts";
import { LICENCES_CARDMARKET, typeDeCategorie } from "#sources/cardmarket.ts";
import { ErreurSource } from "#sources/telechargement.ts";
import { actualiserStrategie, enregistrerDisplay, LICENCES_STRATEGIE, schemaDisplay } from "#strategie/index.ts";
import type { Identifiants } from "#db/schema.ts";
import type { EtatFormulaire } from "#ui/Formulaire.tsx";

const champs = (d: FormData) => Object.fromEntries([...d].filter(([, v]) => typeof v === "string"));
const actualiser = () => revalidatePath("/", "layout");
const DISPARU = { erreurs: { general: "Cet élément n'existe plus. Recharge la page." } };

/** Message de réussite, suivi du sort des alertes que ce changement a déclenchées. */
async function avecAlertes(message: string): Promise<EtatFormulaire> {
  const alertes = resumerVerification(await verifierAlertes(base()));
  actualiser();
  return { message: alertes ? `${message}. ${alertes}` : message };
}

async function mettreImage(id: number, imageFiche: string | null = null) {
  const p = lireProduit(base(), id)!;
  await illustrer(base(), p, imageFiche);
  // La première liste d'images d'une licence prend quelques minutes : on n'attend pas.
  void actualiserImages(base(), p.licence);
}

/** id null : création. */
export async function actionProduit(id: number | null, _: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const saisie = lire(schemaProduit, champs(d));
  if (!saisie.ok) return saisie;
  if (id !== null && !lireProduit(base(), id)) return DISPARU;
  const r = id === null ? creerProduit(base(), saisie.valeur) : modifierProduit(base(), id, saisie.valeur);
  if (!r.ok) return r;
  if (id === null) await mettreImage(r.valeur);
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
  return avecAlertes("Prix enregistré");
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
async function enregistrerLien(
  relierA: number | null,
  ids: Identifiants,
  saisie: Record<string, string>,
  image: string | null = null,
): Promise<EtatFormulaire & { id?: number }> {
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
  await mettreImage(id, image);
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
  const r = await enregistrerLien(
    relierA,
    { cardmarket: { id: e.id, etat: "scelle", serie: "normal" } },
    { nom: e.nom, licence: e.licence, type: typeDeCategorie(e.categorie), langue },
  );
  if (r.erreurs) return r;
  redirect(`/produits/${r.id}`);
}

export async function actionChoisirCarte(
  licence: Licence,
  idCarte: string,
  cle: string,
  langue: LangueCarte,
  relierA: number | null,
): Promise<EtatFormulaire> {
  if (!LICENCES_CARDMARKET.includes(licence)) return DISPARU;
  let carte;
  try {
    carte = await lireFiche(base(), licence, idCarte, langue, guideEnCache(licence));
  } catch (e) {
    if (e instanceof ErreurSource) return { erreurs: { general: e.message } };
    throw e;
  }
  const v = carte?.versions.find((x) => x.cle === cle);
  if (!carte || !v) return DISPARU;
  const r = await enregistrerLien(
    relierA,
    { ...carte.ids, ...(v.lien ? { cardmarket: v.lien } : {}) },
    { nom: v.nom, extension: v.extension, licence, type: "carte", langue, dateSortie: carte.dateSortie ?? "" },
    carte.image,
  );
  if (r.erreurs) return r;
  redirect(`/produits/${r.id}`);
}

/** url vide : retirer l'image. */
export async function actionImage(produitId: number, url: string): Promise<EtatFormulaire> {
  if (!choisirImage(base(), produitId, url)) return DISPARU;
  actualiser();
  redirect(`/produits/${produitId}`);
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
  return avecAlertes("Choix enregistré");
}

/** licence null : relevé du jour des licences suivies. Sinon, catalogue complet de cette licence. */
export async function actionRelever(licence: Licence | null): Promise<EtatFormulaire> {
  if (licence !== null && !LICENCES_CARDMARKET.includes(licence)) return DISPARU;
  const passages = await relever(base(), undefined, licence ? { licences: [licence], complet: true } : {});
  const bilan = await avecAlertes(resumer(passages) ?? "Rien de nouveau chez Cardmarket");
  const erreurs = erreursDe(passages);
  return erreurs.length ? { erreurs: { general: erreurs.join(". ") } } : bilan;
}

export async function actionCreerAlerte(produitId: number, _: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const saisie = lire(schemaAlerte, champs(d));
  if (!saisie.ok) return saisie;
  if (!lireProduit(base(), produitId)) return DISPARU;
  const r = creerAlerte(base(), produitId, saisie.valeur);
  return r.ok ? avecAlertes("Alerte créée") : r;
}

export async function actionActiverAlerte(id: number, active: boolean): Promise<EtatFormulaire> {
  activerAlerte(base(), id, active);
  return avecAlertes(active ? "Reprise" : "En pause");
}

export async function actionSupprimerAlerte(id: number) {
  supprimerAlerte(base(), id);
  actualiser();
}

export async function actionVerifierAlertes(): Promise<EtatFormulaire> {
  const v = await verifierAlertes(base());
  actualiser();
  const message = resumerVerification(v) ?? "Aucune alerte à envoyer";
  return v.erreur ? { erreurs: { general: message } } : { message };
}

export async function actionEmailTest(): Promise<EtatFormulaire> {
  const envoyer = envoyeur();
  if (!envoyer) return { erreurs: { general: "L'email n'est pas configuré" } };
  const erreur = await envoyerTest(base(), envoyer);
  if (!erreur) return avecAlertes("Email envoyé, vérifie ta boîte de réception");
  actualiser();
  return { erreurs: { general: erreur } };
}

export async function actionLivraison(_: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const saisie = lire(schemaLivraison, champs(d));
  if (!saisie.ok) return saisie;
  enregistrerLivraison(base(), saisie.valeur);
  actualiser();
  return { message: "Livraison enregistrée" };
}

/** Champ vide : retour aux recherches déduites du nom. */
export async function actionRecherches(produitId: number, _: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  if (!lireProduit(base(), produitId)) return DISPARU;
  modifierRecherche(base(), produitId, lireRecherches(String(d.get("recherche") ?? "")));
  actualiser();
  return { message: "Recherches enregistrées" };
}

export async function actionChercherOffres(produitId: number): Promise<ResultatRecherche | null> {
  const p = lireProduit(base(), produitId);
  return p ? chercherOffres(base(), p) : null;
}

/** Le téléchargement continue en arrière-plan : la page suit son avancement. */
export async function actionActualiserStrategie(licence: Licence | null): Promise<EtatFormulaire> {
  if (licence !== null && !LICENCES_STRATEGIE.includes(licence)) return DISPARU;
  void actualiserStrategie(base(), licence ? [licence] : LICENCES_STRATEGIE);
  actualiser();
  return {};
}

export async function actionDisplay(id: number, _: EtatFormulaire, d: FormData): Promise<EtatFormulaire> {
  const saisie = lire(schemaDisplay, champs(d));
  if (!saisie.ok) return saisie;
  if (!enregistrerDisplay(base(), id, saisie.valeur)) return DISPARU;
  actualiser();
  return { message: "Enregistré" };
}
