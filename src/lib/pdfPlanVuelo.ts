// Genera en el navegador el PDF del plan de vuelo: hoja 1 con el formulario de plan de vuelo OACI
// (la misma disposición de casillas que el formulario que usa EANA) y hoja 2 con la planilla de
// navegación y el combustible. Usa pdf-lib con Helvetica (WinAnsi), así que el texto se limpia antes.
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import {
  coordenadaGms,
  eetTotal,
  formatoDuracion,
  formatoHhmm,
  formatoRumbo,
  indicadorAerodromo,
  nivelOaci,
  otrosDatosOaci,
  rutaOaci,
  velocidadOaci,
  type Calculo,
  type Plan,
  type Punto,
} from "./navegacion";
import { contactoAip } from "./contactos";

const ANCHO = 595.28;
const ALTO = 841.89;
const MARGEN = 28;
const NEGRO = rgb(0, 0, 0);
const GRIS = rgb(0.86, 0.86, 0.86);
const GRIS_TEXTO = rgb(0.35, 0.35, 0.35);
const BLANCO = rgb(1, 1, 1);

/** Helvetica estándar solo tiene WinAnsi: cambiamos lo que no entra. */
function limpiar(texto: string): string {
  return texto
    .replace(/[−–—]/g, "-")
    .replace(/→/g, "->")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E -ÿ]/g, "");
}

type Lienzo = { pagina: PDFPage; normal: PDFFont; negrita: PDFFont };

/** Y de pdf-lib (desde abajo) a partir de una distancia desde el borde de arriba. */
const y = (desdeArriba: number) => ALTO - desdeArriba;

function texto(
  l: Lienzo,
  t: string,
  x: number,
  arriba: number,
  { tam = 7, negrita = false, color = NEGRO }: { tam?: number; negrita?: boolean; color?: ReturnType<typeof rgb> } = {},
) {
  l.pagina.drawText(limpiar(t), { x, y: y(arriba) - tam, size: tam, font: negrita ? l.negrita : l.normal, color });
}

/** Rótulo bilingüe de casilla: en inglés en negrita y en castellano abajo, como en el formulario. */
function rotulo(l: Lienzo, en: string, es: string, x: number, arriba: number) {
  texto(l, en, x, arriba, { tam: 6, negrita: true });
  texto(l, es, x, arriba + 7, { tam: 5.5 });
}

function rect(l: Lienzo, x: number, arriba: number, w: number, h: number, relleno?: ReturnType<typeof rgb>, borde = 0.8) {
  l.pagina.drawRectangle({
    x,
    y: y(arriba + h),
    width: w,
    height: h,
    color: relleno,
    borderColor: NEGRO,
    borderWidth: borde,
  });
}

/** Casilla con el valor; `espaciado` separa las letras como en un formulario de cuadritos. */
function caja(l: Lienzo, x: number, arriba: number, w: number, valor: string, { h = 16, tam = 10, espaciado = true } = {}) {
  rect(l, x, arriba, w, h, BLANCO);
  const v = limpiar(valor);
  const fuente = l.normal;
  const sep = espaciado ? tam * 0.45 : 0;
  let anchoTotal = 0;
  for (const c of v) anchoTotal += fuente.widthOfTextAtSize(c, tam) + sep;
  let cx = espaciado ? x + Math.max(3, (w - anchoTotal) / 2) : x + 3;
  for (const c of v) {
    l.pagina.drawText(c, { x: cx, y: y(arriba + h) + (h - tam) / 2 + 1.5, size: tam, font: fuente });
    cx += fuente.widthOfTextAtSize(c, tam) + sep;
  }
}

/** Raya de "comienzo de casilla" del formulario. */
function raya(l: Lienzo, x: number, arriba: number, largo = 12) {
  l.pagina.drawLine({ start: { x, y: y(arriba) }, end: { x: x + largo, y: y(arriba) }, thickness: 1.6, color: NEGRO });
}

