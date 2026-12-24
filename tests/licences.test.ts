import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { lireFiche, rechercher } from "#catalogue/cartes.ts";
import { nommerExtension } from "#catalogue/extensions.ts";
import { chercherCatalogue, creerProduitRelie } from "#catalogue/liens.ts";
import { creerProduit, lireProduit, schemaProduit } from "#catalogue/produits.ts";
import { aujourdhui, ilYA } from "#core/dates.ts";
import type { Licence } from "#core/types.ts";
import { ouvrirBase, type Db } from "#db/client.ts";
import { catalogueImage, produit } from "#db/schema.ts";
import { candidats, choisirImage, illustrer, imageSure, motsScelle, numeroDeCarte } from "#images/choix.ts";
import { obtenirImage } from "#images/fichiers.ts";
import { actualiserImages, dateImages, erreurImages } from "#images/index.ts";
import { etatReleves, guideEnCache, relever, releverProduit } from "#prix/automatique.ts";
import { listerReleves } from "#prix/releves.ts";
import { lireCatalogue, lireGuide, typeDeCategorie } from "#sources/cardmarket.ts";
import { chercherCartesMagic, lireCarteMagic } from "#sources/scryfall.ts";
import { cache, ErreurSource, type Requete } from "#sources/telechargement.ts";
import { cleYgo, indexYgo, type CarteYgo } from "#sources/ygoprodeck.ts";

type Fiche = [id: number, nom: string, categorie: string, extension?: number];
const JOUR = aujourdhui();
const guide = (prix: object[]) => JSON.stringify({ version: 1, createdAt: `${JOUR}T02:42:10+0100`, priceGuides: prix });
const catalogue = (fiches: Fiche[], jour = JOUR) =>
  JSON.stringify({
    version: 1,
    createdAt: `${jour}T02:42:10+0100`,
    products: fiches.map(([idProduct, name, categoryName, idExpansion]) => ({ idProduct, name, categoryName, idExpansion })),
  });

let db: Db;
let dossier: string;
beforeEach(() => {
  db = ouvrirBase(":memory:");
  dossier = mkdtempSync(path.join(tmpdir(), "licences-"));
});
afterEach(() => rmSync(dossier, { recursive: true }));

const ygo = (cartes: CarteYgo[]) => async () => ({ cartes, parNom: new Map(cartes.map((c) => [cleYgo(c.en), c])) });
const sansYgo = async () => {
  throw new ErreurSource("db.ygoprodeck.com est injoignable");
};

/** Faux Cardmarket. Les fichiers sont désignés par la fin de leur nom : « prix_18 », « scelle_18 », « cartes_18 ». */
function cardmarket(fichiers: Record<string, string | number>) {
  const demandes: string[] = [];
  const requete: Requete = async (url, init) => {
    const nom = path
      .basename(String(url), ".json")
      .replace("price_guide", "prix")
      .replace("products_nonsingles", "scelle")
      .replace("products_singles", "cartes");
    demandes.push(nom);
    const f = fichiers[nom] ?? 404;
    if (typeof f === "number") return new Response("", { status: f });
    const etag = `"${f.length}"`;
    if (new Headers(init?.headers).get("If-None-Match") === etag) return new Response(null, { status: 304 });
    return new Response(f, { headers: { etag } });
  };
  return { demandes, c: cache(dossier, requete), fichiers };
}

const ONE_PIECE = {
  prix_18: guide([
    { idProduct: 1, trend: 1138 },
    { idProduct: 10, trend: 2.82 },
    { idProduct: 11, trend: 546.38 },
    { idProduct: 12, trend: 2.1 },
  ]),
  scelle_18: catalogue([
    [1, "Romance Dawn Booster Box", "One Piece Booster Boxes", 5229],
    [2, "Romance Dawn Booster (Non-English)", "One Piece Booster", 5484],
  ]),
  cartes_18: catalogue([
    [10, "Roronoa Zoro (OP01-001)", "One Piece Single", 5229],
    [11, "Roronoa Zoro (OP01-001)", "One Piece Single", 5229],
    [12, "Roronoa Zoro (OP01-001)", "One Piece Single", 5484],
    [13, "Nami (OP01-016)", "One Piece Single", 9999],
  ]),
};

