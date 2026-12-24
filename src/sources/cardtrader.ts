import { eq } from "drizzle-orm";
import { z } from "zod";
import { aujourdhui, ilYA } from "../core/dates.ts";
import { sansAccents } from "../core/texte.ts";
import type { Db } from "../db/client.ts";
import { extensionCardtrader, ficheCardtrader } from "../db/schema.ts";
import type { Contexte, Demande, LangueOffre, Offre } from "../offres/types.ts";
import { nomsFrancais } from "./tcgdex.ts";
import { demander, ErreurSource, lireJson } from "./telechargement.ts";

/** Offres de CardTrader. Ses fiches portent le numéro Cardmarket, ce qui évite de chercher par nom. */

const API = "https://api.cardtrader.com/api/v2";

const schemaExtensions = z.array(z.object({ id: z.number().int(), name: z.string() }));
const schemaFiches = z.array(z.object({ id: z.number().int(), card_market_ids: z.array(z.number()).nullish() }));

// Leur documentation montre le prix sous deux formes, à plat ou dans un objet : les deux sont lues.
const schemaOffres = z.record(
  z.string(),
  z.array(
    z.object({
      id: z.number(),
      blueprint_id: z.number(),
      name_en: z.string().nullish(),
      quantity: z.number().nullish(),
      price_cents: z.number().nullish(),
      price_currency: z.string().nullish(),
      price: z.object({ cents: z.number(), currency: z.string() }).nullish(),
      description: z.string().nullish(),
      properties_hash: z.record(z.string(), z.unknown()).nullish(),
      on_vacation: z.boolean().nullish(),
      bundle_size: z.number().nullish(),
      user: z.object({ username: z.string().nullish(), country_code: z.string().nullish(), user_type: z.string().nullish() }).nullish(),
    }),
  ),
);

async function obtenir<S extends z.ZodType>(chemin: string, schema: S, { env, requete }: Contexte): Promise<z.output<S> | null> {
  const r = await demander(`${API}/${chemin}`, requete, { Authorization: `Bearer ${env.CARDTRADER_JETON!.trim()}` });
  if (r.status === 404) return null;
  const brut = await lireJson(r, "CardTrader");
  // Certaines listes arrivent dans un objet { array: [...] }.
  const enveloppe = z.object({ array: z.unknown() }).safeParse(brut);
  const lu = schema.safeParse(enveloppe.success && enveloppe.data.array !== undefined ? enveloppe.data.array : brut);
  if (!lu.success) throw new ErreurSource("Le format de CardTrader a changé");
  return lu.data;
}

