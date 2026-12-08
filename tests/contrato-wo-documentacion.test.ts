// Encargo del 29/11/2026 (encargos/2026-11-29-contrato-wo-documentacion-sara.md): el contrato con World Office al día
// con su documentación pública, consultada el 28/11/2026. Sin base y sin red.
// Punto 1: el código de «sin cupo» es un parámetro de la conexión (WO_CODIGO_SIN_CUPO); MAXIMO_ALCANZADO, el de
// respaldo, la guía lo documenta para otra cosa (borrar más de 5 registros), y la pantalla no dice que sea el
// mensaje del tope. Punto 2: la compra de la DIAN se reconoce por el prefijo configurado, con AUTOMATICO de respaldo.
// Punto 3: World Office no causa notas crédito desde la DIAN. Punto 5: «Ítem general: falta clasificar el gasto».
// Punto 8: la nota de gastos bancarios se reconoce también por el prefijo de la cuenta bancaria.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CatalogoDelDoble } from "../app/api/doble-wo/_doble/almacen-memoria";
import { crearConector, type Conector, type ResultadoPagina } from "../conector-wo/cliente";
import { armarSalida } from "../conector-wo/cuerpos";
import { FRASE_SIN_CUPO, fraseDe } from "../conector-wo/frases";
import { comprasDeWo } from "../lib/compras-wo";
import { esDeLaConciliacion, gastosCausadosDeWo } from "../lib/gastos-wo";
import { AVISO_NOTAS_CREDITO, esCausadaDesdeLaDian, espejoDe, prefijosDe } from "../nucleo/compras-wo";
import { limitesPara } from "../nucleo/limites";
import { nombreDeParametro, unidadDeClaveNueva, validarVigencia } from "../nucleo/parametros";
import { generarMes } from "../simulador/index";
import { egreso, IDS, montar, SEDE } from "./_doble";

const BASE = "http://doble.test/api/doble-wo";

// Un fetch que siempre responde el mismo rechazo de World Office (ResponseAPI con errorCode).
function conRespuesta(errorCode: string, variables: Record<string, string> = {}) {
  const pedir: typeof fetch = () => Promise.resolve(new Response(JSON.stringify({ status: "CONFLICT", userMessage: "mensaje de prueba", errorCode }), { status: 409, headers: { "content-type": "application/json" } }));
  return crearConector({ variables: { WO_API_BASE_URL: BASE, WO_API_TOKEN: "token-de-prueba", ...variables }, fetch: pedir, registrar: () => undefined });
}

describe("punto 1: el código de «sin cupo» es un parámetro de la conexión", () => {
  const salida = armarSalida(egreso(), SEDE, IDS);

  it("sin WO_CODIGO_SIN_CUPO, MAXIMO_ALCANZADO sigue siendo «sin cupo» (respaldo, supuesto)", async () => {
    expect(await conRespuesta("MAXIMO_ALCANZADO").enviar(salida)).toMatchObject({ tipo: "sin_cupo", codigo: "MAXIMO_ALCANZADO" });
  });

  it("con WO_CODIGO_SIN_CUPO, ese código es «sin cupo» y MAXIMO_ALCANZADO es un rechazo más", async () => {
    const variables = { WO_CODIGO_SIN_CUPO: " CUPO_AGOTADO " };
    expect(await conRespuesta("CUPO_AGOTADO", variables).enviar(salida)).toMatchObject({ tipo: "sin_cupo", codigo: "CUPO_AGOTADO" });
    expect(await conRespuesta("MAXIMO_ALCANZADO", variables).enviar(salida)).toMatchObject({ tipo: "rechazado", codigo: "MAXIMO_ALCANZADO" });
  });

  it("la frase de MAXIMO_ALCANZADO es la de la guía (borrar más de 5) y la del cupo no dice que World Office la haya dicho", () => {
    expect(fraseDe("MAXIMO_ALCANZADO").frase).not.toMatch(/cupo/i);
    expect(fraseDe("MAXIMO_ALCANZADO").frase).toMatch(/5/);
    expect(FRASE_SIN_CUPO.frase).toBe("Se acabó el cupo de documentos de World Office de este mes");
    expect(`${FRASE_SIN_CUPO.frase} ${FRASE_SIN_CUPO.accion}`).not.toMatch(/World Office (dice|respondi|devolvi)|MAXIMO_ALCANZADO/);
  });
});

