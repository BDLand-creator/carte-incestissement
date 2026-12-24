import { z } from "zod";
import { prixDuTexte } from "../offres/regles.ts";
import type { Contexte, Demande, PageWeb } from "../offres/types.ts";
import { demander, ErreurSource, lireJson } from "./telechargement.ts";

/** Recherche web par l'API de Brave. Ses conditions interdisent d'enregistrer les résultats. */

const API = "https://api.search.brave.com/res/v1/web/search";

const schema = z.object({
  web: z
    .object({
      results: z.array(
        z.object({
          title: z.string(),
          url: z.url(),
          description: z.string().default(""),
          extra_snippets: z.array(z.string()).optional(),
        }),
      ),
    })
    .optional(),
});

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'", nbsp: " ", euro: "€" };
const enTexte = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&([#\w]+);/g, (m, e: string) => ENTITES[e] ?? m);

/** Une page par adresse, sans tenir compte des paramètres de suivi. */
const cle = (url: string) => {
  const u = new URL(url);
  return u.hostname.replace(/^www\./, "") + u.pathname;
};

/** Recherches envoyées : le web français et espagnol, puis les sites d'annonces que l'appli ne lit pas. */
export function recherchesWeb([premiere = "", seconde]: string[]) {
  return [
    { q: `${premiere} acheter`, country: "FR", search_lang: "fr" },
    ...(seconde ? [{ q: `${seconde} prix`, country: "FR", search_lang: "fr" }] : []),
    { q: `${premiere} comprar`, country: "ES", search_lang: "es" },
    { q: `${premiere} site:leboncoin.fr`, country: "FR", search_lang: "fr" },
    { q: `${premiere} site:vinted.fr`, country: "FR", search_lang: "fr" },
    { q: `${premiere} site:wallapop.com`, country: "ES", search_lang: "es" },
  ];
}

export async function chercherWeb(d: Demande, c: Contexte): Promise<PageWeb[]> {
  const pages = new Map<string, PageWeb>();
  const reponses = await Promise.all(
    recherchesWeb(d.recherches).map(async (params) => {
      const r = await demander(`${API}?${new URLSearchParams({ ...params, count: "20", text_decorations: "false" })}`, c.requete, {
        "X-Subscription-Token": c.env.BRAVE_CLE!.trim(),
        Accept: "application/json",
      });
      const lu = schema.safeParse(await lireJson(r, "Brave"));
      if (!lu.success) throw new ErreurSource("Le format de Brave a changé");
      return lu.data.web?.results ?? [];
    }),
  );
  for (const r of reponses.flat()) {
    if (!/^https?:$/.test(new URL(r.url).protocol) || pages.has(cle(r.url))) continue;
    const extrait = enTexte(r.description);
    const titre = enTexte(r.title);
    pages.set(cle(r.url), {
      titre,
      url: r.url,
      site: new URL(r.url).hostname.replace(/^www\./, ""),
      extrait,
      prix: prixDuTexte([titre, extrait, ...(r.extra_snippets ?? []).map(enTexte)].join(" | ")),
    });
  }
  return [...pages.values()];
}
