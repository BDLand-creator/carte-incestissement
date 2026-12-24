import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { creerAlerte, listerAlertes, listerEnvois } from "#alertes/alertes.ts";
import type { Message } from "#alertes/email.ts";
import { creerProduit, lireProduit, modifierRecherche, schemaProduit } from "#catalogue/produits.ts";
import { relier } from "#catalogue/liens.ts";
import { ouvrirBase, type Db } from "#db/client.ts";
import { ficheCardtrader, type Produit } from "#db/schema.ts";
import { chercherOffres } from "#offres/index.ts";
import { liensDeRecherche } from "#offres/liens.ts";
import { recherchesParDefaut } from "#offres/mots.ts";
import { verifierOffres } from "#offres/quotidien.ts";
import { coutTotal, filtrer, langueDuTitre, prixDuTexte, risques, trier } from "#offres/regles.ts";
import type { Contexte, Offre } from "#offres/types.ts";
import { enregistrerReleve } from "#prix/releves.ts";
import { enregistrerLivraison, lireLivraison, lireReglages, schemaLivraison } from "#reglages/reglages.ts";
import { recherchesWeb } from "#sources/brave.ts";
import { extensionsProches } from "#sources/cardtrader.ts";
import { convertisseur, lireTaux } from "#sources/taux.ts";

const JOUR = "2026-06-30";
const offre = (o: Partial<Offre> = {}): Offre => ({
  id: "1",
  titre: "Display Pokémon Étincelles Déferlantes FR",
  url: "https://exemple.fr/1",
  prix: 15000,
  prixOrigine: null,
  port: 500,
  frais: 0,
  langue: "fr",
  langueDuTitre: true,
  etat: "Neuf",
  neuf: true,
  lot: 1,
  ...o,
  vendeur: { nom: "boutique", pays: "FR", evaluations: 1200, positives: 99.8, professionnel: true, ...o.vendeur },
});
const produit = (p: Record<string, string> = {}) =>
  ({ id: 1, recherche: null, image: null, identifiantsExternes: {}, sourceValeur: "cardmarket", ...schemaProduit.parse({ nom: "Surging Sparks Booster Box", licence: "pokemon", type: "display", langue: "fr", ...p }) }) as Produit;

describe("coût total", () => {
  test("additionne prix, port et frais", () => expect(coutTotal(offre({ frais: 700 }))).toEqual({ montant: 16200, complet: true }));
  test("un port inconnu n'est pas gratuit", () => expect(coutTotal(offre({ port: null }))).toEqual({ montant: 15000, complet: false }));
  test("le moins cher port compris passe devant", () => {
    const [a, b] = [offre({ id: "a", prix: 14000, port: 3000 }), offre({ id: "b", prix: 15000, port: 0 })];
    expect(trier([a, b]).map((o) => o.id)).toEqual(["b", "a"]);
  });
});

test.each([
  ["Display Pokémon EV08 FR scellée", "fr"],
  ["Pokemon Surging Sparks Booster Box ENGLISH", "en"],
  ["Display One Piece OP09 version française", "fr"],
  ["Display Pokemon japonaise sv8", "ja"],
  ["Display en stock, envoi rapide", null],
  ["Caja de sobres en español", "autre"],
  ["Display FR ou EN au choix", null],
  ["DISPLAY EN STOCK", null],
  ["Coffret de France", null],
  ["Booster Box EN Surging Sparks", "en"],
])("langue de « %s » : %s", (titre, langue) => expect(langueDuTitre(titre)).toBe(langue));

test.each([
  ["En vente à 129,90 € port offert", 12990],
  ["1 299 € la display", 129900],
  ["1.299,50 €", 129950],
  ["Prix €45.00", 4500],
  ["Display 36 boosters, 2024", null],
  ["159 EUR", 15900],
  ["0 €", null],
])("prix lu dans « %s » : %s", (texte, prix) => expect(prixDuTexte(texte)).toBe(prix));

