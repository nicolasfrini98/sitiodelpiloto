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
  /** Indicador OACI, si el aeródromo tiene. */
  icao: string | null;
  /** Designador local ANAC (MADHEL), si es un aeródromo. Null en un punto cargado a mano. */
  local?: string | null;
  /** Aeródromo controlado (true), no controlado (false) o punto por coordenadas (undefined). */
  controlado?: boolean;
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

/** Coordenada en grados, minutos y segundos, como en el formulario de EANA: 31°36'11"S 68°32'50"W. */
export function coordenadaGms(p: Pick<Punto, "lat" | "lon">): string {
  const parte = (v: number, hemisferios: [string, string]) => {
    let seg = Math.round(Math.abs(v) * 3600);
    const g = Math.floor(seg / 3600);
    seg -= g * 3600;
    const m = Math.floor(seg / 60);
    seg -= m * 60;
    return `${g}°${String(m).padStart(2, "0")}'${String(seg).padStart(2, "0")}"${v < 0 ? hemisferios[1] : hemisferios[0]}`;
  };
  return `${parte(p.lat, ["N", "S"])} ${parte(p.lon, ["E", "W"])}`;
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

/** Equipo de supervivencia y de emergencia (casilla 19). true = se lleva. */
export type Emergencia = {
  radio: { uhf: boolean; vhf: boolean; elt: boolean };
  supervivencia: { polar: boolean; desierto: boolean; maritimo: boolean; selva: boolean };
  chalecos: { luz: boolean; fluorescencia: boolean; uhf: boolean; vhf: boolean };
  botes: { cantidad: number; capacidad: number; cubierta: boolean; color: string };
};

export type Plan = {
  aeronave: Aeronave;
  puntos: Punto[];
  /** Un tramo por cada par de puntos consecutivos (puntos.length − 1). */
  tramos: Tramo[];
  /** Declinación magnética de la zona, en grados (Este +, Oeste −). */
  declinacion: number;
  /** Casilla 8: V, I, Y, Z. */
  reglas: string;
  /** Casilla 8, tipo de vuelo: G (aviación general), N, S, M, X. */
  tipoVuelo: string;
  /** Casilla 9, número de aeronaves (solo para formaciones; 1 = se deja vacío). */
  numero: number;
  /** Cómo se expresa el nivel de crucero en la casilla 15. */
  nivelTipo: "A" | "F" | "VFR";
  /** Ruta de la casilla 15 escrita a mano (ej. "SJA020020"). Vacía = se arma con los puntos. */
  rutaManual: string;
  /** Hora estimada de fuera de calzos, "HHMM" UTC. */
  eobt: string;
  /** EET total escrita a mano, "HHMM" (vuelos locales o con ruta a mano). Vacía = la calculada. */
  eetManual: string;
  /** Fecha del vuelo, "YYYY-MM-DD" (UTC). */
  fecha: string;
  /** Vuelo nocturno: cambia la reserva final mínima. */
  nocturno: boolean;
  rodajeL: number;
  /** Combustible extra que el piloto decide llevar (contingencia, alternativa), en litros. */
  extraL: number;
  alternativa: string;
  alternativa2: string;
  /** Otros datos de la casilla 18 que se suman a DEP/, DEST/ y DOF/ (ej. "RMK/VUELO LOCAL"). */
  otrosDatos: string;
  personas: number;
  emergencia: Emergencia;
  /** Casilla 19 A/: color y marcas de la aeronave. */
  colorMarcas: string;
  /** Casilla 19 N/: observaciones. */
  observaciones: string;
  /** Casilla 19 C/: piloto al mando. */
  piloto: string;
  /** Presentado por: nombre y licencia. */
  presentadoPor: string;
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

export const velocidadOaci = (kt: number) => `N${String(Math.round(kt)).padStart(4, "0")}`;

/** Nivel de crucero para la casilla 15: "A045" (altitud), "F040" (nivel de vuelo) o "VFR". */
export function nivelOaci(plan: Pick<Plan, "nivelTipo">, ft: number): string {
  if (plan.nivelTipo === "VFR") return "VFR";
  return `${plan.nivelTipo}${String(Math.round(ft / 100)).padStart(3, "0")}`;
}

/** Indicador para las casillas 13 y 16: el OACI o ZZZZ (y entonces va DEP/ o DEST/ en la 18). */
export const indicadorAerodromo = (p: Punto) => p.icao ?? "ZZZZ";

/** Texto de DEP/ o DEST/: designador local (o nombre) y coordenadas, como en el formulario de EANA. */
function lugarCasilla18(p: Punto): string {
  return `${(p.local ?? p.nombre).toUpperCase()} ${coordenadaGms(p)}`;
}

/** EET total de la casilla 16 ("HHMM"): la escrita a mano o la calculada con los tramos. */
export function eetTotal(plan: Pick<Plan, "eetManual">, calculo: Pick<Calculo, "ete">): string | null {
  if (/^\d{4}$/.test(plan.eetManual)) return plan.eetManual;
  return calculo.ete != null ? formatoHhmm(calculo.ete) : null;
}

/** Ruta de la casilla 15, sin la velocidad ni el nivel inicial. */
export function rutaOaci(plan: Plan): string {
  if (plan.rutaManual.trim()) return plan.rutaManual.trim().toUpperCase();
  const { puntos } = plan;
  const velocidad = velocidadOaci(plan.aeronave.tasKt);
  const ruta: string[] = ["DCT"];
  for (let i = 1; i < puntos.length - 1; i++) {
    let punto = coordenadaOaci(puntos[i]);
    const antes = plan.tramos[i - 1]?.altitudFt;
    const despues = plan.tramos[i]?.altitudFt;
    if (despues != null && despues !== antes && plan.nivelTipo !== "VFR") {
      punto += `/${velocidad}${nivelOaci(plan, despues)}`;
    }
    ruta.push(punto, "DCT");
  }
  return ruta.join(" ");
}

/** Casilla 18 completa ("0" si no hay nada). */
export function otrosDatosOaci(plan: Plan): string {
  const salida = plan.puntos[0];
  const destino = plan.puntos[plan.puntos.length - 1];
  const otros: string[] = [];
  if (salida && !salida.icao) otros.push(`DEP/${lugarCasilla18(salida)}`);
  if (destino && plan.puntos.length > 1 && !destino.icao) otros.push(`DEST/${lugarCasilla18(destino)}`);
  if (plan.fecha) otros.push(`DOF/${plan.fecha.slice(2).replaceAll("-", "")}`);
  if (plan.otrosDatos.trim()) otros.push(plan.otrosDatos.trim().toUpperCase());
  return otros.length ? otros.join(" ") : "0";
}

/** Casilla 19, información suplementaria (no se transmite en el mensaje FPL). */
export function suplementariaOaci(plan: Plan, calculo: Calculo): string {
  const e = plan.emergencia;
  const letras = (pares: [boolean, string][]) => pares.filter(([v]) => v).map(([, l]) => l).join("");
  const partes: string[] = [];
  if (calculo.autonomia != null) partes.push(`E/${formatoHhmm(calculo.autonomia)}`);
  if (plan.personas > 0) partes.push(`P/${String(plan.personas).padStart(3, "0")}`);
  const r = letras([[e.radio.uhf, "U"], [e.radio.vhf, "V"], [e.radio.elt, "E"]]);
  if (r) partes.push(`R/${r}`);
  const sv = letras([
    [e.supervivencia.polar, "P"],
    [e.supervivencia.desierto, "D"],
    [e.supervivencia.maritimo, "M"],
    [e.supervivencia.selva, "J"],
  ]);
  if (sv) partes.push(`S/${sv}`);
  const j = letras([
    [e.chalecos.luz, "L"],
    [e.chalecos.fluorescencia, "F"],
    [e.chalecos.uhf, "U"],
    [e.chalecos.vhf, "V"],
  ]);
  if (j) partes.push(`J/${j}`);
  if (e.botes.cantidad > 0) {
    const color = e.botes.color.trim().toUpperCase();
    partes.push(
      `D/${String(e.botes.cantidad).padStart(2, "0")} ${String(e.botes.capacidad).padStart(3, "0")}${e.botes.cubierta ? " C" : ""}${color ? ` ${color}` : ""}`,
    );
  }
  if (plan.colorMarcas.trim()) partes.push(`A/${plan.colorMarcas.trim().toUpperCase()}`);
  if (plan.observaciones.trim()) partes.push(`N/${plan.observaciones.trim().toUpperCase()}`);
  if (plan.piloto.trim()) partes.push(`C/${plan.piloto.trim().toUpperCase()}`);
  return partes.join(" ");
}

/**
 * Arma el mensaje FPL (Doc 4444, Apéndice 2) a partir del plan. Es un borrador para revisar: sin ruta
 * escrita a mano, los puntos intermedios van como coordenadas y los cambios de nivel con "/N…A…".
 */
export function textoPlanOaci(plan: Plan, calculo: Calculo): string | null {
  const { puntos, aeronave } = plan;
  const eet = eetTotal(plan, calculo);
  if (puntos.length < 2 || eet == null) return null;
  const salida = puntos[0];
  const destino = puntos[puntos.length - 1];
  const nivel = nivelOaci(plan, plan.tramos[0]?.altitudFt ?? 0);
  const destinoLinea = [`${indicadorAerodromo(destino)}${eet}`];
  for (const alt of [plan.alternativa, plan.alternativa2]) if (alt.trim()) destinoLinea.push(alt.trim().toUpperCase());
  const numero = plan.numero > 1 ? String(plan.numero) : "";

  return [
    `(FPL-${aeronave.matricula.toUpperCase().replace(/[^A-Z0-9]/g, "") || "XXXXX"}-${plan.reglas}${plan.tipoVuelo}`,
    `-${numero}${aeronave.tipo.toUpperCase() || "ZZZZ"}/${aeronave.estela || "L"}-${aeronave.equipo.toUpperCase() || "N/N"}`,
    `-${indicadorAerodromo(salida)}${plan.eobt || "0000"}`,
    `-${velocidadOaci(aeronave.tasKt)}${nivel} ${rutaOaci(plan)}`,
    `-${destinoLinea.join(" ")}`,
    `-${otrosDatosOaci(plan)})`,
  ].join("\n");
}