describe("punto 2: la compra causada desde la DIAN se reconoce por su prefijo", () => {
  it("el valor del parámetro es una lista de prefijos separados por coma", () => {
    expect(prefijosDe(" fcd, FCE ,, ")).toEqual(["FCD", "FCE"]);
    expect(prefijosDe("")).toEqual([]);
    expect(prefijosDe(null)).toEqual([]);
  });

  it("con prefijo configurado decide el prefijo; sin él, AUTOMATICO (respaldo, supuesto)", () => {
    const automatica = { prefijo: "LP", modoGeneracionDocumento: "AUTOMATICO" };
    const conPrefijo = { prefijo: "FCD", modoGeneracionDocumento: "MANUAL" };
    expect(esCausadaDesdeLaDian(automatica, [])).toBe(true);
    expect(esCausadaDesdeLaDian(conPrefijo, [])).toBe(false);
    expect(esCausadaDesdeLaDian(conPrefijo, ["FCD"])).toBe(true);
    expect(esCausadaDesdeLaDian({ ...conPrefijo, prefijo: "fcd " }, ["FCD"])).toBe(true);
    expect(esCausadaDesdeLaDian(automatica, ["FCD"])).toBe(false);
  });

  it("la lectura filtra por el prefijo que recibe: uno que no existe en el doble no trae ninguna", async () => {
    const mes = generarMes();
    const d = mes.doble;
    const catalogo: CatalogoDelDoble = {
      empresas: d.empresas.map((e) => e.id), terceros: d.terceros.map((t) => ({ id: t.id, identificacion: t.codigo, nombre: t.nombre })),
      cuentas: d.cuentas.map((c) => ({ id: c.id, codigo: c.codigo })), centrosCosto: d.centrosCosto.map((c) => ({ id: c.id, codigo: c.codigo })),
      bodegas: d.bodegas.map((b) => ({ id: b.id, codigo: b.codigo })), productos: d.productos.map((p) => ({ id: p.id, codigo: p.codigo, unidad: p.unidad })),
      prefijos: d.prefijos.map((p) => ({ id: p.id, codigo: p.codigo })), formasPago: d.formasPago.map((f) => ({ id: f.id, codigo: f.codigo })), comprasDian: d.comprasDian,
    };
    const espejo = espejoDe(mes.tablas.catalogo_wo.map((c) => ({ tipo: c.tipo, codigo: c.codigo, id_wo: c.id_wo, datos: c.datos })));
    const { conector } = montar({ catalogo });
    const ninguna = await comprasDeWo(conector, espejo, "2026-10", { prefijosDian: ["NO-EXISTE"] });
    expect(ninguna).toMatchObject({ ok: true, compras: [] });
    const todas = await comprasDeWo(conector, espejo, "2026-10");
    expect(todas.ok && todas.compras.length).toBeGreaterThan(30);
    // Punto 3: las notas crédito se siguen leyendo, con el aviso de que World Office no las causa desde la DIAN.
    expect(todas.ok && todas.compras.some((c) => c.tipo === "NCC")).toBe(true);
  });

  it("el parámetro se puede abrir desde Parámetros, como texto, con un nombre que se entiende", () => {
    for (const clave of ["wo.prefijo.causacion_dian", "wo.prefijo.gastos_bancarios"]) {
      expect(unidadDeClaveNueva(clave), clave).toBe("texto");
      expect(nombreDeParametro(clave), clave).toMatch(/^Prefijo/);
      expect(validarVigencia({ clave, unidad: "texto", valor: "FCD, FCE", vigente_desde: "2026-11-29", fuente: "Configuración de World Office de la empresa" })).toMatchObject({ ok: true });
    }
  });
});

describe("punto 3: World Office no causa notas crédito desde la DIAN", () => {
  it("el aviso lo dice y dice que llegan digitadas", () => {
    expect(AVISO_NOTAS_CREDITO).toMatch(/World Office no causa notas crédito desde la DIAN/);
    expect(AVISO_NOTAS_CREDITO).toMatch(/digitad/);
  });

  it("/limites ya no dice que World Office causa las notas crédito desde la DIAN", () => {
    const todo = JSON.stringify(limitesPara("contador"));
    expect(todo).not.toMatch(/facturas y notas crédito\)/);
    expect(todo).not.toMatch(/la causa World Office cuando llega de la DIAN/);
    expect(todo).toMatch(/World Office no causa notas crédito desde la DIAN/);
  });
});

