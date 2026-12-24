import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema.ts";

/** Ouvre la base et la met à jour. ":memory:" pour les tests. */
export function ouvrirBase(chemin: string) {
  if (chemin !== ":memory:") mkdirSync(path.dirname(path.resolve(chemin)), { recursive: true });
  const sqlite = new Database(chemin);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db;
}

export type Db = ReturnType<typeof ouvrirBase>;

// Conservée entre deux rechargements à chaud en développement.
const memoire = globalThis as typeof globalThis & { baseCollection?: Db };

export const cheminBase = () => process.env.DATABASE_PATH || "data/collection.db";

export function base(): Db {
  return (memoire.baseCollection ??= ouvrirBase(cheminBase()));
}