function flecha(l: Lienzo, x: number, arriba: number) {
  const yy = y(arriba);
  l.pagina.drawLine({ start: { x, y: yy }, end: { x: x + 14, y: yy }, thickness: 1.4, color: NEGRO });
  l.pagina.drawLine({ start: { x: x + 10, y: yy + 3 }, end: { x: x + 15, y: yy }, thickness: 1.4, color: NEGRO });
  l.pagina.drawLine({ start: { x: x + 10, y: yy - 3 }, end: { x: x + 15, y: yy }, thickness: 1.4, color: NEGRO });
}

/**
 * Cuadradito de equipo: si se lleva, queda la letra; si no, se tacha (relleno negro), como pide el
 * formulario OACI para la casilla 19.
 */
function cuadro(l: Lienzo, x: number, arriba: number, letra: string, lleva: boolean, lado = 15) {
  rect(l, x, arriba, lado, lado, lleva ? BLANCO : NEGRO);
  if (lleva) {
    const w = l.negrita.widthOfTextAtSize(letra, 10);
    l.pagina.drawText(letra, { x: x + (lado - w) / 2, y: y(arriba + lado) + 4, size: 10, font: l.negrita });
  }
}

/** Parte un texto largo en renglones que entren en `ancho`. */
function renglones(fuente: PDFFont, t: string, tam: number, ancho: number): string[] {
  const palabras = limpiar(t).split(/\s+/).filter(Boolean);
  const salida: string[] = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (fuente.widthOfTextAtSize(prueba, tam) <= ancho || !actual) actual = prueba;
    else {
      salida.push(actual);
      actual = p;
    }
  }
  if (actual) salida.push(actual);
  return salida;
}

// ---------------------------------------------------------------------------
// Hoja 1: formulario