describe("fichiers Cardmarket des autres licences", () => {
  test("Dragon Ball ne garde que Fusion World", () => {
    const { produits } = lireCatalogue("dragon-ball")(
      catalogue([
        [1, "Galactic Battle Booster", "Dragon Ball Super Boosters", 1],
        [2, "Awakened Pulse Booster [Fusion World] (Non-English)", "Dragon Ball Super Boosters", 2],
      ]),
    );
    expect(produits).toEqual([{ id: 2, nom: "Awakened Pulse Booster (Non-English)", categorie: "Boosters", extension: 2 }]);
  });
  test("écarte les billets de tournoi et reconnaît les types", () => {
    const { produits } = lireCatalogue("magic")(
      catalogue([
        [1, "German Magic 1 Startgeld", "Magic Event Tickets"],
        [2, 'Commander: ""Animated Army"" Deck', "Magic Intropack"],
        [3, "Alpha Booster Box", "Magic Display"],
      ]),
    );
    expect(produits.map((p) => [p.nom, typeDeCategorie(p.categorie)])).toEqual([
      ['Commander: "Animated Army" Deck', "deck"],
      ["Alpha Booster Box", "display"],
    ]);
  });
  test("la série foil ne remplace jamais la série normale", () => {
    const g = lireGuide(guide([{ idProduct: 1, trend: 0, "trend-foil": 7.22 }]));
    expect(g.prix(1, "normal").tendance).toBeNull();
    expect(g.prix(1, "foil").tendance).toBe(722);
  });
});

test.each<[string[], string | null]>([
  [["Romance Dawn Booster Box", "Romance Dawn Booster", "Romance Dawn Box Promotion Booster", "Full Set"], "Romance Dawn"],
  [["Romance Dawn Booster (Non-English)", "Romance Dawn Booster Box (Non-English)"], "Romance Dawn (Non-English)"],
  [["Wings Booster (Asia Region Legal)", "Wings Booster (Non-English)"], "Wings (Asia Region Legal / Non-English)"],
  [["Structure Deck: Gates"], "Structure Deck: Gates"],
  [["DON!! Card Pack Vol.1 Booster", "Regional Pack Booster"], null],
  [["Coffret A", "Coffret B"], null],
])("nom d'extension déduit de %j", (produits, nom) => expect(nommerExtension(produits)).toBe(nom));

describe("relevé de plusieurs licences", () => {
  const creer = (licence: Licence, id: number) => {
    const p = schemaProduit.parse({ nom: `Produit ${id}`, licence, type: "display", langue: "fr" });
    const r = creerProduitRelie(db, p, { cardmarket: { id, etat: "scelle", serie: "normal" } });
    if (!r.ok) throw new Error("création refusée");
    return r.valeur;
  };

  test("ne télécharge que les licences suivies, et la panne de l'une épargne l'autre", async () => {
    const { c, demandes } = cardmarket({ ...ONE_PIECE, prix_1: 503, scelle_1: catalogue([[5, "X", "Magic Display"]]) });
    const op = creer("one-piece", 1);
    creer("magic", 5);
    const passages = await relever(db, c);
    expect(passages).toMatchObject([
      { licence: "one-piece", misAJour: 1, erreur: null },
      { licence: "magic", erreur: "downloads.s3.cardmarket.com a répondu 503" },
    ]);
    expect(new Set(demandes)).toEqual(new Set(["prix_18", "scelle_18", "cartes_18", "prix_1", "scelle_1"]));
    expect(listerReleves(db, op)).toMatchObject([{ tendance: 113800 }]);
    expect(etatReleves(db).erreurs).toEqual(["Magic : downloads.s3.cardmarket.com a répondu 503"]);
  });

  test("le catalogue des cartes ne se recharge qu'une fois par semaine, ou sur demande", async () => {
    const { c, demandes, fichiers } = cardmarket({ ...ONE_PIECE });
    creer("one-piece", 1);
    await relever(db, c);
    demandes.length = 0;
    await relever(db, c);
    expect(demandes).not.toContain("cartes_18");
    await relever(db, c, { licences: ["one-piece"], complet: true });
    expect(demandes).toContain("cartes_18");

    fichiers.cartes_18 = catalogue([[14, "Luffy (OP01-024)", "One Piece Single", 5229]], ilYA(8, JOUR));
    await relever(db, c, { licences: ["one-piece"], complet: true });
    demandes.length = 0;
    await relever(db, c);
    expect(demandes).toContain("cartes_18");
    // Une carte disparue du fichier reste connue.
    expect((await rechercher(db, "one-piece", "nami", "en")).cartes).toHaveLength(1);
  });
});

