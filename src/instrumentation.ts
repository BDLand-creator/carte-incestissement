/** Appelé une fois par Next.js au lancement du serveur. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.RELEVE_AUTO === "non") return;
  const { planifier } = await import("#prix/planificateur.ts");
  planifier();
}
