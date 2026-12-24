/** Relevé des prix sans ouvrir l'appli, à programmer chaque jour : npm run releve */
import { base } from "#db/client.ts";
import { etatReleves, relever } from "#prix/automatique.ts";

const p = await relever(base());
if (p?.erreur) {
  console.error(`Échec du relevé : ${p.erreur}`);
  process.exitCode = 1;
} else if (p) console.log(`Prix du ${p.dateFichier} : ${p.misAJour} mis à jour, ${p.sansPrix} sans prix.`);
else console.log(`Rien de nouveau : les prix du ${etatReleves(base()).date} sont déjà enregistrés.`);
