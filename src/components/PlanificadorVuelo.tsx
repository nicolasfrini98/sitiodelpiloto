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
  textoPlanOaci,
  type Plan,
  type Punto,
  type Tramo,
} from "@/lib/navegacion";

type OpcionAerodromo = { icao: string; nombre: string; lat: number; lon: number };

const CLAVE = "sitiodelpiloto:plan-de-vuelo:v1";

// Valores de ejemplo para que la tabla no arranque vacía. No son de ninguna aeronave en particular.
const PLAN_INICIAL: Plan = {
  aeronave: { matricula: "", tipo: "", estela: "L", equipo: "S/C", tasKt: 95, consumoLh: 25, combustibleL: 90 },
  puntos: [],
  tramos: [],
  declinacion: 0,
  eobt: "",
  fecha: "",
  nocturno: false,
  rodajeL: 3,
  extraL: 0,
  alternativa: "",
  personas: 1,
  observaciones: "",
};

const TRAMO_VACIO: Tramo = { altitudFt: 3500, vientoDir: 0, vientoKt: 0 };

/** Ajusta la lista de tramos a la cantidad de puntos, copiando el último tramo para los nuevos. */
function acomodarTramos(puntos: Punto[], tramos: Tramo[]): Tramo[] {
  const n = Math.max(0, puntos.length - 1);
  const salida = tramos.slice(0, n);
  while (salida.length < n) salida.push({ ...(salida[salida.length - 1] ?? TRAMO_VACIO) });
  return salida;
}

function leerGuardado(): Plan | null {
  try {
    const crudo = window.localStorage.getItem(CLAVE);
    if (!crudo) return null;
    const p = JSON.parse(crudo) as Partial<Plan>;
    if (!p || !Array.isArray(p.puntos) || !p.aeronave) return null;
    return { ...PLAN_INICIAL, ...p, aeronave: { ...PLAN_INICIAL.aeronave, ...p.aeronave } } as Plan;
  } catch {
    return null;
  }
}

