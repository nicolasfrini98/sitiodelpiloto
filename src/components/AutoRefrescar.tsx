"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Vuelve a pedir los datos del servidor cada `minutos` mientras la pestaña está visible, y también al volver a
 * la pestaña (o a la app en el celular, que congela la página en segundo plano) si pasó ese tiempo.
 */
export function AutoRefrescar({ minutos = 5 }: { minutos?: number }) {
  const router = useRouter();
  useEffect(() => {
    const intervalo = minutos * 60_000;
    let ultimo = Date.now();
    const refrescar = () => {
      ultimo = Date.now();
      router.refresh();
    };
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refrescar();
    }, intervalo);
    const alVolver = () => {
      if (document.visibilityState === "visible" && Date.now() - ultimo >= intervalo) refrescar();
    };
    // pageshow con persisted: la página vuelve del bfcache (botón Atrás del celular).
    const alMostrar = (e: PageTransitionEvent) => e.persisted && refrescar();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("pageshow", alMostrar);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("pageshow", alMostrar);
    };
  }, [router, minutos]);
  return null;
}
