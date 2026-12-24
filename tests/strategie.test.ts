import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import SevenZip from "7z-wasm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Licence } from "#core/types.ts";
import { ouvrirBase } from "#db/client.ts";
import { catalogueCardmarket, catalogueImage, coteUs, display } from "#db/schema.ts";
import { datesArchives, lireArchive, telechargerArchive } from "#strategie/archives.ts";
import { comparateur, correlation, estimer, quantile, repartir, type Estimation, type Suivi } from "#strategie/estimation.ts";
import { classerDisplays, enregistrerDisplay, relierDisplays, sansHistorique, schemaDisplay } from "#strategie/index.ts";

const JOUR = "2026-12-24";

test("une archive par trimestre, depuis la première qui existe", () => {
  const d = datesArchives(JOUR);
  expect([d[0], d[1], d.at(-1), d.length]).toEqual(["2024-02-08", "2024-04-01", "2026-10-01", 12]);
  expect(datesArchives("2027-01-01").at(-1)).toBe("2026-10-01");
  expect(datesArchives("2027-01-02").at(-1)).toBe("2027-01-01");
});

describe("archives", () => {
  let dossier: string;
  let octets: Uint8Array;
  beforeAll(async () => {
    dossier = mkdtempSync(path.join(tmpdir(), "archives-"));
    const z = await SevenZip({ print: () => {}, printErr: () => {} });
    for (const d of ["2026-10-01", "2026-10-01/3", "2026-10-01/3/11"]) z.FS.mkdir(d);
    const results = [{ productId: 1, marketPrice: 123.456 }, { productId: 2, marketPrice: null }];
    z.FS.writeFile("2026-10-01/3/11/prices", JSON.stringify({ results }));
    z.callMain(["a", "-m0=PPMd", "x.7z", "2026-10-01"]);
    octets = z.FS.readFile("x.7z");
  });
  afterAll(() => rmSync(dossier, { recursive: true }));

  test("prix en centimes, sans ceux qui manquent", async () => {
    // La catégorie 80 n'existe pas dans cette archive.
    expect([...(await lireArchive(octets, "2026-10-01", [3, 80]))]).toEqual([[1, 12346]]);
  });
  test("une archive abîmée est refusée", async () =>
    await expect(lireArchive(new Uint8Array([1, 2, 3]), "2026-10-01", [3])).rejects.toThrow(/illisible/));
  test("téléchargée une seule fois", async () => {
    let appels = 0;
    const requete = async () => (appels++, new Response(octets as Uint8Array<ArrayBuffer>));
    for (let i = 0; i < 2; i++) expect(await telechargerArchive("2026-10-01", dossier, requete)).toHaveLength(octets.length);
    expect(appels).toBe(1);
    await expect(telechargerArchive("2026-07-01", dossier, async () => new Response("", { status: 404 }))).rejects.toThrow(/introuvable/);
  });
});

test("quartiles et corrélation", () => {
  expect([quantile([3, 1, 2], 0.5), quantile([1, 2, 3, 4], 0.25)]).toEqual([2, 1.75]);
  expect([correlation([1, 2, 3], [10, 20, 30]), correlation([1, 2, 3], [3, 2, 1])]).toEqual([1, -1]);
});

/** Un relevé par trimestre, avec une hausse annuelle constante. */
const suivi = (id: number, hausse: number, sortie: string | null = "2020-01-01", licence: Licence = "pokemon", depart = 10000): Suivi => ({
  id,
  licence,
  sortie,
  points: datesArchives(JOUR).map((date) => ({
    date,
    montant: Math.round(depart * hausse ** ((Date.parse(date) - Date.parse("2024-02-08")) / (365 * 86_400_000))),
  })),
});
const estimerDans = (tous: Suivi[], s: Suivi, e: { prix?: number | null; prixDepart?: number; edition?: "arretee" | "en-cours" } = {}, dollar: number | null = null) =>
  estimer({ suivi: s, prix: 20000, prixDepart: null, edition: null, ...e }, comparateur(tous), dollar, JOUR);