describe("cartes prises chez Cardmarket", () => {
  test("One Piece : une carte par nom, une version par fiche", async () => {
    const { c } = cardmarket(ONE_PIECE);
    await relever(db, c, { licences: ["one-piece"] });
    expect(chercherCatalogue(db, "one-piece", "zoro").entrees).toEqual([]);
    expect((await rechercher(db, "one-piece", "OP01-001", "en")).cartes).toEqual([
      { id: "10", nom: "Roronoa Zoro (OP01-001)", detail: "3 fiches", image: null },
    ]);
    const f = await lireFiche(db, "one-piece", "10", "en", guideEnCache("one-piece", c));
    expect(f?.versions.map((v) => [v.nom, v.extension, v.lien?.id])).toEqual([
      ["Roronoa Zoro (OP01-001) (version 1)", "Romance Dawn", 10],
      ["Roronoa Zoro (OP01-001) (version 2)", "Romance Dawn", 11],
      ["Roronoa Zoro (OP01-001)", "Romance Dawn (Non-English)", 12],
    ]);
    // Chaque version donne un produit distinct, avec son prix.
    const ids = f!.versions.map((v) => {
      const p = schemaProduit.parse({ nom: v.nom, extension: v.extension, licence: "one-piece", type: "carte", langue: "en" });
      const r = creerProduitRelie(db, p, { cardmarket: v.lien! });
      if (!r.ok) throw new Error(JSON.stringify(r.erreurs));
      releverProduit(db, r.valeur, c);
      return r.valeur;
    });
    expect(ids.map((id) => listerReleves(db, id)[0]?.tendance)).toEqual([282, 54638, 210]);
    expect((await lireFiche(db, "one-piece", "13", "en", null))?.versions[0]?.extension).toBe("Extension n° 9999");
  });

  test("Dragon Ball : une version par série qui a un prix", async () => {
    const nom = "Son Goku (FB01-139) [Fusion World]";
    const { c } = cardmarket({
      prix_13: guide([
        { idProduct: 1, trend: 0, low: 5, "trend-foil": 7.22 },
        { idProduct: 2, trend: 28.9, "trend-foil": 19.69 },
      ]),
      scelle_13: catalogue([[9, "Awakened Pulse Booster [Fusion World]", "Dragon Ball Super Boosters", 1]]),
      cartes_13: catalogue([1, 2, 3].map((id) => [id, nom, "Dragon Ball Super Singles", id])),
    });
    await relever(db, c, { licences: ["dragon-ball"] });
    const f = await lireFiche(db, "dragon-ball", "1", "fr", guideEnCache("dragon-ball", c));
    expect(f?.versions.map((v) => [v.libelle, v.lien?.id, v.lien?.serie])).toEqual([
      ["Awakened Pulse, foil", 1, "foil"],
      ["Extension n° 2", 2, "normal"],
      ["Extension n° 2, foil", 2, "foil"],
      ["Extension n° 3", 3, "normal"],
    ]);
  });

  test("Yu-Gi-Oh! : cherche en français, et se passe de YGOPRODeck s'il est en panne", async () => {
    const { c } = cardmarket({
      prix_3: guide([{ idProduct: 1, trend: 21.76 }]),
      scelle_3: catalogue([[9, "Dark Beginning 1 Booster", "Yugioh Booster", 1]]),
      cartes_3: catalogue([
        [1, "Dark Magician", "Yugioh Single", 1],
        [2, '""A"" Cell Breeding Device', "Yugioh Single", 1],
      ]),
    });
    await relever(db, c, { licences: ["yugioh"] });
    const index = ygo([{ id: 46986414, en: "Dark Magician", fr: "Magicien Sombre", images: [] }]);
    expect(await rechercher(db, "yugioh", "magicien", "fr", index)).toMatchObject({
      avis: null,
      cartes: [{ id: "1", nom: "Magicien Sombre", detail: "Dark Magician · 1 fiche" }],
    });
    expect((await rechercher(db, "yugioh", "dark magician", "fr", index)).cartes).toHaveLength(1);
    expect(await lireFiche(db, "yugioh", "1", "fr", null, index)).toMatchObject({
      titre: "Magicien Sombre",
      ids: { ygoprodeck: 46986414 },
      versions: [{ nom: "Magicien Sombre", extension: "Dark Beginning 1" }],
    });
    const r = await rechercher(db, "yugioh", "dark magician", "fr", sansYgo);
    expect(r.cartes).toHaveLength(1);
    expect(r.avis).toContain("injoignable");
    expect((await lireFiche(db, "yugioh", "1", "fr", null, sansYgo))?.titre).toBe("Dark Magician");
    // La fiche d'une autre licence ou un produit scellé ne s'ouvre pas comme une carte.
    expect(await lireFiche(db, "one-piece", "1", "fr", null)).toBeNull();
    expect(await lireFiche(db, "yugioh", "9", "fr", null, index)).toBeNull();
  });
});

