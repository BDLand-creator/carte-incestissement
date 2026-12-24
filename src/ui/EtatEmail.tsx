import Link from "next/link";
import { enAttente, listerAlertes, listerEnvois } from "#alertes/alertes.ts";
import { lireConfigEmail } from "#alertes/email.ts";
import { actionVerifierAlertes } from "#app/actions.ts";
import { base } from "#db/client.ts";
import { BoutonAction } from "./BoutonAction.tsx";

/** Prévient quand des emails ne partent pas. N'affiche rien si tout va bien. */
export function EtatEmail() {
  const alertes = listerAlertes(base());
  if (!alertes.length) return null;
  if (!lireConfigEmail().config)
    return (
      <p className="erreur" role="alert">
        Tes alertes ne peuvent pas partir : l&apos;email n&apos;est pas configuré.{" "}
        <Link href="/reglages#emails">Le configurer</Link>
      </p>
    );
  const erreur = listerEnvois(base(), 1)[0]?.erreur;
  const n = alertes.filter(enAttente).length;
  if (!erreur) return null;
  return (
    <div className="rangee">
      <p className="erreur" role="alert">
        Le dernier email n&apos;est pas parti. {erreur}.{n > 0 && ` ${n} alerte${n > 1 ? "s" : ""} en attente.`}
      </p>
      <BoutonAction action={actionVerifierAlertes} libelle="Réessayer" attente="Envoi…" />
    </div>
  );
}