describe("estimation", () => {
  const anciennes = [1, 2, 3, 4, 5, 6].map((i) => suivi(i, 1.4));
  const recentes = [11, 12, 13, 14, 15, 16].map((i) => suivi(i, 0.9, "2024-01-15"));

  test("compare au même âge et à la même licence", () => {
    const tous = [...anciennes, ...recentes, ...[21, 22, 23, 24, 25, 26].map((i) => suivi(i, 3, "2020-01-01", "magic"))];
    const g = estimerDans(tous, anciennes[0]!).groupe!;
    // Elle-même ne compte pas dans son groupe.
    expect([g.taille, g.memeAge, g.enHausse]).toEqual([5, true, 1]);
    expect(g.mediane).toBeCloseTo(1.4, 2);
  });

  test("priorités", () => {
    expect(estimerDans(anciennes, anciennes[0]!).niveau).toBe("haute");
    expect(estimerDans(recentes, recentes[0]!).niveau).toBe("faible");
    expect(estimerDans(anciennes, anciennes[0]!, { edition: "en-cours" }).niveau).toBe("moyenne");
    expect(estimerDans(anciennes, anciennes[0]!, { prix: null }).niveau).toBe("inconnue");
    expect(estimerDans(anciennes.slice(0, 3), anciennes[0]!).niveau).toBe("inconnue");
    expect(estimerDans([...anciennes, { ...anciennes[0]!, id: 9, points: [] }], { ...anciennes[0]!, id: 9, points: [] }).niveau).toBe("inconnue");
  });

  test("un prix européen très loin de l'américain est à vérifier", () => {
    const [s] = anciennes;
    const dernier = s!.points.at(-1)!.montant;
    expect(estimerDans(anciennes, s!, { prix: dernier * 3 }, 1).niveau).toBe("verifier");
    expect(estimerDans(anciennes, s!, { prix: dernier }, 1).niveau).toBe("haute");
  });

  test("progressions", () => {
    const e = estimerDans(anciennes, suivi(1, 1.4, "2024-01-15"), { prix: 30000, prixDepart: 15000 });
    expect(e.depuisDepart).toBe(2);
    expect(e.historique).toMatchObject({ de: "2024-02-08", a: "2026-10-01", depuisSortie: true });
    expect(e.historique!.rapport).toBeCloseTo(1.4 ** (966 / 365), 2);
    expect(estimerDans(anciennes, anciennes[0]!).depuisDepart).toBeNull();
    expect(estimerDans(anciennes, anciennes[0]!).historique!.depuisSortie).toBe(false);
  });

  test("l'arrêt d'édition n'est supposé que d'après l'âge, et la saisie l'emporte", () => {
    expect(estimerDans(anciennes, anciennes[0]!).editionSupposee).toBe(true);
    expect(estimerDans(anciennes, anciennes[0]!, { edition: "en-cours" }).editionSupposee).toBe(false);
    expect(estimerDans(recentes, suivi(11, 1, "2026-01-01")).editionSupposee).toBe(false);
    expect(estimerDans(recentes, suivi(11, 1, null)).editionSupposee).toBe(false);
  });
});

