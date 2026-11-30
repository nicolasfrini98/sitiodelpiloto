// Cálculos de navegación para el plan de vuelo: ortodrómica, triángulo de viento, combustible y el
// texto del plan de vuelo OACI (Doc 4444, Apéndice 2). Funciones puras, sin datos externos.
// Todo es aproximado: no contempla ascenso, descenso ni la variación del viento dentro del tramo.

/** Radio medio de la Tierra en millas náuticas. */
const RADIO_NM = 3440.065;

const rad = (g: number) => (g * Math.PI) / 180;
const grados = (r: number) => (r * 180) / Math.PI;
/** Normaliza un rumbo a [0, 360). */
export const normalizar = (g: number) => ((g % 360) + 360) % 360;

export type Punto = {
  /** ICAO si es un aeródromo de la lista; null si es un punto cargado a mano. */
  icao: string | null;
  nombre: string;
  lat: number;
  lon: number;
};

/** Distancia ortodrómica en NM (fórmula del haversine). */
export function distanciaNm(a: Punto, b: Punto): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIO_NM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rumbo verdadero inicial de la ortodrómica de `a` a `b`, en grados. */
export function rumboVerdadero(a: Punto, b: Punto): number {
  const dLon = rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLon);
  return normalizar(grados(Math.atan2(y, x)));
}

export type TrianguloViento =
  | { ok: true; correccion: number; rumboProa: number; velocidadSuelo: number }
  | { ok: false; error: string };

/**
 * Triángulo de viento. `curso` y `vientoDesde` en grados verdaderos (el viento del METAR y de los
 * pronósticos viene referido al norte verdadero), velocidades en nudos.
 */
export function trianguloViento(curso: number, tas: number, vientoDesde: number, vientoKt: number): TrianguloViento {
  if (tas <= 0) return { ok: false, error: "La TAS tiene que ser mayor que cero" };
  const angulo = rad(vientoDesde - curso);
  const seno = (vientoKt * Math.sin(angulo)) / tas;
  if (Math.abs(seno) > 1) return { ok: false, error: "El viento cruzado supera la TAS" };
  const wca = Math.asin(seno);
  const gs = tas * Math.cos(wca) - vientoKt * Math.cos(angulo);
  if (gs <= 0) return { ok: false, error: "El viento de frente supera la TAS" };
  return { ok: true, correccion: grados(wca), rumboProa: normalizar(curso + grados(wca)), velocidadSuelo: gs };
}

/** Rumbo magnético a partir del verdadero. Declinación positiva al Este, negativa al Oeste. */
export const aMagnetico = (verdadero: number, declinacion: number) => normalizar(verdadero - declinacion);

/** "005°", "270°". */
export const formatoRumbo = (g: number) => `${String(Math.round(normalizar(g)) % 360).padStart(3, "0")}°`;