describe("signalements", () => {
  const p = produit();
  test("rien à signaler", () => expect(risques(offre(), p, 16000)).toEqual([]));
  test("prix anormalement bas", () => expect(risques(offre({ prix: 5000 }), p, 16000)).toEqual(["Prix anormalement bas : 69 % sous le repère"]));
  test("sans repère, aucun jugement sur le prix", () => expect(risques(offre({ prix: 100 }), p, null)).toEqual([]));
  test("vendeur sans historique", () =>
    expect(risques(offre({ vendeur: { nom: "x", pays: "FR", evaluations: 0, positives: 0, professionnel: false } }), p, 16000)).toEqual(["Vendeur sans historique"]));
  test("risque de rescellé chez un particulier", () =>
    expect(risques(offre({ prix: 11000, vendeur: { nom: "x", pays: "FR", evaluations: 50, positives: 100, professionnel: false } }), p, 16000)[0]).toMatch(/film plastique/));
  test("boîte vide, mais pas pour une carte", () => {
    expect(risques(offre({ titre: "Display vide Pokémon" }), p, null)).toHaveLength(1);
    expect(risques(offre({ titre: "Carte vide" }), produit({ type: "carte" }), null)).toEqual([]);
  });
  test("hors Union européenne", () => expect(risques(offre({ vendeur: { ...offre().vendeur, pays: "GB" } }), p, null)[0]).toMatch(/douane/));
  test("un lot se juge à l'unité", () => expect(risques(offre({ prix: 60000, lot: 4 }), p, 16000)).toEqual(["Vendu par lot de 4"]));
});

test("les filtres gardent ce que le site ne précise pas", () => {
  const l = [
    offre({ id: "fr" }),
    offre({ id: "en", langue: "en" }),
    offre({ id: "?", langue: null, neuf: null, vendeur: { ...offre().vendeur, pays: null } }),
    offre({ id: "occasion", neuf: false }),
    offre({ id: "es", vendeur: { ...offre().vendeur, pays: "ES" } }),
  ];
  expect(filtrer(l, produit(), { langue: "mienne", pays: "FR", neuf: true }).map((o) => o.id)).toEqual(["fr", "?"]);
  expect(filtrer(l, produit(), { langue: "toutes", pays: "UE", neuf: false })).toHaveLength(5);
});

describe("mots cherchés", () => {
  const fr = async () => new Map([["surging sparks", "Étincelles Déferlantes"]]);
  test("une display française se cherche en français puis en anglais", async () =>
    expect(await recherchesParDefaut(produit(), fr)).toEqual(["Étincelles Déferlantes display", "Surging Sparks booster box", "Surging Sparks display"]));
  test("TCGdex en panne : le nom anglais suffit", async () =>
    expect(await recherchesParDefaut(produit(), async () => Promise.reject(new Error("panne")))).toEqual(["Surging Sparks booster box", "Surging Sparks display"]));
  test("Magic : le format du booster reste dans la recherche", async () =>
    expect(await recherchesParDefaut(produit({ nom: "Bloomburrow Collector Booster Box", licence: "magic" }))).toEqual(["Bloomburrow Collector booster box", "Bloomburrow Collector display"]));
  test("carte One Piece : par son numéro", async () =>
    expect(await recherchesParDefaut(produit({ nom: "Monkey.D.Luffy (OP01-003)", licence: "one-piece", type: "carte" }))).toEqual(["Monkey.D.Luffy OP01-003", "OP01-003"]));
  test("nom libre : cherché tel quel", async () => expect(await recherchesParDefaut(produit({ nom: "Coffret Noël 2026", type: "coffret" }))).toEqual(["Coffret Noël 2026"]));
});

test("les liens encodent la recherche et écartent les accessoires", () => {
  const liens = Object.fromEntries(liensDeRecherche("Étincelles & cie", 20000).map((l) => [l.nom, new URL(l.url)]));
  expect(liens["Leboncoin"]!.searchParams.get("text")).toBe("Étincelles & cie");
  expect(liens["Vinted"]!.searchParams.get("price_from")).toBe("60");
  expect(new URL(liensDeRecherche("x", null)[1]!.url).searchParams.has("price_from")).toBe(false);
});