describe("budget", () => {
  const ligne = (id: number, prix: number | null, licence: Licence = "pokemon", niveau = "haute") =>
    ({ id, prix, licence, estimation: { niveau } as Estimation });
  const bilan = (r: ReturnType<typeof repartir>) => r.achats.map((a) => [a.ligne.id, a.quantite]);

  test("varie d'abord les displays, puis les exemplaires", () => {
    const r = repartir([ligne(1, 10000), ligne(2, 15000), ligne(3, 20000)], 60000);
    expect(bilan(r)).toEqual([[1, 2], [2, 1], [3, 1]]);
    expect([r.total, r.reste]).toEqual([55000, 5000]);
  });
  test("ne met pas plus de 40 % dans une licence s'il y en a d'autres", () => {
    const r = repartir([...[1, 2, 3, 4, 5].map((i) => ligne(i, 20000)), ligne(9, 20000, "magic")], 100000);
    expect(bilan(r)).toEqual([[1, 1], [2, 1], [9, 1]]);
  });
  test("écarte priorité faible, prix douteux ou inconnu", () =>
    expect(repartir([ligne(1, 1000, "pokemon", "faible"), ligne(2, 1000, "pokemon", "verifier"), ligne(3, null)], 60000).achats).toEqual([]));
  test("petit budget : une seule display", () => {
    const r = repartir([ligne(1, 30000), ligne(2, 9000)], 10000);
    expect([bilan(r), r.concentre]).toEqual([[[2, 1]], true]);
  });
  test("ne dépasse jamais le budget", () => {
    for (const budget of [100, 12345, 99999, 250000]) {
      const r = repartir([1, 2, 3, 4, 5, 6].map((i) => ligne(i, i * 3700, i % 2 ? "magic" : "pokemon")), budget);
      expect(r.total).toBeLessThanOrEqual(budget);
      expect(r.total).toBe(r.achats.reduce((s, a) => s + a.quantite * a.ligne.prix, 0));
    }
  });
});

test("displays reliées seulement sans ambiguïté, puis classées", () => {
  const db = ouvrirBase(":memory:");
  const fiche = (id: number, nom: string, categorie = "Display") => ({ id, nom, categorie, licence: "pokemon" as const, tendance: 20000 });
  db.insert(catalogueCardmarket)
    .values([
      fiche(1, "Surging Sparks Booster Box"),
      fiche(2, "Surging Sparks Booster Box Case"),
      fiche(3, "Twin Booster Box"),
      fiche(4, "Surging Sparks Booster Bundle"),
      fiche(5, "Surging Sparks Elite Trainer Box", "Elite Trainer Boxes"),
      fiche(6, "Romance Dawn Booster Box (Non-English)"),
    ])
    .run();
  const image = (id: number, nom: string, japonais = false) => ({ id, nom, japonais, licence: "pokemon" as const, groupe: 7, nomGroupe: "", url: "" });
  db.insert(catalogueImage)
    .values([image(101, "Surging Sparks Booster Box"), image(102, "Twin Booster Box"), image(103, "Twin Booster Display"), image(104, "Surging Sparks Booster Bundle"), image(105, "Romance Dawn Booster Box"), image(106, "Surging Sparks Booster Box", true)])
    .run();
  relierDisplays(db, "pokemon", new Map([[7, "2024-11-08"]]));
  expect(db.select().from(display).all()).toEqual([{ id: 1, tcgplayer: 101, sortie: "2024-11-08", prixDepart: null, edition: null }]);
  expect(sansHistorique(db, ["pokemon"])).toBe(4);

  db.insert(coteUs).values([{ tcgplayer: 101, date: "2024-10-01", montant: 99999 }, { tcgplayer: 101, date: "2025-01-01", montant: 10000 }, { tcgplayer: 101, date: "2026-10-01", montant: 25000 }]).run();
  expect(enregistrerDisplay(db, 1, schemaDisplay.parse({ prixDepart: "160", edition: "arretee" }))).toBe(true);
  expect(enregistrerDisplay(db, 2, schemaDisplay.parse({ prixDepart: "", edition: "inconnue" }))).toBe(false);
  // Le prix de précommande du 1er octobre 2024 ne compte pas.
  expect(classerDisplays(db, null, JOUR)[0]!.suivi.points[0]!.date).toBe("2025-01-01");
  // Une nouvelle mise à jour garde ce que l'utilisateur a saisi.
  relierDisplays(db, "pokemon", new Map([[7, "2024-11-08"]]));
  const [l] = classerDisplays(db, null, JOUR);
  expect([l!.nom, l!.estimation.niveau, l!.estimation.depuisDepart, l!.estimation.historique!.rapport]).toEqual(["Surging Sparks Booster Box", "inconnue", 1.25, 2.5]);
});
