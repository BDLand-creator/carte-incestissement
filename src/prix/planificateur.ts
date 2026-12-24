import { base } from "../db/client.ts";
import { actualiserImages } from "../images/index.ts";
import { licencesARelever, licencesSuivies, relever } from "./automatique.ts";

const HEURE = 3_600_000;

/** Un relevé au lancement, puis une vérification par heure tant que l'appli tourne. */
export function planifier() {
  const verifier = async () => {
    await relever(base(), undefined, { licences: licencesARelever(base()) });
    for (const l of licencesSuivies(base())) await actualiserImages(base(), l);
  };
  void verifier();
  setInterval(() => void verifier(), HEURE).unref();
}