function hojaFormulario(l: Lienzo, plan: Plan, calculo: Calculo) {
  const x0 = MARGEN;
  const x1 = ANCHO - MARGEN;
  const W = x1 - x0;
  const a = plan.aeronave;
  const salida = plan.puntos[0];
  const destino = plan.puntos[plan.puntos.length - 1];
  const e = plan.emergencia;

  texto(l, "ARGENTINA", x0, 22, { tam: 9, negrita: true });
  rect(l, x0, 34, W, 34);
  texto(l, "FLIGHT PLAN", x0 + W / 2 - 30, 40, { tam: 9 });
  texto(l, "PLAN DE VUELO", x0 + W / 2 - 38, 52, { tam: 11, negrita: true });
  texto(l, "Formulario OACI - Doc 4444, Apéndice 2", x0 + 6, 44, { tam: 6, color: GRIS_TEXTO });

  // Bloque administrativo (lo completa la dependencia ATS).
  rect(l, x0, 68, W, 130, GRIS);
  rotulo(l, "PRIORITY", "Prioridad", x0 + 4, 72);
  texto(l, "<<=FF", x0 + 6, 104, { tam: 9, negrita: true });
  flecha(l, x0 + 42, 108);
  rotulo(l, "ADDRESSEE (S)", "Destinatarios", x0 + 120, 72);
  rect(l, x0 + 120, 88, W - 140, 11, BLANCO);
  rect(l, x0 + 120, 99, W - 140, 11, BLANCO);
  rect(l, x0 + 120, 110, W - 210, 11, BLANCO);
  texto(l, "<<=", x0 + W - 80, 113, { tam: 8, negrita: true });
  rotulo(l, "FILING TIME", "Hora de depósito", x0 + 4, 128);
  rect(l, x0 + 20, 150, 80, 14, BLANCO);
  flecha(l, x0 + 108, 157);
  rotulo(l, "ORIGINATOR", "Remitente", x0 + 160, 128);
  rect(l, x0 + 160, 150, 140, 14, BLANCO);
  texto(l, "<<=", x0 + 308, 153, { tam: 8, negrita: true });
  texto(l, "SPECIFIC IDENTIFICATION OF ADDRESSEE (S) AND/OR ORIGINATOR", x0 + 20, 172, { tam: 5.5, negrita: true });
  texto(l, "Identificación exacta de los destinatarios o del remitente", x0 + 20, 179, { tam: 5 });

  // Casillas 3, 7 y 8.
  let t = 202;
  rotulo(l, "3 MESSAGE TYPE", "Tipo de mensaje", x0 + 4, t);
  texto(l, "<<= (FPL", x0 + 6, t + 24, { tam: 10, negrita: true });
  rotulo(l, "7 AIRCRAFT IDENTIFICATION", "Identificación de aeronave", x0 + 150, t);
  raya(l, x0 + 128, t + 29);
  caja(l, x0 + 150, t + 20, 140, a.matricula.toUpperCase().replace(/[^A-Z0-9]/g, ""));
  rotulo(l, "8 FLIGHT RULES", "Reglas de vuelo", x0 + 340, t);
  raya(l, x0 + 330, t + 29);
  caja(l, x0 + 350, t + 20, 18, plan.reglas);
  rotulo(l, "TYPE OF FLIGHT", "Tipo de vuelo", x0 + 440, t);
  caja(l, x0 + 450, t + 20, 18, plan.tipoVuelo);
  texto(l, "<<=", x0 + 475, t + 24, { tam: 8, negrita: true });

  // Casillas 9 y 10.
  t = 246;
  rotulo(l, "9 NUMBER", "Número", x0 + 30, t);
  raya(l, x0 + 6, t + 29);
  caja(l, x0 + 30, t + 20, 34, plan.numero > 1 ? String(plan.numero) : "");
  rotulo(l, "TYPE OF AIRCRAFT", "Tipo de aeronave", x0 + 115, t);
  caja(l, x0 + 115, t + 20, 70, a.tipo.toUpperCase());
  rotulo(l, "WAKE TURBULENCE CAT.", "Cat. de estela turbulenta", x0 + 225, t);
  texto(l, "/", x0 + 222, t + 21, { tam: 14 });
  caja(l, x0 + 232, t + 20, 18, a.estela);
  rotulo(l, "10 EQUIPMENT", "Equipo", x0 + 430, t);
  raya(l, x0 + 256, t + 29, 10);
  const [com, vig = ""] = a.equipo.toUpperCase().split("/");
  rect(l, x0 + 270, t + 20, 240, 16, BLANCO);
  texto(l, com, x0 + 340, t + 24, { tam: 10 });
  texto(l, "/", x0 + 410, t + 22, { tam: 12, negrita: true });
  texto(l, vig, x0 + 450, t + 24, { tam: 10 });
  texto(l, "<<=", x0 + 514, t + 24, { tam: 8, negrita: true });

  // Casilla 13.
  t = 290;
  rotulo(l, "13 DEPARTURE AERODROME", "Aeródromo de salida", x0 + 140, t);
  raya(l, x0 + 118, t + 29);
  caja(l, x0 + 140, t + 20, 80, salida ? indicadorAerodromo(salida) : "");
  rotulo(l, "TIME", "Hora", x0 + 360, t);
  caja(l, x0 + 340, t + 20, 70, plan.eobt);
  texto(l, "<<=", x0 + 430, t + 24, { tam: 8, negrita: true });

  // Casilla 15.
  t = 334;
  rotulo(l, "15 CRUISING SPEED", "Velocidad de crucero", x0 + 4, t);
  rotulo(l, "LEVEL", "Nivel", x0 + 170, t);
  rotulo(l, "ROUTE", "Ruta", x0 + 330, t);
  raya(l, x0, t + 29, 8);
  caja(l, x0 + 10, t + 20, 110, velocidadOaci(a.tasKt));
  caja(l, x0 + 150, t + 20, 90, nivelOaci(plan, plan.tramos[0]?.altitudFt ?? 0));
  flecha(l, x0 + 246, t + 28);
  const lineasRuta = renglones(l.normal, rutaOaci(plan), 9, W - 280);
  const restoRuta = renglones(l.normal, lineasRuta.slice(1).join(" "), 9, W - 8);
  rect(l, x0 + 266, t + 20, W - 266, 16, BLANCO);
  texto(l, lineasRuta[0] ?? "", x0 + 270, t + 24, { tam: 9 });
  for (let i = 0; i < 4; i++) {
    rect(l, x0, t + 36 + i * 16, W, 16, BLANCO);
    texto(l, restoRuta[i] ?? "", x0 + 4, t + 40 + i * 16, { tam: 9 });
  }
  rect(l, x0, t + 100, W, 14, BLANCO);
  texto(l, "<<=", x1 - 22, t + 103, { tam: 8, negrita: true });

  // Casilla 16.
  t = 454;
  rotulo(l, "16 DESTINATION AERODROME", "Aeródromo de destino", x0 + 60, t);
  rotulo(l, "TOTAL EET", "EET Total  HR. MIN", x0 + 205, t);
  rotulo(l, "ALTN AERODROME", "Aeródromo alt.", x0 + 320, t);
  rotulo(l, "2 ALTN AERODROME", "2° Aeródromo alt.", x0 + 440, t);
  raya(l, x0 + 46, t + 29);
  caja(l, x0 + 62, t + 20, 80, destino && plan.puntos.length > 1 ? indicadorAerodromo(destino) : "");
  caja(l, x0 + 196, t + 20, 70, eetTotal(plan, calculo) ?? "");
  flecha(l, x0 + 274, t + 28);
  caja(l, x0 + 300, t + 20, 80, plan.alternativa.toUpperCase());
  flecha(l, x0 + 392, t + 28);
  caja(l, x0 + 420, t + 20, 80, plan.alternativa2.toUpperCase());
  texto(l, "<<=", x0 + 508, t + 24, { tam: 8, negrita: true });

  // Casilla 18.
  t = 494;
  rotulo(l, "18 OTHER INFORMATION", "Otros datos", x0 + 60, t);
  raya(l, x0 + 4, t + 24);
  const lineas18 = renglones(l.normal, otrosDatosOaci(plan), 9, W - 30);
  for (let i = 0; i < 4; i++) {
    const x = i === 0 ? x0 + 22 : x0;
    rect(l, x, t + 16 + i * 15, x1 - x, 15, BLANCO);
    texto(l, lineas18[i] ?? "", x + 4, t + 20 + i * 15, { tam: 9 });
  }
  texto(l, ") <<=", x1 - 26, t + 64, { tam: 8, negrita: true });

  // Casilla 19 (información suplementaria).
  t = 576;
  rect(l, x0, t, W, 240, GRIS);
  texto(l, "SUPPLEMENTARY INFORMATION (NOT TO BE TRANSMITTED IN FPL MESSAGES)", x0 + 140, t + 4, { tam: 6, negrita: true });
  texto(l, "INFORMACIÓN SUPLEMENTARIA (EN LOS MENSAJES FPL NO HAY QUE TRANSMITIR ESTOS DATOS)", x0 + 120, t + 11, { tam: 6, negrita: true });

  t = 596;
  rotulo(l, "19 ENDURANCE", "Autonomía  HR/MIN", x0 + 20, t);
  raya(l, x0 + 4, t + 27, 8);
  texto(l, "E/", x0 + 12, t + 22, { tam: 9, negrita: true });
  caja(l, x0 + 26, t + 18, 70, calculo.autonomia != null ? formatoHhmm(calculo.autonomia) : "", { h: 15 });
  rotulo(l, "PERSONS ON BOARD", "Personas a bordo", x0 + 150, t);
  flecha(l, x0 + 112, t + 26);
  texto(l, "P/", x0 + 130, t + 22, { tam: 9, negrita: true });
  caja(l, x0 + 146, t + 18, 60, plan.personas > 0 ? String(plan.personas) : "", { h: 15 });
  rotulo(l, "EMERGENCY RADIO", "Equipos radio de emergencia", x0 + 420, t);
  texto(l, "UHF", x0 + 420, t + 14, { tam: 5.5, negrita: true });
  texto(l, "VHF", x0 + 450, t + 14, { tam: 5.5, negrita: true });
  texto(l, "ELT", x0 + 480, t + 14, { tam: 5.5, negrita: true });
  flecha(l, x0 + 370, t + 26);
  texto(l, "R/", x0 + 392, t + 22, { tam: 9, negrita: true });
  cuadro(l, x0 + 418, t + 20, "U", e.radio.uhf);
  cuadro(l, x0 + 448, t + 20, "V", e.radio.vhf);
  cuadro(l, x0 + 478, t + 20, "E", e.radio.elt);

  t = 640;
  const s = e.supervivencia;
  const algunaSuperv = s.polar || s.desierto || s.maritimo || s.selva;
  texto(l, "SURVIVAL EQUIPMENT / Equipo de supervivencia", x0 + 30, t, { tam: 6, negrita: true });
  const rotSup: [string, string][] = [["POLAR", "Polar"], ["DESERT", "Desértico"], ["MARITIME", "Marítimo"], ["JUNGLE", "Selva"]];
  rotSup.forEach(([en, es], i) => {
    texto(l, en, x0 + 82 + i * 26, t + 10, { tam: 4.5, negrita: true });
    texto(l, es, x0 + 82 + i * 26, t + 15, { tam: 4.5 });
  });
  flecha(l, x0 + 10, t + 30);
  cuadro(l, x0 + 34, t + 22, "S", algunaSuperv);
  texto(l, "/", x0 + 66, t + 22, { tam: 12 });
  cuadro(l, x0 + 82, t + 22, "P", s.polar);
  cuadro(l, x0 + 108, t + 22, "D", s.desierto);
  cuadro(l, x0 + 134, t + 22, "M", s.maritimo);
  cuadro(l, x0 + 160, t + 22, "J", s.selva);

  const c = e.chalecos;
  const algunChaleco = c.luz || c.fluorescencia || c.uhf || c.vhf;
  texto(l, "JACKETS / Chalecos", x0 + 300, t, { tam: 6, negrita: true });
  const rotCh: [string, string][] = [["LIGHT", "Luz"], ["FLUORES", "Flúor"], ["UHF", ""], ["VHF", ""]];
  rotCh.forEach(([en, es], i) => {
    texto(l, en, x0 + 300 + i * 50, t + 10, { tam: 4.5, negrita: true });
    texto(l, es, x0 + 300 + i * 50, t + 15, { tam: 4.5 });
  });
  flecha(l, x0 + 230, t + 30);
  cuadro(l, x0 + 254, t + 22, "J", algunChaleco);
  texto(l, "/", x0 + 282, t + 22, { tam: 12 });
  cuadro(l, x0 + 300, t + 22, "L", c.luz);
  cuadro(l, x0 + 350, t + 22, "F", c.fluorescencia);
  cuadro(l, x0 + 400, t + 22, "U", c.uhf);
  cuadro(l, x0 + 450, t + 22, "V", c.vhf);

  t = 684;
  const b = e.botes;
  texto(l, "DINGHIES / Botes neumáticos", x0 + 30, t, { tam: 6, negrita: true });
  rotulo(l, "NUMBER", "Cantidad", x0 + 54, t + 8);
  rotulo(l, "CAPACITY", "Capacidad", x0 + 130, t + 8);
  rotulo(l, "COVER", "", x0 + 270, t + 8);
  rotulo(l, "COLOUR", "Color", x0 + 330, t + 8);
  flecha(l, x0 + 4, t + 32);
  cuadro(l, x0 + 22, t + 24, "D", b.cantidad > 0);
  texto(l, "/", x0 + 42, t + 24, { tam: 12 });
  caja(l, x0 + 52, t + 24, 54, b.cantidad > 0 ? String(b.cantidad) : "", { h: 15 });
  caja(l, x0 + 128, t + 24, 90, b.cantidad > 0 ? String(b.capacidad) : "", { h: 15 });
  flecha(l, x0 + 232, t + 32);
  cuadro(l, x0 + 268, t + 24, "C", b.cantidad > 0 && b.cubierta);
  flecha(l, x0 + 296, t + 32);
  caja(l, x0 + 328, t + 24, 160, b.cantidad > 0 ? b.color.toUpperCase() : "", { h: 15, espaciado: false });
  texto(l, "<<=", x0 + 500, t + 27, { tam: 8, negrita: true });

  t = 724;
  rotulo(l, "AIRCRAFT COLOUR AND MARKINGS", "Color y marcas de la aeronave", x0 + 30, t);
  texto(l, "A /", x0 + 10, t + 16, { tam: 10, negrita: true });
  caja(l, x0 + 34, t + 14, W - 60, plan.colorMarcas.toUpperCase(), { h: 14, tam: 9, espaciado: false });

  t = 758;
  rotulo(l, "REMARKS", "Observaciones", x0 + 34, t - 2);
  flecha(l, x0 + 2, t + 18);
  cuadro(l, x0 + 18, t + 11, "N", plan.observaciones.trim() !== "", 14);
  texto(l, "/", x0 + 34, t + 11, { tam: 11 });
  caja(l, x0 + 42, t + 11, W - 120, plan.observaciones.toUpperCase(), { h: 14, tam: 9, espaciado: false });
  texto(l, "<<=", x0 + W - 60, t + 14, { tam: 8, negrita: true });

  t = 792;
  rotulo(l, "PILOT IN-COMMAND", "Comandante de aeronave", x0 + 34, t - 6);
  texto(l, "C /", x0 + 10, t + 10, { tam: 10, negrita: true });
  caja(l, x0 + 34, t + 8, 330, plan.piloto.toUpperCase(), { h: 14, tam: 9, espaciado: false });
  texto(l, ") <<=", x0 + 372, t + 11, { tam: 8, negrita: true });

  // Presentado por / firma.
  t = 816;
  rect(l, x0, t, W, 22);
  l.pagina.drawLine({ start: { x: x0 + 220, y: y(t) }, end: { x: x0 + 220, y: y(t + 22) }, thickness: 0.8, color: NEGRO });
  texto(l, "FILED BY / Presentado por", x0 + 4, t + 2, { tam: 5.5, negrita: true });
  texto(l, plan.presentadoPor.toUpperCase(), x0 + 8, t + 11, { tam: 8 });
  texto(l, "SPACE RESERVED FOR ADDITIONAL REQUIREMENTS / Espacio reservado para requisitos adicionales", x0 + 224, t + 2, {
    tam: 4.5,
    negrita: true,
  });
  texto(l, "PILOT IN-COMMAND / Firma del Comandante de la aeronave", x0 + 360, t + 14, { tam: 5, negrita: true });
}

