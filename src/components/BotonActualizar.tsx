"use client";

import { useTransition } from "react";
import { actualizarMetar } from "@/app/metar/acciones";

/** Trae el último METAR/TAF sin esperar a la actualización automática. */
export function BotonActualizar({ className = "" }: { className?: string }) {
  const [pendiente, iniciar] = useTransition();
  return (
    <button
      type="button"
      onClick={() => iniciar(() => actualizarMetar())}
      disabled={pendiente}
      aria-live="polite"
      className={`inline-flex items-center gap-2 rounded border border-slate-600 px-3 py-1.5 text-sm font-semibold text-slate-100 transition-colors hover:border-cielo hover:text-white disabled:cursor-wait disabled:opacity-70 ${className}`}
    >
      <svg viewBox="0 0 20 20" className={`h-4 w-4 ${pendiente ? "animate-spin" : ""}`} aria-hidden>
        <path
          d="M16 10a6 6 0 1 1-1.76-4.24M16 3.5v3.3h-3.3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {pendiente ? "Actualizando…" : "Actualizar"}
    </button>
  );
}
