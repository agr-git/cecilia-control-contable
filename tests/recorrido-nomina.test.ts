// Criterio de hecho de B6, por las pantallas: la nómina de una sede se liquida, el contador la valida, la dueña la
// autoriza y queda en World Office (el servidor doble de la misma aplicación); la novedad sin fecha aparece en
// «necesita atención»; el contador agrega una tarifa de ICA con fecha de inicio desde /parametros; y el aviso de
// cálculo sin validar se ve en nómina y en impuestos. Recorre la aplicación como un navegador sin JavaScript.
//   ENTORNO=pruebas pnpm recorrido http://localhost:3001
// Necesita la base recién sembrada y la deja como la encontró. Sin URL_APP queda saltada.
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";
import { documentosDe, elemento, panelAbierto, panelDelDocumento } from "./_bandeja";
import { Navegador, URL_APP, visible } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";
const AVISO = "Cálculo sin validar por un contador";

describe.skipIf(!activa)("recorrido de nómina, impuestos y parámetros (hecho cuando 2 a 5)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  const contador = new Navegador();
  const duena = new Navegador();
  let sql: Base;
  let inicio = "";
  let antes: Record<string, number> = {};
  let nomina = "";

  const ver = async (navegador: Navegador, ruta: string): Promise<string> => visible((await navegador.pedir(ruta)).html);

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
    expect((await duena.ingresar("Cecilia Marulanda")).destino).toBe("/panel");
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

  it("nómina lleva su aviso, se liquida por sede y la novedad sin fecha queda en «necesita atención»", async () => {
    const fuentes = await ver(contador, "/modulos/nomina?pestana=fuentes");
    expect(fuentes).toContain("Nómina");
    expect(fuentes).toContain(AVISO);
    for (const archivo of ["empleados-centro.csv", "novedades-centro.csv", "empleados-circunvalar.csv", "novedades-circunvalar.csv"]) expect(fuentes).toContain(archivo);
    expect(fuentes).toContain("Procesar 6 archivos pendientes");

    const procesado = await contador.oprimir("/modulos/nomina?pestana=fuentes", "Procesar");
    expect(procesado.parametros.get("error")).toBeNull();
    expect(procesado.parametros.get("aviso")).toContain("3 quedaron por revisar y 1 necesita atención");
    expect(procesado.parametros.get("aviso")).toContain("Desprendibles de nómina: quedó para 3 sedes");

    const atencion = await ver(contador, "/modulos/nomina?pestana=atencion");
    expect(atencion).toContain(AVISO);
    expect(atencion).toContain("1 caso necesita atención.");
    for (const dato of ["Novedad incompleta", "novedades-circunvalar.csv", "Sede Circunvalar", "no trae fecha", "Hora extra diurna", "Qué sigue:"]) expect(atencion).toContain(dato);

    // El desprendible de cada empleado, con la cuenta hecha a la vista.
    const porRevisar = await ver(contador, "/modulos/nomina?pestana=revisar");
    expect(porRevisar).toContain("3 documentos por revisar. 3 reportes.");
    for (const dato of ["Desprendibles de nómina · Sede Centro", "Marleny Zuluaga (1000000001)", "Neto a pagar", "La cuenta", "÷ 30 días", "Decreto 1470 de 2025", "Comprobante contable Nómina mensual de 2026-10"]) expect(porRevisar).toContain(dato);
  }, 300_000);

  it("el contador valida la nómina de Centro, la dueña la autoriza y queda en World Office", async () => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and sede_id = ${CENTRO} and modulo = 'nomina' and estado = 'en_revision'`;
    if (!doc) throw new Error("No hay comprobante de nómina por revisar en Centro");
    nomina = doc.id;

    // En la bandeja no entra a ningún lote: pide dos pasos.
    const bandeja = await ver(contador, "/bandeja");
    expect(bandeja).toContain("Pide dos pasos");

    const delContador = await ver(contador, `/documentos/${nomina}`);
    for (const dato of [AVISO, "Nómina mensual de 2026-10", "Por qué quedó así", "Salario mínimo", "Decreto 1469 de 2025", "Neto a pagar", "510506", "250505", "Validar la nómina"]) expect(delContador).toContain(dato);
    expect(delContador).not.toContain("Aprobar este documento");
    // La dueña todavía no puede autorizar: falta el primer paso.
    expect(await ver(duena, `/documentos/${nomina}`)).not.toContain("Autorizar la nómina");

    const validado = await contador.oprimir(`/documentos/${nomina}`, "Validar la nómina");
    expect(validado.parametros.get("error")).toBeNull();
    const trasValidar = await ver(contador, `/documentos/${nomina}`);
    expect(trasValidar).toContain("La validó Hernán Ospina");
    expect(trasValidar).toContain("Falta que la dueña la autorice");
    expect(trasValidar).not.toContain("Autorizar la nómina y dejarla por enviar");

    // R52: en la bandeja de la dueña, la nómina validada sale en «Te toca a ti», arriba, y no en «Distintos»; su panel
    // (?panel=doc-<id>) la autoriza. En la del contador espera aparte, en «Esperan a la dueña».
    const bandejaDeLaDuena = (await duena.pedir("/bandeja")).html;
    expect(documentosDe(bandejaDeLaDuena, "data-te-toca"), "la nómina, en «Te toca a ti»").toContain(nomina);
    expect(documentosDe(bandejaDeLaDuena, "data-distintos"), "la nómina, fuera de «Distintos»").not.toContain(nomina);
    expect(panelAbierto((await duena.pedir(panelDelDocumento(nomina))).html)).toContain("Autorizar la nómina y dejarla por enviar");
    expect(elemento((await contador.pedir("/bandeja")).html, "dialog", 'id="esperan-duena"'), "en «Esperan a la dueña»").toContain(`/documentos/${nomina}`);

    const deLaDuena = await ver(duena, `/documentos/${nomina}`);
    expect(deLaDuena).toContain("La validó Hernán Ospina");
    const autorizado = await duena.oprimir(`/documentos/${nomina}`, "Autorizar la nómina");
    expect(autorizado.parametros.get("error")).toBeNull();
    expect(await ver(duena, "/salida")).toContain("Enviar 1 documento a World Office");
    const enviado = await duena.oprimir("/salida", "Enviar");
    expect(enviado.parametros.get("error")).toBeNull();
    expect(enviado.parametros.get("aviso")).toContain("1 quedó en World Office");

    const final = await ver(duena, `/documentos/${nomina}`);
    for (const dato of ["En World Office", "La validó Hernán Ospina", "La autorizó Cecilia Marulanda"]) expect(final).toContain(dato);
    const [doble] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos where tipo_documento = 'NO'`;
    expect(doble?.n).toBe(1);
  }, 300_000);

  it("quien no tiene permiso de nómina no ve empleados, novedades ni desprendibles, ni entra a los parámetros", async () => {
    const colaboradora = new Navegador();
    expect((await colaboradora.ingresar("Yuliana Cardona")).destino).toBe("/mi-sede");
    for (const pestana of ["fuentes", "revisar", "atencion"]) {
      const pagina = await ver(colaboradora, `/modulos/nomina?pestana=${pestana}`);
      for (const dato of ["empleados-centro.csv", "novedades-centro.csv", "Marleny Zuluaga", "Desprendibles de nómina ·", "Novedad incompleta", "$ 4.200.000"]) expect(pagina).not.toContain(dato);
    }
    expect((await colaboradora.pedir(`/documentos/${nomina}`)).html).not.toContain("Neto a pagar");
    // La pantalla de parámetros es del contador y de la dueña: a ella no le muestra nada.
    const parametros = visible((await colaboradora.pedir("/parametros")).html);
    for (const dato of ["Salario mínimo mensual", "Agregar la vigencia", "Decreto 1469 de 2025"]) expect(parametros).not.toContain(dato);
  }, 240_000);

  it("el contador agrega una tarifa de ICA con fecha de inicio desde /parametros, y la anterior sigue ahí", async () => {
    // R54: la página trae una fila por parámetro (nombre y valor que rige hoy); la fuente, el estado y los valores
    // anteriores, en el panel de cada uno (?panel=parametro-<clave>). El formulario, en su panel, siempre en el HTML.
    const pagina = await ver(contador, "/parametros");
    for (const dato of ["Parámetros", "Salario mínimo mensual", "$ 1.750.905", "Tarifa de ICA del municipio 17001", "0,7 %", "Agregar un valor con fecha de inicio"]) expect(pagina).toContain(dato);
    const salario = await ver(contador, "/parametros?panel=parametro-nomina.salario_minimo");
    for (const dato of ["$ 1.750.905", "Decreto 1469 de 2025", "Supuesto"]) expect(salario).toContain(dato);
    const ica = await ver(contador, "/parametros?panel=parametro-ica.tarifa.17001");
    for (const dato of ["0.007", "Valor de ejemplo, no el real", "Supuesto"]) expect(ica).toContain(dato);

    const agregado = await contador.oprimir("/parametros", "Agregar la vigencia", [["clave", "ica.tarifa.17001"], ["valor", "0.009"], ["vigente_desde", "2026-11-01"], ["fuente", "Acuerdo municipal de ejemplo, no el real"], ["estado", "supuesto"]]);
    expect(agregado.parametros.get("error")).toBeNull();
    expect(agregado.parametros.get("aviso")).toContain("rige para los documentos fechados desde el 1 de noviembre de 2026");
    const despues = await ver(contador, "/parametros?panel=parametro-ica.tarifa.17001");
    expect(despues).toContain("0.009");
    expect(despues).toContain("Acuerdo municipal de ejemplo, no el real");
    expect(despues).toContain("0.007"); // la vigencia anterior no se edita
    const filas = await sql<{ valor: string }[]>`select valor from parametros where empresa_id = ${empresa} and clave = 'ica.tarifa.17001' order by vigente_desde`;
    expect(filas.map((f) => f.valor)).toEqual(["0.007", "0.009"]);

    // Un valor mal escrito no entra, y dice por qué.
    const malo = await contador.oprimir("/parametros", "Agregar la vigencia", [["clave", "ica.tarifa.66001"], ["valor", "9 por mil"], ["vigente_desde", "2026-11-01"], ["fuente", "Acuerdo de ejemplo"], ["estado", "supuesto"]]);
    expect(malo.parametros.get("error")).toContain("decimal");
  }, 240_000);

  it("impuestos lleva su aviso, causa el ICA de octubre con la tarifa de octubre y deja la diferencia de retenciones en «necesita atención»", async () => {
    const fuentes = await ver(contador, "/modulos/impuestos?pestana=fuentes");
    for (const dato of ["Impuestos", AVISO, "de ejemplo", "Calcular con los archivos de Inventarios"]) expect(fuentes).toContain(dato);

    // Impuestos cruza contra compras y conciliación: primero se procesan, en su orden.
    for (const modulo of ["compras", "egresos", "conciliacion"]) {
      // R2: compras se lee de World Office.
      const procesado = await contador.oprimir(`/modulos/${modulo}?pestana=fuentes`, modulo === "compras" ? "Leer de World Office y procesar" : "Procesar");
      expect(procesado.parametros.get("aviso")).toContain("por revisar");
    }
    const calculado = await contador.oprimir("/modulos/impuestos?pestana=fuentes", "Calcular con los archivos de Inventarios");
    expect(calculado.parametros.get("error")).toBeNull();
    // R40: la retención de ICA practicada suma dos (AT-1373 de Circunvalar y BE-1261 de Cable) a la del datáfono. R41: los
    // cruces contra World Office suman tres (la retención en la fuente de BE-1260 y de BE-1261, y el impuesto al consumo
    // de Cable del 17/10).
    expect(calculado.parametros.get("aviso")).toContain("3 quedaron por revisar y 6 necesitan atención");

    const porRevisar = await ver(contador, "/modulos/impuestos?pestana=revisar");
    for (const dato of [AVISO, "3 documentos por revisar. 3 reportes.", "Comprobante contable ICA de 2026-10 en el municipio 17001", "ICA de 2026-10 en el municipio 66001", "Diferencias de retenciones e impuesto al consumo · Sede Centro", "Retención en la fuente que practicó el datáfono", "Impuesto al consumo de las ventas", "Retención en la fuente por compras, contra World Office", "Impuesto al consumo, contra World Office"]) expect(porRevisar).toContain(dato);

    const atencion = await ver(contador, "/modulos/impuestos?pestana=atencion");
    for (const dato of ["6 casos necesitan atención.", "Diferencia de retenciones", "Sede Centro", "DAT-CEN-1023", "Retención de ICA practicada a proveedores", "AT-1373", "Retención en la fuente por compras, contra World Office", "BE-1260", "Impuesto al consumo, contra World Office", "Ventas del 2026-10-17", "Qué sigue:"]) expect(atencion).toContain(dato);

    // La tarifa nueva rige desde noviembre: el ICA de octubre de Centro sigue al 7 por mil.
    const [ica] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and sede_id = ${CENTRO} and modulo = 'impuestos'`;
    const documento = await ver(contador, `/documentos/${ica?.id ?? ""}`);
    for (const dato of [AVISO, "Tarifa de ICA 0.007", "Valor de ejemplo, no el real", "511505", "241205", "Avisos y tableros", "Aprobar este documento"]) expect(documento).toContain(dato);
    expect(documento).not.toContain("Tarifa de ICA 0.009");
  }, 600_000);
});
