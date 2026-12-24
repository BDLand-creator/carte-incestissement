"use client";

import { useActionState } from "react";
import type { EtatFormulaire } from "./Formulaire.tsx";

/** Bouton seul, qui affiche le résultat ou l'erreur à côté de lui. */
export function BoutonAction({
  action,
  libelle,
  attente,
  description,
}: {
  action: () => Promise<EtatFormulaire>;
  libelle: string;
  attente: string;
  /** Précision pour les lecteurs d'écran quand le bouton est répété dans une liste. */
  description?: string;
}) {
  const [etat, envoyer, enCours] = useActionState(async () => (await action()) ?? {}, {} as EtatFormulaire);
  return (
    <form action={envoyer} className="rangee">
      <button type="submit" disabled={enCours} aria-label={description && `${libelle} : ${description}`}>
        {enCours ? attente : libelle}
      </button>
      <span role="status" className={etat.erreurs ? "erreur" : undefined}>
        {etat.erreurs?.general ?? etat.message}
      </span>
    </form>
  );
}
