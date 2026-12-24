import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  chercherCatalogue,
  choisirSourceValeur,
  creerProduitRelie,
  relier,
} from "#catalogue/liens.ts";
import { lireProduit, schemaProduit } from "#catalogue/produits.ts";
import { creerPossession, schemaPossession } from "#collection/possessions.ts";
import { relevesRetenus, SOURCE_CARDMARKET } from "#core/calculs.ts";
import { lire } from "#core/saisie.ts";
import { decouperRecherche } from "#core/texte.ts";
import { ouvrirBase, type Db } from "#db/client.ts";
import type { LienCardmarket } from "#db/schema.ts";
import { etatReleves, licencesARelever, licencesSuivies, relever, releverProduit } from "#prix/automatique.ts";
import { enregistrerReleve, listerReleves, schemaReleve } from "#prix/releves.ts";
import { lireCatalogue, lireGuide, typeDeCategorie } from "#sources/cardmarket.ts";
import { lireCarte, rechercheCartes } from "#sources/tcgdex.ts";
import { cache, ErreurSource, type Requete } from "#sources/telechargement.ts";
import { synthese } from "#tableau-de-bord/synthese.ts";

const guide = (jour: string, prix: object[]) =>
  JSON.stringify({ version: 1, createdAt: `${jour}T02:42:10+0100`, priceGuides: prix });
const catalogue = (produits: [number, string, string][]) =>
  JSON.stringify({
    version: 1,
    createdAt: "2026-06-30T11:00:00+0100",
    products: produits.map(([idProduct, name, categoryName]) => ({ idProduct, name, categoryName })),
  });
const PRODUITS: [number, string, string][] = [
  [1, "Test Set 6 Booster Box Case", "Pokémon Display"],
  [2, "Test Set Booster Box", "Pokémon Display"],
  [3, "Test Set Elite Trainer Box", "Pokémon Elite Trainer Boxes"],
  [4, "Test Set Coin", "Pokémon Coins"],
];

describe("fichiers Cardmarket", () => {
  test("convertit en centimes et traite 0 comme une absence de prix", () => {
    const g = lireGuide(
      guide("2026-06-30", [
        { idProduct: 1, low: 109.99, trend: 186.13, avg30: null, "trend-holo": 3.93 },
        { idProduct: 2, low: 0, trend: null },
        { idProduct: 3, low: 0.29, trend: 0.58 },
      ]),
    );
    expect(g.date).toBe("2026-06-30");
    expect(g.prix(1, "normal")).toEqual({ prixBas: 10999, tendance: 18613, moyenne30: null });
    expect(g.prix(1, "reverse")).toEqual({ prixBas: null, tendance: 393, moyenne30: null });
    expect(g.prix(2, "normal")).toEqual({ prixBas: null, tendance: null, moyenne30: null });
    expect(g.prix(3, "normal")).toMatchObject({ prixBas: 29, tendance: 58 });
    expect(g.prix(99, "normal").tendance).toBeNull();
  });
  test.each([
    ["du HTML", "<html>"],
    ["une version inconnue", guide("2026-06-30", [{ idProduct: 1 }]).replace('"version":1', '"version":2')],
    ["un prix en texte", guide("2026-06-30", [{ idProduct: 1, trend: "12" }])],
    ["un prix négatif", guide("2026-06-30", [{ idProduct: 1, trend: -1 }])],
    ["un fichier vide", guide("2026-06-30", [])],
  ])("refuse %s", (_, texte) => expect(() => lireGuide(texte)).toThrow(ErreurSource));
  test("le catalogue laisse les jetons de côté", () => {
    expect(lireCatalogue("pokemon")(catalogue(PRODUITS)).produits.map((p) => p.categorie)).toEqual([
      "Display",
      "Display",
      "Elite Trainer Boxes",
    ]);
    expect(typeDeCategorie("Elite Trainer Boxes")).toBe("etb");
    expect(typeDeCategorie("Nouvelle catégorie")).toBe("autre");
  });
});

