import { describe, expect, test } from "vitest";
import { afficherEuros, centiemesEnTexte, lireEuros, lirePourcent } from "#core/argent.ts";
import {
  bilanLigne,
  fraisDeVente,
  prixActuel,
  prixAnterieur,
  sommeConnue,
  type Releve,
} from "#core/calculs.ts";
import { aujourdhui, dateValide, ilYA, lireDate } from "#core/dates.ts";
import { sansAccents } from "#core/texte.ts";

const releve = (r: Partial<Releve>): Releve => ({
  id: 1,
  produitId: 1,
  etat: "scelle",
  source: "Cardmarket",
  date: "2026-01-01",
  prixBas: null,
  tendance: null,
  moyenne30: null,
  ...r,
});

describe("argent", () => {
  test.each([
    ["129,90", 12990],
    ["129.9", 12990],
    ["1 234,56 €", 123456],
    ["1\u202f234", 123400],
    ["0", 0],
    ["0,07", 7],
    ["19,99", 1999],
  ])("lit %s", (saisie, attendu) => expect(lireEuros(saisie)).toBe(attendu));

  test.each(["", "abc", "-5", "1,234", "1.234,56", "12,", "1e3", "12 $"])("refuse « %s »", (s) =>
    expect(lireEuros(s)).toBeNull(),
  );

  test("lit un pourcentage", () => expect(lirePourcent("12,5 %")).toBe(1250));

  test("la valeur d'un champ se relit à l'identique", () => {
    for (const n of [0, 5, 99, 100, 123456]) expect(lireEuros(centiemesEnTexte(n))).toBe(n);
  });

  test("un montant absent affiche « inconnu »", () => expect(afficherEuros(null)).toBe("inconnu"));
});

describe("dates", () => {
  test("refuse une date qui n'existe pas", () => {
    expect(dateValide("2026-02-30")).toBe(false);
    expect(dateValide("2028-02-29")).toBe(true);
  });
  test("lit les deux formats", () => {
    expect(lireDate("3/1/2026")).toBe("2026-01-03");
    expect(lireDate("2026-01-03")).toBe("2026-01-03");
    expect(lireDate("13/13/2026")).toBeNull();
  });
  test("recule en changeant d'année", () => expect(ilYA(7, "2026-01-03")).toBe("2025-12-27"));
  test("utilise la date locale", () => expect(aujourdhui(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05"));
});

test("la comparaison ignore les accents latins mais pas les signes japonais", () => {
  expect(sansAccents("Évolutions")).toBe("evolutions");
  expect(sansAccents("が")).not.toBe(sansAccents("か"));
});

describe("prix retenu", () => {
  test("tendance, puis moyenne 30 j, puis prix bas", () => {
    const tous = { prixBas: 1, moyenne30: 2, tendance: 3 };
    expect(prixActuel([releve(tous)], "2026-02-01")).toMatchObject({ montant: 3, base: "tendance" });
    expect(prixActuel([releve({ ...tous, tendance: null })], "2026-02-01")?.montant).toBe(2);
    expect(prixActuel([releve({ prixBas: 1 })], "2026-02-01")).toMatchObject({ montant: 1, base: "prixBas" });
  });
  test("le plus récent, et le dernier saisi à date égale", () => {
    const rs = [
      releve({ id: 3, date: "2026-01-02", tendance: 30 }),
      releve({ id: 4, date: "2026-01-02", tendance: 40, source: "eBay" }),
      releve({ id: 5, date: "2026-01-01", tendance: 50 }),
    ];
    expect(prixActuel(rs, "2026-02-01")?.montant).toBe(40);
  });
  test("ignore les relevés postérieurs à la date demandée", () =>
    expect(prixActuel([releve({ tendance: 5, date: "2026-03-01" })], "2026-02-01")).toBeNull());
});

describe("prix antérieur", () => {
  const actuel = { montant: 120, base: "tendance", source: "Cardmarket", date: "2026-01-31" } as const;

  test("prend le dernier relevé d'avant la période", () => {
    const rs = [
      releve({ id: 1, date: "2026-01-20", tendance: 100 }),
      releve({ id: 2, date: "2026-01-24", tendance: 110 }),
      releve({ id: 3, date: "2026-01-25", tendance: 115 }),
    ];
    expect(prixAnterieur(rs, actuel, 7, "2026-01-31")?.montant).toBe(110);
  });
  test("ne compare ni deux sources ni deux bases différentes", () => {
    expect(prixAnterieur([releve({ tendance: 100, source: "eBay" })], actuel, 7, "2026-01-31")).toBeNull();
    expect(prixAnterieur([releve({ prixBas: 100 })], actuel, 7, "2026-01-31")).toBeNull();
  });
  test("inconnu si le prix actuel est plus vieux que la période", () =>
    expect(prixAnterieur([releve({ tendance: 100 })], actuel, 7, "2026-03-01")).toBeNull());
});

describe("bilan", () => {
  const frais = { commission: 1000, port: 500, emballage: 100 };
  const prix = { montant: 15000, base: "tendance", source: "Cardmarket", date: "2026-01-01" } as const;

  test("plus-values brute et nette", () => {
    // Investi : 2 x 100 + 10 = 210. Valeur : 300. Vente : 30 de commission + 2 x 6 = 42.
    expect(bilanLigne({ quantite: 2, prixAchat: 10000, frais: 1000 }, prix, frais)).toMatchObject({
      investi: 21000,
      valeur: 30000,
      brute: 9000,
      nette: 4800,
    });
  });
  test("sans prix, tout ce qui en dépend est inconnu", () =>
    expect(bilanLigne({ quantite: 1, prixAchat: 100, frais: 0 }, null, frais)).toEqual({
      prix: null,
      investi: 100,
      valeur: null,
      brute: null,
      nette: null,
    }));
  test("sans prix d'achat, la valeur reste connue", () =>
    expect(bilanLigne({ quantite: 1, prixAchat: null, frais: 0 }, prix, frais)).toMatchObject({
      investi: null,
      valeur: 15000,
      brute: null,
    }));
  test("un article offert (0 €) n'est pas un prix inconnu", () =>
    expect(bilanLigne({ quantite: 1, prixAchat: 0, frais: 0 }, prix, frais).brute).toBe(15000));
  test("un réglage manquant rend la nette inconnue, zéro la laisse connue", () => {
    expect(fraisDeVente(1000, 1, { ...frais, port: null })).toBeNull();
    expect(fraisDeVente(1000, 1, { commission: 0, port: 0, emballage: 0 })).toBe(0);
  });
  test("la commission est arrondie au centime", () =>
    expect(fraisDeVente(333, 1, { commission: 1250, port: 0, emballage: 0 })).toBe(42));
  test("la somme ignore l'inconnu sans le compter comme zéro", () => {
    expect(sommeConnue([1, null, 2])).toBe(3);
    expect(sommeConnue([null, null])).toBeNull();
  });
});
