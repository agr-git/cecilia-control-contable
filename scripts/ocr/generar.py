"""R9 · Recibos ficticios para ajustar y medir el lector local (scripts/ocr/leer.py), con sus valores esperados.

Uso: python3 -I scripts/ocr/generar.py <carpeta>
Deja en la carpeta un PNG por recibo y esperado.json con lo que debe leerse de cada uno (en centavos, como lo guarda
la plataforma). Tres clases: tirilla de caja, recibo de caja menor escrito a máquina y cuenta de cobro; cada una con
fuentes distintas, giro leve, ruido y un poco de desenfoque. Todo es ficticio y determinista (semilla fija).
"""

import glob
import json
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FUENTES = [
    "DejaVuSansMono.ttf", "LiberationMono-Regular.ttf", "DejaVuSans.ttf", "FreeSerif.ttf", "LiberationSans-Regular.ttf",
]


def fuente(nombre, tamano):
    for ruta in glob.glob(f"/usr/share/fonts/**/{nombre}", recursive=True):
        return ImageFont.truetype(ruta, tamano)
    return ImageFont.load_default(size=tamano)


def miles(pesos):
    return f"{pesos:,}".replace(",", ".")


PROVEEDORES = [
    ("PAPELERIA EL LAPIZ", "900555123", "4"),
    ("FERRETERIA LA TUERCA", "900555124", "1"),
    ("DROGUERIA LA ESQUINA", "900555125", "9"),
    ("MISCELANEA SAN JORGE", "900555126", "7"),
]
COSAS = [("Resma papel carta", 18600), ("Lapiceros negros", 1400), ("Chazos plasticos", 300), ("Tornillos 2 pulg", 250),
         ("Cinta de enmascarar", 4500), ("Alcohol antiseptico", 8900), ("Guantes de nitrilo", 15900), ("Bolsas resellables", 6200)]
PERSONAS = [("Jorge Enrique Quintero Ruiz", "79456123"), ("Maria Fernanda Ospina Gil", "30123456"), ("Luis Alberto Henao Rios", "10234567")]
FORMAS = ["EFECTIVO", "TRANSFERENCIA", "TARJETA"]


def tirilla(azar, k):
    nombre, nit, dv = azar.choice(PROVEEDORES)
    numero = f"{azar.randint(1000, 99999):06d}"
    dia = azar.randint(1, 28)
    renglones = []
    for cosa, precio in azar.sample(COSAS, 3):
        cantidad = azar.randint(1, 6)
        renglones.append((cosa, cantidad, cantidad * precio))
    total = sum(v for _, _, v in renglones)
    iva = round(total * 19 / 119)
    forma = azar.choice(FORMAS)
    lineas = [nombre, f"NIT {nit[:3]}.{nit[3:6]}.{nit[6:]}-{dv}", "Manizales - Caldas", f"RECIBO DE CAJA No. {numero}",
              f"Fecha: {dia:02d}/10/2026  Hora {azar.randint(8, 20)}:{azar.randint(10, 59)}", "-" * 30]
    lineas += [f"{c[:18]:<18} {q:>2} {miles(v):>9}" for c, q, v in renglones]
    lineas += ["-" * 30, f"SUBTOTAL {miles(total - iva):>20}", f"IVA 19% {miles(iva):>21}", f"TOTAL A PAGAR {miles(total):>15}", f"Forma de pago: {forma}", "Gracias por su compra"]
    esperado = {"proveedor_identificacion": f"{nit}-{dv}", "numero": numero, "fecha": f"2026-10-{dia:02d}", "valor": str(total * 100), "iva": str(iva * 100), "forma_pago": forma.lower()}
    return lineas, esperado, 26, 560


def caja_menor(azar, k):
    nombre, nit, dv = azar.choice(PROVEEDORES)
    numero = f"CM-{azar.randint(100, 999)}"
    dia = azar.randint(1, 28)
    cosa, precio = azar.choice(COSAS)
    total = precio * azar.randint(2, 9)
    lineas = ["RECIBO DE CAJA MENOR", f"N° {numero}", f"Fecha: 2026-10-{dia:02d}", f"Pagado a: {nombre.title()}", f"NIT {nit}-{dv}",
              f"Por concepto de: {cosa}", f"VALOR A PAGAR $ {miles(total)}", "Forma de pago: efectivo", "Firma: ____________"]
    esperado = {"proveedor_identificacion": f"{nit}-{dv}", "numero": numero, "fecha": f"2026-10-{dia:02d}", "valor": str(total * 100), "forma_pago": "efectivo"}
    return lineas, esperado, 30, 820


