"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const SECONDS = 4;

// Vuelve a pedir los datos de la pantalla sin recargarla: lo escrito en formularios se conserva
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refresh, SECONDS * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}
