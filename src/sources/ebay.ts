import { z } from "zod";
import { PLANCHER } from "../offres/liens.ts";
import { langueDuTitre } from "../offres/regles.ts";
import type { Contexte, Demande, Offre } from "../offres/types.ts";
import { demander, ErreurSource, lireJson } from "./telechargement.ts";

/** Annonces eBay à prix fixe, par la Browse API. Rien n'est enregistré : leur licence limite la conservation. */

const API = "https://api.ebay.com";
const MARCHES = ["EBAY_FR", "EBAY_ES"];

const montant = z.object({ value: z.string(), currency: z.string() });
const schemaRecherche = z.object({
  itemSummaries: z
    .array(
      z.object({
        itemId: z.string(),
        title: z.string(),
        itemWebUrl: z.url(),
        price: montant.optional(),
        condition: z.string().optional(),
        conditionId: z.string().optional(),
        seller: z
          .object({
            username: z.string().optional(),
            feedbackPercentage: z.string().optional(),
            feedbackScore: z.number().optional(),
            sellerAccountType: z.string().optional(),
          })
          .optional(),
        itemLocation: z.object({ country: z.string().optional() }).optional(),
        shippingOptions: z.array(z.object({ shippingCost: montant.optional() })).optional(),
      }),
    )
    .default([]),
});
type Annonce = z.output<typeof schemaRecherche>["itemSummaries"][number];

const enCentimes = (m: { value: string }) => Math.round(Number(m.value) * 100);

let jeton: { cle: string; expire: number; valeur: string } | null = null;

async function obtenirJeton({ env, requete }: Contexte): Promise<string> {
  const cle = `${env.EBAY_CLIENT_ID!.trim()}:${env.EBAY_CLIENT_SECRET!.trim()}`;
  if (jeton?.cle === cle && jeton.expire > Date.now()) return jeton.valeur;
  const r = await demander(
    `${API}/identity/v1/oauth2/token`,
    requete,
    { Authorization: `Basic ${Buffer.from(cle).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    new URLSearchParams({ grant_type: "client_credentials", scope: `${API}/oauth/api_scope` }).toString(),
  );
  const lu = z.object({ access_token: z.string(), expires_in: z.number() }).safeParse(await lireJson(r, "eBay"));
  if (!lu.success) throw new ErreurSource("eBay n'a pas donné d'accès");
  jeton = { cle, expire: Date.now() + (lu.data.expires_in - 60) * 1000, valeur: lu.data.access_token };
  return jeton.valeur;
}

async function enOffre(a: Annonce, enEuros: Contexte["enEuros"]): Promise<Offre | null> {
  if (!a.price) return null;
  const { currency } = a.price;
  const ports = (a.shippingOptions ?? []).flatMap((s) => s.shippingCost ?? []);
  const port = ports.length ? Math.min(...(await Promise.all(ports.map((c) => enEuros(enCentimes(c), c.currency))))) : null;
  const langue = langueDuTitre(a.title);
  const particulier = a.seller?.sellerAccountType === "INDIVIDUAL";
  const positives = Number(a.seller?.feedbackPercentage ?? NaN);
  return {
    id: a.itemId,
    titre: a.title,
    url: a.itemWebUrl,
    prix: await enEuros(enCentimes(a.price), currency),
    prixOrigine: currency === "EUR" ? null : `${a.price.value} ${currency}`,
    port,
    // Un particulier peut entraîner des frais de protection, que l'API ne détaille pas.
    frais: a.seller?.sellerAccountType === "BUSINESS" ? 0 : null,
    langue,
    langueDuTitre: langue !== null,
    etat: a.condition ?? "",
    neuf: a.conditionId === undefined ? null : a.conditionId === "1000",
    vendeur: {
      nom: a.seller?.username ?? "",
      pays: a.itemLocation?.country ?? null,
      evaluations: a.seller?.feedbackScore ?? null,
      positives: Number.isFinite(positives) ? positives : null,
      professionnel: a.seller?.sellerAccountType ? !particulier : null,
    },
    lot: 1,
  };
}

export async function chercherEbay(d: Demande, c: Contexte): Promise<Offre[]> {
  const acces = await obtenirJeton(c);
  const { pays, codePostal } = d.livraison;
  const lieu = `country=${pays}${codePostal ? `,zip=${codePostal}` : ""}`;
  const filtres = [`deliveryCountry:${pays}`];
  // Sans plancher, le tri par prix ne remonte que des pochettes et des cartes à l'unité.
  if (d.repere) filtres.push(`price:[${Math.floor((d.repere * PLANCHER) / 100)}..100000]`, "priceCurrency:EUR");
  const reponses = await Promise.all(
    MARCHES.flatMap((marche) =>
      d.recherches.map(async (q) => {
        const params = new URLSearchParams({ q, limit: "100", filter: filtres.join(","), ...(d.repere ? { sort: "price" } : {}) });
        const r = await demander(`${API}/buy/browse/v1/item_summary/search?${params}`, c.requete, {
          Authorization: `Bearer ${acces}`,
          "X-EBAY-C-MARKETPLACE-ID": marche,
          "X-EBAY-C-ENDUSERCTX": `contextualLocation=${encodeURIComponent(lieu)}`,
        });
        const lu = schemaRecherche.safeParse(await lireJson(r, "eBay"));
        if (!lu.success) throw new ErreurSource("Le format d'eBay a changé");
        return lu.data.itemSummaries;
      }),
    ),
  );
  const uniques = new Map(reponses.flat().map((a) => [a.itemId, a]));
  return (await Promise.all([...uniques.values()].map((a) => enOffre(a, c.enEuros)))).filter((o) => o !== null);
}
