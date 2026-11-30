import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Hace } from "@/components/Hace";
import { PlanificadorVuelo, type OpcionAerodromo } from "@/components/PlanificadorVuelo";
import { aerodromos, buscarAerodromo } from "@/lib/aerodromos";
import { obtenerAerodromosMadhel } from "@/lib/anac-ais";
import { obtenerMetars, obtenerSigmetArgentina, obtenerTaf } from "@/lib/aviationweather";
import { horaZulu } from "@/lib/metar";

export const metadata: Metadata = {
  title: "Plan de vuelo",
  description:
    "Armá la planilla de navegación VFR: rumbos, triángulo de viento, tiempos, combustible con la reserva de la RAAC 91.151 y el borrador del plan de vuelo OACI.",
};

/**
 * Aeródromos para la ruta: todos los del MADHEL (controlados y no controlados) más los que publican
 * METAR y no figuran en el MADHEL con su OACI. Si el MADHEL no responde, quedan solo los de METAR.
 */
async function opcionesAerodromos(): Promise<{ opciones: OpcionAerodromo[]; error?: string }> {
  const r = await obtenerAerodromosMadhel();
  const conMetar = new Set(aerodromos.map((a) => a.icao));
  const opciones: OpcionAerodromo[] = [];
  const vistos = new Set<string>();
  if (r.ok) {
    for (const a of r.datos) {
      const id = a.icao ?? a.local;
      if (vistos.has(id)) continue;
      vistos.add(id);
      opciones.push({
        id,
        icao: a.icao,
        local: a.local,
        nombre: a.nombre,
        lat: a.lat,
        lon: a.lon,
        controlado: a.controlado,
        conMetar: a.icao != null && conMetar.has(a.icao),
        agroaereo: a.agroaereo,
      });
    }
  }
  for (const a of aerodromos) {
    if (vistos.has(a.icao)) continue;
    opciones.push({
      id: a.icao,
      icao: a.icao,
      local: null,
      nombre: a.nombre,
      lat: a.lat,
      lon: a.lon,
      controlado: null,
      conMetar: true,
      agroaereo: false,
    });
  }
  opciones.sort((a, b) => a.id.localeCompare(b.id));
  return { opciones, error: r.ok ? undefined : r.error };
}

async function Planificador() {
  const { opciones, error } = await opcionesAerodromos();
  return <PlanificadorVuelo aerodromos={opciones} errorMadhel={error} />;
}

export default function Page({ searchParams }: PageProps<"/plan-de-vuelo">) {
  return (
    <div className="space-y-12">
      <header className="space-y-3 print:hidden">
        <h1 className="text-4xl font-bold text-white sm:text-5xl">Plan de vuelo</h1>
        <p className="max-w-3xl text-slate-300">
          Armá la navegación de un vuelo VFR: cargá la aeronave y la ruta, el viento de cada tramo, y te calcula rumbos,
          velocidad sobre el suelo, tiempos, combustible con la reserva reglamentaria y el plan de vuelo OACI completo,
          listo para descargar en PDF. Sirve también para aeródromos no controlados. Se guarda en tu navegador.
        </p>
        <p className="max-w-3xl rounded-md border border-amber-500/30 bg-amber-950/20 p-3 text-sm text-amber-200">
          Es una ayuda para planificar, no reemplaza la planificación reglamentaria. Las distancias son ortodrómicas, la
          declinación la cargás vos y no se contempla ascenso ni descenso: todos los valores son aproximados. Verificá
          con las cartas, el AIP, los NOTAM y la información meteorológica oficial antes de volar.
        </p>
      </header>

      <Suspense fallback={<p className="text-sm text-slate-400">Cargando los aeródromos del MADHEL…</p>}>
        <Planificador />
      </Suspense>

      <section className="space-y-4 print:hidden">
        <h2 className="flex items-baseline gap-3 text-2xl font-bold text-white">
          <span className="font-mono text-base text-ambar">8</span>
          Tiempo en la ruta
        </h2>
        <Suspense fallback={<p className="text-sm text-slate-400">Cargando METAR y TAF de la ruta…</p>}>
          <TiempoEnRuta searchParams={searchParams} />
        </Suspense>
      </section>
    </div>
  );
}

