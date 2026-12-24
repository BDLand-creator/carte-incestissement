import { notFound } from "next/navigation";

/** Lit un identifiant d'adresse et charge l'élément, ou affiche la page 404. */
export function trouver<T>(id: string | string[] | undefined, charger: (id: number) => T | undefined): T {
  const element = typeof id === "string" && /^\d{1,15}$/.test(id) ? charger(Number(id)) : undefined;
  return element ?? notFound();
}