export function PlanificadorVuelo({ aerodromos }: { aerodromos: OpcionAerodromo[] }) {
  const router = useRouter();
  const [plan, setPlan] = useState<Plan>(PLAN_INICIAL);
  const [cargado, setCargado] = useState(false);
  const porIcao = useMemo(() => new Map(aerodromos.map((a) => [a.icao, a])), [aerodromos]);

  // Al montar: lo guardado en el navegador, o la ruta del enlace compartido (?ruta=SADF,SAZM).
  useEffect(() => {
    const guardado = leerGuardado();
    const rutaUrl = (new URLSearchParams(window.location.search).get("ruta") ?? "")
      .split(",")
      .map((s) => porIcao.get(s.trim().toUpperCase()))
      .filter((a): a is OpcionAerodromo => a != null)
      .map((a): Punto => ({ icao: a.icao, nombre: a.nombre, lat: a.lat, lon: a.lon }));
    let inicial = guardado ?? PLAN_INICIAL;
    const rutaGuardada = inicial.puntos.filter((p) => p.icao).map((p) => p.icao).join(",");
    if (rutaUrl.length >= 1 && rutaUrl.map((p) => p.icao).join(",") !== rutaGuardada) {
      inicial = { ...inicial, puntos: rutaUrl, tramos: acomodarTramos(rutaUrl, inicial.tramos) };
    }
    if (!inicial.fecha) inicial = { ...inicial, fecha: new Date().toISOString().slice(0, 10) };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el cliente
    setPlan(inicial);
    setCargado(true);
  }, [porIcao]);

  // Guardar en el navegador y llevar los aeródromos de la ruta a la URL (para el tiempo en ruta).
  const rutaIcao = plan.puntos.filter((p) => p.icao).map((p) => p.icao).join(",");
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
    if (!cargado || rutaPrevia.current === rutaIcao) return;
    const actual = new URLSearchParams(window.location.search).get("ruta") ?? "";
    rutaPrevia.current = rutaIcao;
    if (actual === rutaIcao) return;
    router.replace(rutaIcao ? `/plan-de-vuelo?ruta=${rutaIcao}` : "/plan-de-vuelo", { scroll: false });
  }, [rutaIcao, cargado, router]);

  const calculo = useMemo(() => calcularPlan(plan), [plan]);
  const fpl = useMemo(() => textoPlanOaci(plan, calculo), [plan, calculo]);

  const cambiar = (parcial: Partial<Plan>) => setPlan((p) => ({ ...p, ...parcial }));
  const cambiarAeronave = (parcial: Partial<Plan["aeronave"]>) =>
    setPlan((p) => ({ ...p, aeronave: { ...p.aeronave, ...parcial } }));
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

  const sobra = calculo.requeridoL != null ? plan.aeronave.combustibleL - calculo.requeridoL : null;

  return (
    <div className="space-y-10">
      {/* 1. Aeronave */}
      <Bloque numero={1} titulo="Aeronave" className="print:hidden">
        <p className="text-sm text-slate-400">
          Los valores que aparecen son de ejemplo: cargá los del manual de vuelo (POH/AFM) de tu aeronave para la altitud
          y la potencia de crucero que vas a usar.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo etiqueta="Matrícula" ayuda="Sin guion, ej. LVABC">
            <input
              value={plan.aeronave.matricula}
              onChange={(e) => cambiarAeronave({ matricula: e.target.value.toUpperCase() })}
              placeholder="LVABC"
              className={ENTRADA}
            />
          </Campo>
          <Campo etiqueta="Tipo (OACI)" ayuda="Doc 8643, ej. C152, PA18">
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
            <Numero valor={plan.aeronave.consumoLh} min={0} paso={0.5} onChange={(v) => cambiarAeronave({ consumoLh: v })} />
          </Campo>
          <Campo etiqueta="Combustible utilizable a bordo (L)">
            <Numero valor={plan.aeronave.combustibleL} min={0} onChange={(v) => cambiarAeronave({ combustibleL: v })} />
          </Campo>
          <Campo etiqueta="Personas a bordo">
            <Numero valor={plan.personas} min={0} onChange={(v) => cambiar({ personas: Math.round(v) })} />
          </Campo>
        </div>
      </Bloque>

      {/* 2. Ruta */}
      <Bloque numero={2} titulo="Ruta" className="print:hidden">
        <p className="text-sm text-slate-400">
          Sumá la salida, los puntos de notificación o de giro y el destino, en orden. Podés elegir uno de los aeródromos
          con METAR o cargar un punto por coordenadas (lo sacás de la carta).
        </p>
        {plan.puntos.length > 0 && (
          <ol className="divide-y divide-trazo overflow-hidden rounded-md border border-trazo bg-slate-900/60">
            {plan.puntos.map((p, i) => (
              <li key={`${i}-${p.nombre}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="w-16 shrink-0 text-xs text-slate-500">
                  {i === 0 ? "Salida" : i === plan.puntos.length - 1 ? "Destino" : `Punto ${i}`}
                </span>
                <span className="font-mono font-semibold text-ambar">{p.icao ?? "—"}</span>
                <span className="min-w-0 flex-1 truncate text-white">{p.nombre}</span>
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
          <AgregarAerodromo
            aerodromos={aerodromos}
            onAgregar={(a) => cambiarPuntos([...plan.puntos, { icao: a.icao, nombre: a.nombre, lat: a.lat, lon: a.lon }])}
          />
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
          <Campo etiqueta="Fecha (UTC)">
            <input type="date" value={plan.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} className={ENTRADA} />
          </Campo>
          <Campo etiqueta="Fuera de calzos (EOBT, UTC)" ayuda="HHMM. Hora local + 3 = UTC">
            <input
              value={plan.eobt}
              inputMode="numeric"
              maxLength={4}
              placeholder="1400"
              onChange={(e) => cambiar({ eobt: e.target.value.replace(/\D/g, "").slice(0, 4) })}
              className={ENTRADA}
            />
          </Campo>
          <Campo etiqueta="Declinación magnética (°)" ayuda="Este +, Oeste −. Sacala de la carta: en Argentina es Oeste">
            <Numero valor={plan.declinacion} min={-30} max={30} paso={0.5} onChange={(v) => cambiar({ declinacion: v })} />
          </Campo>
          <Campo etiqueta="Alternativa (ICAO)">
            <input
              value={plan.alternativa}
              maxLength={4}
              onChange={(e) => cambiar({ alternativa: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
              className={ENTRADA}
            />
          </Campo>
          <Campo etiqueta="Rodaje y despegue (L)">
            <Numero valor={plan.rodajeL} min={0} onChange={(v) => cambiar({ rodajeL: v })} />
          </Campo>
          <Campo etiqueta="Combustible extra (L)" ayuda="Contingencia, alternativa, espera">
            <Numero valor={plan.extraL} min={0} onChange={(v) => cambiar({ extraL: v })} />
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
          <Campo etiqueta="Observaciones (RMK)">
            <input
              value={plan.observaciones}
              onChange={(e) => cambiar({ observaciones: e.target.value })}
              className={ENTRADA}
            />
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
                <li key={i} className="rounded-md border border-trazo bg-slate-900/60 p-4 break-inside-avoid">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-sm text-slate-500">Tramo {i + 1}</span>
                    <h3 className="font-semibold text-white">
                      {t.desde.icao ?? t.desde.nombre} → {t.hasta.icao ?? t.hasta.nombre}
                    </h3>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-3 sm:max-w-md print:hidden">
                    <Campo etiqueta="Altitud (ft)">
                      <Numero
                        valor={plan.tramos[i].altitudFt}
                        min={0}
                        paso={500}
                        onChange={(v) => cambiarTramo(i, { altitudFt: v })}
                      />
                    </Campo>
                    <Campo etiqueta="Viento de (°V)">
                      <Numero
                        valor={plan.tramos[i].vientoDir}
                        min={0}
                        max={360}
                        paso={10}
                        onChange={(v) => cambiarTramo(i, { vientoDir: v })}
                      />
                    </Campo>
                    <Campo etiqueta="Viento (kt)">
                      <Numero
                        valor={plan.tramos[i].vientoKt}
                        min={0}
                        onChange={(v) => cambiarTramo(i, { vientoKt: v })}
                      />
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
                      {Math.abs(t.viento.correccion).toFixed(0)}° · combustible del tramo{" "}
                      {t.combustibleL!.toFixed(1)} L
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
              <DatoTramo nombre="Tiempo en ruta (EET)" valor={calculo.ete != null ? formatoDuracion(calculo.ete) : "—"} destacado />
              <DatoTramo
                nombre="Llegada estimada"
                valor={
                  calculo.ete != null && /^\d{4}$/.test(plan.eobt)
                    ? `${horaMas(plan.eobt, calculo.ete)}Z`
                    : "Cargá la EOBT"
                }
              />
              <DatoTramo
                nombre="Autonomía (casilla 19 E/)"
                valor={calculo.autonomia != null ? `${formatoDuracion(calculo.autonomia)} (${formatoHhmm(calculo.autonomia)})` : "—"}
              />
            </dl>
            <div className="rounded-md border border-trazo bg-slate-900/60 p-4">
              <table className="w-full text-sm">
                <tbody className="[&_td]:py-1">
                  <FilaCombustible nombre="Rodaje y despegue" litros={plan.rodajeL} />
                  <FilaCombustible nombre="En ruta" litros={calculo.enRutaL} />
                  <FilaCombustible nombre="Extra" litros={plan.extraL} />
                  <FilaCombustible nombre={`Reserva final (${calculo.reservaMin} min, RAAC 91.151)`} litros={calculo.reservaL} />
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
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded border border-trazo px-4 py-2 text-sm text-slate-200 hover:border-cielo hover:text-cielo print:hidden"
          >
            Imprimir la planilla
          </button>
        </Bloque>
      )}

      {/* 6. Plan OACI */}
      {calculo.tramos.length > 0 && (
        <Bloque numero={6} titulo="Borrador del plan de vuelo OACI">
          {fpl ? (
            <>
              <p className="text-sm text-slate-400">
                Mensaje FPL armado con el formato del Doc 4444 de la OACI (Apéndice 2), reglas de vuelo V y tipo de vuelo
                G (aviación general). Los puntos intermedios van como coordenadas. Revisalo casilla por casilla antes de
                presentarlo en la oficina ARO-AIS o por el medio que corresponda: este borrador no es una presentación.
              </p>
              <pre className="overflow-x-auto rounded-md border border-trazo bg-slate-950 p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap text-ambar">
                {fpl}
              </pre>
              <BotonCopiar texto={fpl} />
              {(!plan.aeronave.matricula || !plan.aeronave.tipo || !/^\d{4}$/.test(plan.eobt)) && (
                <p className="text-sm text-amber-300">
                  Faltan datos: {[!plan.aeronave.matricula && "matrícula", !plan.aeronave.tipo && "tipo de aeronave", !/^\d{4}$/.test(plan.eobt) && "EOBT"]
                    .filter(Boolean)
                    .join(", ")}
                  .
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-400">Completá los tramos sin errores para armar el borrador.</p>
          )}
        </Bloque>
      )}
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

/** Campo numérico que deja borrar y escribir sin saltar a 0 en el medio. */
function Numero({
  valor,
  onChange,
  min,
  max,
  paso = 1,
}: {
  valor: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  paso?: number;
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
      data-paso={paso}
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

function AgregarAerodromo({
  aerodromos,
  onAgregar,
}: {
  aerodromos: OpcionAerodromo[];
  onAgregar: (a: OpcionAerodromo) => void;
}) {
  const [texto, setTexto] = useState("");
  const codigo = texto.trim().toUpperCase().slice(0, 4);
  const elegido = aerodromos.find((a) => a.icao === codigo);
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
          placeholder="ICAO o nombre, ej. SADF"
          aria-label="Aeródromo"
          className={ENTRADA}
        />
        <datalist id="lista-aerodromos">
          {aerodromos.map((a) => (
            <option key={a.icao} value={a.icao}>
              {a.nombre}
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
        {elegido
          ? elegido.nombre
          : codigo.length === 4
            ? "No está en la lista de aeródromos con METAR: cargalo por coordenadas."
            : "Solo los aeródromos que publican METAR. Para el resto, usá coordenadas."}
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
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre" aria-label="Nombre del punto" className={ENTRADA} />
        <input value={lat} onChange={(e) => setLat(e.target.value)} placeholder="34 30 S" aria-label="Latitud" className={`${ENTRADA} font-mono`} />
        <input value={lon} onChange={(e) => setLon(e.target.value)} placeholder="058 30 W" aria-label="Longitud" className={`${ENTRADA} font-mono`} />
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
      className="rounded border border-trazo px-4 py-2 text-sm text-slate-200 hover:border-cielo hover:text-cielo print:hidden"
    >
      {copiado ? "Copiado" : "Copiar el mensaje"}
    </button>
  );
}
