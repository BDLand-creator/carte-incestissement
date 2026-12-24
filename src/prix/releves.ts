import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { SOURCE_CARDMARKET, type Releve } from "../core/calculs.ts";
import * as s from "../core/saisie.ts";
import { ETATS, type Etat } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import { relevePrix } from "../db/schema.ts";

export const schemaReleve = z
  .object({
    etat: s.choix(ETATS),
    source: s
      .texteObligatoire(100)
      .refine((t) => t !== SOURCE_CARDMARKET, "Nom réservé aux relevés automatiques"),
    date: s.datePasseeFacultative
      .refine((d) => d !== null, "Champ obligatoire")
      .transform((d) => d!),
    prixBas: s.eurosFacultatifs,
    tendance: s.eurosFacultatifs,
    moyenne30: s.eurosFacultatifs,
  })
  .refine((r) => r.prixBas !== null || r.tendance !== null || r.moyenne30 !== null, {
    path: ["tendance"],
    message: "Saisis au moins un des trois prix",
  });

export type SaisieReleve = Pick<Releve, "etat" | "source" | "date" | "prixBas" | "tendance" | "moyenne30">;

/** Un second relevé le même jour (même produit, état et source) remplace le premier. */
export function enregistrerReleve(db: Db, produitId: number, r: SaisieReleve) {
  const { prixBas, tendance, moyenne30 } = r;
  db.insert(relevePrix)
    .values({ ...r, produitId })
    .onConflictDoUpdate({
      target: [relevePrix.produitId, relevePrix.etat, relevePrix.source, relevePrix.date],
      set: { prixBas, tendance, moyenne30 },
    })
    .run();
}

export const listerReleves = (db: Db, produitId: number) =>
  db
    .select()
    .from(relevePrix)
    .where(eq(relevePrix.produitId, produitId))
    .orderBy(desc(relevePrix.date), desc(relevePrix.id))
    .all();

export const supprimerReleve = (db: Db, id: number) =>
  db.delete(relevePrix).where(eq(relevePrix.id, id)).run();

const cle = (produitId: number, etat: Etat) => `${produitId}/${etat}`;

/** Relevés en euros, rangés par produit et par état. */
export function indexerReleves(db: Db) {
  const index = new Map<string, Releve[]>();
  for (const r of db.select().from(relevePrix).where(eq(relevePrix.devise, "EUR")).all()) {
    const k = cle(r.produitId, r.etat);
    const liste = index.get(k);
    if (liste) liste.push(r);
    else index.set(k, [r]);
  }
  return (produitId: number, etat: Etat) => index.get(cle(produitId, etat)) ?? [];
}
