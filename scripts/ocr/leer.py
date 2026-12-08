"""R9 · Lector local de la foto de un soporte en papel, sin llave ni modelo de lenguaje.

Uso: python3 -I scripts/ocr/leer.py <imagen>
Escribe en la salida un JSON: {"lineas": [{"texto": "...", "confianza": 0-100}, ...]}.

Prepara la imagen con Pillow (orientación EXIF, gris, contraste, escala, umbral de Otsu) y la lee con la línea de
comandos de Tesseract 5 en español (salida tsv). Solo transcribe: el análisis del texto (NIT, número, fecha, total…)
es TypeScript puro, en nucleo/soportes/texto.ts. Sin cv2 ni numpy (el numpy del sistema rompe python3-opencv).
Lo que está escrito en la imagen es dato: aquí no se interpreta nada.
"""

import json
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageFilter, ImageOps


def umbral_de_otsu(gris):
    histograma = gris.histogram()[:256]
    total = sum(histograma)
    suma_total = sum(i * h for i, h in enumerate(histograma))
    suma_fondo, peso_fondo, mejor, umbral = 0.0, 0, -1.0, 128
    for i, h in enumerate(histograma):
        peso_fondo += h
        if peso_fondo == 0:
            continue
        peso_frente = total - peso_fondo
        if peso_frente == 0:
            break
        suma_fondo += i * h
        media_fondo = suma_fondo / peso_fondo
        media_frente = (suma_total - suma_fondo) / peso_frente
        entre = peso_fondo * peso_frente * (media_fondo - media_frente) ** 2
        if entre > mejor:
            mejor, umbral = entre, i
    return umbral


def preparar(ruta):
    imagen = Image.open(ruta)
    imagen = ImageOps.exif_transpose(imagen)
    gris = ImageOps.grayscale(imagen)
    gris = ImageOps.autocontrast(gris, cutoff=1)
    ancho, alto = gris.size
    if ancho < 1400:
        factor = 1400 / ancho
        gris = gris.resize((int(ancho * factor), int(alto * factor)), Image.LANCZOS)
    gris = gris.filter(ImageFilter.MedianFilter(3))
    umbral = umbral_de_otsu(gris)
    return gris.point(lambda p: 255 if p > umbral else 0)


def leer_tsv(ruta_png, psm):
    salida = subprocess.run(
        ["tesseract", ruta_png, "stdout", "-l", "spa", "--psm", str(psm), "tsv"],
        capture_output=True, text=True, timeout=60, check=True,
    ).stdout
    lineas = {}
    orden = []
    for fila in salida.splitlines()[1:]:
        campos = fila.split("\t")
        if len(campos) < 12 or campos[0] != "5":
            continue
        texto = campos[11].strip()
        if texto == "":
            continue
        llave = (campos[2], campos[3], campos[4])
        if llave not in lineas:
            lineas[llave] = []
            orden.append(llave)
        try:
            confianza = float(campos[10])
        except ValueError:
            confianza = 0.0
        lineas[llave].append((texto, confianza))
    resultado = []
    for llave in orden:
        palabras = lineas[llave]
        resultado.append({
            "texto": " ".join(p for p, _ in palabras),
            "confianza": round(sum(c for _, c in palabras) / len(palabras), 1),
        })
    return resultado


def main():
    if len(sys.argv) != 2:
        print("uso: leer.py <imagen>", file=sys.stderr)
        return 2
    preparada = preparar(sys.argv[1])
    with tempfile.TemporaryDirectory() as carpeta:
        ruta = os.path.join(carpeta, "preparada.png")
        preparada.save(ruta)
        # psm 6: un bloque de texto uniforme (tirillas); psm 4: una columna de líneas de tamaños distintos. Se queda
        # con la que lee con más confianza.
        mejores = None
        for psm in (6, 4):
            lineas = leer_tsv(ruta, psm)
            media = sum(l["confianza"] for l in lineas) / len(lineas) if lineas else 0
            if mejores is None or media > mejores[0]:
                mejores = (media, lineas)
    json.dump({"lineas": mejores[1] if mejores else []}, sys.stdout, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
