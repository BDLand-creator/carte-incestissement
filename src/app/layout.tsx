import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Navigation } from "#ui/Navigation.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Ma collection", template: "%s · Ma collection" },
};

// Les pages lisent la base à chaque visite : rien n'est figé à la compilation.
export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <header>
          <Link href="/" className="titre">
            Ma collection
          </Link>
          <Navigation />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
