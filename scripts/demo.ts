/**
 * Crée une base de démonstration et ouvre l'appli dessus : npm run demo
 * Tout y est fictif, produits et prix compris. Ta vraie base n'est jamais touchée.
 */
import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { creerAlerte } from "#alertes/alertes.ts";
import { creerProduit, listerProduits, schemaProduit } from "#catalogue/produits.ts";
import { creerPossession, schemaPossession } from "#collection/possessions.ts";
import { aujourdhui, ilYA } from "#core/dates.ts";
import { ouvrirBase } from "#db/client.ts";
import { CLES } from "#offres/index.ts";
import { enregistrerReleve, schemaReleve } from "#prix/releves.ts";
import { enregistrerReglages } from "#reglages/reglages.ts";

const CHEMIN = "data/demo.db";
for (const f of [CHEMIN, `${CHEMIN}-wal`, `${CHEMIN}-shm`]) if (existsSync(f)) rmSync(f);
const db = ouvrirBase(CHEMIN);
const jour = aujourdhui();

type Exemple = {
  produit: Record<string, string>;
  possession: Record<string, string>;
  /** Jours écoulés -> tendance en euros. */
  prix: Record<number, string>;
};

const exemples: Exemple[] = [
  {
    produit: { nom: "[Démo] Display A", licence: "pokemon", extension: "Extension fictive 1", type: "display", langue: "fr" },
    possession: { quantite: "3", etat: "scelle", prixAchat: "120", frais: "9,90", stockage: "Armoire" },
    prix: { 400: "110", 40: "145", 10: "152", 0: "158,50" },
  },
  {
    produit: { nom: "[Démo] Display A", licence: "pokemon", extension: "Extension fictive 1", type: "display", langue: "ja" },
    possession: { quantite: "2", etat: "scelle", prixAchat: "65", stockage: "Armoire" },
    prix: { 35: "80", 8: "76", 0: "74" },
  },
  {
    produit: { nom: "[Démo] Coffret B", licence: "one-piece", extension: "Extension fictive 2", type: "coffret", langue: "en" },
    possession: { quantite: "1", etat: "scelle", prixAchat: "210", frais: "12", stockage: "Étagère" },
    prix: { 9: "190", 1: "185" },
  },
  {
    produit: { nom: "[Démo] Carte C", licence: "magic", extension: "Extension fictive 3", type: "carte", langue: "en" },
    possession: { quantite: "4", etat: "a-la-piece", prixAchat: "", stockage: "Classeur" },
    prix: { 0: "12,30" },
  },
  {
    produit: { nom: "[Démo] Set D", licence: "lego", type: "set" },
    possession: { quantite: "1", etat: "sans-boite", prixAchat: "49,99", stockage: "Grenier" },
    prix: {},
  },
];

for (const e of exemples) {
  const produit = creerProduit(db, schemaProduit.parse(e.produit));
  if (!produit.ok) throw new Error(JSON.stringify(produit.erreurs));
  const { etat } = e.possession;
  creerPossession(
    db,
    produit.valeur,
    schemaPossession.parse({ ...e.possession, dateAchat: ilYA(420, jour), vendeur: "Vendeur fictif" }),
  );
  for (const [jours, tendance] of Object.entries(e.prix))
    enregistrerReleve(
      db,
      produit.valeur,
      schemaReleve.parse({ etat, source: "Prix fictif", date: ilYA(Number(jours), jour), tendance }),
    );
}
const [display] = listerProduits(db, { q: "display a", langue: "fr" });
creerAlerte(db, display!.id, { etat: "scelle", condition: "seuil-haut", seuil: 20000 });
creerAlerte(db, display!.id, { etat: "scelle", condition: "variation-30", seuil: 500 });
enregistrerReglages(db, { commission: 1000, port: 500, emballage: 100 });
console.log(`Base de démonstration créée : ${CHEMIN}`);

// Sans clé non plus : la démonstration ne consomme aucun quota.
const sansCles = Object.fromEntries(Object.values(CLES).flat().map((c) => [c, ""]));
// Adresse vide : la démonstration n'envoie jamais d'email, même si ton .env est rempli.
spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "3001"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_PATH: CHEMIN, RELEVE_AUTO: "non", GMAIL_ADRESSE: "", GMAIL_MOT_DE_PASSE: "", ...sansCles },
});
