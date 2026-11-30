"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  calcularPlan,
  coordenadaLegible,
  formatoDuracion,
  formatoHhmm,
  formatoRumbo,
  leerCoordenada,
  suplementariaOaci,
  textoPlanOaci,
  type Emergencia,
  type Plan,
  type Punto,
  type Tramo,
} from "@/lib/navegacion";

/** Aeródromo elegible en la ruta: los del MADHEL (con o sin OACI) y los que publican METAR. */
export type OpcionAerodromo = {
  /** OACI si tiene, si no el designador local. Es lo que va en ?ruta=. */
  id: string;
  icao: string | null;
  local: string | null;
  nombre: string;
  lat: number;
  lon: number;
  /** null cuando no sabemos (aeródromo con METAR que no figura en el MADHEL). */
  controlado: boolean | null;
  conMetar: boolean;
  agroaereo: boolean;
};

const CLAVE = "sitiodelpiloto:plan-de-vuelo:v1";

const EMERGENCIA_INICIAL: Emergencia = {
  radio: { uhf: false, vhf: false, elt: false },
  supervivencia: { polar: false, desierto: false, maritimo: false, selva: false },
  chalecos: { luz: false, fluorescencia: false, uhf: false, vhf: false },
  botes: { cantidad: 0, capacidad: 0, cubierta: false, color: "" },
};

// Valores de ejemplo para que la tabla no arranque vacía. No son de ninguna aeronave en particular.
const PLAN_INICIAL: Plan = {
  aeronave: { matricula: "", tipo: "", estela: "L", equipo: "S/C", tasKt: 95, consumoLh: 25, combustibleL: 90 },
  puntos: [],
  tramos: [],
  declinacion: 0,
  reglas: "V",
  tipoVuelo: "G",
  numero: 1,
  nivelTipo: "A",
  rutaManual: "",
  eobt: "",
  eetManual: "",
  fecha: "",
  nocturno: false,
  rodajeL: 3,
  extraL: 0,
  alternativa: "",
  alternativa2: "",
  otrosDatos: "",
  personas: 1,
  emergencia: EMERGENCIA_INICIAL,
  colorMarcas: "",
  observaciones: "",
  piloto: "",
  presentadoPor: "",
};

const TRAMO_VACIO: Tramo = { altitudFt: 3500, vientoDir: 0, vientoKt: 0 };

/** Ajusta la lista de tramos a la cantidad de puntos, copiando el último tramo para los nuevos. */
function acomodarTramos(puntos: Punto[], tramos: Tramo[]): Tramo[] {
  const n = Math.max(0, puntos.length - 1);
  const salida = tramos.slice(0, n);
  while (salida.length < n) salida.push({ ...(salida[salida.length - 1] ?? TRAMO_VACIO) });
  return salida;
}

const aPunto = (a: OpcionAerodromo): Punto => ({
  icao: a.icao,
  local: a.local,
  controlado: a.controlado ?? undefined,
  nombre: a.nombre,
  lat: a.lat,
  lon: a.lon,
});

const idPunto = (p: Punto) => p.icao ?? p.local ?? null;

function leerGuardado(): Plan | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE);
    if (!crudo) return null;
    const p = JSON.parse(crudo) as Partial<Plan>;
    if (!p || !Array.isArray(p.puntos) || !p.aeronave) return null;
    const e = p.emergencia;
    return {
      ...PLAN_INICIAL,
      ...p,
      aeronave: { ...PLAN_INICIAL.aeronave, ...p.aeronave },
      emergencia: {
        radio: { ...EMERGENCIA_INICIAL.radio, ...e?.radio },
        supervivencia: { ...EMERGENCIA_INICIAL.supervivencia, ...e?.supervivencia },
        chalecos: { ...EMERGENCIA_INICIAL.chalecos, ...e?.chalecos },
        botes: { ...EMERGENCIA_INICIAL.botes, ...e?.botes },
      },
    } as Plan;
  } catch {
    return null;
  }
}