describe("punto 8: la nota de gastos bancarios también se reconoce por el prefijo de la cuenta bancaria", () => {
  const manual = { id: 1, prefijo: "GB", modoGeneracionDocumento: "MANUAL", creadoPor: "USUARIO", senAnulado: false };

  it("sin prefijo configurado, solo AUTOMATICO (con CONCILIACION si viene); con él, también el prefijo", () => {
    expect(esDeLaConciliacion(manual)).toBe(false);
    expect(esDeLaConciliacion(manual, ["GB"])).toBe(true);
    expect(esDeLaConciliacion({ ...manual, senAnulado: true }, ["GB"])).toBe(false);
    expect(esDeLaConciliacion({ ...manual, modoGeneracionDocumento: "AUTOMATICO", creadoPor: "CONCILIACION", prefijo: "" }, ["GB"])).toBe(true);
  });

  it("la lectura usa el prefijo que recibe", async () => {
    const pagina = (filas: Record<string, unknown>[]): ResultadoPagina => ({ tipo: "pagina", filas, total: filas.length, paginas: 1 });
    const conector = {
      listar: () => Promise.resolve(pagina([{ ...manual, numero: 9, fecha: "2026-10-31" }])),
      asientos: () => Promise.resolve(pagina([{ valorDebito: 19_000, concepto: "CUOTA DE MANEJO", centroCosto: { codigo: "CC-01" }, cuentaContable: { codigo: "530505" } }])),
    } as unknown as Conector;
    expect(await gastosCausadosDeWo(conector, ["2026-10"])).toMatchObject({ ok: true, gastos: [] });
    expect(await gastosCausadosDeWo(conector, ["2026-10"], { prefijos: ["GB"] })).toMatchObject({ ok: true, gastos: [{ documento: "NC-GB-9", cuenta: "530505" }] });
  });
});

describe("/limites y el contrato dicen lo que se verificó el 28/11/2026", () => {
  const contrato = readFileSync("docs/contrato-wo.md", "utf8");
  const plan = readFileSync("docs/migracion/plan.md", "utf8");

  it("el contrato no enlaza la página de planes rota y rotula los diez puntos con la consulta del 28/11/2026", () => {
    // La dirección vieja se nombra (para decir que da 404), pero ya no es un enlace.
    expect(contrato).not.toMatch(/\]\(https?:\/\/(www\.)?worldoffice\.com\.co\/planesCloud\.html\)/);
    expect(contrato).toContain("https://www.worldoffice.com.co/planes-cloud.html");
    for (const clave of ["WO_CODIGO_SIN_CUPO", "wo.prefijo.causacion_dian", "wo.prefijo.gastos_bancarios", "Documento creado", "Ítem Generalizado", "Comparación Documentos DIAN vs Contabilidad", "Acuse de Recibo", "la API V1 dejará de estar disponible"]) {
      expect(contrato, clave).toContain(clave);
    }
    expect(contrato).toMatch(/28\/11\/2026/);
  });

  it("ni el contrato ni el plan usan como fuente el archivo del servidor de la V2", () => {
    for (const texto of [contrato, plan]) {
      expect(texto).not.toMatch(/apiplus\.worldoffice\.cloud\/(swagger|openapi|api-docs|v3)/);
      expect(texto).not.toMatch(/api\/externa\/v2/);
    }
  });

  it("el plan de migración trae la frase verificada de la V1 y la V2, y lo que no se pudo verificar", () => {
    expect(plan).toContain("Esta conexión está planteada sobre la API V1 de World Office Cloud, que es la que tiene documentación pública abierta (https://developer.worldoffice.cloud/).");
    expect(plan).toContain("Por eso el paso a la V2 se hace con la cuenta real, antes de salir a producción.");
    for (const falta of ["La fecha en que se apaga la V1", "Qué cambia oficialmente en la V2", "tope de 100 documentos", "otro plan", "Desde cuándo está el aviso"]) expect(plan, falta).toContain(falta);
  });

  it("/limites dice que el código del tope y el prefijo son configuración, y que nada de eso está probado", () => {
    const temas = limitesPara("contador").worldOffice;
    const cupo = temas.find((t) => t.tema === "Al pasar el cupo");
    expect(cupo?.estado).toBe("Supuesto");
    expect(cupo?.loQueSabemos).toMatch(/MAXIMO_ALCANZADO/);
    const prefijo = temas.find((t) => t.tema === "Cómo se reconoce lo que causó World Office");
    expect(prefijo?.loQueSabemos).toMatch(/prefijo/);
    expect(prefijo?.estado).toBe("Verificado en la documentación pública");
  });
});
// Punto 5: lo prueba motores/compras/motor.test.ts («sin regla y con un producto sin contabilización»).
