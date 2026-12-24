/** Relevé des prix sans ouvrir l'appli, à programmer chaque jour : npm run releve */
import { LICENCES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { etatReleves, relever } from "#prix/automatique.ts";

const passages = await relever(base());
for (const p of passages) {
  const licence = LICENCES[p.licence!];
  if (p.erreur) {
    console.error(`${licence} : échec du relevé, ${p.erreur}`);
    process.exitCode = 1;
  } else console.log(`${licence}, prix du ${p.dateFichier} : ${p.misAJour} mis à jour, ${p.sansPrix} sans prix.`);
}
const { licences } = etatReleves(base());
if (!licences.length) console.log("Aucun produit à suivre. Ajoute-en un depuis le catalogue de l'appli.");
else if (!passages.length)
  console.log(`Rien de nouveau : ${licences.map((l) => `${LICENCES[l.licence]} au ${l.date}`).join(", ")}.`);
