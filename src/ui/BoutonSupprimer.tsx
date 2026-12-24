"use client";

import { useTransition } from "react";

export function BoutonSupprimer({
  action,
  question,
  libelle = "Supprimer",
}: {
  action: () => Promise<void>;
  question: string;
  libelle?: string;
}) {
  const [enCours, demarrer] = useTransition();
  return (
    <button
      type="button"
      className="lien danger"
      disabled={enCours}
      onClick={() => {
        if (window.confirm(question)) demarrer(action);
      }}
    >
      {libelle}
    </button>
  );
}