describe("Scryfall", () => {
  const ID = "00000000-0000-0000-0000-000000000001";
  const carte = {
    id: ID,
    name: "Lightning Bolt",
    printed_name: "Foudre",
    lang: "fr",
    set: "tle",
    set_name: "Avatar Eternal",
    collector_number: "32",
    rarity: "common",
    released_at: "2025-11-21",
    finishes: ["nonfoil", "foil", "etched"],
    image_status: "highres_scan",
    image_uris: { normal: "https://cards.scryfall.io/normal/x.jpg?1" },
  };

  test("la carte française prend le numéro Cardmarket de l'anglaise", async () => {
    const adresses: string[] = [];
    const requete: Requete = async (url) => {
      adresses.push(String(url));
      return Response.json(String(url).endsWith("/en") ? { ...carte, lang: "en", cardmarket_id: 858203 } : carte);
    };
    const c = await lireCarteMagic(ID, requete);
    expect(adresses[1]).toBe("https://api.scryfall.com/cards/tle/32/en");
    expect(c).toMatchObject({ nom: "Foudre 32", extension: "Avatar Eternal", dateSortie: "2025-11-21" });
    expect(c?.versions).toEqual([
      { libelle: "Normale", courante: true, lien: { id: 858203, etat: "a-la-piece", serie: "normal" } },
      { libelle: "Foil", courante: false, lien: { id: 858203, etat: "a-la-piece", serie: "foil" } },
      { libelle: "Foil gravée", courante: false, lien: null },
    ]);
  });

  test("sans version anglaise reliée, aucun lien n'est inventé", async () => {
    const c = await lireCarteMagic(ID, async (url) =>
      String(url).endsWith("/en") ? new Response("{}", { status: 404 }) : Response.json({ ...carte, image_status: "placeholder" }),
    );
    expect(c?.versions.every((v) => v.lien === null)).toBe(true);
    expect(c?.image).toBeNull();
    expect(await lireCarteMagic("../sets", async () => Response.json(carte))).toBeNull();
  });

  test("la saisie ne peut pas ajouter d'opérateur à la recherche", async () => {
    let q = "";
    const requete: Requete = async (url) => {
      q = new URL(String(url)).searchParams.get("q")!;
      return new Response("{}", { status: 404 });
    };
    expect(await chercherCartesMagic('l\'éclair" or set:lea 117', "fr", requete)).toEqual({ complet: true, cartes: [] });
    expect(q).toBe('lang:fr game:paper name:"l\'éclair" name:"or" name:"set" name:"lea" cn:"117"');
  });
});

test("YGOPRODeck : une liste par semaine, l'ancienne sert en cas de panne", async () => {
  let appels = 0;
  let panne = false;
  const requete: Requete = async (url) => {
    appels++;
    if (panne) return new Response("", { status: 503 });
    const fr = String(url).includes("language=fr");
    return Response.json({ data: [{ id: 1, name: fr ? "Magicien Sombre" : "Dark Magician", card_images: [{ image_url: "u" }] }] });
  };
  expect((await indexYgo(dossier, requete)()).cartes).toEqual([{ id: 1, en: "Dark Magician", fr: "Magicien Sombre", images: ["u"] }]);
  await indexYgo(dossier, requete)();
  expect(appels).toBe(2);
  const ancien = new Date(Date.now() - 8 * 86_400_000);
  utimesSync(path.join(dossier, "ygoprodeck.json"), ancien, ancien);
  panne = true;
  expect((await indexYgo(dossier, requete)()).cartes).toHaveLength(1);
  rmSync(path.join(dossier, "ygoprodeck.json"));
  await expect(indexYgo(dossier, requete)()).rejects.toThrow("503");
});

