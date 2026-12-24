/** Relevé des prix, envoi des alertes et recherche d'annonces sans ouvrir l'appli, à programmer chaque jour : npm run releve */
import { resumerVerification, verifierAlertes } from "#alertes/alertes.ts";
import { LICENCES } from "#core/types.ts";
import { base } from "#db/client.ts";
import { verifierOffres } from "#offres/quotidien.ts";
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

const verification = await verifierAlertes(base());
const alertes = resumerVerification(verification);
if (verification.erreur) {
  console.error(alertes);
  process.exitCode = 1;
} else if (alertes) console.log(alertes);

const offres = await verifierOffres(base());
if (offres.cherches) console.log(`Annonces cherchées pour ${offres.cherches} produit(s), ${offres.signales} signalé(s) par email.`);
for (const e of offres.erreurs) {
  console.error(`Annonces : ${e}`);
  process.exitCode = 1;
}
