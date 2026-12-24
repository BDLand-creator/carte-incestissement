export const LICENCES = {
  pokemon: "Pokémon",
  "one-piece": "One Piece",
  yugioh: "Yu-Gi-Oh!",
  magic: "Magic",
  "dragon-ball": "Dragon Ball Fusion World",
  lego: "Lego",
} as const;

export const TYPES = {
  display: "Display",
  etb: "ETB",
  booster: "Booster",
  coffret: "Coffret",
  deck: "Deck",
  carte: "Carte",
  set: "Set",
  minifig: "Minifig",
  autre: "Autre",
} as const;

/** « aucune » est réservé au Lego, qui n'a pas de langue. */
export const LANGUES = {
  fr: "Français",
  en: "Anglais",
  ja: "Japonais",
  aucune: "Sans langue",
} as const;

export const ETATS = {
  scelle: "Scellé",
  "sans-boite": "Sans boîte",
  "a-la-piece": "À la pièce",
} as const;

/** Prix qui valorise un produit relié à Cardmarket. */
export const SOURCES_VALEUR = {
  cardmarket: "Cardmarket, toutes langues",
  manuel: "Mes prix saisis à la main",
} as const;

export const CONDITIONS = {
  "seuil-haut": "Seuil haut",
  "seuil-bas": "Seuil bas",
  "prix-cible": "Prix d'achat cible",
  "variation-7": "Variation sur 7 jours",
  "variation-30": "Variation sur 30 jours",
} as const;

/** Un display encore imprimé peut être réassorti, ce qui freine son prix. */
export const EDITIONS = {
  arretee: "Arrêtée",
  "en-cours": "Encore imprimée",
} as const;

export type Licence = keyof typeof LICENCES;
export type TypeProduit = keyof typeof TYPES;
export type Langue = keyof typeof LANGUES;
/** Langue d'une carte ou d'une boîte de cartes. */
export type LangueCarte = Exclude<Langue, "aucune">;
export type Etat = keyof typeof ETATS;
export type SourceValeur = keyof typeof SOURCES_VALEUR;
export type Edition = keyof typeof EDITIONS;
export type Condition = keyof typeof CONDITIONS;

/** Clés d'un dictionnaire de libellés, typées pour zod et Drizzle. */
export function cles<T extends Record<string, string>>(dico: T) {
  return Object.keys(dico) as [keyof T & string, ...(keyof T & string)[]];
}
