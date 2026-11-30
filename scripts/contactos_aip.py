"""
Extrae los datos de contacto del prestador de los servicios de navegación aérea (EANA: ARO-AIS, TWR, MET)
de la casilla AD 2.2 ítem 6 de cada aeródromo del AIP Argentina y los guarda en src/data/contactos-aip.json.
Es el teléfono y el correo de la oficina ARO-AIS, donde se presenta el plan de vuelo.

Fuente: https://ais.anac.gob.ar/aip (pestaña AD), los mismos PDF "XXXX-AD-2.0 Datos del AD" que usa
scripts/frecuencias_aip.py (edición vigente).

Uso (una vez por ciclo AIRAC, junto con `npm run frecuencias`):
    python -m pip install pymupdf
    python scripts/contactos_aip.py

Revisá el diff antes de commitear: el texto viene de una tabla en PDF.
"""

import datetime as dt
import json
import re
import sys
from pathlib import Path

import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parent))
from frecuencias_aip import BASE, bajar, ediciones_ad20, limpiar  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "src" / "data" / "contactos-aip.json"

# El AIP es bilingüe: "texto en castellano / English text". La versión en inglés empieza con el nombre
# de EANA en inglés; a veces está en el mismo renglón que el nombre en castellano y los datos van después.
INGLES = re.compile(r"[/.,-]?\s*Argentine\s+Air\s+Navigation\s+Company\s*")
# Lo que se cuela de los ítems que siguen en la tabla.
SOBRANTE = re.compile(r"\s(Explotador, teléfono|7 Tipos de tránsito).*$", re.S)
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
TELEFONO = re.compile(r"\(\+?\d[\d\s]*\)\s*\d[\d\s-]{5,}\d")


# Rótulo de la celda (en inglés, la última línea del rótulo bilingüe) y fin de la casilla 6 (ítem 7).
ROTULO_ANSP = re.compile(r"Air Navigation Service Provider \(ANSP\).*?website\s*\n(.+?)\n\s*7\s*\n", re.S)


def celda_ansp(doc) -> str | None:
    """
    Texto de la celda 'Prestador de los Servicios de Navegación Aérea (ANSP)' de AD 2.2, leído del texto
    de la página (find_tables de pymupdf se cae con algunos PDF del AIP).
    """
    for p in doc:
        t = p.get_text()
        if "AD 2.2" not in t or "ANSP" not in t:
            continue
        m = ROTULO_ANSP.search(t)
        if m:
            return limpiar(m.group(1))
    return None


def solo_castellano(celda: str) -> str:
    texto = SOBRANTE.sub("", celda)
    partes = INGLES.split(texto, maxsplit=1)
    antes = partes[0].strip()
    if len(partes) == 2 and not (EMAIL.search(antes) or TELEFONO.search(antes)):
        # "Empresa Argentina de Navegación Aérea (EANA S.A) / Argentine Air Navigation Company (EANA S.A)-ARO AIS …":
        # los datos están después del nombre en inglés; sacamos ese nombre y nos quedamos con los datos.
        despues = re.sub(r"^\(EANA[^)]*\)\s*[-.,]?\s*", "", partes[1].strip())
        antes = f"{antes.rstrip(' /')} {despues}".strip()
    return antes.strip().rstrip("/").strip()


def extraer(pdf: bytes) -> dict | None:
    doc = pymupdf.open(stream=pdf, filetype="pdf")
    celda = celda_ansp(doc)
    if not celda:
        return None
    castellano = solo_castellano(celda)
    return {
        "texto": castellano,
        "emails": sorted(set(EMAIL.findall(castellano))),
        "telefonos": [re.sub(r"\s+", " ", t).strip() for t in TELEFONO.findall(castellano)],
    }


def main():
    ediciones = ediciones_ad20()
    print(f"{len(ediciones)} aeródromos en el AIP", file=sys.stderr)
    aerodromos, errores = {}, {}
    for icao, ed in sorted(ediciones.items()):
        try:
            datos = extraer(bajar(ed["url"]))
            if not datos:
                errores[icao] = "No se encontró el prestador ANSP en AD 2.2"
                continue
            aerodromos[icao] = {
                "documento": f"AIP Argentina, {icao} AD 2.2 ítem 6 (edición {ed['edicion']}, vigente desde {ed['vigencia'].isoformat()})",
                "url": ed["url"],
                **datos,
            }
            print(f"{icao}: {datos['texto'][:90]}", file=sys.stderr)
        except Exception as e:  # noqa: BLE001 — se registra y se sigue con el próximo
            errores[icao] = str(e)
    SALIDA.write_text(
        json.dumps(
            {"extraido": dt.date.today().isoformat(), "fuente": f"{BASE}/aip", "aerodromos": aerodromos, "errores": errores},
            ensure_ascii=False,
            indent=1,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"Listo: {len(aerodromos)} aeródromos, {len(errores)} con error → {SALIDA}", file=sys.stderr)


if __name__ == "__main__":
    main()
