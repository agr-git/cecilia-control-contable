#!/usr/bin/env python3
"""Arma limpieza-duena.html con las partes de esta carpeta. Uso: python3 armar.py [parte1] [todo]
Revisa la sintaxis del JavaScript con `node --check` antes de guardar; si falla, no escribe nada."""
import glob, os, subprocess, sys, tempfile
aqui = os.path.dirname(os.path.abspath(__file__))
lee = lambda n: open(os.path.join(aqui, n), encoding="utf-8").read()
js = "\n".join(lee(os.path.basename(p)) for p in sorted(glob.glob(os.path.join(aqui, "[0-9][0-9]-*.js"))))
# Textos tomados del código de la versión 3 (nucleo/limites.ts y nucleo/parametros.ts), para que el «antes» sea fiel.
js = "const MODTX = " + lee("textos-mod.json") + ";\n" + "const LIM = " + lee("limites.json") + ";\nconst NOMBRES_P = " + lee("nombres.json") + ";\n" + js
with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as t:
    t.write(js)
r = subprocess.run(["node", "--check", t.name], capture_output=True, text=True)
os.unlink(t.name)
if r.returncode != 0:
    print(r.stderr); sys.exit(1)
assert "</script" not in js.lower()
# Las marcas de entrega se guardan en marcas.txt: una vez puesta, cada rearmado la conserva.
MARCAS = [("parte1", "PARTE 1 LISTA"), ("todo", "TODO LISTO"), ("contador", "CONTADOR LISTO"), ("auxiliar", "AUXILIAR LISTA"), ("colaboradora", "COLABORADORA LISTA"), ("modulos", "MODULOS LISTOS"), ("pestanas", "PESTANAS LISTAS")]
ruta_marcas = os.path.join(aqui, "marcas.txt")
puestas = set(open(ruta_marcas, encoding="utf-8").read().split()) if os.path.exists(ruta_marcas) else set()
puestas |= {k for k, _ in MARCAS if k in sys.argv}
open(ruta_marcas, "w", encoding="utf-8").write("\n".join(sorted(puestas)) + "\n")
marcas = "".join(f"<!-- {t} -->\n" for k, t in MARCAS if k in puestas)
html = f"""<!doctype html>
<html lang="es-CO">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Limpieza · pantallas de la dueña · Concurso Cecilia</title>
<!-- Maqueta de Martina, 30/11/2026. Un solo archivo, sin dependencias de internet: la fuente va incrustada.
     Se arma con maquetas/_partes/armar.py. Datos ficticios. -->
{marcas}<style>
{lee("fuente.css")}{lee("00-estilos.css")}</style>
</head>
<body>
<div id="mq" role="region" aria-label="Controles de la maqueta"></div>
<div id="escena"><div id="app" class="app"></div></div>
<div id="metro" class="app" aria-hidden="true"></div>
<button type="button" id="mq-volver" data-a="verMq" aria-label="Mostrar la barra de la maqueta">M</button>
<noscript>Esta maqueta necesita JavaScript.</noscript>
<script>
{js}
</script>
</body>
</html>
"""
salida = os.path.join(os.path.dirname(aqui), "limpieza-duena.html")
open(salida, "w", encoding="utf-8").write(html)
print("ok", salida, len(html), "bytes", marcas.strip().replace("\n", " "))
