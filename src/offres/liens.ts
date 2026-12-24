import type { Produit } from "../db/schema.ts";
import { pageCardmarket } from "../sources/cardmarket.ts";

type Site = { nom: string; url: (q: string, minimum: number | null) => string };

const p = (base: string, params: Record<string, string | null>) => {
  const u = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v !== null) u.searchParams.set(k, v);
  return u.href;
};
const euros = (centimes: number | null) => (centimes === null ? null : String(Math.floor(centimes / 100)));

/** Sites où l'appli ouvre une recherche sans lire les annonces. */
const SITES: Site[] = [
  { nom: "Leboncoin", url: (q) => p("https://www.leboncoin.fr/recherche", { text: q }) },
  { nom: "Vinted", url: (q, min) => p("https://www.vinted.fr/catalog", { search_text: q, price_from: euros(min), order: "price_low_to_high" }) },
  { nom: "eBay France", url: (q, min) => p("https://www.ebay.fr/sch/i.html", { _nkw: q, _udlo: euros(min), _sop: "15" }) },
  { nom: "eBay Espagne", url: (q, min) => p("https://www.ebay.es/sch/i.html", { _nkw: q, _udlo: euros(min), _sop: "15" }) },
  { nom: "Wallapop", url: (q) => p("https://es.wallapop.com/search", { keywords: q }) },
  { nom: "Todocolección", url: (q) => p("https://www.todocoleccion.net/buscador", { bu: q }) },
  { nom: "Philibert", url: (q) => p("https://www.philibertnet.com/fr/recherche", { search_query: q }) },
  { nom: "Google Shopping", url: (q) => p("https://www.google.com/search", { q, udm: "28" }) },
  { nom: "Google", url: (q) => p("https://www.google.com/search", { q: `${q} acheter` }) },
];

/** Part du prix de repère sous laquelle on ne trouve que des accessoires. */
export const PLANCHER = 0.3;

export function liensDeRecherche(recherche: string, repere: number | null) {
  const minimum = repere === null ? null : Math.round(repere * PLANCHER);
  return SITES.map((s) => ({ nom: s.nom, url: s.url(recherche, minimum) }));
}

export function lienCardmarket(produit: Produit): string | null {
  const id = produit.identifiantsExternes.cardmarket?.id;
  return id ? pageCardmarket(produit.licence, id) : null;
}
