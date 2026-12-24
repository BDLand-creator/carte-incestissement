/** Sans accents ni majuscules, pour comparer. Ne touche pas aux signes japonais (が reste が). */
export const sansAccents = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase();
