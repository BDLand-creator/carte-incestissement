import { createServer, type AddressInfo, type Server } from "node:net";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  activerAlerte,
  creerAlerte,
  envoyerTest,
  listerAlertes,
  listerEnvois,
  listerSuivis,
  resumerVerification,
  schemaAlerte,
  verifierAlertes,
} from "#alertes/alertes.ts";
import { envoyeur, ErreurEmail, lireConfigEmail, type Message } from "#alertes/email.ts";
import { decrireRegle, evaluer } from "#alertes/regles.ts";
import { creerProduit, schemaProduit, supprimerProduit } from "#catalogue/produits.ts";
import { creerPossession, schemaPossession } from "#collection/possessions.ts";
import { SOURCE_CARDMARKET, type Releve } from "#core/calculs.ts";
import { lire } from "#core/saisie.ts";
import type { Condition } from "#core/types.ts";
import { ouvrirBase, type Db } from "#db/client.ts";
import { enregistrerReleve } from "#prix/releves.ts";

const releve = (date: string, tendance: number | null, source = "eBay"): Releve => ({
  id: 1,
  produitId: 1,
  etat: "scelle",
  source,
  date,
  tendance,
  prixBas: null,
  moyenne30: null,
});
const JOUR = "2026-06-30";
/** Intl met des espaces insécables. */
const simple = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

describe("règles", () => {
  const atteinte = (condition: Condition, seuil: number, ...rs: Releve[]) =>
    evaluer({ condition, seuil }, rs, "cardmarket", JOUR).atteinte;

  test.each<[Condition, number, boolean]>([
    ["seuil-haut", 9999, false],
    ["seuil-haut", 10000, true],
    ["seuil-haut", 10001, true],
    ["seuil-bas", 10001, false],
    ["seuil-bas", 10000, true],
    ["prix-cible", 10000, true],
    ["prix-cible", 10001, false],
  ])("%s de 100 € avec un prix de %i centimes : %s", (condition, prix, attendu) =>
    expect(atteinte(condition, 10000, releve(JOUR, prix))).toBe(attendu),
  );

  test.each([
    [11000, true],
    [10999, false],
    [9000, true],
    [9001, false],
  ])("variation de 10 %% depuis 100 € avec un prix de %i centimes : %s", (prix, attendu) =>
    expect(atteinte("variation-7", 1000, releve("2026-06-23", 10000), releve(JOUR, prix))).toBe(attendu),
  );

  test("sans donnée, le résultat est inconnu et non faux", () => {
    expect(atteinte("seuil-bas", 10000)).toBeNull();
    expect(atteinte("variation-7", 1000, releve(JOUR, 100))).toBeNull();
    expect(atteinte("variation-7", 1000, releve("2026-06-24", 50), releve(JOUR, 100))).toBeNull();
    // Deux sources différentes ne se comparent pas.
    expect(atteinte("variation-7", 1000, releve("2026-06-01", 50, "Vinted"), releve(JOUR, 100))).toBeNull();
    expect(atteinte("variation-7", 1000, releve("2026-06-01", 0), releve(JOUR, 100))).toBeNull();
  });
  test("suit la source choisie sur la fiche", () => {
    const rs = [releve(JOUR, 100), releve(JOUR, 500, SOURCE_CARDMARKET)];
    const regle = { condition: "seuil-bas" as const, seuil: 200 };
    expect(evaluer(regle, rs, "cardmarket", JOUR).atteinte).toBe(false);
    expect(evaluer(regle, rs, "manuel", JOUR).atteinte).toBe(true);
  });
  test("se décrivent en clair", () => {
    expect(simple(decrireRegle({ condition: "seuil-haut", seuil: 23000 }))).toBe("Seuil haut : 230,00 €");
    expect(simple(decrireRegle({ condition: "variation-30", seuil: 1250 }))).toBe("Variation sur 30 jours : 12,5 % ou plus");
  });
});

describe("saisie", () => {
  const saisir = (condition: string, seuil: string) => lire(schemaAlerte, { etat: "scelle", condition, seuil });
  test("lit des euros ou un pourcentage selon la condition", () => {
    expect(saisir("seuil-haut", "129,90 €")).toMatchObject({ ok: true, valeur: { seuil: 12990 } });
    expect(saisir("variation-7", "12,5 %")).toMatchObject({ ok: true, valeur: { seuil: 1250 } });
  });
  test.each([
    ["seuil-haut", "10 %"],
    ["variation-7", "10 €"],
    ["seuil-bas", "0"],
    ["variation-7", "-5"],
    ["seuil-bas", ""],
  ])("refuse %s à « %s »", (c, v) => expect(saisir(c, v)).toMatchObject({ ok: false, erreurs: { seuil: expect.any(String) } }));
});

