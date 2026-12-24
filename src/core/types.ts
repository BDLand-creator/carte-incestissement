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
  coffret: "Coffret",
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

export type Licence = keyof typeof LICENCES;
export type TypeProduit = keyof typeof TYPES;
export type Langue = keyof typeof LANGUES;
export type Etat = keyof typeof ETATS;

/** Clés d'un dictionnaire de libellés, typées pour zod et Drizzle. */
export function cles<T extends Record<string, string>>(dico: T) {
  return Object.keys(dico) as [keyof T & string, ...(keyof T & string)[]];
}