export function PlanificadorVuelo({ aerodromos, errorMadhel }: { aerodromos: OpcionAerodromo[]; errorMadhel?: string }) {
  const router = useRouter();
  const [plan, setPlan] = useState<Plan>(PLAN_INICIAL);
  const [cargado, setCargado] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);
  const porId = useMemo(() => new Map(aerodromos.map((a) => [a.id, a])), [aerodromos]);

  // Al montar: lo guardado en el navegador, o la ruta del enlace compartido (?ruta=SADF,SJA).
  useEffect(() => {
    const guardado = leerGuardado();
    const rutaUrl = (new URLSearchParams(window.location.search).get("ruta") ?? "")
      .split(",")
      .map((s) => porId.get(s.trim().toUpperCase()))
      .filter((a): a is OpcionAerodromo => a != null)
      .map(aPunto);
    let inicial = guardado ?? PLAN_INICIAL;
    const rutaGuardada = inicial.puntos.map(idPunto).filter(Boolean).join(",");
    if (rutaUrl.length >= 1 && rutaUrl.map(idPunto).join(",") !== rutaGuardada) {
      inicial = { ...inicial, puntos: rutaUrl, tramos: acomodarTramos(rutaUrl, inicial.tramos) };
    }
    if (!inicial.fecha) inicial = { ...inicial, fecha: new Date().toISOString().slice(0, 10) };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el cliente
    setPlan(inicial);
    setCargado(true);
  }, [porId]);

  // Guardar en el navegador y llevar los aeródromos de la ruta a la URL (para el tiempo en ruta).
  const rutaIds = plan.puntos.map(idPunto).filter(Boolean).join(",");
  useEffect(() => {
    if (!cargado) return;
    try {
      window.localStorage.setItem(CLAVE, JSON.stringify(plan));
    } catch {
      // Navegador sin almacenamiento: el plan vive solo mientras la página esté abierta.
    }
  }, [plan, cargado]);
  const rutaPrevia = useRef<string | null>(null);
  useEffect(() => {
    if (!cargado || rutaPrevia.current === rutaIds) return;
    const actual = new URLSearchParams(window.location.search).get("ruta") ?? "";
    rutaPrevia.current = rutaIds;
    if (actual === rutaIds) return;
    router.replace(rutaIds ? `/plan-de-vuelo?ruta=${rutaIds}` : "/plan-de-vuelo", { scroll: false });
  }, [rutaIds, cargado, router]);

  const calculo = useMemo(() => calcularPlan(plan), [plan]);
  const fpl = useMemo(() => textoPlanOaci(plan, calculo), [plan, calculo]);
  const casilla19 = useMemo(() => suplementariaOaci(plan, calculo), [plan, calculo]);

  const cambiar = (parcial: Partial<Plan>) => setPlan((p) => ({ ...p, ...parcial }));
  const cambiarAeronave = (parcial: Partial<Plan["aeronave"]>) =>
    setPlan((p) => ({ ...p, aeronave: { ...p.aeronave, ...parcial } }));
  const cambiarEmergencia = <K extends keyof Emergencia>(grupo: K, parcial: Partial<Emergencia[K]>) =>
    setPlan((p) => ({ ...p, emergencia: { ...p.emergencia, [grupo]: { ...p.emergencia[grupo], ...parcial } } }));
  const cambiarPuntos = (puntos: Punto[]) => setPlan((p) => ({ ...p, puntos, tramos: acomodarTramos(puntos, p.tramos) }));
  const cambiarTramo = (i: number, parcial: Partial<Tramo>) =>
    setPlan((p) => ({ ...p, tramos: p.tramos.map((t, j) => (j === i ? { ...t, ...parcial } : t)) }));
  const vientoATodos = (i: number) =>
    setPlan((p) => ({
      ...p,
      tramos: p.tramos.map((t) => ({ ...t, vientoDir: p.tramos[i].vientoDir, vientoKt: p.tramos[i].vientoKt })),
    }));

  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= plan.puntos.length) return;
    const puntos = [...plan.puntos];
    [puntos[i], puntos[j]] = [puntos[j], puntos[i]];
    cambiarPuntos(puntos);
  };

  const descargarPdf = async () => {
    setGenerando(true);
    setErrorPdf(null);
    try {
      const { generarPdfPlanVuelo, nombreArchivo } = await import("@/lib/pdfPlanVuelo");
      const bytes = await generarPdfPlanVuelo(plan, calculo);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = nombreArchivo(plan);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setErrorPdf(e instanceof Error ? e.message : "No se pudo generar el PDF");
    } finally {
      setGenerando(false);
    }
  };

  const sobra = calculo.requeridoL != null ? plan.aeronave.combustibleL - calculo.requeridoL : null;
  const salida = plan.puntos[0];
  const destino = plan.puntos.length > 1 ? plan.puntos[plan.puntos.length - 1] : undefined;
  const faltan = [
    !plan.aeronave.matricula && "matrícula",
    !plan.aeronave.tipo && "tipo de aeronave",
    !/^\d{4}$/.test(plan.eobt) && "EOBT",
    !plan.piloto.trim() && "piloto al mando",
  ].filter(Boolean);

  return (
    <div className="space-y-10">
      {/* 1. Aeronave */}
      <Bloque numero={1} titulo="Aeronave" className="print:hidden">
        <p className="text-sm text-slate-400">
          Los valores que aparecen son de ejemplo: cargá los del manual de vuelo (POH/AFM) de tu aeronave para la altitud
          y la potencia de crucero que vas a usar.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo etiqueta="Matrícula (casilla 7)" ayuda="Sin guion, ej. LVABC">
            <input
              value={plan.aeronave.matricula}
              onChange={(e) => cambiarAeronave({ matricula: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })}
              placeholder="LVABC"
              className={ENTRADA}
            />
          </Campo>
          <Campo etiqueta="Tipo de aeronave (casilla 9)" ayuda="Designador OACI (Doc 8643), ej. C152, PA38">
            <input
              value={plan.aeronave.tipo}
              onChange={(e) => cambiarAeronave({ tipo: e.target.value.toUpperCase() })}
              placeholder="C152"
              className={ENTRADA}
            />
          </Campo>
          <Campo etiqueta="Estela turbulenta">
            <select
              value={plan.aeronave.estela}
              onChange={(e) => cambiarAeronave({ estela: e.target.value })}
              className={ENTRADA}
            >
              <option value="L">L · leve (hasta 7000 kg)</option>
              <option value="M">M · media</option>
              <option value="H">H · pesada</option>
            </select>
          </Campo>
          <Campo etiqueta="Equipo (casilla 10)" ayuda="COM-NAV / vigilancia, ej. S/C">
            <input
              value={plan.aeronave.equipo}
              onChange={(e) => cambiarAeronave({ equipo: e.target.value.toUpperCase() })}
              className={ENTRADA}
            />
          </Campo>
          <Campo etiqueta="TAS de crucero (kt)">
            <Numero valor={plan.aeronave.tasKt} min={1} onChange={(v) => cambiarAeronave({ tasKt: v })} />
          </Campo>
          <Campo etiqueta="Consumo en crucero (L/h)">
            <Numero valor={plan.aeronave.consumoLh} min={0} onChange={(v) => cambiarAeronave({ consumoLh: v })} />
          </Campo>
          <Campo etiqueta="Combustible utilizable a bordo (L)">
            <Numero valor={plan.aeronave.combustibleL} min={0} onChange={(v) => cambiarAeronave({ combustibleL: v })} />
          </Campo>
          <Campo etiqueta="Color y marcas (A/)" ayuda="Ej. AVION BLANCO">
            <input
              value={plan.colorMarcas}
              onChange={(e) => cambiar({ colorMarcas: e.target.value.toUpperCase() })}
              className={ENTRADA}
            />
          </Campo>
        </div>
      </Bloque>

      {/* 2. Ruta */}
      <Bloque numero={2} titulo="Ruta" className="print:hidden">
        <p className="text-sm text-slate-400">
          Sumá la salida, los puntos de giro o de notificación y el destino, en orden. Están todos los aeródromos del
          MADHEL de la ANAC, controlados y no controlados; para un vuelo local poné el mismo aeródromo de salida y de
          destino. Si el aeródromo no tiene indicador OACI, en el plan va <span className="font-mono">ZZZZ</span> y el
          designador y las coordenadas pasan a la casilla 18 (<span className="font-mono">DEP/</span>,{" "}
          <span className="font-mono">DEST/</span>).
        </p>
        {errorMadhel && (
          <p className="rounded-md border border-amber-500/30 bg-amber-950/30 p-3 text-sm text-amber-200">
            No se pudo cargar el MADHEL de la ANAC ({errorMadhel}): por ahora solo están los aeródromos con METAR. Los no
            controlados los podés cargar por coordenadas.
          </p>
        )}
        {plan.puntos.length > 0 && (
          <ol className="divide-y divide-trazo overflow-hidden rounded-md border border-trazo bg-slate-900/60">
            {plan.puntos.map((p, i) => (
              <li key={`${i}-${p.nombre}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="w-16 shrink-0 text-xs text-slate-500">
                  {i === 0 ? "Salida" : i === plan.puntos.length - 1 ? "Destino" : `Punto ${i}`}
                </span>
                <span className="font-mono font-semibold text-ambar">{p.icao ?? p.local ?? "—"}</span>
                <span className="min-w-0 flex-1 truncate text-white">{p.nombre}</span>
                {p.controlado === false && <Etiqueta>No controlado</Etiqueta>}
                {p.controlado === true && <Etiqueta>Controlado</Etiqueta>}
                <span className="font-mono text-xs text-slate-400">{coordenadaLegible(p)}</span>
                <span className="flex gap-1">
                  <BotonChico onClick={() => mover(i, -1)} deshabilitado={i === 0} etiqueta="Subir">↑</BotonChico>
                  <BotonChico onClick={() => mover(i, 1)} deshabilitado={i === plan.puntos.length - 1} etiqueta="Bajar">
                    ↓
                  </BotonChico>
                  <BotonChico onClick={() => cambiarPuntos(plan.puntos.filter((_, j) => j !== i))} etiqueta="Sacar">
                    ✕
                  </BotonChico>
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <AgregarAerodromo aerodromos={aerodromos} onAgregar={(a) => cambiarPuntos([...plan.puntos, aPunto(a)])} />
          <AgregarCoordenada onAgregar={(p) => cambiarPuntos([...plan.puntos, p])} />
        </div>
        {plan.puntos.length > 0 && (
          <button
            type="button"
            onClick={() => cambiarPuntos([])}
            className="text-sm text-slate-400 underline-offset-4 hover:text-red-300 hover:underline"
          >
            Borrar la ruta
          </button>
        )}
      </Bloque>

      {/* 3. Vuelo */}
      <Bloque numero={3} titulo="Datos del vuelo" className="print:hidden">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo etiqueta="Reglas de vuelo (casilla 8)">
            <select value={plan.reglas} onChange={(e) => cambiar({ reglas: e.target.value })} className={ENTRADA}>
              <option value="V">V · VFR</option>
              <option value="I">I · IFR</option>
              <option value="Y">Y · IFR y después VFR</option>
              <option value="Z">Z · VFR y después IFR</option>
            </select>
          </Campo>
          <Campo etiqueta="Tipo de vuelo (casilla 8)">
            <select value={plan.tipoVuelo} onChange={(e) => cambiar({ tipoVuelo: e.target.value })} className={ENTRADA}>
              <option value="G">G · aviación general</option>
              <option value="N">N · no regular</option>
              <option value="S">S · regular</option>
              <option value="M">M · militar</option>
              <option value="X">X · otro</option>
            </select>
          </Campo>
          <Campo etiqueta="Fecha del vuelo (UTC)" ayuda="Va en DOF/ de la casilla 18">
            <input type="date" value={plan.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} className={ENTRADA} />
          </Campo>
          <Campo etiqueta="Hora fuera de calzos (casilla 13)" ayuda="HHMM en UTC: hora local + 3">
            <input
              value={plan.eobt}
              inputMode="numeric"
              maxLength={4}
              placeholder="1400"
              onChange={(e) => cambiar({ eobt: e.target.value.replace(/\D/g, "").slice(0, 4) })}
              className={`${ENTRADA} font-mono`}
            />
          </Campo>
          <Campo etiqueta="Nivel de crucero (casilla 15)" ayuda="Se toma la altitud del primer tramo">
            <select
              value={plan.nivelTipo}
              onChange={(e) => cambiar({ nivelTipo: e.target.value as Plan["nivelTipo"] })}
              className={ENTRADA}
            >
              <option value="A">A · altitud en centenas de pies (A045)</option>
              <option value="F">F · nivel de vuelo (F045)</option>
              <option value="VFR">VFR · sin nivel fijo</option>
            </select>
          </Campo>
          <Campo
            etiqueta="Ruta escrita a mano (casilla 15)"
            ayuda="Opcional, ej. SJA020020. Vacía = DCT por los puntos de la ruta"
          >
            <input
              value={plan.rutaManual}
              onChange={(e) => cambiar({ rutaManual: e.target.value.toUpperCase() })}
              placeholder="DCT"
              className={`${ENTRADA} font-mono`}
            />
          </Campo>
          <Campo etiqueta="EET total a mano (casilla 16)" ayuda="Opcional, HHMM. Vacía = la calculada">
            <input
              value={plan.eetManual}
              inputMode="numeric"
              maxLength={4}
              placeholder={calculo.ete != null ? formatoHhmm(calculo.ete) : "0130"}
              onChange={(e) => cambiar({ eetManual: e.target.value.replace(/\D/g, "").slice(0, 4) })}
              className={`${ENTRADA} font-mono`}
            />
          </Campo>
          <Campo etiqueta="Declinación magnética (°)" ayuda="Este +, Oeste −. Sacala de la carta: en Argentina es Oeste">
            <Numero valor={plan.declinacion} min={-30} max={30} onChange={(v) => cambiar({ declinacion: v })} />
          </Campo>
          <Campo etiqueta="Alternativa (casilla 16)" ayuda="Indicador OACI">
            <input
              value={plan.alternativa}
              maxLength={4}
              onChange={(e) => cambiar({ alternativa: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
              className={`${ENTRADA} font-mono`}
            />
          </Campo>
          <Campo etiqueta="2° alternativa (casilla 16)">
            <input
              value={plan.alternativa2}
              maxLength={4}
              onChange={(e) => cambiar({ alternativa2: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
              className={`${ENTRADA} font-mono`}
            />
          </Campo>
          <Campo etiqueta="Otros datos (casilla 18)" ayuda="Se suman a DEP/, DEST/ y DOF/. Ej. RMK/VUELO LOCAL">
            <input
              value={plan.otrosDatos}
              onChange={(e) => cambiar({ otrosDatos: e.target.value.toUpperCase() })}
              className={`${ENTRADA} font-mono`}
            />
          </Campo>
          <Campo etiqueta="Horario">
            <label className="flex items-center gap-2 py-1.5 text-sm text-slate-200">
              <input
                type="checkbox"
                checked={plan.nocturno}
                onChange={(e) => cambiar({ nocturno: e.target.checked })}
                className="h-4 w-4 accent-sky-400"
              />
              Vuelo nocturno (reserva de 45 min)
            </label>
          </Campo>
          <Campo etiqueta="Rodaje y despegue (L)">
            <Numero valor={plan.rodajeL} min={0} onChange={(v) => cambiar({ rodajeL: v })} />
          </Campo>
          <Campo etiqueta="Combustible extra (L)" ayuda="Contingencia, alternativa, espera">
            <Numero valor={plan.extraL} min={0} onChange={(v) => cambiar({ extraL: v })} />
          </Campo>
        </div>
      </Bloque>

      {/* 4. Navegación */}
      <Bloque numero={4} titulo="Planilla de navegación">
        {calculo.tramos.length === 0 ? (
          <p className="rounded-md border border-dashed border-trazo p-6 text-center text-slate-400">
            Cargá por lo menos dos puntos en la ruta para ver los tramos.
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-400 print:hidden">
              Cargá la altitud y el viento pronosticado de cada tramo (dirección verdadera de donde sopla). El viento del
              METAR y del pronóstico viene referido al norte verdadero.
            </p>
            <ul className="space-y-3">
              {calculo.tramos.map((t, i) => (
                <li key={i} className="break-inside-avoid rounded-md border border-trazo bg-slate-900/60 p-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-sm text-slate-500">Tramo {i + 1}</span>
                    <h3 className="font-semibold text-white">
                      {idPunto(t.desde) ?? t.desde.nombre} → {idPunto(t.hasta) ?? t.hasta.nombre}
                    </h3>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-3 sm:max-w-md print:hidden">
                    <Campo etiqueta="Altitud (ft)">
                      <Numero valor={plan.tramos[i].altitudFt} min={0} onChange={(v) => cambiarTramo(i, { altitudFt: v })} />
                    </Campo>
                    <Campo etiqueta="Viento de (°V)">
                      <Numero
                        valor={plan.tramos[i].vientoDir}
                        min={0}
                        max={360}
                        onChange={(v) => cambiarTramo(i, { vientoDir: v })}
                      />
                    </Campo>
                    <Campo etiqueta="Viento (kt)">
                      <Numero valor={plan.tramos[i].vientoKt} min={0} onChange={(v) => cambiarTramo(i, { vientoKt: v })} />
                    </Campo>
                  </div>
                  {calculo.tramos.length > 1 && (
                    <button
                      type="button"
                      onClick={() => vientoATodos(i)}
                      className="mt-2 text-xs text-sky-400 underline-offset-4 hover:underline print:hidden"
                    >
                      Usar este viento en todos los tramos
                    </button>
                  )}
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4 lg:grid-cols-8">
                    <DatoTramo nombre="Distancia" valor={`${t.distanciaNm.toFixed(1)} NM`} />
                    <DatoTramo nombre="Altitud" valor={`${plan.tramos[i].altitudFt} ft`} />
                    <DatoTramo nombre="Curso V" valor={formatoRumbo(t.rumboVerdadero)} />
                    <DatoTramo nombre="Curso M" valor={formatoRumbo(t.rumboMagnetico)} />
                    <DatoTramo
                      nombre="Viento"
                      valor={`${formatoRumbo(plan.tramos[i].vientoDir)}/${plan.tramos[i].vientoKt} kt`}
                    />
                    {t.viento.ok ? (
                      <>
                        <DatoTramo nombre="Proa M" valor={formatoRumbo(t.proaMagnetica!)} destacado />
                        <DatoTramo nombre="GS" valor={`${Math.round(t.velocidadSuelo!)} kt`} />
                        <DatoTramo nombre="Tiempo" valor={formatoDuracion(t.ete!)} destacado />
                      </>
                    ) : (
                      <p className="col-span-2 text-red-300 sm:col-span-3">{t.viento.error}</p>
                    )}
                  </dl>
                  {t.viento.ok && (
                    <p className="mt-2 text-xs text-slate-400">
                      Corrección de deriva {t.viento.correccion >= 0 ? "+" : "−"}
                      {Math.abs(t.viento.correccion).toFixed(0)}° · combustible del tramo {t.combustibleL!.toFixed(1)} L
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Bloque>

      {/* 5. Totales y combustible */}
      {calculo.tramos.length > 0 && (
        <Bloque numero={5} titulo="Totales y combustible">
          <div className="grid gap-4 lg:grid-cols-2">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-md border border-trazo bg-slate-900/60 p-4">
              <DatoTramo nombre="Distancia total" valor={`${calculo.distancia.toFixed(1)} NM`} />
              <DatoTramo
                nombre="Tiempo en ruta (EET)"
                valor={calculo.ete != null ? formatoDuracion(calculo.ete) : "—"}
                destacado
              />
              <DatoTramo
                nombre="Llegada estimada"
                valor={calculo.ete != null && /^\d{4}$/.test(plan.eobt) ? `${horaMas(plan.eobt, calculo.ete)}Z` : "Cargá la EOBT"}
              />
              <DatoTramo
                nombre="Autonomía (casilla 19 E/)"
                valor={
                  calculo.autonomia != null
                    ? `${formatoDuracion(calculo.autonomia)} (${formatoHhmm(calculo.autonomia)})`
                    : "—"
                }
              />
            </dl>
            <div className="rounded-md border border-trazo bg-slate-900/60 p-4">
              <table className="w-full text-sm">
                <tbody className="[&_td]:py-1">
                  <FilaCombustible nombre="Rodaje y despegue" litros={plan.rodajeL} />
                  <FilaCombustible nombre="En ruta" litros={calculo.enRutaL} />
                  <FilaCombustible nombre="Extra" litros={plan.extraL} />
                  <FilaCombustible
                    nombre={`Reserva final (${calculo.reservaMin} min, RAAC 91.151)`}
                    litros={calculo.reservaL}
                  />
                  <tr className="border-t border-trazo font-semibold text-white">
                    <td className="pt-2">Mínimo requerido</td>
                    <td className="pt-2 text-right font-mono">{calculo.requeridoL?.toFixed(1) ?? "—"} L</td>
                  </tr>
                  <tr>
                    <td>A bordo</td>
                    <td className="text-right font-mono">{plan.aeronave.combustibleL.toFixed(1)} L</td>
                  </tr>
                </tbody>
              </table>
              {sobra != null && (
                <p
                  className={`mt-3 rounded px-3 py-2 text-sm font-semibold ${
                    sobra >= 0 ? "bg-emerald-950/50 text-emerald-200" : "bg-red-950/60 text-red-200"
                  }`}
                >
                  {sobra >= 0
                    ? `Alcanza: te sobran ${sobra.toFixed(1)} L sobre el mínimo.`
                    : `No alcanza: faltan ${Math.abs(sobra).toFixed(1)} L para el mínimo. Replanificá o cargá más combustible.`}
                </p>
              )}
            </div>
          </div>
          <p className="text-xs text-slate-500">
            RAAC 91.151: en VFR el combustible tiene que alcanzar para llegar al aeródromo de destino y volar después, a
            velocidad normal de crucero, 30 minutos de día o 45 minutos de noche. El cálculo no contempla ascenso,
            descenso, esperas ni cambios de viento dentro del tramo: es aproximado.
          </p>
        </Bloque>
      )}

      {/* 6. Casilla 19 */}
      <Bloque numero={6} titulo="Información suplementaria (casilla 19)" className="print:hidden">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo etiqueta="Personas a bordo (P/)">
            <Numero valor={plan.personas} min={0} onChange={(v) => cambiar({ personas: Math.round(v) })} />
          </Campo>
          <Campo etiqueta="Piloto al mando (C/)" ayuda="Apellido y nombre">
            <input value={plan.piloto} onChange={(e) => cambiar({ piloto: e.target.value.toUpperCase() })} className={ENTRADA} />
          </Campo>
          <Campo etiqueta="Presentado por" ayuda="Nombre y licencia, ej. GARCIA NICOLAS IVA128820">
            <input
              value={plan.presentadoPor}
              onChange={(e) => cambiar({ presentadoPor: e.target.value.toUpperCase() })}
              className={ENTRADA}
            />
          </Campo>
          <Campo etiqueta="Observaciones (N/)">
            <input
              value={plan.observaciones}
              onChange={(e) => cambiar({ observaciones: e.target.value.toUpperCase() })}
              className={ENTRADA}
            />
          </Campo>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <GrupoEquipo titulo="Radio de emergencia (R/)">
            <Tilde etiqueta="UHF" valor={plan.emergencia.radio.uhf} onChange={(v) => cambiarEmergencia("radio", { uhf: v })} />
            <Tilde etiqueta="VHF" valor={plan.emergencia.radio.vhf} onChange={(v) => cambiarEmergencia("radio", { vhf: v })} />
            <Tilde etiqueta="ELT" valor={plan.emergencia.radio.elt} onChange={(v) => cambiarEmergencia("radio", { elt: v })} />
          </GrupoEquipo>
          <GrupoEquipo titulo="Equipo de supervivencia (S/)">
            <Tilde etiqueta="Polar" valor={plan.emergencia.supervivencia.polar} onChange={(v) => cambiarEmergencia("supervivencia", { polar: v })} />
            <Tilde etiqueta="Desértico" valor={plan.emergencia.supervivencia.desierto} onChange={(v) => cambiarEmergencia("supervivencia", { desierto: v })} />
            <Tilde etiqueta="Marítimo" valor={plan.emergencia.supervivencia.maritimo} onChange={(v) => cambiarEmergencia("supervivencia", { maritimo: v })} />
            <Tilde etiqueta="Selva" valor={plan.emergencia.supervivencia.selva} onChange={(v) => cambiarEmergencia("supervivencia", { selva: v })} />
          </GrupoEquipo>
          <GrupoEquipo titulo="Chalecos (J/)">
            <Tilde etiqueta="Con luz" valor={plan.emergencia.chalecos.luz} onChange={(v) => cambiarEmergencia("chalecos", { luz: v })} />
            <Tilde etiqueta="Fluorescencia" valor={plan.emergencia.chalecos.fluorescencia} onChange={(v) => cambiarEmergencia("chalecos", { fluorescencia: v })} />
            <Tilde etiqueta="Radio UHF" valor={plan.emergencia.chalecos.uhf} onChange={(v) => cambiarEmergencia("chalecos", { uhf: v })} />
            <Tilde etiqueta="Radio VHF" valor={plan.emergencia.chalecos.vhf} onChange={(v) => cambiarEmergencia("chalecos", { vhf: v })} />
          </GrupoEquipo>
        </div>
        <GrupoEquipo titulo="Botes neumáticos (D/)">
          <div className="grid w-full gap-3 sm:grid-cols-4">
            <Campo etiqueta="Cantidad">
              <Numero valor={plan.emergencia.botes.cantidad} min={0} onChange={(v) => cambiarEmergencia("botes", { cantidad: Math.round(v) })} />
            </Campo>
            <Campo etiqueta="Capacidad total (personas)">
              <Numero valor={plan.emergencia.botes.capacidad} min={0} onChange={(v) => cambiarEmergencia("botes", { capacidad: Math.round(v) })} />
            </Campo>
            <Campo etiqueta="Color">
              <input
                value={plan.emergencia.botes.color}
                onChange={(e) => cambiarEmergencia("botes", { color: e.target.value.toUpperCase() })}
                className={ENTRADA}
              />
            </Campo>
            <Campo etiqueta="Cubierta">
              <Tilde etiqueta="Con cubierta" valor={plan.emergencia.botes.cubierta} onChange={(v) => cambiarEmergencia("botes", { cubierta: v })} />
            </Campo>
          </div>
        </GrupoEquipo>
      </Bloque>

      {/* 7. Plan OACI y PDF */}
      <Bloque numero={7} titulo="Plan de vuelo OACI">
        {fpl ? (
          <>
            <p className="text-sm text-slate-400">
              Mensaje FPL armado con el formato del Doc 4444 de la OACI (Apéndice 2).
              {salida && !salida.icao && " La salida no tiene indicador OACI: va ZZZZ y DEP/ en la casilla 18."}
              {destino && !destino.icao && " El destino no tiene indicador OACI: va ZZZZ y DEST/ en la casilla 18."} Revisalo
              casilla por casilla antes de presentarlo: este borrador no es una presentación.
            </p>
            <pre className="overflow-x-auto rounded-md border border-trazo bg-slate-950 p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap text-ambar">
              {fpl}
            </pre>
            {casilla19 && (
              <div className="space-y-1">
                <p className="text-xs text-slate-400">Casilla 19 (información suplementaria, no se transmite):</p>
                <pre className="overflow-x-auto rounded-md border border-trazo bg-slate-950 p-3 font-mono text-sm whitespace-pre-wrap text-slate-300">
                  {casilla19}
                </pre>
              </div>
            )}
            {faltan.length > 0 && <p className="text-sm text-amber-300">Faltan datos: {faltan.join(", ")}.</p>}
            <div className="flex flex-wrap gap-3 print:hidden">
              <button
                type="button"
                onClick={descargarPdf}
                disabled={generando}
                className="rounded bg-cielo px-5 py-2.5 font-display text-lg font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-50"
              >
                {generando ? "Generando el PDF…" : "Descargar el plan en PDF"}
              </button>
              <BotonCopiar texto={fpl} />
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded border border-trazo px-4 py-2 text-sm text-slate-200 hover:border-cielo hover:text-cielo"
              >
                Imprimir esta página
              </button>
            </div>
            <p className="text-xs text-slate-500">
              El PDF trae el formulario de plan de vuelo completo (casillas 7 a 19, presentado por y lugar para la firma) y
              una segunda hoja con la planilla de navegación y el combustible.
            </p>
            {errorPdf && <p className="text-sm text-red-300">No se pudo generar el PDF: {errorPdf}</p>}
          </>
        ) : (
          <p className="text-sm text-slate-400">
            Cargá salida y destino (y que ningún tramo dé error) para armar el plan y descargarlo en PDF.
          </p>
        )}
      </Bloque>
    </div>
  );
}

// ---------------------------------------------------------------------------

const ENTRADA =
  "w-full rounded-md border border-trazo bg-slate-950 px-3 py-1.5 text-white placeholder:text-slate-600 focus:border-cielo focus:outline-none";

function horaMas(hhmm: string, horas: number): string {
  const min = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2)) + Math.round(horas * 60);
  const enDia = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(enDia / 60)).padStart(2, "0")}${String(enDia % 60).padStart(2, "0")}${min >= 1440 ? " (+1 día)" : ""}`;
}

function Bloque({
  numero,
  titulo,
  className = "",
  children,
}: {
  numero: number;
  titulo: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`space-y-4 ${className}`}>
      <h2 className="flex items-baseline gap-3 text-2xl font-bold text-white">
        <span className="font-mono text-base text-ambar">{numero}</span>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-sm text-slate-300">{etiqueta}</span>
      {children}
      {ayuda && <span className="block text-xs text-slate-500">{ayuda}</span>}
    </label>
  );
}

function Etiqueta({ children }: { children: React.ReactNode }) {
  return <span className="rounded border border-trazo px-1.5 py-0.5 text-xs text-slate-300">{children}</span>;
}

function GrupoEquipo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-md border border-trazo p-3">
      <legend className="px-1 text-sm text-slate-300">{titulo}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">{children}</div>
    </fieldset>
  );
}

function Tilde({ etiqueta, valor, onChange }: { etiqueta: string; valor: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 py-1 text-sm text-slate-200">
      <input type="checkbox" checked={valor} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-sky-400" />
      {etiqueta}
    </label>
  );
}

/** Campo numérico que deja borrar y escribir sin saltar a 0 en el medio. */
function Numero({
  valor,
  onChange,
  min,
  max,
}: {
  valor: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  const [texto, setTexto] = useState(String(valor));
  const [previo, setPrevio] = useState(valor);
  if (valor !== previo) {
    setPrevio(valor);
    if (Number(texto.replace(",", ".")) !== valor) setTexto(String(valor));
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      value={texto}
      onChange={(e) => {
        setTexto(e.target.value);
        const n = Number(e.target.value.replace(",", "."));
        if (e.target.value.trim() !== "" && Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max)) {
          onChange(n);
        }
      }}
      onBlur={() => setTexto(String(valor))}
      className={`${ENTRADA} font-mono`}
    />
  );
}

function BotonChico({
  onClick,
  deshabilitado,
  etiqueta,
  children,
}: {
  onClick: () => void;
  deshabilitado?: boolean;
  etiqueta: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deshabilitado}
      aria-label={etiqueta}
      title={etiqueta}
      className="h-8 w-8 rounded border border-trazo text-slate-300 hover:border-cielo hover:text-cielo disabled:opacity-30 disabled:hover:border-trazo disabled:hover:text-slate-300"
    >
      {children}
    </button>
  );
}

function DatoTramo({ nombre, valor, destacado }: { nombre: string; valor: string; destacado?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-slate-400">{nombre}</dt>
      <dd className={`font-mono ${destacado ? "text-lg font-semibold text-ambar" : "text-white"}`}>{valor}</dd>
    </div>
  );
}

function FilaCombustible({ nombre, litros }: { nombre: string; litros: number | null }) {
  return (
    <tr className="text-slate-300">
      <td>{nombre}</td>
      <td className="text-right font-mono">{litros != null ? `${litros.toFixed(1)} L` : "—"}</td>
    </tr>
  );
}

/** Normaliza para buscar sin tildes ni mayúsculas. */
const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();

function AgregarAerodromo({
  aerodromos,
  onAgregar,
}: {
  aerodromos: OpcionAerodromo[];
  onAgregar: (a: OpcionAerodromo) => void;
}) {
  const [texto, setTexto] = useState("");
  const buscado = normal(texto.trim());
  // Coincidencia exacta por OACI o designador local; si no, el primero cuyo nombre contenga lo escrito.
  const elegido =
    buscado.length >= 3
      ? (aerodromos.find((a) => a.icao === buscado || a.local === buscado) ??
        (buscado.length >= 4 ? aerodromos.find((a) => normal(a.nombre).includes(buscado)) : undefined))
      : undefined;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (elegido) {
          onAgregar(elegido);
          setTexto("");
        }
      }}
      className="space-y-2 rounded-md border border-trazo p-4"
    >
      <h3 className="font-semibold text-white">Aeródromo</h3>
      <div className="flex gap-2">
        <input
          list="lista-aerodromos"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="OACI, designador o nombre: SADF, SJA…"
          aria-label="Aeródromo"
          className={ENTRADA}
        />
        <datalist id="lista-aerodromos">
          {aerodromos.map((a) => (
            <option key={a.id} value={a.id}>
              {[a.icao && a.local && a.local !== a.icao ? a.local : null, a.nombre, a.controlado === false ? "no controlado" : null]
                .filter(Boolean)
                .join(" · ")}
            </option>
          ))}
        </datalist>
        <button
          type="submit"
          disabled={!elegido}
          className="shrink-0 rounded-md bg-cielo px-4 font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-40"
        >
          Sumar
        </button>
      </div>
      <p className="text-xs text-slate-500">
        {elegido ? (
          <>
            <span className="font-mono text-slate-300">{elegido.icao ?? elegido.local}</span> {elegido.nombre}
            {elegido.controlado === false && " · no controlado"}
            {elegido.controlado === true && " · controlado"}
            {!elegido.icao && " · sin indicador OACI (va ZZZZ)"}
            {elegido.agroaereo && " · uso agroaéreo"}
          </>
        ) : buscado.length >= 3 ? (
          "No lo encuentro en el MADHEL: cargalo por coordenadas."
        ) : (
          `${aerodromos.length} aeródromos del MADHEL de la ANAC (sin los cerrados).`
        )}
      </p>
    </form>
  );
}

