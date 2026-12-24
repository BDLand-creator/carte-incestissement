import type { Produit } from "../db/schema.ts";
import type { Livraison } from "../reglages/reglages.ts";
import type { Requete } from "../sources/telechargement.ts";

export type LangueOffre = "fr" | "en" | "ja" | "autre";

export type Offre = {
  id: string;
  titre: string;
  url: string;
  /** Centimes d'euro. */
  prix: number;
  /** Prix affiché par le site quand il n'est pas en euros. */
  prixOrigine: string | null;
  /** null : inconnu. Jamais compté comme gratuit sans le dire. */
  port: number | null;
  /** Frais payés par l'acheteur en plus du prix. null : inconnus. */
  frais: number | null;
  langue: LangueOffre | null;
  /** La langue vient du titre, pas d'une information du site. */
  langueDuTitre: boolean;
  etat: string;
  /** null : état non précisé. */
  neuf: boolean | null;
  vendeur: {
    nom: string;
    pays: string | null;
    /** Nombre d'évaluations, null si le site ne le donne pas. */
    evaluations: number | null;
    /** Pour cent d'évaluations positives. */
    positives: number | null;
    professionnel: boolean | null;
  };
  /** Nombre d'exemplaires vendus ensemble. */
  lot: number;
};

export type Demande = {
  produit: Produit;
  /** Une recherche par ligne, la plus précise d'abord. */
  recherches: string[];
  livraison: Livraison;
  /** Prix de repère en centimes, null s'il est inconnu. */
  repere: number | null;
};

export type Contexte = { env: Record<string, string | undefined>; requete: Requete; enEuros: (montant: number, devise: string) => Promise<number> };

/** Résultat d'un moteur de recherche : une page, pas une offre vérifiée. */
export type PageWeb = {
  titre: string;
  url: string;
  site: string;
  extrait: string;
  /** Premier prix en euros lu dans l'extrait. */
  prix: number | null;
};