test("la recherche web couvre Leboncoin, Vinted et les deux pays", () => {
  const r = recherchesWeb(["display x"]);
  expect(r.map((x) => x.q).join()).toMatch(/site:leboncoin\.fr.*site:vinted\.fr.*site:wallapop\.com/);
  expect(new Set(r.map((x) => x.country))).toEqual(new Set(["FR", "ES"]));
});

test("taux de change", async () => {
  const xml = `<Cube time='2026-06-30'><Cube currency='USD' rate='1.2500'/><Cube currency='GBP' rate='0.8'/></Cube>`;
  expect(() => lireTaux("<html>")).toThrow(/illisibles/);
  let appels = 0;
  const convertir = convertisseur(async () => (appels++, new Response(xml)));
  expect(await convertir(1000, "EUR")).toBe(1000);
  expect(appels).toBe(0);
  expect([await convertir(1000, "USD"), await convertir(1000, "GBP"), appels]).toEqual([800, 1250, 1]);
  await expect(convertir(1000, "XXX")).rejects.toThrow(/inconnu pour XXX/);
});

test("extensions CardTrader proches du nom", () => {
  const e = ["Sparks", "Surging Sparks", "Base Set"].map((name) => ({ name }));
  expect(extensionsProches(e, ["Surging Sparks Booster Box", ""]).map((x) => x.name)).toEqual(["Surging Sparks", "Sparks"]);
});

test("livraison : gardée à côté des frais de vente", () => {
  const db = ouvrirBase(":memory:");
  expect(lireLivraison(db)).toEqual({ pays: "FR", codePostal: "" });
  enregistrerLivraison(db, { pays: "ES", codePostal: "28001" });
  expect(lireLivraison(db)).toEqual({ pays: "ES", codePostal: "28001" });
  expect(lireReglages(db).port).toBeNull();
  expect(schemaLivraison.safeParse({ pays: "FR", codePostal: "7500" }).success).toBe(false);
});

const annonce = (id: string, titre: string, prix: string, extra: object = {}) => ({
  itemId: id,
  title: titre,
  itemWebUrl: `https://www.ebay.fr/itm/${id}`,
  price: { value: prix, currency: "EUR" },
  condition: "Neuf",
  conditionId: "1000",
  seller: { username: "boutique", feedbackPercentage: "99.5", feedbackScore: 900, sellerAccountType: "BUSINESS" },
  itemLocation: { country: "FR" },
  shippingOptions: [{ shippingCost: { value: "6.90", currency: "EUR" } }],
  ...extra,
});

