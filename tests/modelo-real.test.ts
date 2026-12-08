// PRUEBA MANUAL. Es la única que llama al modelo de lenguaje real (la API de Claude): gasta y depende de la red.
// No corre con `pnpm verificar` ni con el recorrido: queda saltada salvo que se pida a propósito.
//   pnpm modelo-real
// Necesita ANTHROPIC_API_KEY en .env.local (y, si se quiere otro modelo, ANTHROPIC_MODEL). No toca la base.
// Comprueba lo que las demás pruebas dan por supuesto con un modelo falso: que el modelo real responde con la
// forma pedida, que lo que responde pasa la misma validación del servidor (esquema y catálogo), y que su
// redacción del resumen semanal se muestra solo si conserva las cifras.
import { config } from "dotenv";
import { beforeAll, describe, expect, it } from "vitest";
import { modeloDeClaude, MODELO_POR_DEFECTO, pedirSinFallar, type Modelo } from "../lib/modelo";
import { lineasDelResumen, ESQUEMA_JSON_DE_RESUMEN, peticionDeResumen, redaccionValida } from "../nucleo/resumen";
import { candidatosDe, ESQUEMA_JSON_DE_SUGERENCIA, peticionDeSugerencia, validarSugerencia } from "../nucleo/sugerencias";

const manual = process.env.MODELO_REAL === "1";

const CATALOGO = [
  { tipo: "cuenta", codigo: "111005", nombre: "Bancos en moneda nacional" },
  { tipo: "cuenta", codigo: "143505", nombre: "Inventario de materias primas" },
  { tipo: "cuenta", codigo: "220505", nombre: "Proveedores nacionales" },
  { tipo: "cuenta", codigo: "514525", nombre: "Mantenimiento de maquinaria y equipo" },
  { tipo: "cuenta", codigo: "519525", nombre: "Elementos de aseo" },
  { tipo: "cuenta", codigo: "519530", nombre: "Útiles, papelería y botiquín" },
  { tipo: "centro_costo", codigo: "CC-01", nombre: "Sede Centro" },
  { tipo: "centro_costo", codigo: "CC-02", nombre: "Sede Cable" },
];

describe.skipIf(!manual)("PRUEBA MANUAL: el modelo de lenguaje real", () => {
  let modelo: Modelo;

  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
    const llave = (process.env.ANTHROPIC_API_KEY ?? "").trim();
    if (llave === "") throw new Error("Falta ANTHROPIC_API_KEY en .env.local: esta prueba llama al modelo real.");
    modelo = modeloDeClaude(llave, (process.env.ANTHROPIC_MODEL ?? "").trim() || MODELO_POR_DEFECTO);
  });

  it("sugiere una cuenta y un centro de costo de los candidatos, sin montos, y la respuesta pasa la validación del servidor", async () => {
    const candidatos = candidatosDe(CATALOGO, "CC-02");
    const peticion = peticionDeSugerencia({ proveedor: "Surtimax Mayorista S.A.S.", item: "Extintor multipropósito ABC de 10 libras" }, candidatos);
    const pedido = await pedirSinFallar(modelo, peticion, ESQUEMA_JSON_DE_SUGERENCIA, 40_000);
    expect(pedido, "el modelo no respondió").not.toBeNull();
    const validada = validarSugerencia(pedido?.respuesta, candidatos, CATALOGO);
    expect(validada, JSON.stringify(pedido?.respuesta)).toMatchObject({ ok: true });
    if (validada.ok) {
      expect(candidatos.cuentas.map((c) => c.codigo)).toContain(validada.sugerencia.cuenta);
      expect(["CC-01", "CC-02"]).toContain(validada.sugerencia.centro_costo);
      console.log(`modelo real (${modelo.nombre}): cuenta ${validada.sugerencia.cuenta}, centro de costo ${validada.sugerencia.centro_costo}`);
    }
  }, 60_000);

  it("redacta el resumen semanal con la forma pedida; su texto se muestra solo si conserva las cifras", async () => {
    const lineas = lineasDelResumen({
      sedes: [{ nombre: "Cable", diasDeAtraso: 0 }, { nombre: "Centro", diasDeAtraso: 0 }, { nombre: "Circunvalar", diasDeAtraso: 12 }],
      dias: 7,
      enviados: { documentos: 41, centavos: "12345600000" },
      aprobadosSolos: { documentos: 3, centavos: "132090000", politicas: [] },
      atencion: { abiertas: 4, masViejas: [{ motivo: "Proveedor nuevo", sede: "Cable", modulo: "Compras", dias: 2 }] },
      decision: { nominasPorAutorizar: 1, politicasPorActivar: 0 },
    });
    const pedido = await pedirSinFallar(modelo, peticionDeResumen(lineas), ESQUEMA_JSON_DE_RESUMEN, 40_000);
    expect(pedido, "el modelo no respondió").not.toBeNull();
    // La forma es obligatoria: cinco líneas y nada más.
    const leida: unknown = typeof pedido?.respuesta === "string" ? JSON.parse(pedido.respuesta) : pedido?.respuesta;
    expect(leida).toMatchObject({ lineas: expect.any(Array) as unknown });
    expect((leida as { lineas: unknown[] }).lineas).toHaveLength(5);
    // Que conserve las cifras no se le exige al modelo: si las cambia, la pantalla muestra la versión sin redactar.
    const aceptada = redaccionValida(lineas, pedido?.respuesta);
    console.log(aceptada ? `modelo real (${modelo.nombre}): redacción aceptada\n${aceptada.join("\n")}` : `modelo real (${modelo.nombre}): la redacción cambió alguna cifra y se descartaría; se mostraría la versión sin redactar`);
  }, 60_000);
});
