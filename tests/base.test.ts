import { beforeEach, describe, expect, test } from "vitest";
import {
  correspond,
  creerProduit,
  listerProduits,
  modifierProduit,
  schemaProduit,
  supprimerProduit,
} from "#catalogue/produits.ts";
import { analyserCsv, exporterCsv, importerCsv } from "#collection/csv.ts";
import { creerPossession, listerPossessions, schemaPossession } from "#collection/possessions.ts";
import { aujourdhui, ilYA } from "#core/dates.ts";
import { lire } from "#core/saisie.ts";
import { ouvrirBase, type Db } from "#db/client.ts";
import { enregistrerReleve, listerReleves, schemaReleve } from "#prix/releves.ts";
import { enregistrerReglages, lireReglages } from "#reglages/reglages.ts";
import { synthese } from "#tableau-de-bord/synthese.ts";

let db: Db;
beforeEach(() => {
  db = ouvrirBase(":memory:");
});

const JOUR = "2026-06-30";

const saisieProduit = (p: Record<string, string> = {}) =>
  schemaProduit.parse({ nom: "Display test", licence: "pokemon", type: "display", langue: "fr", ...p });

function ajouterProduit(p: Record<string, string> = {}): number {
  const r = creerProduit(db, saisieProduit(p));
  if (!r.ok) throw new Error(JSON.stringify(r.erreurs));
  return r.valeur;
}
const posseder = (id: number, p: Record<string, string> = {}) =>
  creerPossession(db, id, schemaPossession.parse({ quantite: "1", etat: "scelle", prixAchat: "100", ...p }));
const relever = (id: number, date: string, p: Record<string, string>) =>
  enregistrerReleve(db, id, schemaReleve.parse({ etat: "scelle", source: "Cardmarket", date, ...p }));

describe("catalogue", () => {
  test("chaque langue est un produit distinct, un doublon est refusé", () => {
    ajouterProduit();
    ajouterProduit({ langue: "ja" });
    expect(creerProduit(db, saisieProduit({ nom: "DISPLAY TEST" })).ok).toBe(false);
    expect(listerProduits(db)).toHaveLength(2);
  });
  test("une modification ne peut pas créer de doublon", () => {
    ajouterProduit();
    const ja = ajouterProduit({ langue: "ja" });
    expect(modifierProduit(db, ja, saisieProduit()).ok).toBe(false);
    expect(modifierProduit(db, ja, saisieProduit({ langue: "ja", extension: "EV1" })).ok).toBe(true);
  });
  test("une carte exige une langue, le Lego n'en a pas", () => {
    const carte = { nom: "x", licence: "magic", type: "carte" };
    expect(lire(schemaProduit, carte)).toMatchObject({ ok: false, erreurs: { langue: "Champ obligatoire" } });
    expect(lire(schemaProduit, { ...carte, langue: "aucune" }).ok).toBe(false);
    expect(saisieProduit({ licence: "lego", type: "set", langue: "fr" }).langue).toBe("aucune");
  });
  test("recherche et filtres", () => {
    ajouterProduit({ nom: "Coffret Évolutions", extension: "Série 1" });
    const [p] = listerProduits(db);
    expect(correspond(p!, { q: "serie evolutions" })).toBe(true);
    expect(correspond(p!, { q: "evolutions 2" })).toBe(false);
    expect(correspond(p!, { langue: "ja" })).toBe(false);
  });
  test("un produit possédé ne peut pas être supprimé", () => {
    const id = ajouterProduit();
    relever(id, JOUR, { tendance: "10" });
    posseder(id);
    expect(supprimerProduit(db, id)).toBe(false);
    const libre = ajouterProduit({ langue: "en" });
    relever(libre, JOUR, { tendance: "10" });
    expect(supprimerProduit(db, libre)).toBe(true);
    expect(listerReleves(db, libre)).toHaveLength(0);
    expect(listerReleves(db, id)).toHaveLength(1);
  });
});

describe("relevés", () => {
  test("un seul relevé par jour, état et source", () => {
    const id = ajouterProduit();
    relever(id, JOUR, { tendance: "10", prixBas: "8" });
    relever(id, JOUR, { tendance: "12" });
    relever(id, JOUR, { tendance: "5", etat: "sans-boite" });
    const rs = listerReleves(db, id);
    expect(rs).toHaveLength(2);
    expect(rs.find((r) => r.etat === "scelle")).toMatchObject({ tendance: 1200, prixBas: null });
  });
  test("refuse un relevé sans prix, sans date ou dans le futur", () => {
    const r = { etat: "scelle", source: "x", date: JOUR };
    expect(lire(schemaReleve, r).ok).toBe(false);
    expect(lire(schemaReleve, { ...r, tendance: "1", date: "" }).ok).toBe(false);
    expect(lire(schemaReleve, { ...r, tendance: "1", date: ilYA(-1, aujourdhui()) }).ok).toBe(false);
    expect(lire(schemaReleve, { ...r, tendance: "1", date: aujourdhui() }).ok).toBe(true);
  });
});

test("les réglages partent vides et se remplacent", () => {
  expect(lireReglages(db)).toEqual({ commission: null, port: null, emballage: null });
  enregistrerReglages(db, { commission: 500, port: 0, emballage: null });
  enregistrerReglages(db, { commission: 600, port: 0, emballage: 10 });
  expect(lireReglages(db)).toEqual({ commission: 600, port: 0, emballage: 10 });
});

