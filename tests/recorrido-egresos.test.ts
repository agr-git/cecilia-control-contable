// Criterio de hecho de B4, por las pantallas: en la pantalla genérica de módulo, egresos y conciliación
// muestran sus fuentes, sus propuestas y sus excepciones sobre el mes sembrado, y una propuesta de cada módulo
// recorre la bandeja y la cola hasta quedar en World Office (el servidor doble de la misma aplicación).
// Recorre la aplicación levantada como un navegador sin JavaScript.
//   ENTORNO=pruebas pnpm recorrido http://localhost:3001
// Necesita la base recién sembrada y la deja como la encontró. Sin URL_APP queda saltada.
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";
import { elemento } from "./_bandeja";
import { Navegador, URL_APP, visible } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

describe.skipIf(!activa)("recorrido de egresos y conciliación por la pantalla genérica (hecho cuando 2 a 4)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const fuentesDe = (modulo: string) => mes.tablas.fuentes.filter((f) => f.modulo === modulo);
  const pagos = fuentesDe("egresos").reduce((n, f) => n + String(f.contenido).trim().split("\n").length - 1, 0);
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  const contador = new Navegador();
  let sql: Base;
  let inicio = "";
  let antes: Record<string, number> = {};

  const ver = async (navegador: Navegador, ruta: string): Promise<string> => visible((await navegador.pedir(ruta)).html);
  const uno = async (modulo: string, tipo: string): Promise<string> => {
    const [doc] = await sql<{ id: string }[]>`
      select id from documentos where empresa_id = ${empresa} and sede_id = ${CENTRO} and modulo = ${modulo} and tipo_documento = ${tipo} and estado = 'en_revision'
        and jsonb_array_length(coalesce(explicacion -> 'alertas', '[]'::jsonb)) = 0 order by fecha, id limit 1`;
    if (!doc) throw new Error(`No hay ${tipo} por revisar en ${modulo}`);
    return doc.id;
  };

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Este recorrido parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    // R19 (DR-20): el contador entra a su inicio.
    expect((await contador.ingresar("Hernán Ospina")).destino).toBe("/inicio");
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("egresos muestra sus fuentes en la pantalla genérica, y con compras sin procesar dice qué va primero", async () => {
    const fuentes = await ver(contador, "/modulos/egresos?pestana=fuentes");
    expect(fuentes).toContain("Egresos");
    expect(fuentes).toContain("Los archivos que carga cada sede, lo que quedó por revisar y lo que necesita atención.");
    for (const archivo of ["pagos-centro.csv", "pagos-cable.csv", "pagos-circunvalar.csv"]) expect(fuentes).toContain(archivo);
    expect(fuentes).toContain("Procesar 3 archivos pendientes");

    const antesDeCompras = await contador.oprimir("/modulos/egresos?pestana=fuentes", "Procesar");
    expect(antesDeCompras.parametros.get("aviso")).toBeNull();
    expect(antesDeCompras.parametros.get("error")).toContain("Primero procesa Compras");

    // R2: las compras se leen de World Office.
    const compras = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer de World Office y procesar");
    expect(compras.parametros.get("error")).toBeNull();
  }, 300_000);

  // R2: además del pago sin factura de Cable, Circunvalar pagó las dos facturas que World Office no causó («Error al crear»).
  it("egresos: los pagos quedan por revisar y los pagos sin factura aparecen en «necesita atención» con su motivo y qué sigue", async () => {
    const procesado = await contador.oprimir("/modulos/egresos?pestana=fuentes", "Procesar");
    expect(procesado.parametros.get("error")).toBeNull();
    expect(procesado.parametros.get("aviso")).toContain(`${pagos - 3} quedaron por revisar y 3 necesitan atención`);

    const atencion = await ver(contador, "/modulos/egresos?pestana=atencion");
    expect(atencion).toContain("3 casos necesitan atención.");
    expect(atencion).toContain("Pago sin factura");
    expect(atencion).toContain("pagos-cable.csv");
    expect(atencion).toContain("pagos-circunvalar.csv");
    expect(atencion).toContain("LM-9999");
    expect(atencion).toContain("$ 1.480.000");
    expect(atencion.match(/Qué sigue:/g)).toHaveLength(3);

    const porRevisar = await ver(contador, "/modulos/egresos?pestana=revisar");
    expect(porRevisar).toContain(`${pagos - 3} documentos por revisar.`);
    expect(porRevisar).toContain("Comprobante de egreso");
    expect(porRevisar).toContain("ANTICIPO-PEDIDO-DICIEMBRE");
    const fuentes = await ver(contador, "/modulos/egresos?pestana=fuentes");
    expect(fuentes).toContain("Todo lo cargado ya se procesó.");
    expect(fuentes).toContain("Con error: necesita atención");
  }, 300_000);

  // R6 (decisión 0005, e y f): conciliación ya no propone gastos bancarios; los datáfonos salen por sede y semana, cruzados
  // con lo vendido con tarjeta (World Office POS en Centro y Cable, el archivo del punto de venta en Circunvalar), y el
  // cierre de caja de cada sede queda como reporte.
  it("conciliación: ningún gasto bancario, los datáfonos por semana, el cierre de caja por sede y las diferencias en «necesita atención»", async () => {
    const fuentes = await ver(contador, "/modulos/conciliacion?pestana=fuentes");
    expect(fuentes).toContain("Conciliación bancaria");
    for (const archivo of ["extracto-centro.csv", "extracto-cable.csv", "datafono-centro.csv", "datafono-cable.csv", "datafono-circunvalar.csv"]) expect(fuentes).toContain(archivo);
    expect(fuentes).not.toContain("extracto-circunvalar.csv");

    const procesado = await contador.oprimir("/modulos/conciliacion?pestana=fuentes", "Procesar");
    expect(procesado.parametros.get("error")).toBeNull();
    expect(procesado.parametros.get("aviso")).toMatch(/ventas nuevas del punto de venta/);
    // R31: las 15 notas de datáfono y la de la tarjeta de crédito de la empresa. R32: y la cuota de octubre del crédito.
    expect(procesado.parametros.get("aviso")).toMatch(/17 quedaron por revisar y \d+ necesitan atención/);
    expect(procesado.parametros.get("aviso")).toContain("Créditos: quedó para toda la empresa");
    expect(procesado.parametros.get("aviso")).toContain("líneas del extracto quedaron conciliadas");
    // R33: el extracto entero y los gastos bancarios de Centro y Cable (Circunvalar no cargó extracto).
    expect(procesado.parametros.get("aviso")).toContain("Extracto del banco y Gastos bancarios: quedaron para 2 sedes");
    expect(procesado.parametros.get("aviso")).toContain("Cierre de caja diario: quedó para 3 sedes");

    const atencion = await ver(contador, "/modulos/conciliacion?pestana=atencion");
    for (const texto of ["Depósito de datáfono con diferencia", "DAT-CAB-1017", "-$ 35.000", "Diferencia de efectivo", "-$ 20.000", "Caja sin cuadrar", "Venta con forma de pago desconocida", "BONO"]) expect(atencion).toContain(texto);
    expect(atencion).not.toContain("Línea sin cruce");
    expect(atencion).not.toContain("La sede no ha cargado el extracto del banco");
    const cuantas = Number(/(\d+) casos? necesitan? atención\./.exec(atencion)?.[1] ?? "0"); // R56: antes «Necesita atención (n)»
    expect(cuantas).toBeGreaterThanOrEqual(7);
    expect(atencion.match(/Qué sigue:/g)).toHaveLength(cuantas);

    const porRevisar = await ver(contador, "/modulos/conciliacion?pestana=revisar");
    // R31: las 15 de datáfono y la nota de la tarjeta de la empresa, con su reporte «Tarjeta de crédito». R32: y la
    // cuota de octubre del crédito, con su reporte «Créditos» y la sección «Créditos bancarios».
    expect(porRevisar).toContain("17 documentos por revisar.");
    expect(porRevisar).toContain("Tarjeta de crédito");
    expect(porRevisar).toContain("Créditos bancarios");
    expect(porRevisar).toContain("Crédito CR-4410-0326, cuota 7 de 36");
    expect(porRevisar).toContain("Comprobante contable Datáfono, semana del 2026-10-05 al 2026-10-11");
    expect(porRevisar).not.toContain("Nota bancaria");
    for (const texto of ["Cierre de caja diario", "World Office POS", "archivo de su punto de venta", "Ventas brutas", "Impuesto al consumo", "Propinas", "Efectivo contado", "Con diferencia", "Sin cuadrar"]) expect(porRevisar).toContain(texto);
  }, 300_000);

  it("la bandeja agrupa lo nuevo: los egresos y las liquidaciones por tipo, y lo distinto primero", async () => {
    const html = (await contador.pedir("/bandeja")).html;
    const bandeja = visible(html);
    expect(bandeja).not.toContain("texto «CUOTA DE MANEJO» → cuenta 530505");
    // R52: los grupos por regla, plegados en «Coinciden con su regla» (`details[data-grupos]`, una fila por grupo).
    const grupos = elemento(html, "details", "data-grupos");
    expect(grupos, "los grupos por regla, plegados").toMatch(/^<details\b(?![^>]*\sopen[\s=>])[^>]*>/);
    expect(visible(grupos)).toContain("Comprobante de egreso → cuentas de los parámetros");
    expect(visible(grupos)).toContain("Comprobante contable → cuentas de los parámetros");
    // El anticipo y la liquidación con una retención distinta van con lo distinto, aparte: no entran al lote.
    const distintos = visible(elemento(html, "section", "data-distintos"));
    expect(distintos).toContain("Es un anticipo");
    expect(distintos).toContain("no es la que da la tarifa del parámetro datafono.retefuente");
    expect(distintos, "lo distinto, aparte de los lotes").not.toContain("→ cuentas de los parámetros");
    expect(bandeja).not.toContain("No salió de una regla");
  }, 240_000);

  it("una propuesta de cada módulo recorre la bandeja y la cola hasta quedar en World Office, y cada una dice por qué quedó así", async () => {
    const egreso = await uno("egresos", "CE");
    const liquidacion = await uno("conciliacion", "CC");

    const delEgreso = await ver(contador, `/documentos/${egreso}`);
    for (const dato of ["Comprobante de egreso", "Por qué quedó así", "Facturas que paga", "Cómo cruzó", "Valor pagado", "= neto"]) expect(delEgreso).toContain(dato);
    const deLaLiquidacion = await ver(contador, `/documentos/${liquidacion}`);
    for (const dato of ["Comprobante contable", "Venta bruta", "Ventas con tarjeta", "menos comisión", "Cada lote cruzó con su abono del extracto", "138095", "530515"]) expect(deLaLiquidacion).toContain(dato);

    for (const id of [egreso, liquidacion]) {
      const aprobado = await contador.oprimir(`/documentos/${id}`, "Aprobar este documento");
      expect(aprobado.parametros.get("error")).toBeNull();
    }
    const salida = await ver(contador, "/salida");
    expect(salida).toContain("Enviar 2 documentos a World Office");
    for (const tipo of ["Comprobante de egreso", "Comprobante contable"]) expect(salida).toContain(tipo);

    const enviado = await contador.oprimir("/salida", "Enviar");
    expect(enviado.parametros.get("error")).toBeNull();
    expect(enviado.parametros.get("aviso")).toContain("2 quedaron en World Office");
    for (const id of [egreso, liquidacion]) {
      const final = await ver(contador, `/documentos/${id}`);
      expect(final).toContain("En World Office");
      expect(final).toContain("Lo aprobó Hernán Ospina");
    }
    const [doble] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos`;
    expect(doble?.n).toBe((antes.doble_documentos ?? 0) + 2);
  }, 300_000);

  it("la colaboradora de Cable ve en conciliación lo de su sede y no entra a egresos", async () => {
    const colaborador = new Navegador();
    expect((await colaborador.ingresar("Brayan Giraldo")).destino).toBe("/mi-sede");
    const atencion = await ver(colaborador, "/modulos/conciliacion?pestana=atencion");
    expect(atencion).toContain("Depósito de datáfono con diferencia");
    expect(atencion).toContain("Lo resuelve quien tenga permiso de aprobar en esta sede");
    expect(atencion).not.toContain("Circunvalar");
    const egresos = await ver(colaborador, "/modulos/egresos?pestana=revisar");
    expect(egresos).not.toContain("Comprobante de egreso");
    // R12 (S15): egresos no está en su menú y el servidor tampoco lo abre.
    expect(egresos).toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");
  }, 240_000);
});
