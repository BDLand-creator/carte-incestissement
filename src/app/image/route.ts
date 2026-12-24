import { obtenirImage } from "#images/fichiers.ts";

/** Sert une image du dossier local. Elle y est téléchargée à la première demande. */
export async function GET(requete: Request) {
  const image = await obtenirImage(new URL(requete.url).searchParams.get("u") ?? "");
  if (!image) return new Response("Image introuvable", { status: 404 });
  return new Response(image.octets, {
    headers: {
      "Content-Type": image.type,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
