import { createTransport } from "nodemailer";

export type Message = { sujet: string; texte: string };
export type Envoyer = (m: Message) => Promise<void>;

/** Échec d'envoi, avec un message destiné à l'utilisateur. */
export class ErreurEmail extends Error {}

export type ConfigEmail = { adresse: string; motDePasse: string; destinataire: string };

/** Lit les réglages de .env. `manque` : noms des variables absentes. */
export function lireConfigEmail(env: Record<string, string | undefined> = process.env): {
  config: ConfigEmail | null;
  manque: string[];
} {
  const adresse = env.GMAIL_ADRESSE?.trim() ?? "";
  // Google affiche le mot de passe en quatre groupes : les espaces n'en font pas partie.
  const motDePasse = env.GMAIL_MOT_DE_PASSE?.replace(/\s/g, "") ?? "";
  const manque = [...(adresse ? [] : ["GMAIL_ADRESSE"]), ...(motDePasse ? [] : ["GMAIL_MOT_DE_PASSE"])];
  if (manque.length) return { config: null, manque };
  return { config: { adresse, motDePasse, destinataire: env.ALERTES_DESTINATAIRE?.trim() || adresse }, manque };
}

const GMAIL = { host: "smtp.gmail.com", port: 465, secure: true };
const INJOIGNABLE = new Set(["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ETLS"]);

function expliquer(e: unknown): ErreurEmail {
  const { code, responseCode } = e as { code?: string; responseCode?: number };
  if (code === "EAUTH") return new ErreurEmail("Gmail refuse l'adresse ou le mot de passe d'application");
  if (code && INJOIGNABLE.has(code)) return new ErreurEmail("Gmail est injoignable");
  if (code === "EENVELOPE") return new ErreurEmail("Gmail refuse l'adresse du destinataire ou de l'expéditeur");
  return new ErreurEmail(`Gmail a refusé l'email (${responseCode ?? code ?? "erreur inconnue"})`);
}

/** null si l'email n'est pas configuré. */
export function envoyeur({ config } = lireConfigEmail(), serveur: { host: string; port: number; secure: boolean } = GMAIL): Envoyer | null {
  if (!config) return null;
  return async ({ sujet, texte }) => {
    const transport = createTransport({
      ...serveur,
      auth: { user: config.adresse, pass: config.motDePasse },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    try {
      await transport.sendMail({
        from: { name: "Ma collection", address: config.adresse },
        to: config.destinataire,
        subject: sujet,
        text: texte,
      });
    } catch (e) {
      throw expliquer(e);
    } finally {
      transport.close();
    }
  };
}
