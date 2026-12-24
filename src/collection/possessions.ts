import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import * as s from "../core/saisie.ts";
import { ETATS } from "../core/types.ts";
import type { Db } from "../db/client.ts";
import { possession, produit } from "../db/schema.ts";

export const schemaPossession = z.object({
  quantite: s.quantite,
  etat: s.choix(ETATS),
  prixAchat: s.eurosFacultatifs,
  frais: s.eurosFacultatifs.transform((f) => f ?? 0),
  dateAchat: s.datePasseeFacultative,
  vendeur: s.texteLibre(),
  stockage: s.texteLibre(),
});

export type SaisiePossession = z.output<typeof schemaPossession>;

export function listerPossessions(db: Db) {
  return db
    .select({ possession, produit })
    .from(possession)
    .innerJoin(produit, eq(possession.produitId, produit.id))
    .orderBy(desc(possession.dateAchat), desc(possession.id))
    .all();
}

export type LigneCollection = ReturnType<typeof listerPossessions>[number];

export const lirePossession = (db: Db, id: number) =>
  db
    .select({ possession, produit })
    .from(possession)
    .innerJoin(produit, eq(possession.produitId, produit.id))
    .where(eq(possession.id, id))
    .get();

export const creerPossession = (db: Db, produitId: number, p: SaisiePossession) =>
  db.insert(possession).values({ ...p, produitId }).returning({ id: possession.id }).get().id;

export const modifierPossession = (db: Db, id: number, p: SaisiePossession) =>
  db.update(possession).set(p).where(eq(possession.id, id)).run();

export const supprimerPossession = (db: Db, id: number) =>
  db.delete(possession).where(eq(possession.id, id)).run();