function AgregarCoordenada({ onAgregar }: { onAgregar: (p: Punto) => void }) {
  const [nombre, setNombre] = useState("");
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const vLat = leerCoordenada(lat, "lat");
  const vLon = leerCoordenada(lon, "lon");
  const valido = nombre.trim() !== "" && vLat != null && vLon != null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!valido) return;
        onAgregar({ icao: null, nombre: nombre.trim(), lat: vLat, lon: vLon });
        setNombre("");
        setLat("");
        setLon("");
      }}
      className="space-y-2 rounded-md border border-trazo p-4"
    >
      <h3 className="font-semibold text-white">Punto por coordenadas</h3>
      <div className="grid gap-2 sm:grid-cols-[1.3fr_1fr_1fr_auto]">
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre"
          aria-label="Nombre del punto"
          className={ENTRADA}
        />
        <input
          value={lat}
          onChange={(e) => setLat(e.target.value)}
          placeholder="34 30 S"
          aria-label="Latitud"
          className={`${ENTRADA} font-mono`}
        />
        <input
          value={lon}
          onChange={(e) => setLon(e.target.value)}
          placeholder="058 30 W"
          aria-label="Longitud"
          className={`${ENTRADA} font-mono`}
        />
        <button
          type="submit"
          disabled={!valido}
          className="rounded-md bg-cielo px-4 py-1.5 font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-40"
        >
          Sumar
        </button>
      </div>
      <p className="text-xs text-slate-500">
        {(lat && vLat == null) || (lon && vLon == null)
          ? "No entiendo la coordenada. Probá con 34 30 S, 3430S o -34.5."
          : vLat != null && vLon != null
            ? coordenadaLegible({ lat: vLat, lon: vLon })
            : "Grados y minutos (34 30 S), formato OACI (3430S) o decimal (-34.5)."}
      </p>
    </form>
  );
}

function BotonCopiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setCopiado(true);
          setTimeout(() => setCopiado(false), 2000);
        } catch {
          setCopiado(false);
        }
      }}
      className="rounded border border-trazo px-4 py-2 text-sm text-slate-200 hover:border-cielo hover:text-cielo"
    >
      {copiado ? "Copiado" : "Copiar el mensaje"}
    </button>
  );
}