describe("relevé quotidien", () => {
  let db: Db;
  let dossier: string;
  /** Faux Cardmarket : contenu par fichier, avec un etag tiré du contenu. */
  let serveur: { prix: string | number; catalogue: string | number };
  let demandes: string[];

  const requete: Requete = async (url, init) => {
    const nom = String(url).includes("price_guide") ? "prix" : "catalogue";
    const contenu = serveur[nom];
    if (typeof contenu === "number") {
      if (contenu === 0) throw new TypeError("fetch failed");
      return new Response("", { status: contenu });
    }
    const etag = `"${contenu.length}-${contenu.slice(0, 60)}"`;
    if (new Headers(init?.headers).get("If-None-Match") === etag) {
      demandes.push(`${nom} 304`);
      return new Response(null, { status: 304 });
    }
    demandes.push(`${nom} 200`);
    return new Response(contenu, { headers: { etag } });
  };
  const c = () => cache(dossier, requete);
  const remplir = () => relever(db, c(), { licences: ["pokemon"] });
  const lien = (id: number, p: Partial<LienCardmarket> = {}) => ({
    cardmarket: { id, etat: "scelle", serie: "normal", ...p } as LienCardmarket,
  });
  function creer(langue: string, id: number, p: Partial<LienCardmarket> = {}) {
    const r = creerProduitRelie(
      db,
      schemaProduit.parse({ nom: "Test Set Booster Box", licence: "pokemon", type: "display", langue }),
      lien(id, p),
    );
    if (!r.ok) throw new Error(JSON.stringify(r.erreurs));
    return r.valeur;
  }

  beforeEach(() => {
    db = ouvrirBase(":memory:");
    dossier = mkdtempSync(path.join(tmpdir(), "releve-"));
    demandes = [];
    serveur = {
      prix: guide("2026-06-29", [
        { idProduct: 1, trend: 900, low: 850 },
        { idProduct: 2, trend: 150, low: 140 },
        { idProduct: 3, trend: null, low: null },
      ]),
      catalogue: catalogue(PRODUITS),
    };
  });
  afterEach(() => rmSync(dossier, { recursive: true }));

  test("remplit le catalogue, puis suit les produits reliés jour après jour", async () => {
    expect(await relever(db, c())).toEqual([]);
    expect(demandes).toEqual([]);
    expect(await remplir()).toMatchObject([{ licence: "pokemon", dateFichier: "2026-06-29", misAJour: 0, erreur: null }]);
    expect(licencesARelever(db, "2026-06-30")).toEqual([]);
    expect(chercherCatalogue(db, "magic", "booster").entrees).toEqual([]);
    expect(chercherCatalogue(db, "pokemon", "booster BOX test").entrees).toMatchObject([
      { id: 2, tendance: 15000, prixBas: 14000 },
      { id: 1 },
    ]);

    const fr = creer("fr", 2);
    const ja = creer("ja", 3);
    expect(licencesARelever(db, "2026-06-29")).toEqual([]);
    expect(licencesARelever(db, "2026-06-30")).toEqual(["pokemon"]);
    releverProduit(db, fr, c());
    expect(listerReleves(db, fr)).toMatchObject([
      { source: SOURCE_CARDMARKET, etat: "scelle", date: "2026-06-29", tendance: 15000 },
    ]);

    expect(await relever(db, c())).toEqual([]);
    expect(demandes.slice(-2).sort()).toEqual(["catalogue 304", "prix 304"]);

    serveur.prix = guide("2026-06-30", [{ idProduct: 2, trend: 160, low: 141 }]);
    expect(await relever(db, c())).toMatchObject([{ dateFichier: "2026-06-30", misAJour: 1, sansPrix: 1 }]);
    expect(listerReleves(db, fr).map((r) => r.tendance)).toEqual([16000, 15000]);
    expect(listerReleves(db, ja)).toEqual([]);
    expect(etatReleves(db)).toMatchObject({ licences: [{ date: "2026-06-30", relies: 2 }], erreurs: [] });
    expect(etatReleves(db).licences[0]?.sansPrix.map((p) => p.id)).toEqual([ja]);
  });

  test.each([
    ["réseau coupé", 0, "injoignable"],
    ["refus du site", 403, "403"],
    ["fichier absent", 404, "introuvable"],
    ["format changé", '{"version":2}', "format"],
  ])("%s : aucun prix ne change et l'erreur est journalisée", async (_, panne, message) => {
    await remplir();
    const id = creer("fr", 2);
    releverProduit(db, id, c());
    const bon = guide("2026-06-30", [{ idProduct: 2, trend: 160 }]);
    serveur = { prix: bon, catalogue: panne };
    const [p] = await relever(db, c());
    expect(p?.erreur).toContain(message);
    expect(listerReleves(db, id)).toHaveLength(1);
    expect(etatReleves(db)).toMatchObject({ licences: [{ date: "2026-06-29", erreur: p?.erreur }] });
    expect(readdirSync(dossier).filter((f) => f.endsWith(".tmp"))).toEqual([]);

    // Dès que la panne cesse, le prix manqué est rattrapé.
    serveur.catalogue = catalogue(PRODUITS);
    expect(await relever(db, c())).toMatchObject([{ misAJour: 1, erreur: null }]);
    expect(listerReleves(db, id)[0]).toMatchObject({ date: "2026-06-30", tendance: 16000 });
  });

  test("deux demandes simultanées ne font qu'un relevé", async () => {
    const [a, b] = await Promise.all([remplir(), remplir()]);
    expect(a).toEqual(b);
    expect(demandes).toHaveLength(2);
  });

  test("le prix manuel ne compte que si on le choisit, et survit au relevé du lendemain", async () => {
    await remplir();
    const id = creer("fr", 2);
    creerPossession(db, id, schemaPossession.parse({ quantite: "1", etat: "scelle" }));
    releverProduit(db, id, c());
    enregistrerReleve(
      db,
      id,
      schemaReleve.parse({ etat: "scelle", source: "eBay FR", date: "2026-06-29", tendance: "120" }),
    );
    expect(synthese(db, "2026-06-30").valeur).toBe(15000);
    choisirSourceValeur(db, id, "manuel");
    expect(synthese(db, "2026-06-30").valeur).toBe(12000);
    serveur.prix = guide("2026-06-30", [{ idProduct: 2, trend: 160 }]);
    await relever(db, c());
    expect(synthese(db, "2026-06-30").valeur).toBe(12000);
    expect(listerReleves(db, id)).toHaveLength(3);
  });

  test("changer de fiche supprime les prix de l'ancienne, pas les prix manuels", async () => {
    await remplir();
    const id = creer("fr", 1);
    releverProduit(db, id, c());
    enregistrerReleve(db, id, schemaReleve.parse({ etat: "scelle", source: "x", date: "2026-06-01", tendance: "1" }));
    relier(db, id, lien(2));
    releverProduit(db, id, c());
    expect(listerReleves(db, id).map((r) => r.tendance)).toEqual([15000, 100]);
    relier(db, id, {});
    expect(listerReleves(db, id)).toMatchObject([{ source: "x" }]);
    expect(lireProduit(db, id)?.identifiantsExternes).toEqual({});
  });

  test("choisir deux fois la même fiche ne crée qu'un produit, une autre fiche est refusée", () => {
    const id = creer("fr", 2);
    expect(creer("fr", 2)).toBe(id);
    expect(creer("ja", 2)).not.toBe(id);
    expect(() => creer("fr", 1)).toThrow("autre fiche");
  });
});