describe("recherche complète", () => {
  let db: Db;
  let id: number;
  let demandes: { url: URL; init: RequestInit | undefined }[];
  let annonces: object[];
  let pannes: Record<string, number>;
  let env: Contexte["env"];

  const requete = (async (u: string, init?: RequestInit) => {
    const url = new URL(u);
    demandes.push({ url, init });
    const panne = pannes[url.hostname];
    if (panne) return new Response("", { status: panne });
    const json = (o: unknown) => Response.json(o);
    if (url.pathname.endsWith("/token")) return json({ access_token: "jeton", expires_in: 7200 });
    if (url.hostname === "api.ebay.com") return json({ itemSummaries: annonces });
    if (url.hostname === "api.search.brave.com")
      return json({
        web: {
          results: [
            { title: "Display &amp; <strong>boosters</strong>", url: "https://www.boutique.fr/display?utm=1", description: "En stock à 149,90&nbsp;€" },
            { title: "Annonce", url: "https://www.leboncoin.fr/ad/1", description: "Sans prix" },
            { title: "Piège", url: "javascript:alert(1)", description: "" },
          ],
        },
      });
    if (url.pathname.endsWith("/expansions")) return json([{ id: 7, name: "Surging Sparks" }, { id: 8, name: "Autre" }]);
    if (url.pathname.endsWith("/export")) return json([{ id: 555, card_market_ids: [42] }, { id: 556, card_market_ids: null }]);
    if (url.pathname.endsWith("/marketplace/products"))
      return json({
        555: [
          { id: 1, blueprint_id: 555, name_en: "Surging Sparks Booster Box", quantity: 2, price: { cents: 14000, currency: "EUR" }, properties_hash: { pokemon_language: "fr" }, user: { username: "vendeur", country_code: "it", user_type: "pro" } },
          { id: 2, blueprint_id: 555, quantity: 1, price_cents: 12500, price_currency: "USD", properties_hash: { pokemon_language: "jp" } },
          { id: 3, blueprint_id: 555, quantity: 1, price_cents: 100, price_currency: "EUR", on_vacation: true },
        ],
      });
    throw new Error(`Adresse imprévue : ${u}`);
  }) as typeof fetch;
  const contexte = (): Contexte => ({ env, requete, enEuros: async (n, d) => (d === "USD" ? Math.round(n * 0.8) : n) });
  const chercher = () => chercherOffres(db, lireProduit(db, id)!, contexte());

  beforeEach(() => {
    db = ouvrirBase(":memory:");
    const p = creerProduit(db, schemaProduit.parse({ nom: "Surging Sparks Booster Box", licence: "pokemon", type: "display", langue: "fr" }));
    if (!p.ok) throw new Error();
    id = p.valeur;
    relier(db, id, { cardmarket: { id: 42, etat: "scelle", serie: "normal" } });
    // Recherche fixée : les tests n'appellent pas TCGdex.
    modifierRecherche(db, id, ["display étincelles"]);
    enregistrerReleve(db, id, { etat: "scelle", source: "Cardmarket, toutes langues", date: JOUR, tendance: 16000, moyenne30: null, prixBas: null });
    demandes = [];
    pannes = {};
    annonces = [annonce("a", "Display étincelles FR", "150.00"), annonce("b", "Display étincelles FR", "145.00", { shippingOptions: [] })];
    env = { CARDTRADER_JETON: "ct", EBAY_CLIENT_ID: `id${Math.random()}`, EBAY_CLIENT_SECRET: "secret", BRAVE_CLE: "cle" };
  });

  test("chaque source répond", async () => {
    const r = await chercher();
    if (r.ebay.etat !== "ok" || r.cardtrader.etat !== "ok" || r.web.etat !== "ok") throw new Error(JSON.stringify(r));
    // La même annonce trouvée en France et en Espagne ne compte qu'une fois.
    expect(r.ebay.trouves.map((o) => [o.id, o.prix, o.port])).toEqual([["b", 14500, null], ["a", 15000, 690]]);
    expect(r.cardtrader.trouves.map((o) => [o.prix, o.prixOrigine, o.langue, o.vendeur.pays])).toEqual([
      [10000, "125.00 USD", "ja", null],
      [14000, null, "fr", "IT"],
    ]);
    expect(r.web.trouves.map((w) => [w.titre, w.prix, w.site])).toEqual([
      ["Display & boosters", 14990, "boutique.fr"],
      ["Annonce", null, "leboncoin.fr"],
    ]);
    expect(r.repere).toBe(16000);
  });

  test("eBay reçoit le pays, le code postal, un prix plancher et les deux marchés", async () => {
    enregistrerLivraison(db, { pays: "FR", codePostal: "75011" });
    await chercher();
    const recherches = demandes.filter((d) => d.url.pathname.endsWith("/search") && d.url.hostname === "api.ebay.com");
    const entetes = recherches.map((d) => new Headers(d.init!.headers));
    expect(entetes.map((h) => h.get("X-EBAY-C-MARKETPLACE-ID"))).toEqual(["EBAY_FR", "EBAY_ES"]);
    expect(entetes[0]!.get("X-EBAY-C-ENDUSERCTX")).toBe("contextualLocation=country%3DFR%2Czip%3D75011");
    expect(recherches[0]!.url.searchParams.get("filter")).toBe("deliveryCountry:FR,price:[48..100000],priceCurrency:EUR");
  });

  test("une source sans clé ou en panne laisse répondre les autres", async () => {
    delete env.BRAVE_CLE;
    pannes["api.cardtrader.com"] = 401;
    const r = await chercher();
    expect(r.web).toEqual({ etat: "sans-cle", manque: ["BRAVE_CLE"] });
    expect(r.cardtrader).toEqual({ etat: "erreur", message: "api.cardtrader.com refuse l'accès (401)" });
    expect(r.ebay.etat).toBe("ok");
  });

  test("la fiche CardTrader trouvée est gardée, pas les offres", async () => {
    await chercher();
    expect(db.select().from(ficheCardtrader).where(eq(ficheCardtrader.cardmarket, 42)).all()).toEqual([{ cardmarket: 42, fiche: 555 }]);
    demandes = [];
    await chercher();
    expect(demandes.filter((d) => d.url.hostname === "api.cardtrader.com").map((d) => d.url.pathname)).toEqual(["/api/v2/marketplace/products"]);
  });

  describe("passage quotidien", () => {
    let recus: Message[];
    const envoyer = async (m: Message) => void recus.push(m);
    const passer = (jour: string) => verifierOffres(db, envoyer, contexte(), jour);
    beforeEach(() => {
      recus = [];
      creerAlerte(db, id, { etat: "scelle", condition: "prix-cible", seuil: 15000 });
    });

    test("un email sous le prix cible, dans la bonne langue, port compris", async () => {
      expect(await passer(JOUR)).toEqual({ cherches: 1, signales: 1, erreurs: [] });
      const { texte } = recus[0]!;
      expect(texte).toContain("https://www.ebay.fr/itm/b");
      expect(texte).toContain("port ou frais à vérifier");
      expect(texte).toContain("https://www.cardtrader.com/cards/555");
      // 150 € + 6,90 € de port dépasse 150 €, et l'offre japonaise à 100 € n'est pas la bonne langue.
      expect(texte).not.toContain("itm/a");
      expect(texte.match(/cardtrader\.com/g)).toHaveLength(1);
      // Le journal ne garde rien des sites.
      expect(listerEnvois(db)[0]!.contenu).not.toMatch(/ebay|cardtrader|145/i);
    });

    test("une recherche par jour, un seul email tant que l'annonce reste", async () => {
      await passer(JOUR);
      expect((await passer(JOUR)).cherches).toBe(0);
      expect(await passer("2026-07-01")).toMatchObject({ cherches: 1, signales: 0 });
      annonces = [];
      delete env.CARDTRADER_JETON;
      await passer("2026-07-02");
      annonces = [annonce("c", "Display étincelles FR", "100.00")];
      expect(await passer("2026-07-03")).toMatchObject({ signales: 1 });
      expect(recus).toHaveLength(2);
    });

    test("une panne ne réarme pas l'alerte", async () => {
      await passer(JOUR);
      pannes = { "api.ebay.com": 500, "api.cardtrader.com": 500 };
      expect((await passer("2026-07-01")).erreurs).toHaveLength(2);
      expect(listerAlertes(db, JOUR)[0]!.alerte.offreEnvoyee).toBe(true);
    });

    test("une annonce suspecte ne déclenche pas d'email", async () => {
      annonces = [annonce("d", "Display étincelles vide", "120.00"), annonce("e", "Display étincelles FR", "60.00")];
      delete env.CARDTRADER_JETON;
      expect(await passer(JOUR)).toMatchObject({ cherches: 1, signales: 0 });
    });

    test("sans email ou sans site configuré, rien n'est interrogé", async () => {
      expect(await verifierOffres(db, null, contexte(), JOUR)).toEqual({ cherches: 0, signales: 0, erreurs: [] });
      env = { BRAVE_CLE: "cle" };
      expect((await passer(JOUR)).cherches).toBe(0);
      expect(demandes).toEqual([]);
    });
  });
});
