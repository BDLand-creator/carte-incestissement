/** Sans accents ni majuscules, pour comparer. Ne touche pas aux signes japonais (が reste が). */
export const sansAccents = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase();

/** Mots d'une recherche, comparables à un texte passé par `sansAccents`. */
export const mots = (q: string) => sansAccents(q).split(/[\s\-·・]+/).filter(Boolean);

/** "dracaufeu 199" ou "dracaufeu 199/165" : le dernier mot, s'il contient un chiffre, est le numéro. */
export function decouperRecherche(q: string): { nom: string; numero: string | null } {
  const parties = q.trim().split(/\s+/);
  const dernier = parties.at(-1) ?? "";
  if (parties.length < 2 || !/^[a-z]{0,4}\d+[a-z]?(\/\S*)?$/i.test(dernier))
    return { nom: parties.join(" "), numero: null };
  return { nom: parties.slice(0, -1).join(" "), numero: dernier.split("/")[0]! };
}