describe("synthèse", () => {
  test("base vide : tout est inconnu", () =>
    expect(synthese(db, JOUR)).toMatchObject({ lignes: 0, investi: null, valeur: null, brute: null, nette: null }));

  test("un produit sans prix compte dans l'investi mais pas dans la plus-value", () => {
    const a = ajouterProduit();
    const b = ajouterProduit({ langue: "ja" });
    posseder(a, { quantite: "2" });
    posseder(b, { prixAchat: "50" });
    relever(a, JOUR, { tendance: "130" });
    const s = synthese(db, JOUR);
    expect(s).toMatchObject({
      lignes: 2,
      unites: 3,
      sansPrix: 1,
      investi: 25000,
      investiCompare: 20000,
      valeur: 26000,
      brute: 6000,
      nette: null,
      fraisSaisis: false,
    });
    expect(s.parLangue).toMatchObject([
      { cle: "fr", valeur: 26000, part: 1, sansPrix: 0 },
      { cle: "ja", valeur: null, part: null, sansPrix: 1 },
    ]);
  });

  test("un set sans boîte ne prend pas le prix du scellé", () => {
    const a = ajouterProduit({ licence: "lego", type: "set" });
    posseder(a, { etat: "sans-boite" });
    relever(a, JOUR, { tendance: "300" });
    expect(synthese(db, JOUR).valeur).toBeNull();
  });

  test("l'évolution ne compare que ce qui a un prix aux deux dates", () => {
    const a = ajouterProduit();
    const b = ajouterProduit({ langue: "ja" });
    posseder(a, { quantite: "2" });
    posseder(b);
    relever(a, ilYA(30, JOUR), { tendance: "100" });
    relever(a, JOUR, { tendance: "110" });
    relever(b, JOUR, { tendance: "999" });
    const [semaine, mois, an] = synthese(db, JOUR).evolutions;
    expect(semaine).toMatchObject({ comparees: 1, ecart: 2000, ratio: 0.1 });
    expect(mois).toMatchObject({ comparees: 1, ecart: 2000, ratio: 0.1 });
    expect(an).toMatchObject({ comparees: 0, ecart: null, ratio: null });
  });
});

describe("CSV", () => {
  const ENTETE = "nom;licence;type;langue;quantite;etat;prix_achat_unitaire;date_achat";

  test("un export se réimporte à l'identique dans une base vide", () => {
    const a = ajouterProduit({ nom: 'Le "gros"; coffret', extension: "=SOMME(A1)", prixPublic: "59,99" });
    posseder(a, { vendeur: "-Boutique\nParis", dateAchat: "2026-01-05", frais: "4,50" });
    posseder(a, { prixAchat: "" });
    const b = ajouterProduit({ nom: "ポケモン", langue: "ja" });
    posseder(b, { quantite: "3", stockage: "'=x" });
    const csv = exporterCsv(db);
    expect(csv).toContain("'=SOMME(A1)");

    const autre = ouvrirBase(":memory:");
    expect(importerCsv(autre, csv)).toEqual({ ok: true, ajoutees: 3, ignorees: 0, produitsCrees: 2 });
    expect(exporterCsv(autre).split("\r\n").sort()).toEqual(csv.split("\r\n").sort());
    expect(importerCsv(autre, csv)).toEqual({ ok: true, ajoutees: 0, ignorees: 3, produitsCrees: 0 });
  });

  test("deux lignes identiques dans un même fichier sont deux achats", () => {
    const l = "Display;Pokémon;display;Français;1;scellé;100;05/01/2026";
    expect(importerCsv(db, [ENTETE, l, l].join("\n"))).toMatchObject({ ajoutees: 2, produitsCrees: 1 });
    expect(importerCsv(db, [ENTETE, l, l, l].join("\n"))).toMatchObject({ ajoutees: 1, ignorees: 2 });
  });

  test("à la première erreur rien n'est enregistré, et chaque erreur est située", () => {
    const r = importerCsv(
      db,
      [
        ENTETE,
        "Bon;magic;carte;en;1;à la pièce;2;",
        "Mauvais;pokemon;display;fr;0;scellé;abc;",
        ";digimon;display;fr;1;scellé;1;",
      ].join("\n"),
    );
    expect(r.ok).toBe(false);
    const erreurs = r.ok ? [] : r.erreurs;
    expect(erreurs).toHaveLength(4);
    expect(erreurs[0]).toMatch(/^Ligne 3, quantite/);
    expect(erreurs[1]).toMatch(/^Ligne 3, prix_achat_unitaire/);
    expect(erreurs[2]).toMatch(/^Ligne 4, nom/);
    expect(listerPossessions(db)).toHaveLength(0);
    expect(listerProduits(db)).toHaveLength(0);
  });

  test("colonnes manquantes, inconnues, guillemet ouvert, fichier vide", () => {
    for (const csv of ["", ENTETE, "nom;prix\na;1", `${ENTETE};couleur\na`, `${ENTETE}\n"a;b`])
      expect(importerCsv(db, csv).ok, csv).toBe(false);
  });

  test("virgule comme séparateur et numéro de ligne après un champ multiligne", () => {
    expect(analyserCsv('a,b\n"x\ny","1,5"\nz,2\n')).toEqual([
      { numero: 1, champs: ["a", "b"] },
      { numero: 2, champs: ["x\ny", "1,5"] },
      { numero: 4, champs: ["z", "2"] },
    ]);
  });
});