// ---------------------------------------------------------------------------
// Hoja 2: planilla de navegación

function descripcionPunto(p: Punto): string {
  const ids = [p.icao, p.local && p.local !== p.icao ? p.local : null].filter(Boolean).join(" / ");
  const control = p.controlado == null ? "punto por coordenadas" : p.controlado ? "controlado" : "no controlado";
  return `${ids ? `${ids} · ` : ""}${p.nombre} · ${coordenadaGms(p)} · ${control}`;
}

function hojaNavegacion(doc: PDFDocument, fuentes: Omit<Lienzo, "pagina">, plan: Plan, calculo: Calculo) {
  let l: Lienzo = { ...fuentes, pagina: doc.addPage([ANCHO, ALTO]) };
  const x0 = MARGEN;
  const W = ANCHO - 2 * MARGEN;
  const a = plan.aeronave;
  let t = 30;

  const nuevaHoja = () => {
    l = { ...fuentes, pagina: doc.addPage([ANCHO, ALTO]) };
    t = 30;
  };
  const siHaceFalta = (alto: number) => {
    if (t + alto > ALTO - 40) nuevaHoja();
  };

  texto(l, "PLANILLA DE NAVEGACIÓN", x0, t, { tam: 14, negrita: true });
  t += 20;
  const fecha = plan.fecha ? plan.fecha.split("-").reverse().join("/") : "—";
  texto(
    l,
    `${a.matricula || "—"} · ${a.tipo || "—"} · ${fecha} · EOBT ${plan.eobt ? `${plan.eobt}Z` : "—"} · TAS ${a.tasKt} kt · consumo ${a.consumoLh} L/h · declinación ${Math.abs(plan.declinacion)}° ${plan.declinacion < 0 ? "W" : plan.declinacion > 0 ? "E" : ""}`,
    x0,
    t,
    { tam: 8.5 },
  );
  t += 16;
  if (plan.puntos.length > 0) {
    texto(l, `Salida: ${descripcionPunto(plan.puntos[0])}`, x0, t, { tam: 8 });
    t += 11;
  }
  if (plan.puntos.length > 1) {
    texto(l, `Destino: ${descripcionPunto(plan.puntos[plan.puntos.length - 1])}`, x0, t, { tam: 8 });
    t += 11;
  }
  if (plan.alternativa) {
    texto(l, `Alternativa: ${plan.alternativa}${plan.alternativa2 ? ` · 2° alternativa: ${plan.alternativa2}` : ""}`, x0, t, { tam: 8 });
    t += 11;
  }

  // Contactos ARO-AIS (AIP AD 2.2) de los aeródromos controlados de la salida y el destino.
  const vistos = new Set<string>();
  for (const [rol, p] of [
    ["salida", plan.puntos[0]],
    ["destino", plan.puntos.length > 1 ? plan.puntos[plan.puntos.length - 1] : undefined],
  ] as const) {
    const c = contactoAip(p?.icao);
    if (!c || vistos.has(c.icao)) continue;
    vistos.add(c.icao);
    const lineas = renglones(l.normal, `ARO-AIS ${rol} ${c.icao}: ${c.texto} (AIP ${c.icao} AD 2.2)`, 8, W);
    for (const r of lineas) {
      texto(l, r, x0, t, { tam: 8 });
      t += 10;
    }
  }
  t += 8;

  // Tabla de tramos.
  const columnas: [string, number][] = [
    ["#", 16],
    ["Desde", 70],
    ["Hasta", 70],
    ["Alt. ft", 38],
    ["Dist. NM", 40],
    ["Curso V", 36],
    ["Curso M", 36],
    ["Viento", 50],
    ["Proa M", 36],
    ["GS kt", 30],
    ["Tiempo", 50],
    ["Comb. L", 38],
  ];
  const escala = W / columnas.reduce((s, [, w]) => s + w, 0);
  const cols = columnas.map(([n, w]) => [n, w * escala] as const);
  const fila = (valores: string[], negrita = false, fondo?: ReturnType<typeof rgb>) => {
    siHaceFalta(16);
    let x = x0;
    cols.forEach(([, w], i) => {
      rect(l, x, t, w, 15, fondo, 0.5);
      texto(l, valores[i] ?? "", x + 3, t + 4, { tam: 7.5, negrita });
      x += w;
    });
    t += 15;
  };
  const nombreCorto = (p: Punto) => (p.icao ?? p.local ?? p.nombre).slice(0, 16);
  fila(cols.map(([n]) => n), true, GRIS);
  calculo.tramos.forEach((tr, i) => {
    const tramo = plan.tramos[i];
    fila([
      String(i + 1),
      nombreCorto(tr.desde),
      nombreCorto(tr.hasta),
      String(tramo?.altitudFt ?? ""),
      tr.distanciaNm.toFixed(1),
      formatoRumbo(tr.rumboVerdadero),
      formatoRumbo(tr.rumboMagnetico),
      tramo ? `${formatoRumbo(tramo.vientoDir)}/${tramo.vientoKt}` : "",
      tr.proaMagnetica != null ? formatoRumbo(tr.proaMagnetica) : "—",
      tr.velocidadSuelo != null ? String(Math.round(tr.velocidadSuelo)) : "—",
      tr.ete != null ? formatoDuracion(tr.ete) : tr.viento.ok ? "" : "imposible",
      tr.combustibleL != null ? tr.combustibleL.toFixed(1) : "—",
    ]);
  });
  fila(
    [
      "",
      "Total",
      "",
      "",
      calculo.distancia.toFixed(1),
      "",
      "",
      "",
      "",
      "",
      calculo.ete != null ? formatoDuracion(calculo.ete) : "—",
      calculo.enRutaL != null ? calculo.enRutaL.toFixed(1) : "—",
    ],
    true,
    GRIS,
  );
  t += 18;

  // Combustible.
  siHaceFalta(120);
  texto(l, "COMBUSTIBLE", x0, t, { tam: 11, negrita: true });
  t += 16;
  const filasComb: [string, number | null][] = [
    ["Rodaje y despegue", plan.rodajeL],
    ["En ruta", calculo.enRutaL],
    ["Extra (contingencia, alternativa, espera)", plan.extraL],
    [`Reserva final RAAC 91.151 (${calculo.reservaMin} min)`, calculo.reservaL],
    ["Mínimo requerido", calculo.requeridoL],
    ["A bordo (utilizable)", a.combustibleL],
  ];
  for (const [nombre, litros] of filasComb) {
    const destacado = nombre.startsWith("Mínimo") || nombre.startsWith("A bordo");
    texto(l, nombre, x0, t, { tam: 8.5, negrita: destacado });
    texto(l, litros != null ? `${litros.toFixed(1)} L` : "—", x0 + 260, t, { tam: 8.5, negrita: destacado });
    t += 12;
  }
  if (calculo.requeridoL != null) {
    const sobra = a.combustibleL - calculo.requeridoL;
    texto(
      l,
      sobra >= 0 ? `Alcanza: sobran ${sobra.toFixed(1)} L sobre el mínimo.` : `NO ALCANZA: faltan ${Math.abs(sobra).toFixed(1)} L para el mínimo.`,
      x0,
      t + 2,
      { tam: 9, negrita: true, color: sobra >= 0 ? rgb(0.05, 0.4, 0.15) : rgb(0.7, 0.05, 0.05) },
    );
    t += 16;
  }
  if (calculo.autonomia != null) {
    texto(l, `Autonomía: ${formatoDuracion(calculo.autonomia)} (E/${formatoHhmm(calculo.autonomia)})`, x0, t, { tam: 8.5 });
    t += 18;
  }

  // Aviso.
  siHaceFalta(50);
  const aviso =
    "Planilla generada en Sitio del Piloto como ayuda para planificar. Valores aproximados: distancias ortodrómicas, sin ascenso, descenso ni esperas; la declinación la carga el piloto. No reemplaza la planificación reglamentaria: verificá con las cartas, el AIP, los NOTAM y la información meteorológica oficial. Reserva según RAAC 91.151: 30 min de día y 45 min de noche a velocidad normal de crucero.";
  for (const r of renglones(l.normal, aviso, 7, W)) {
    texto(l, r, x0, t, { tam: 7, color: GRIS_TEXTO });
    t += 9;
  }
}

