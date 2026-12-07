import type { MetadataRoute } from "next";
import { SECCIONES } from "@/components/Encabezado";
import { aerodromos } from "@/lib/aerodromos";
import { LICENCIAS_ESTUDIO } from "@/lib/estudio";
import { FICHAS } from "@/lib/licencias";
import { URL_SITIO } from "@/lib/sitio";

/** Mapa del sitio para Google: secciones, fichas de licencias, bancos de estudio y fichas METAR. */
export default function sitemap(): MetadataRoute.Sitemap {
  const url = (ruta: string) => `${URL_SITIO}${ruta}`;
  return [
    { url: url("/"), changeFrequency: "hourly", priority: 1 },
    ...SECCIONES.map((s) => ({
      url: url(s.href),
      changeFrequency: s.href === "/metar" || s.href === "/meteorologia" ? ("hourly" as const) : ("weekly" as const),
      priority: 0.8,
    })),
    ...FICHAS.map((f) => ({ url: url(`/licencias/${f.id}`), changeFrequency: "monthly" as const, priority: 0.6 })),
    ...LICENCIAS_ESTUDIO.map((l) => ({ url: url(`/estudio/${l.id}`), changeFrequency: "monthly" as const, priority: 0.6 })),
    ...aerodromos.map((a) => ({ url: url(`/metar/${a.icao}`), changeFrequency: "hourly" as const, priority: 0.5 })),
  ];
}
