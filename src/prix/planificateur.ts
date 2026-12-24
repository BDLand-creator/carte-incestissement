import { resumerVerification, verifierAlertes } from "../alertes/alertes.ts";
import { base } from "../db/client.ts";
import { actualiserImages } from "../images/index.ts";
import { licencesARelever, licencesSuivies, relever } from "./automatique.ts";

const HEURE = 3_600_000;

/** Relevé et alertes au lancement, puis toutes les heures tant que l'appli tourne. */
export function planifier() {
  const verifier = async () => {
    await relever(base(), undefined, { licences: licencesARelever(base()) });
    const alertes = resumerVerification(await verifierAlertes(base()));
    if (alertes) console.log(alertes);
    for (const l of licencesSuivies(base())) await actualiserImages(base(), l);
  };
  void verifier();
  setInterval(() => void verifier(), HEURE).unref();
}
