import { demander, ErreurSource, lireCorps, reseau, siRapide, type Requete } from "./telechargement.ts";

/** Taux de référence de la Banque centrale européenne, publiés chaque jour ouvré. */
const URL_BCE = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const DUREE = 6 * 3_600_000;

export function lireTaux(xml: string): Map<string, number> {
  const taux = new Map([...xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)].map((m) => [m[1]!, Number(m[2])]));
  if (!taux.size) throw new ErreurSource("Les taux de change de la BCE sont illisibles");
  return taux;
}

export function convertisseur(requete: Requete = reseau) {
  let connu: { expire: number; taux: Promise<Map<string, number>> } | null = null;
  const charger = async () => lireTaux(await lireCorps(await demander(URL_BCE, requete), "la BCE"));
  /** Centimes d'une devise en centimes d'euro. */
  return async (montant: number, devise: string): Promise<number> => {
    if (devise === "EUR") return montant;
    if (!connu || connu.expire < Date.now()) {
      connu = { expire: Date.now() + DUREE, taux: charger() };
      connu.taux.catch(() => (connu = null));
    }
    const taux = (await connu.taux).get(devise);
    if (!taux) throw new ErreurSource(`Taux de change inconnu pour ${devise}`);
    return Math.round(montant / taux);
  };
}

export const enEuros = convertisseur();

/** Valeur d'un dollar en euros, null si la BCE ne répond pas. */
export async function dollarEnEuro(): Promise<number | null> {
  const centimes = await siRapide(enEuros(100_000, "USD"));
  return centimes && centimes / 100_000;
}
