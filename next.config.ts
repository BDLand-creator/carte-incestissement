import type { NextConfig } from "next";

const config: NextConfig = {
  // Pas de fichier AGENTS.md généré dans le dépôt.
  agentRules: false,
  experimental: { agentUpgrade: false },
  serverExternalPackages: ["better-sqlite3", "7z-wasm"],
};

export default config;
