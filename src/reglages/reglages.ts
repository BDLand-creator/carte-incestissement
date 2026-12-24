import { z } from "zod";
import type { FraisDeVente } from "../core/calculs.ts";
import * as s from "../core/saisie.ts";
import type { Db } from "../db/client.ts";
import { reglage } from "../db/schema.ts";

export const schemaReglages = z.object({
  commission: s.pourcentFacultatif,
  port: s.eurosFacultatifs,
  emballage: s.eurosFacultatifs,
});

export function lireReglages(db: Db): FraisDeVente {
  const r = db.select().from(reglage).get();
  return { commission: r?.commission ?? null, port: r?.port ?? null, emballage: r?.emballage ?? null };
}

export function enregistrerReglages(db: Db, f: FraisDeVente) {
  db.insert(reglage).values({ id: 1, ...f }).onConflictDoUpdate({ target: reglage.id, set: f }).run();
}