describe("images", () => {
  const URL_TCG = (id: number) => `https://tcgplayer-cdn.tcgplayer.com/product/${id}_200w.jpg`;
  let versionGroupe: string;
  let demandes: string[];
  let panne: boolean;
  const tcgcsv: Requete = async (url) => {
    const chemin = String(url).replace("https://tcgcsv.com/tcgplayer/", "");
    demandes.push(chemin);
    if (panne) return new Response("", { status: 503 });
    if (chemin === "68/groups")
      return Response.json({
        results: [
          { groupId: 1, name: "Romance Dawn", publishedOn: "2022-12-02T00:00:00", modifiedOn: versionGroupe },
          { groupId: 2, name: "À paraître", publishedOn: "2099-01-01T00:00:00", modifiedOn: "x" },
        ],
      });
    if (chemin === "68/2/products") return Response.json({ results: [] });
    const p = (productId: number, name: string, donnees: Record<string, string> = {}, imageCount = 1) => ({
      productId,
      name,
      imageUrl: URL_TCG(productId),
      imageCount,
      extendedData: Object.entries(donnees).map(([n, value]) => ({ name: n, value })),
    });
    return Response.json({
      results: [
        p(1, "Romance Dawn - Booster Box"),
        p(2, "Romance Dawn Booster Pack"),
        p(3, "Roronoa Zoro (001)", { Number: "OP01-001", Rarity: "L" }),
        p(4, "Roronoa Zoro (001) (Parallel)", { Number: "OP01-001", Rarity: "L" }),
        p(5, "Nami", { Number: "OP01-016", Rarity: "R" }),
        p(6, "DON!! Card", { Rarity: "DON!!" }),
        p(7, "Romance Dawn Sleeved Booster Pack", {}, 0),
      ],
    });
  };
  const creer = (champs: Record<string, string>) => {
    const r = creerProduit(db, schemaProduit.parse({ licence: "one-piece", type: "display", langue: "fr", ...champs }));
    if (!r.ok) throw new Error("création refusée");
    return lireProduit(db, r.valeur)!;
  };
  const image = (id: number) => lireProduit(db, id)?.image;

  beforeEach(() => {
    versionGroupe = "v1";
    demandes = [];
    panne = false;
  });

  test("la liste ne reprend que les groupes modifiés et illustre les produits en attente", async () => {
    const boite = creer({ nom: "Romance Dawn Booster Box" });
    await Promise.all([actualiserImages(db, "one-piece", tcgcsv), actualiserImages(db, "one-piece", tcgcsv)]);
    expect(demandes).toEqual(["68/groups", "68/1/products", "68/2/products"]);
    expect(db.select().from(catalogueImage).all().map((i) => i.id)).toEqual([1, 2, 3, 4, 5]);
    expect(image(boite.id)).toBe(URL_TCG(1));

    await actualiserImages(db, "one-piece", tcgcsv);
    expect(demandes).toHaveLength(3);
    vi.useFakeTimers({ now: Date.now() + 86_400_000, toFake: ["Date"] });
    try {
      demandes = [];
      await actualiserImages(db, "one-piece", tcgcsv);
      expect(demandes).toEqual(["68/groups", "68/2/products"]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("une panne est notée et retentée", async () => {
    panne = true;
    await actualiserImages(db, "one-piece", tcgcsv);
    expect(erreurImages("one-piece")).toContain("503");
    expect(dateImages(db, "one-piece")).toBeNull();
    panne = false;
    await actualiserImages(db, "one-piece", tcgcsv);
    expect(erreurImages("one-piece")).toBeNull();
  });

  test("ne choisit seul que les images sûres", async () => {
    const { c } = cardmarket(ONE_PIECE);
    await relever(db, c, { licences: ["one-piece"] });
    await actualiserImages(db, "one-piece", tcgcsv);
    const zoro = creer({ nom: "Roronoa Zoro (OP01-001) (version 2)", type: "carte" });
    expect(await imageSure(db, zoro)).toBeNull();
    expect((await candidats(db, zoro)).map((x) => x.nom)).toEqual(["Roronoa Zoro (001)", "Roronoa Zoro (001) (Parallel)"]);
    expect(await imageSure(db, creer({ nom: "Nami (OP01-016)", type: "carte" }))).toBe(URL_TCG(5));
    // Une boîte japonaise n'a pas la même face que l'anglaise : proposée, jamais imposée.
    const ja = creer({ nom: "Romance Dawn Booster Box", langue: "ja" });
    expect(await imageSure(db, ja)).toBeNull();
    expect((await candidats(db, ja))[0]?.url).toBe(URL_TCG(1));
    expect(await candidats(db, creer({ nom: "Autre chose" }))).toEqual([]);
  });

  test("le choix de l'utilisateur est respecté", async () => {
    const p = creer({ nom: "Romance Dawn Booster Box" });
    expect(choisirImage(db, p.id, "https://exemple.fr/x.jpg")).toBe(false);
    expect(choisirImage(db, p.id, "")).toBe(true);
    await actualiserImages(db, "one-piece", tcgcsv);
    expect(image(p.id)).toBe("");
    db.update(produit).set({ image: null }).where(eq(produit.id, p.id)).run();
    await illustrer(db, lireProduit(db, p.id)!, URL_TCG(9));
    expect(image(p.id)).toBe(URL_TCG(9));
  });

  test("Yu-Gi-Oh! : l'illustration unique est choisie, sinon elles sont proposées", async () => {
    const cartes = [
      { id: 1, en: "Dark Magician", fr: "Magicien Sombre", images: ["a", "b"] },
      { id: 2, en: "Kuriboh", fr: null, images: ["c"] },
    ];
    const p = creer({ nom: "Magicien Sombre", licence: "yugioh", type: "carte" });
    p.identifiantsExternes = { ygoprodeck: 1 };
    expect((await candidats(db, p, "", ygo(cartes))).map((x) => x.url)).toEqual(["a", "b"]);
    expect(await imageSure(db, p, ygo(cartes))).toBeNull();
    const k = creer({ nom: "Kuriboh", licence: "yugioh", type: "carte" });
    expect(await imageSure(db, k, ygo(cartes))).toBe("c");
    await expect(illustrer(db, k, null, sansYgo)).resolves.toBeUndefined();
  });

  test("numéros et noms", () => {
    expect(numeroDeCarte("Son Goku (FB01-139) (foil)")).toBe("FB01-139");
    expect(numeroDeCarte("Monkey.D.Luffy (P-001)")).toBe("P-001");
    expect(numeroDeCarte("Dracaufeu ex 199/165")).toBeNull();
    expect(motsScelle("Pokémon 151 Booster Pack (Non-English)")).toEqual(new Set(["151", "booster"]));
    expect(motsScelle("Bloomburrow - Play Booster Display")).toEqual(motsScelle("Bloomburrow Play Booster Box"));
  });

  describe("fichiers", () => {
    const URL_IMAGE = "https://cards.scryfall.io/normal/x.jpg?123";
    test("une image n'est téléchargée qu'une fois", async () => {
      let appels = 0;
      const requete: Requete = async () => {
        appels++;
        return new Response("octets", { headers: { "content-type": "image/jpeg" } });
      };
      const [a] = await Promise.all([obtenirImage(URL_IMAGE, dossier, requete), obtenirImage(URL_IMAGE, dossier, requete)]);
      await obtenirImage(URL_IMAGE, dossier, requete);
      expect(appels).toBe(1);
      expect(a?.type).toBe("image/jpeg");
      expect(readFileSync(path.join(dossier, readdirSync(dossier)[0]!), "utf8")).toBe("octets");
    });
    test.each([
      "http://cards.scryfall.io/x.jpg",
      "https://cards.scryfall.io.exemple.fr/x.jpg",
      "https://cards.scryfall.io@127.0.0.1/x.jpg",
      "https://cards.scryfall.io:8080/x.jpg",
      "https://127.0.0.1/x.jpg",
      "https://cards.scryfall.io/x.svg",
      "file:///etc/passwd",
      "",
    ])("refuse l'adresse %j sans la contacter", async (url) => {
      const requete = vi.fn();
      expect(await obtenirImage(url, dossier, requete)).toBeNull();
      expect(requete).not.toHaveBeenCalled();
    });
    test.each([
      ["une page web", () => new Response("<html>", { headers: { "content-type": "text/html" } })],
      ["une image absente", () => new Response("x", { status: 404, headers: { "content-type": "image/jpeg" } })],
      ["un refus", () => new Response("", { status: 403 })],
    ])("ne garde pas %s", async (_, reponse) => {
      expect(await obtenirImage(URL_IMAGE, dossier, async () => reponse())).toBeNull();
      expect(existsSync(dossier) && readdirSync(dossier)).toEqual([]);
    });
  });
});