const enMots = (t: string) => sansAccents(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Extensions dont le nom figure en entier dans l'un des textes, la plus précise d'abord. */
export function extensionsProches<E extends { name: string }>(extensions: E[], textes: string[]): E[] {
  const cibles = textes.map((t) => new Set(enMots(t)));
  return extensions
    .map((e) => ({ e, m: enMots(e.name) }))
    .filter(({ m }) => m.length && cibles.some((c) => m.every((x) => c.has(x))))
    .sort((a, b) => b.m.length - a.m.length)
    .map(({ e }) => e);
}

const EXTENSIONS_LUES = 6;
/** Une fiche absente peut avoir été ajoutée depuis. */
const JOURS_VALIDES = 7;

async function trouverFiches(db: Db, d: Demande, idCardmarket: number, c: Contexte): Promise<number[]> {
  const connues = () =>
    db.select().from(ficheCardtrader).where(eq(ficheCardtrader.cardmarket, idCardmarket)).all().map((f) => f.fiche);
  if (connues().length) return connues();
  const { produit: p } = d;
  const textes = [p.nom, p.extension];
  if (p.licence === "pokemon" && p.langue === "fr") {
    const cible = sansAccents(p.extension);
    const noms = await nomsFrancais(c.requete).catch(() => new Map<string, string>());
    for (const [anglais, francais] of noms) if (sansAccents(francais) === cible) textes.push(anglais);
  }
  const extensions = extensionsProches((await obtenir("expansions", schemaExtensions, c)) ?? [], textes);
  for (const e of extensions.slice(0, EXTENSIONS_LUES)) {
    const lue = db.select().from(extensionCardtrader).where(eq(extensionCardtrader.id, e.id)).get();
    if (lue && lue.lueLe > ilYA(JOURS_VALIDES, aujourdhui())) continue;
    const fiches = (await obtenir(`blueprints/export?expansion_id=${e.id}`, schemaFiches, c)) ?? [];
    const lueLe = aujourdhui();
    db.transaction((tx) => {
      for (const f of fiches)
        for (const cardmarket of f.card_market_ids ?? [])
          tx.insert(ficheCardtrader).values({ cardmarket, fiche: f.id }).onConflictDoNothing().run();
      tx.insert(extensionCardtrader)
        .values({ id: e.id, lueLe })
        .onConflictDoUpdate({ target: extensionCardtrader.id, set: { lueLe } })
        .run();
    });
    if (connues().length) break;
  }
  return connues();
}

const LANGUES: Record<string, LangueOffre> = { fr: "fr", en: "en", jp: "ja", ja: "ja" };

function langueDe(proprietes: Record<string, unknown>): LangueOffre | null {
  const [, valeur] = Object.entries(proprietes).find(([k]) => k.endsWith("language")) ?? [];
  return typeof valeur === "string" && valeur ? (LANGUES[valeur.toLowerCase()] ?? "autre") : null;
}

export async function chercherCardtrader(db: Db, d: Demande, c: Contexte): Promise<Offre[]> {
  const lien = d.produit.identifiantsExternes.cardmarket;
  if (!lien) throw new ErreurSource("Relie d'abord ce produit à Cardmarket : c'est ce lien qui donne sa fiche CardTrader");
  const fiches = await trouverFiches(db, d, lien.id, c);
  if (!fiches.length) throw new ErreurSource("Aucune fiche CardTrader trouvée pour ce produit");
  const offres: Offre[] = [];
  for (const fiche of fiches) {
    const reponse = (await obtenir(`marketplace/products?blueprint_id=${fiche}`, schemaOffres, c)) ?? {};
    for (const o of Object.values(reponse).flat()) {
      const prix = o.price ?? (o.price_cents != null && o.price_currency ? { cents: o.price_cents, currency: o.price_currency } : null);
      if (!prix || o.on_vacation || o.quantity === 0) continue;
      const proprietes = o.properties_hash ?? {};
      const foil = Object.entries(proprietes).find(([k]) => k.endsWith("foil"))?.[1];
      if (d.produit.type === "carte" && typeof foil === "boolean" && foil !== (lien.serie === "foil")) continue;
      const etat = proprietes.condition;
      offres.push({
        id: String(o.id),
        titre: [o.name_en ?? d.produit.nom, o.description].filter(Boolean).join(" · "),
        url: `https://www.cardtrader.com/cards/${o.blueprint_id}`,
        prix: await c.enEuros(prix.cents, prix.currency),
        prixOrigine: prix.currency === "EUR" ? null : `${(prix.cents / 100).toFixed(2)} ${prix.currency}`,
        // La liste des offres ne donne ni le port, ni les frais.
        port: null,
        frais: null,
        langue: langueDe(proprietes),
        langueDuTitre: false,
        etat: typeof etat === "string" ? etat : "",
        neuf: null,
        vendeur: {
          nom: o.user?.username ?? "",
          pays: o.user?.country_code?.toUpperCase() ?? null,
          evaluations: null,
          positives: null,
          professionnel: o.user?.user_type ? o.user.user_type !== "normal" : null,
        },
        lot: Math.max(1, o.bundle_size ?? 1),
      });
    }
  }
  return offres;
}
