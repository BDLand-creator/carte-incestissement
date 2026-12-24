"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Recharge les données de la page tant qu'un travail de fond est en cours. */
export function Actualisation() {
  const router = useRouter();
  useEffect(() => {
    const minuterie = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(minuterie);
  }, [router]);
  return null;
}