test("le nom du relevé automatique est réservé", () =>
  expect(
    lire(schemaReleve, { etat: "scelle", source: SOURCE_CARDMARKET, date: "2026-01-01", tendance: "1" }).ok,
  ).toBe(false));

test("sans prix Cardmarket pour cet état, les prix manuels prennent le relais", () => {
  const manuel = { id: 1, produitId: 1, etat: "sans-boite", source: "eBay", date: "2026-01-01", prixBas: 1, tendance: null, moyenne30: null } as const;
  expect(relevesRetenus([manuel], "cardmarket")).toEqual([manuel]);
});

describe("TCGdex", () => {
  const reponses =
    (r: Record<string, unknown>): Requete =>
    async (url) => {
      const chemin = decodeURIComponent(String(url).replace("https://api.tcgdex.net/v2/", ""));
      const cle = Object.keys(r).find((k) => chemin.startsWith(k));
      return cle ? Response.json(r[cle]) : new Response("{}", { status: 404 });
    };

  test("sépare le nom du numéro", () => {
    expect(decouperRecherche("dracaufeu 199/165")).toEqual({ nom: "dracaufeu", numero: "199" });
    expect(decouperRecherche("Pikachu SWSH020")).toEqual({ nom: "Pikachu", numero: "SWSH020" });
    expect(decouperRecherche("dracaufeu ex")).toEqual({ nom: "dracaufeu ex", numero: null });
    expect(decouperRecherche("151")).toEqual({ nom: "151", numero: null });
  });

  test("filtre le numéro exact, les mots du nom et les cartes TCG Pocket", async () => {
    const requete = reponses({
      "fr/cards": [
        { id: "sv03.5-006", localId: "006", name: "Dracaufeu-ex" },
        { id: "sv03.5-106", localId: "106", name: "Dracaufeu-ex" },
        { id: "base1-6", localId: "6", name: "Dracaufeu" },
        { id: "A1-006", localId: "006", name: "Dracaufeu-ex" },
        { id: "sv03.5-133", localId: "133", name: "Évoli" },
      ],
      "fr/sets": [{ id: "sv03.5", name: "151" }],
      "fr/series/tcgp": { sets: [{ id: "A1" }] },
    });
    const chercher = rechercheCartes(requete);
    expect((await chercher("evoli", "fr")).cartes).toHaveLength(1);
    const { cartes } = await chercher("dracaufeu ex 6", "fr");
    expect(cartes).toEqual([{ id: "sv03.5-006", nom: "Dracaufeu-ex", numero: "006", extension: "151", image: null }]);
  });

  test("relie chaque version à la bonne série de prix", async () => {
    const carte = {
      id: "s-1",
      localId: "001",
      name: "Bulbizarre",
      set: { id: "s", name: "Test", cardCount: { official: 165 } },
      pricing: { cardmarket: { idProduct: 10 } },
      variants_detailed: [
        { type: "Normal", size: "Standard", thirdParty: { cardmarket: 11 } },
        { type: "Reverse", size: "Standard" },
        { type: "Normal", size: "Standard", stamp: ["Logo"] },
      ],
    };
    const c = await lireCarte("s-1", "fr", reponses({ "fr/cards/s-1": carte, "fr/sets/s": { releaseDate: "2023-09-22" } }));
    expect(c).toMatchObject({ nom: "Bulbizarre 001/165", dateSortie: "2023-09-22" });
    expect(c?.versions).toEqual([
      { libelle: "Normal", courante: true, lien: { id: 11, etat: "a-la-piece", serie: "normal" } },
      { libelle: "Reverse", courante: false, lien: { id: 10, etat: "a-la-piece", serie: "reverse" } },
      { libelle: "Normal, Logo", courante: false, lien: null },
    ]);
  });

  test("la liste des cartes n'est téléchargée qu'une fois, sauf après un échec", async () => {
    let appels = 0;
    let panne = true;
    const bonne = reponses({ "fr/cards": [{ id: "s-1", localId: "1", name: "Évoli" }] });
    const chercher = rechercheCartes(async (url, init) => {
      appels++;
      return panne ? new Response("", { status: 503 }) : bonne(url, init);
    });
    await expect(chercher("evoli", "fr")).rejects.toThrow("503");
    panne = false;
    appels = 0;
    await chercher("evoli", "fr");
    await chercher("evoli", "fr");
    expect(appels).toBe(3);
  });

  test("carte inconnue et format changé", async () => {
    expect(await lireCarte("x-1", "fr", reponses({}))).toBeNull();
    await expect(lireCarte("x-1", "fr", reponses({ "fr/cards/x-1": { id: 3 } }))).rejects.toThrow(ErreurSource);
  });
});