/** Arma el PDF completo y devuelve los bytes. */
export async function generarPdfPlanVuelo(plan: Plan, calculo: Calculo): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Plan de vuelo ${plan.aeronave.matricula || ""}`.trim());
  doc.setCreator("Sitio del Piloto");
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  hojaFormulario({ pagina: doc.addPage([ANCHO, ALTO]), normal, negrita }, plan, calculo);
  hojaNavegacion(doc, { normal, negrita }, plan, calculo);
  return doc.save();
}

/** Nombre de archivo al estilo de EANA: LVABC-ZZZZ1400-ZZZZ_30_11_26.pdf */
export function nombreArchivo(plan: Plan): string {
  const salida = plan.puntos[0];
  const destino = plan.puntos[plan.puntos.length - 1];
  const fecha = plan.fecha ? plan.fecha.split("-").reverse().map((p, i) => (i === 2 ? p.slice(2) : p)).join("_") : "";
  const partes = [
    plan.aeronave.matricula || "PLAN",
    `${salida ? indicadorAerodromo(salida) : "ZZZZ"}${plan.eobt}`,
    destino ? indicadorAerodromo(destino) : "ZZZZ",
  ];
  return `${partes.join("-")}${fecha ? `_${fecha}` : ""}.pdf`.replace(/[^A-Za-z0-9_.-]/g, "");
}