/** METAR y TAF de los aeródromos de la ruta (los que vienen en ?ruta=) y los SIGMET vigentes. */
async function TiempoEnRuta({ searchParams }: Pick<PageProps<"/plan-de-vuelo">, "searchParams">) {
  const pedido = (await searchParams).ruta;
  const icaos = [
    ...new Set(
      (Array.isArray(pedido) ? pedido.join(",") : (pedido ?? ""))
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter((s) => buscarAerodromo(s)),
    ),
  ].slice(0, 12);

  if (icaos.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-trazo p-6 text-center text-slate-400">
        Cuando sumes aeródromos a la ruta vas a ver acá su último METAR y su TAF.
      </p>
    );
  }

  const [metars, sigmet, ...tafs] = await Promise.all([
    obtenerMetars(icaos),
    obtenerSigmetArgentina(),
    ...icaos.map((i) => (buscarAerodromo(i)?.tieneTaf ? obtenerTaf(i) : Promise.resolve(null))),
  ]);
  const porIcao = new Map(metars.ok ? metars.datos.map((m) => [m.icaoId, m]) : []);

  return (
    <div className="space-y-4">
      {!metars.ok && (
        <p className="rounded-md border border-red-500/30 bg-red-950/30 p-4 text-sm text-red-300">
          No se pudieron cargar los METAR ({metars.error}).
        </p>
      )}
      {sigmet.ok ? (
        sigmet.datos.length > 0 ? (
          <p className="rounded-md border border-amber-500/30 bg-amber-950/30 p-3 text-sm text-amber-200">
            Hay {sigmet.datos.length} SIGMET vigente{sigmet.datos.length > 1 ? "s" : ""} en las FIR argentinas.{" "}
            <Link href="/meteorologia#sigmet" className="underline underline-offset-4">
              Fijate si alguno toca tu ruta
            </Link>
            .
          </p>
        ) : (
          <p className="text-sm text-slate-400">No hay SIGMET vigentes en las FIR argentinas (según aviationweather.gov).</p>
        )
      ) : (
        <p className="text-sm text-red-300">No se pudieron cargar los SIGMET ({sigmet.error}).</p>
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {icaos.map((icao, i) => {
          const a = buscarAerodromo(icao)!;
          const m = porIcao.get(icao);
          const taf = tafs[i];
          return (
            <li key={icao} className="space-y-2 rounded-md border border-trazo bg-slate-900/60 p-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-mono text-lg font-semibold text-ambar">{icao}</span>
                <span className="text-white">{a.nombre}</span>
                <Link href={`/metar/${icao}`} className="ml-auto text-sm text-cielo underline-offset-4 hover:underline">
                  Ficha con NOTAM y frecuencias
                </Link>
              </div>
              {m ? (
                <>
                  <p className="text-xs text-slate-400">
                    {m.metarType} {horaZulu(m.obsTime)} · <Hace epoch={m.obsTime} />
                  </p>
                  <p className="font-mono text-sm break-words text-ambar">{m.rawOb}</p>
                </>
              ) : (
                metars.ok && <p className="text-sm text-slate-500">Sin METAR en las últimas 3 horas.</p>
              )}
              {taf == null ? (
                !a.tieneTaf && <p className="text-xs text-slate-500">No publica TAF.</p>
              ) : taf.ok ? (
                taf.datos ? (
                  <pre className="overflow-x-auto rounded bg-slate-950 p-2 font-mono text-xs whitespace-pre-wrap text-slate-300">
                    {taf.datos.rawTAF}
                  </pre>
                ) : (
                  <p className="text-xs text-slate-500">Sin TAF vigente.</p>
                )
              ) : (
                <p className="text-xs text-red-300">No se pudo cargar el TAF ({taf.error}).</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
