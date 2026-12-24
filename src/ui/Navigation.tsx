"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  ["/", "Tableau de bord"],
  ["/collection", "Collection"],
  ["/produits", "Produits"],
  ["/catalogue", "Catalogue"],
  ["/strategie", "Stratégie"],
  ["/alertes", "Alertes"],
  ["/releves", "Relevés"],
  ["/reglages", "Réglages"],
] as const;

export function Navigation() {
  const chemin = usePathname();
  return (
    <nav aria-label="Pages">
      {PAGES.map(([href, titre]) => {
        const active = href === "/" ? chemin === "/" : chemin.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}>
            {titre}
          </Link>
        );
      })}
    </nav>
  );
}