/** Horas decimales → "1 h 25 min" / "38 min". */
export function formatoDuracion(horas: number): string {
  const total = Math.round(horas * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}

/** Horas decimales → "HHMM" (como piden las casillas 16 y 19 del plan de vuelo). */
export function formatoHhmm(horas: number): string {
  const total = Math.round(horas * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}${String(total % 60).padStart(2, "0")}`;
}

/** Coordenada en grados y minutos para la ruta OACI: "3430S05830W". */
export function coordenadaOaci(p: Pick<Punto, "lat" | "lon">): string {
  const parte = (v: number, ancho: number) => {
    let g = Math.floor(Math.abs(v));
    let m = Math.round((Math.abs(v) - g) * 60);
    if (m === 60) {
      g += 1;
      m = 0;
    }
    return `${String(g).padStart(ancho, "0")}${String(m).padStart(2, "0")}`;
  };
  return `${parte(p.lat, 2)}${p.lat < 0 ? "S" : "N"}${parte(p.lon, 3)}${p.lon < 0 ? "W" : "E"}`;
}

/** Coordenada legible: "34°30' S 58°30' W". */
export function coordenadaLegible(p: Pick<Punto, "lat" | "lon">): string {
  const c = coordenadaOaci(p);
  return `${c.slice(0, 2)}°${c.slice(2, 4)}' ${c[4]} ${c.slice(5, 8)}°${c.slice(8, 10)}' ${c[10]}`;
}

/**
 * Lee una coordenada escrita a mano. Acepta decimal ("-34.5", "34.5S"), grados y minutos
 * ("34 30 S", "34°30'S") o el formato OACI de 4/5 cifras ("3430S", "05830W").
 * `eje` dice si es latitud o longitud, para validar el rango.
 */
export function leerCoordenada(texto: string, eje: "lat" | "lon"): number | null {
  const t = texto.trim().toUpperCase().replace(/[°'"´’]/g, " ").replace(",", ".");
  if (!t) return null;
  const hemisferio = t.match(/[NSEWO]$/)?.[0];
  const cuerpo = hemisferio ? t.slice(0, -1).trim() : t;
  let valor: number | null = null;

  const oaci = cuerpo.match(/^(\d{2,3})(\d{2})$/);
  if (oaci && hemisferio && cuerpo.length === (eje === "lat" ? 4 : 5)) {
    valor = Number(oaci[1]) + Number(oaci[2]) / 60;
  } else {
    const partes = cuerpo.split(/\s+/).map(Number);
    if (partes.some((n) => Number.isNaN(n)) || partes.length === 0 || partes.length > 3) return null;
    const [g, m = 0, s = 0] = partes;
    if (m < 0 || m >= 60 || s < 0 || s >= 60) return null;
    valor = Math.abs(g) + m / 60 + s / 3600;
    if (g < 0) valor = -valor;
  }

  if (hemisferio === "S" || hemisferio === "W" || hemisferio === "O") valor = -Math.abs(valor);
  if (hemisferio === "N" || hemisferio === "E") valor = Math.abs(valor);
  if (hemisferio && (eje === "lat") !== (hemisferio === "N" || hemisferio === "S")) return null;
  const limite = eje === "lat" ? 90 : 180;
  return Math.abs(valor) <= limite ? valor : null;
}

// ---------------------------------------------------------------------------
// Plan completo

export type Tramo = {
  /** Altitud de crucero del tramo, en pies (QNH). */
  altitudFt: number;
  /** Viento del tramo: dirección desde la que sopla (grados verdaderos) y velocidad (kt). */
  vientoDir: number;
  vientoKt: number;
};

export type Aeronave = {
  matricula: string;
  /** Designador de tipo OACI (Doc 8643), ej. C152, PA18. */
  tipo: string;
  /** Categoría de estela turbulenta: L, M, H, J. */
  estela: string;
  /** Casilla 10 del plan de vuelo: equipo COM/NAV / vigilancia, ej. "S/C". */
  equipo: string;
  tasKt: number;
  consumoLh: number;
  combustibleL: number;
};

export type Plan = {
  aeronave: Aeronave;
  puntos: Punto[];
  /** Un tramo por cada par de puntos consecutivos (puntos.length − 1). */
  tramos: Tramo[];
  /** Declinación magnética de la zona, en grados (Este +, Oeste −). */
  declinacion: number;
  /** Hora estimada de fuera de calzos, "HHMM" UTC. */
  eobt: string;
  /** Fecha del vuelo, "YYYY-MM-DD" (UTC). */
  fecha: string;
  /** Vuelo nocturno: cambia la reserva final mínima. */
  nocturno: boolean;
  rodajeL: number;
  /** Combustible extra que el piloto decide llevar (contingencia, alternativa), en litros. */
  extraL: number;
  alternativa: string;
  personas: number;
  observaciones: string;
};

export type ResultadoTramo = {
  desde: Punto;
  hasta: Punto;
  distanciaNm: number;
  rumboVerdadero: number;
  rumboMagnetico: number;
  viento: TrianguloViento;
  /** Rumbo de proa magnético. */
  proaMagnetica: number | null;
  velocidadSuelo: number | null;
  /** Tiempo del tramo en horas. */
  ete: number | null;
  combustibleL: number | null;
};

/** Reserva final VFR según RAAC 91.151: 30 min de día, 45 min de noche, a crucero normal. */
export const RESERVA_RAAC_91_151 = { diurno: 30, nocturno: 45 } as const;

export function calcularPlan(plan: Plan) {
  const tramos: ResultadoTramo[] = [];
  for (let i = 0; i < plan.puntos.length - 1; i++) {
    const desde = plan.puntos[i];
    const hasta = plan.puntos[i + 1];
    const t = plan.tramos[i] ?? { altitudFt: 0, vientoDir: 0, vientoKt: 0 };
    const dist = distanciaNm(desde, hasta);
    const rv = rumboVerdadero(desde, hasta);
    const viento = trianguloViento(rv, plan.aeronave.tasKt, t.vientoDir, t.vientoKt);
    const ete = viento.ok ? dist / viento.velocidadSuelo : null;
    tramos.push({
      desde,
      hasta,
      distanciaNm: dist,
      rumboVerdadero: rv,
      rumboMagnetico: aMagnetico(rv, plan.declinacion),
      viento,
      proaMagnetica: viento.ok ? aMagnetico(viento.rumboProa, plan.declinacion) : null,
      velocidadSuelo: viento.ok ? viento.velocidadSuelo : null,
      ete,
      combustibleL: ete != null ? ete * plan.aeronave.consumoLh : null,
    });
  }

  const completo = tramos.length > 0 && tramos.every((t) => t.ete != null);
  const distancia = tramos.reduce((s, t) => s + t.distanciaNm, 0);
  const ete = completo ? tramos.reduce((s, t) => s + (t.ete ?? 0), 0) : null;
  const reservaMin = plan.nocturno ? RESERVA_RAAC_91_151.nocturno : RESERVA_RAAC_91_151.diurno;
  const reservaL = (reservaMin / 60) * plan.aeronave.consumoLh;
  const enRutaL = completo ? tramos.reduce((s, t) => s + (t.combustibleL ?? 0), 0) : null;
  const requeridoL = enRutaL != null ? plan.rodajeL + enRutaL + plan.extraL + reservaL : null;
  const autonomia = plan.aeronave.consumoLh > 0 ? plan.aeronave.combustibleL / plan.aeronave.consumoLh : null;

  return { tramos, completo, distancia, ete, reservaMin, reservaL, enRutaL, requeridoL, autonomia };
}

export type Calculo = ReturnType<typeof calcularPlan>;

/** Nivel de crucero para la casilla 15: altitud en centenas de pies, "A045". */
const nivelOaci = (ft: number) => `A${String(Math.round(ft / 100)).padStart(3, "0")}`;
const velocidadOaci = (kt: number) => `N${String(Math.round(kt)).padStart(4, "0")}`;
const codigoAerodromo = (p: Punto) => (p.icao ? p.icao : "ZZZZ");

/**
 * Arma el mensaje FPL (Doc 4444, Apéndice 2) a partir del plan. Es un borrador para pasar en
 * limpio: los puntos intermedios van como coordenadas y los cambios de altitud con "/N…A…".
 */
export function textoPlanOaci(plan: Plan, calculo: Calculo): string | null {
  const { puntos, aeronave } = plan;
  if (puntos.length < 2 || calculo.ete == null || calculo.autonomia == null) return null;
  const salida = puntos[0];
  const destino = puntos[puntos.length - 1];
  const velocidad = velocidadOaci(aeronave.tasKt);

  const ruta: string[] = [`${velocidad}${nivelOaci(plan.tramos[0]?.altitudFt ?? 0)}`, "DCT"];
  for (let i = 1; i < puntos.length - 1; i++) {
    let punto = coordenadaOaci(puntos[i]);
    const antes = plan.tramos[i - 1]?.altitudFt;
    const despues = plan.tramos[i]?.altitudFt;
    if (despues != null && despues !== antes) punto += `/${velocidad}${nivelOaci(despues)}`;
    ruta.push(punto, "DCT");
  }

  const otros: string[] = [];
  if (plan.fecha) otros.push(`DOF/${plan.fecha.slice(2).replaceAll("-", "")}`);
  if (!salida.icao) otros.push(`DEP/${coordenadaOaci(salida)} ${salida.nombre.toUpperCase()}`);
  if (!destino.icao) otros.push(`DEST/${coordenadaOaci(destino)} ${destino.nombre.toUpperCase()}`);
  if (plan.observaciones.trim()) otros.push(`RMK/${plan.observaciones.trim().toUpperCase()}`);

  const suplementaria = [`E/${formatoHhmm(calculo.autonomia)}`];
  if (plan.personas > 0) suplementaria.push(`P/${String(plan.personas).padStart(3, "0")}`);

  const destinoLinea = [`${codigoAerodromo(destino)}${formatoHhmm(calculo.ete)}`];
  if (plan.alternativa.trim()) destinoLinea.push(plan.alternativa.trim().toUpperCase());

  return [
    `(FPL-${aeronave.matricula.toUpperCase().replace(/[^A-Z0-9]/g, "") || "XXXXX"}-VG`,
    `-${aeronave.tipo.toUpperCase() || "ZZZZ"}/${aeronave.estela || "L"}-${aeronave.equipo.toUpperCase() || "N/N"}`,
    `-${codigoAerodromo(salida)}${plan.eobt || "0000"}`,
    `-${ruta.join(" ")}`,
    `-${destinoLinea.join(" ")}`,
    `-${otros.length ? otros.join(" ") : "0"}`,
    `-${suplementaria.join(" ")})`,
  ].join("\n");
}
