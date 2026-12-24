import { base } from "../db/client.ts";
import { relever, releveNecessaire } from "./automatique.ts";

const HEURE = 3_600_000;

/** Un relevé au lancement, puis une vérification par heure tant que l'appli tourne. */
export function planifier() {
  const verifier = () => {
    if (releveNecessaire(base())) void relever(base());
  };
  verifier();
  setInterval(verifier, HEURE).unref();
}
