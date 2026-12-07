"use server";

import { refresh, updateTag } from "next/cache";
import { TAG_METAR } from "@/lib/aviationweather";

// aviationweather.gov actualiza cada minuto: no tiene sentido vencer la caché más seguido que eso,
// aunque muchos toquen "Actualizar" a la vez.
const MINIMO_MS = 60_000;
let ultimaActualizacion = 0;

/** Vence la caché de METAR/TAF y vuelve a pedir la página con el último reporte. */
export async function actualizarMetar() {
  const ahora = Date.now();
  if (ahora - ultimaActualizacion >= MINIMO_MS) {
    ultimaActualizacion = ahora;
    updateTag(TAG_METAR);
  }
  refresh();
}