describe("envoi", () => {
  let db: Db;
  let id: number;
  let recus: Message[];
  const poste = async (m: Message): Promise<void> => {
    recus.push(m);
  };
  const panne = async () => {
    throw new ErreurEmail("Gmail est injoignable");
  };
  const prix = (tendance: number, date = JOUR, produitId = id) =>
    enregistrerReleve(db, produitId, { etat: "scelle", source: "eBay", date, tendance, prixBas: null, moyenne30: null });
  const creer = (condition: Condition, seuil: number, produitId = id) => {
    const r = creerAlerte(db, produitId, { etat: "scelle", condition, seuil });
    if (!r.ok) throw new Error(JSON.stringify(r.erreurs));
    return r.valeur;
  };
  const produit = (nom: string) => {
    const r = creerProduit(db, schemaProduit.parse({ nom, licence: "pokemon", type: "display", langue: "fr" }));
    if (!r.ok) throw new Error(JSON.stringify(r.erreurs));
    return r.valeur;
  };
  const verifier = (envoyer: typeof poste | null = poste) => verifierAlertes(db, envoyer, JOUR);

  beforeEach(() => {
    db = ouvrirBase(":memory:");
    recus = [];
    id = produit("Display Test");
  });

  test("part une fois, puis se réarme quand le prix repasse le seuil", async () => {
    creer("seuil-haut", 10000);
    prix(9000);
    expect(await verifier()).toEqual({ envoyees: 0, enAttente: 0, erreur: null });
    prix(10500);
    expect(await verifier()).toMatchObject({ envoyees: 1 });
    prix(11000);
    expect(await verifier()).toMatchObject({ envoyees: 0 });
    prix(9900);
    await verifier();
    prix(10100);
    expect(await verifier()).toMatchObject({ envoyees: 1 });
    expect(recus).toHaveLength(2);
  });

  test("un seul email regroupe toutes les alertes", async () => {
    const autre = produit("Coffret Test");
    creer("prix-cible", 5000, autre);
    creer("variation-7", 1000);
    prix(4500, JOUR, autre);
    prix(10000, "2026-06-20");
    prix(12000);
    expect(resumerVerification(await verifier())).toBe("2 alertes envoyées par email");
    expect(recus).toHaveLength(1);
    expect(recus[0]!.sujet).toBe("2 alertes de prix");
    const texte = simple(recus[0]!.texte);
    expect(texte).toContain("Coffret Test\nPokémon, Français, Scellé\nPrix : 45,00 €\nPrix d'achat cible : 50,00 €\nSource : eBay, tendance, 30/06/2026");
    expect(texte).toContain("Prix : 120,00 €, soit +20,0 % depuis le 20/06/2026 (100,00 €)");
  });

  test("un échec est journalisé une fois, puis l'envoi est retenté", async () => {
    creer("seuil-bas", 10000);
    prix(9000);
    const v = await verifier(panne);
    expect(resumerVerification(v)).toBe("1 alerte non envoyée : Gmail est injoignable");
    await verifier(panne);
    expect(listerEnvois(db)).toMatchObject([{ erreur: "Gmail est injoignable" }]);
    expect(listerAlertes(db, JOUR)[0]!.alerte).toMatchObject({ envoyee: false, dernierEnvoi: null });
    expect(await verifier()).toMatchObject({ envoyees: 1 });
    expect(listerEnvois(db).map((e) => e.erreur)).toEqual([null, "Gmail est injoignable"]);
  });

  test("sans configuration, l'alerte attend", async () => {
    creer("seuil-bas", 10000);
    prix(9000);
    expect(await verifier(null)).toMatchObject({ envoyees: 0, enAttente: 1 });
    expect(listerEnvois(db)).toEqual([]);
    expect(await verifier()).toMatchObject({ envoyees: 1 });
  });

  test("deux vérifications simultanées n'envoient qu'un email", async () => {
    creer("seuil-bas", 10000);
    prix(9000);
    const lent = async (m: Message) => {
      await new Promise((r) => setTimeout(r, 20));
      recus.push(m);
    };
    await Promise.all([verifier(lent), verifier(lent)]);
    expect(recus).toHaveLength(1);
  });

  test("une alerte en pause ne part pas, et repart de zéro à la reprise", async () => {
    const a = creer("seuil-bas", 10000);
    prix(9000);
    activerAlerte(db, a, false);
    expect(await verifier()).toMatchObject({ envoyees: 0, enAttente: 0 });
    activerAlerte(db, a, true);
    expect(await verifier()).toMatchObject({ envoyees: 1 });
  });

  test("sans prix, rien ne part et l'alerte n'est pas réarmée", async () => {
    creer("seuil-bas", 10000);
    expect(await verifier()).toMatchObject({ envoyees: 0, enAttente: 0 });
    expect(listerAlertes(db, JOUR)[0]!.situation).toMatchObject({ prix: null, atteinte: null });
  });

  test("refuse un doublon et suit le produit dans sa suppression", () => {
    creer("seuil-bas", 10000);
    expect(creerAlerte(db, id, { etat: "scelle", condition: "seuil-bas", seuil: 10000 }).ok).toBe(false);
    expect(supprimerProduit(db, id)).toBe(true);
    expect(listerAlertes(db, JOUR)).toEqual([]);
  });

  test("les produits suivis sont ceux qu'on ne possède pas", () => {
    prix(9000);
    const possede = produit("Coffret Test");
    creerPossession(db, possede, schemaPossession.parse({ quantite: "1", etat: "scelle" }));
    expect(listerSuivis(db, JOUR)).toMatchObject([{ produit: { id }, prix: [{ etat: "scelle", montant: 9000 }] }]);
  });

  describe("par SMTP", () => {
    let serveur: Server;
    let recu: string;
    let motDePasse: string;
    const config = { adresse: "moi@exemple.fr", motDePasse: "abcdefgh", destinataire: "alertes@exemple.fr" };
    const local = () => ({ host: "127.0.0.1", port: (serveur.address() as AddressInfo).port, secure: false });

    beforeEach(async () => {
      recu = "";
      motDePasse = config.motDePasse;
      serveur = createServer((s) => {
        let corps = false;
        s.on("error", () => {});
        s.write("220 test\r\n");
        s.on("data", (d) => {
          const texte = d.toString();
          recu += texte;
          if (corps) {
            if (!recu.endsWith("\r\n.\r\n")) return;
            corps = false;
            return void s.write("250 ok\r\n");
          }
          if (/^EHLO/.test(texte)) s.write("250-test\r\n250 AUTH PLAIN\r\n");
          else if (/^AUTH/.test(texte)) {
            const [, , mdp] = Buffer.from(texte.trim().split(" ")[2]!, "base64").toString().split("\0");
            s.write(mdp === motDePasse ? "235 ok\r\n" : "535 5.7.8 refusé\r\n");
          } else if (/^DATA/.test(texte)) {
            corps = true;
            s.write("354 go\r\n");
          } else if (/^QUIT/.test(texte)) s.end("221 bye\r\n");
          else s.write("250 ok\r\n");
        });
      });
      await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
    });
    afterEach(() => new Promise((ok) => serveur.close(ok)));

    test("transmet l'email au destinataire", async () => {
      expect(await envoyerTest(db, envoyeur({ config, manque: [] }, local())!)).toBeNull();
      expect(recu).toContain("MAIL FROM:<moi@exemple.fr>");
      expect(recu).toContain("RCPT TO:<alertes@exemple.fr>");
      expect(recu).toContain("Subject: Email de test");
    });
    test("explique un mot de passe refusé, sans le montrer", async () => {
      motDePasse = "autre";
      const erreur = await envoyerTest(db, envoyeur({ config, manque: [] }, local())!);
      expect(erreur).toBe("Gmail refuse l'adresse ou le mot de passe d'application");
      expect(JSON.stringify(listerEnvois(db))).not.toContain(config.motDePasse);
    });
    test("explique un serveur injoignable", async () => {
      const envoyer = envoyeur({ config, manque: [] }, { host: "127.0.0.1", port: 1, secure: false })!;
      await expect(envoyer({ sujet: "a", texte: "b" })).rejects.toThrow("Gmail est injoignable");
    });
  });
});

test("la configuration vient de .env", () => {
  expect(lireConfigEmail({ GMAIL_ADRESSE: " moi@exemple.fr ", GMAIL_MOT_DE_PASSE: "abcd efgh ijkl mnop" }).config).toEqual({
    adresse: "moi@exemple.fr",
    motDePasse: "abcdefghijklmnop",
    destinataire: "moi@exemple.fr",
  });
  expect(lireConfigEmail({ GMAIL_ADRESSE: "moi@exemple.fr" })).toEqual({ config: null, manque: ["GMAIL_MOT_DE_PASSE"] });
  expect(envoyeur(lireConfigEmail({ GMAIL_ADRESSE: "", GMAIL_MOT_DE_PASSE: "" }))).toBeNull();
});
