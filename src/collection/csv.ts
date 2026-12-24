import { creerProduit, schemaProduit, trouverIdentique } from "../catalogue/produits.ts";
import { centiemesEnTexte } from "../core/argent.ts";
import { lire } from "../core/saisie.ts";
import { ETATS, LANGUES, LICENCES, TYPES } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import {
  creerPossession,
  listerPossessions,
  schemaPossession,
  type SaisiePossession,
} from "./possessions.ts";

/** Colonne du fichier -> champ de la saisie. L'ordre est celui de l'export. */
const COLONNES = {
  nom: "nom",
  licence: "licence",
  extension: "extension",
  type: "type",
  langue: "langue",
  date_sortie: "dateSortie",
  prix_public: "prixPublic",
  quantite: "quantite",
  etat: "etat",
  prix_achat_unitaire: "prixAchat",
  frais: "frais",
  date_achat: "dateAchat",
  vendeur: "vendeur",
  stockage: "stockage",
} as const;

const OBLIGATOIRES = ["nom", "licence", "type", "quantite", "etat"];

type LigneCsv = { numero: number; champs: string[] };

/** Lecture RFC 4180 : guillemets doublés et retours à la ligne entre guillemets acceptés. */
export function analyserCsv(texte: string): LigneCsv[] | null {
  const t = texte.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const entete = t.split("\n", 1)[0]!;
  const separateur = [";", ",", "\t"].sort((a, b) => entete.split(b).length - entete.split(a).length)[0]!;

  const lignes: LigneCsv[] = [];
  let champs: string[] = [];
  let champ = "";
  let entreGuillemets = false;
  let numero = 1;
  let debut = 1;
  const finDeLigne = () => {
    champs.push(champ);
    if (champs.some((c) => c.trim() !== "")) lignes.push({ numero: debut, champs });
    champs = [];
    champ = "";
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (c === "\n") numero++;
    if (entreGuillemets) {
      if (c !== '"') champ += c;
      else if (t[i + 1] === '"') champ += t[++i];
      else entreGuillemets = false;
    } else if (c === '"' && champ === "") entreGuillemets = true;
    else if (c === separateur) {
      champs.push(champ);
      champ = "";
    } else if (c === "\n") {
      finDeLigne();
      debut = numero;
    } else champ += c;
  }
  if (entreGuillemets) return null;
  finDeLigne();
  return lignes;
}

// Une cellule qui commence par = + - @ serait exécutée comme une formule par Excel :
// on la précède d'une apostrophe à l'export et on la retire à l'import.
const proteger = (c: string) => (/^'*[=+\-@]/.test(c) ? `'${c}` : c);
const deproteger = (c: string) => (/^'+[=+\-@]/.test(c) ? c.slice(1) : c);

function cellule(valeur: string): string {
  const c = proteger(valeur);
  return /[";\n\r]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c;
}

/** Séparateur « ; », virgule décimale et BOM : le fichier s'ouvre directement dans Excel en français. */
export function exporterCsv(db: Db): string {
  const lignes = listerPossessions(db)
    .reverse()
    .map(({ produit: p, possession: o }) => [
      p.nom,
      LICENCES[p.licence],
      p.extension,
      TYPES[p.type],
      LANGUES[p.langue],
      p.dateSortie ?? "",
      centiemesEnTexte(p.prixPublic),
      String(o.quantite),
      ETATS[o.etat],
      centiemesEnTexte(o.prixAchat),
      centiemesEnTexte(o.frais),
      o.dateAchat ?? "",
      o.vendeur,
      o.stockage,
    ]);
  return "\uFEFF" + [Object.keys(COLONNES), ...lignes].map((l) => l.map(cellule).join(";") + "\r\n").join("");
}

export type ResultatImport =
  | { ok: true; ajoutees: number; ignorees: number; produitsCrees: number }
  | { ok: false; erreurs: string[] };

const empreinte = (produitId: number, p: SaisiePossession) =>
  JSON.stringify([produitId, p.quantite, p.etat, p.prixAchat, p.frais, p.dateAchat, p.vendeur, p.stockage]);

/**
 * Tout ou rien : à la première erreur, rien n'est enregistré et toutes les erreurs sont listées.
 * Une ligne déjà présente à l'identique est ignorée, pour pouvoir réimporter un export.
 */
export function importerCsv(db: Db, texte: string): ResultatImport {
  const lignes = analyserCsv(texte);
  if (!lignes) return { ok: false, erreurs: ["Un guillemet n'est jamais refermé dans le fichier"] };
  const [entete, ...donnees] = lignes;
  if (!entete || !donnees.length) return { ok: false, erreurs: ["Le fichier ne contient aucune ligne"] };

  const colonnes = entete.champs.map((c) => c.trim().toLowerCase());
  const manquantes = OBLIGATOIRES.filter((c) => !colonnes.includes(c));
  if (manquantes.length) return { ok: false, erreurs: [`Colonnes manquantes : ${manquantes.join(", ")}`] };
  const inconnues = colonnes.filter((c) => c !== "" && !(c in COLONNES));
  if (inconnues.length) return { ok: false, erreurs: [`Colonnes inconnues : ${inconnues.join(", ")}`] };
  if (new Set(colonnes.filter(Boolean)).size !== colonnes.filter(Boolean).length)
    return { ok: false, erreurs: ["Une colonne apparaît deux fois"] };

  const erreurs: string[] = [];
  const lues = donnees.flatMap(({ numero, champs }) => {
    if (champs.length > colonnes.length) {
      erreurs.push(`Ligne ${numero} : ${champs.length} cellules pour ${colonnes.length} colonnes`);
      return [];
    }
    const saisie: Record<string, string> = {};
    colonnes.forEach((c, i) => {
      if (c) saisie[COLONNES[c as keyof typeof COLONNES]] = deproteger(champs[i] ?? "");
    });
    const p = lire(schemaProduit, saisie);
    const o = lire(schemaPossession, saisie);
    if (p.ok && o.ok) return [{ produit: p.valeur, possession: o.valeur }];
    const detail = { ...(p.ok ? {} : p.erreurs), ...(o.ok ? {} : o.erreurs) };
    for (const [colonne, champ] of Object.entries(COLONNES))
      if (detail[champ]) erreurs.push(`Ligne ${numero}, ${colonne} : ${detail[champ]}`);
    return [];
  });
  if (erreurs.length) return { ok: false, erreurs };

  return db.transaction((tx) => {
    // La transaction a la même interface de requête que la base.
    const t = tx as unknown as Db;
    const presentes = new Map<string, number>();
    for (const { possession: o } of listerPossessions(t)) {
      const e = empreinte(o.produitId, o);
      presentes.set(e, (presentes.get(e) ?? 0) + 1);
    }
    const bilan = { ok: true as const, ajoutees: 0, ignorees: 0, produitsCrees: 0 };
    for (const l of lues) {
      let id = trouverIdentique(t, l.produit)?.id;
      if (id === undefined) {
        const cree = creerProduit(t, l.produit);
        if (!cree.ok) throw new Error("Produit impossible à créer");
        id = cree.valeur;
        bilan.produitsCrees++;
      }
      const e = empreinte(id, l.possession);
      const reste = presentes.get(e) ?? 0;
      if (reste > 0) {
        presentes.set(e, reste - 1);
        bilan.ignorees++;
      } else {
        creerPossession(t, id, l.possession);
        bilan.ajoutees++;
      }
    }
    return bilan;
  });
}
