// Contactos de la oficina ARO-AIS (donde se presenta el plan de vuelo) de los aeródromos controlados,
// tal como los publica el AIP Argentina en AD 2.2 ítem 6 ("Prestador de los Servicios de Navegación
// Aérea"). Se extraen con `python scripts/contactos_aip.py` una vez por ciclo AIRAC.
import datos from "@/data/contactos-aip.json";

export type ContactoAip = {
  icao: string;
  /** Texto del AIP sin el nombre de EANA ni su sitio web, para que se lea rápido. */
  texto: string;
  emails: string[];
  documento: string;
  url: string;
};

type Crudo = { texto: string; emails: string[]; documento: string; url: string };

const AERODROMOS = datos.aerodromos as Record<string, Crudo>;

/** Fecha en que se extrajeron los contactos del AIP. */
export const EXTRAIDO_CONTACTOS = datos.extraido;

/** Aeródromos del AIP que no publican prestador de servicios de navegación aérea (sin ARO-AIS de EANA). */
export const SIN_CONTACTO_AIP = Object.keys(datos.errores);

function resumir(texto: string): string {
  return texto
    .replace(/^Empresa Argentina de Navegación Aérea(\s*\(EANA[^)]*\))?[\s.,/-]*/i, "")
    .replace(/\s*w{2,3}\.eana\.com\.ar\.?\s*[;,/]?\s*/gi, " ")
    .replace(/\s*,\s*,/g, ",")
    .replace(/\s+([,;.])/g, "$1")
    .replace(/^[\s.,;/-]+|[\s.,;/-]+$/g, "")
    .replace(/\s{2,}/g, " ");
}

export function contactoAip(icao: string | null | undefined): ContactoAip | null {
  if (!icao) return null;
  const c = AERODROMOS[icao.toUpperCase()];
  if (!c) return null;
  return { icao: icao.toUpperCase(), texto: resumir(c.texto), emails: c.emails, documento: c.documento, url: c.url };
}

export type Fragmento = { texto: string; href?: string };

// "(+54 11) 45800261", "(+54 9 341) 5192583": prefijo entre paréntesis y número sin guiones.
const TELEFONO = /\(\+?\d[\d\s]*\)\s*\d[\d\s]{4,}\d/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Parte un texto en fragmentos, con enlace `tel:` en los teléfonos y `mailto:` en los correos. */
export function conEnlaces(texto: string): Fragmento[] {
  const marcas: { desde: number; hasta: number; href: string }[] = [];
  for (const m of texto.matchAll(EMAIL)) {
    marcas.push({ desde: m.index, hasta: m.index + m[0].length, href: `mailto:${m[0]}` });
  }
  for (const m of texto.matchAll(TELEFONO)) {
    const digitos = m[0].replace(/\D/g, "");
    // "(+54 11) 45800261" ya trae el código de país; "(0264) 4240039" es el formato nacional: 0 + área.
    const internacional = m[0].includes("+") ? digitos : digitos.startsWith("0") ? `54${digitos.slice(1)}` : null;
    if (internacional) marcas.push({ desde: m.index, hasta: m.index + m[0].length, href: `tel:+${internacional}` });
  }
  marcas.sort((a, b) => a.desde - b.desde);
  const salida: Fragmento[] = [];
  let pos = 0;
  for (const m of marcas) {
    if (m.desde < pos) continue;
    if (m.desde > pos) salida.push({ texto: texto.slice(pos, m.desde) });
    salida.push({ texto: texto.slice(m.desde, m.hasta), href: m.href });
    pos = m.hasta;
  }
  if (pos < texto.length) salida.push({ texto: texto.slice(pos) });
  return salida;
}