def cuenta_de_cobro(azar, k):
    persona, cedula = azar.choice(PERSONAS)
    numero = f"CC-{azar.randint(10, 99):03d}"
    dia = azar.randint(1, 28)
    total = azar.choice([90000, 120000, 180000, 240000, 60000])
    lineas = [f"CUENTA DE COBRO N° {numero}", f"Manizales, {dia} de octubre de 2026 ({dia:02d}/10/2026)", persona,
              f"C.C. {int(cedula):,}".replace(",", "."), "Debe a: Restaurantes Cecilia S.A.S.", "Por concepto de: Mantenimiento de la campana",
              f"LA SUMA DE: $ {miles(total)}", "Pago por transferencia", "No soy responsable de IVA"]
    esperado = {"proveedor_identificacion": cedula, "numero": numero, "fecha": f"2026-10-{dia:02d}", "valor": str(total * 100), "forma_pago": "transferencia"}
    return lineas, esperado, 30, 900


def dibujar(lineas, tamano, ancho, nombre_fuente, azar):
    letra = fuente(nombre_fuente, tamano)
    alto = 60 + int(len(lineas) * tamano * 1.55)
    papel = Image.new("L", (ancho, alto), 250)
    lapiz = ImageDraw.Draw(papel)
    y = 30
    for linea in lineas:
        lapiz.text((24 + azar.randint(0, 4), y), linea, fill=azar.randint(10, 50), font=letra)
        y += int(tamano * 1.55)
    for _ in range(ancho * alto // 400):  # ruido: puntos sueltos
        papel.putpixel((azar.randrange(ancho), azar.randrange(alto)), azar.randint(120, 200))
    papel = papel.rotate(azar.uniform(-2.0, 2.0), resample=Image.BICUBIC, expand=True, fillcolor=245)
    return papel.filter(ImageFilter.GaussianBlur(azar.uniform(0.3, 0.8)))


def foto_del_demo(ruta):
    """La foto legible del demo (R9): un recibo de la ferretería que sube Cable y lee el lector local, sin llave."""
    azar = random.Random(731)
    lineas = ["FERRETERIA LA TUERCA", "NIT 900.555.124-1", "Manizales - Caldas", "RECIBO DE CAJA No. 000731",
              "Fecha: 16/10/2026  Hora 11:20", "-" * 30, f"{'Cinta de enmascarar':<18}  2 {miles(9000):>9}",
              f"{'Guantes de nitrilo':<18}  1 {miles(15900):>9}", "-" * 30, f"SUBTOTAL {miles(20924):>20}", f"IVA 19% {miles(3976):>21}",
              f"TOTAL A PAGAR {miles(24900):>15}", "Forma de pago: EFECTIVO", "Gracias por su compra"]
    dibujar(lineas, 26, 560, "DejaVuSansMono.ttf", azar).save(ruta)


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--demo":
        foto_del_demo(sys.argv[2])
        return 0
    if len(sys.argv) != 2:
        print("uso: generar.py <carpeta> | generar.py --demo <archivo.png>", file=sys.stderr)
        return 2
    carpeta = sys.argv[1]
    os.makedirs(carpeta, exist_ok=True)
    azar = random.Random(20261123)
    esperados = []
    for k in range(12):
        clase, hacer = [("tirilla", tirilla), ("caja_menor", caja_menor), ("cuenta_de_cobro", cuenta_de_cobro)][k % 3]
        lineas, esperado, tamano, ancho = hacer(azar, k)
        imagen = dibujar(lineas, tamano, ancho, FUENTES[k % len(FUENTES)], azar)
        archivo = f"{k:02d}-{clase}.png"
        imagen.save(os.path.join(carpeta, archivo))
        esperados.append({"archivo": archivo, "clase": clase, "datos": esperado})
    with open(os.path.join(carpeta, "esperado.json"), "w", encoding="utf-8") as f:
        json.dump(esperados, f, ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
