// Criterio de hecho de B3 y R2, por las pantallas: una compra que World Office causó recorre el camino completo.
// Recorre la aplicación levantada (`pnpm dev:doble 3001`) como un navegador sin JavaScript: el contador lee de World
// Office y procesa las compras causadas, resuelve una excepción, aprueba en lote (quedan revisadas sin salir),
// aprueba la corrección de una sede y la envía; la colaboradora ya no carga compras. La lectura y el envío salen por
// el conector real hacia /api/doble-wo de la misma aplicación: WO_API_BASE_URL debe apuntar a ella y WO_API_TOKEN
// debe estar puesto.
//   ENTORNO=pruebas pnpm recorrido http://localhost:3001
// Necesita la base recién sembrada y la deja como la encontró. Sin URL_APP queda saltada.
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";
import { textoDe, tituloDe } from "./_bandeja";
import { Navegador, URL_APP, visible } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

describe.skipIf(!activa)("recorrido de la columna vertebral con compras leídas de World Office (B3 y R2)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const causadas = mes.doble.comprasDian.filter((c) => c.estado === "causada").length;
  const idDe = (historia: string): number => mes.doble.comprasDian.find((c) => c.historia === historia)?.id ?? 0;
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  const contador = new Navegador();
  let sql: Base;
  let inicio = "";
  let antes: Record<string, number> = {};

  const documentoDeLaCompra = async (idWo: number): Promise<string> => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and llave_origen = ${`wo:${idWo}`} and estado <> 'descartado'`;
    if (!doc) throw new Error(`No hay documento para la compra ${idWo}`);
    return doc.id;
  };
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

  it("el contador lee de World Office y procesa: la mayoría queda por revisar y las anomalías aparecen en «necesita atención» con su motivo y qué sigue", async () => {
    const fuentes = await ver(contador, "/modulos/compras?pestana=fuentes");
    expect(fuentes).toContain("Compras causadas por World Office");
    expect(fuentes).toContain("Leer de World Office y procesar");
    expect(fuentes).not.toContain("Cargar un archivo");

    const procesado = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer de World Office y procesar");
    expect(procesado.parametros.get("error")).toBeNull();
    expect(procesado.parametros.get("aviso")).toContain(`Se leyeron ${causadas} compras causadas por World Office: ${causadas} nuevas.`);
    // R3: 7 del motor y 2 del recibo del bien (el aseo de Circunvalar sin recibo y las frutas de Cable recibidas distinto).
    expect(procesado.parametros.get("aviso")).toContain(`${causadas - 7} quedaron por revisar y 9 necesitan atención`);
    expect(procesado.parametros.get("aviso")).toContain("2 compras necesitan el recibo de su sede o llegaron distintas a lo facturado");

    const atencion = await ver(contador, "/modulos/compras?pestana=atencion");
    for (const motivo of ["Proveedor nuevo", "Factura duplicada", "Total distinto a la suma de renglones", "Sin regla", "Sin sede", "Cuenta distinta a la regla", "Precio o cantidad fuera de tolerancia", "Sin recibo del bien", "Recibido distinto a lo facturado"]) expect(atencion).toContain(motivo);
    expect(atencion.match(/Qué sigue:/g)).toHaveLength(9);
    // R56: el número va en la ficha de la pestaña y el veredicto lo dice en una frase.
    expect(await ver(contador, "/modulos/compras?pestana=revisar")).toContain(`${causadas - 7} documentos por revisar.`);

    // Leer otra vez no duplica nada.
    const otra = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer de World Office y procesar");
    expect(otra.parametros.get("aviso")).toContain("0 nuevas");
    expect(otra.parametros.get("aviso")).toContain("No había compras nuevas por revisar");
  }, 300_000);

  it("resuelve una excepción desde la pantalla: agrega al catálogo el proveedor que World Office creó solo y su compra queda por revisar", async () => {
    const resuelta = await contador.oprimir("/modulos/compras?pestana=atencion", "Agregar el proveedor con su regla y procesar", [["cuenta", "143505"], ["retencion", ""]]);
    expect(resuelta.parametros.get("error")).toBeNull();
    expect(resuelta.parametros.get("aviso")).toContain("1 documento quedó por revisar");
    const atencion = await ver(contador, "/modulos/compras?pestana=atencion");
    expect(atencion).not.toContain("Proveedor nuevo");
    expect(atencion).toContain("8 casos necesitan atención."); // R56: antes «Necesita atención (8)»
  }, 240_000);

  it("la bandeja dice «Causada por World Office», pone lo distinto primero y aprueba en lote: lo aprobado sin cambios queda revisado sin salir", async () => {
    const total = causadas - 6;
    const [distintos] = await sql<{ n: number }[]>`
      select count(*)::int as n from documentos where empresa_id = ${empresa} and estado = 'en_revision'
        and (tipo_documento = 'NC' or jsonb_array_length(coalesce(explicacion -> 'alertas', '[]'::jsonb)) > 0)`;
    // R52: el título lleva el número aparte («Por revisar» + número; «Distintos» + número y su «?»).
    const html = (await contador.pedir("/bandeja")).html;
    const bandeja = visible(html);
    expect(textoDe(html, "h2", 'id="por-revisar"')).toMatch(new RegExp(`^Por revisar ${total}(?!\\d)`));
    expect(tituloDe(html, "data-distintos")).toMatch(new RegExp(`^Distintos ${distintos?.n ?? 0}(?!\\d)`));
    expect(bandeja).toContain("Al aprobarla sale una corrección a World Office");
    expect(bandeja).toContain("Causada por World Office");
    // R18 (DR-19): «Aprobar las N», arriba, en «Coinciden con su regla».
    expect(bandeja).toContain(`Aprobar las ${total - (distintos?.n ?? 0)}`);

    const cupo = (await sql<{ n: number }[]>`select coalesce(sum(usados), 0)::int as n from tope_wo where empresa_id = ${empresa}`)[0]?.n ?? 0;
    const aprobado = await contador.oprimir("/bandeja", "Aprobar los marcados", [["grupo", "coinciden"]]);
    expect(aprobado.parametros.get("error")).toBeNull();
    expect(aprobado.parametros.get("aviso")).toContain(`${total - (distintos?.n ?? 0)} compras causadas por World Office quedaron revisadas`);
    expect(textoDe((await contador.pedir("/bandeja")).html, "h2", 'id="por-revisar"')).toMatch(new RegExp(`^Por revisar ${distintos?.n ?? 0}(?!\\d)`));
    // Enviar las deja en World Office sin escribir nada allá: no gastan cupo.
    const enviado = await contador.oprimir("/salida", "Enviar");
    expect(enviado.parametros.get("aviso")).toContain("quedaron revisadas sin enviarse");
    expect((await sql<{ n: number }[]>`select coalesce(sum(usados), 0)::int as n from tope_wo where empresa_id = ${empresa}`)[0]?.n).toBe(cupo);
  }, 300_000);

  it("la compra que una regla manda a Cable se aprueba desde su página y sale como corrección: editarCompra con el cuerpo exacto, sin duplicarse", async () => {
    const id = await documentoDeLaCompra(idDe("sede_por_regla"));
    const ruta = `/documentos/${id}`;
    const pagina = await ver(contador, ruta);
    expect(pagina).toContain("Causada por World Office");
    expect(pagina).toContain("Al aprobarla sale una corrección a World Office");
    expect((await contador.oprimir(ruta, "Aprobar este documento")).parametros.get("error")).toBeNull();

    // R60: el cuerpo exacto se lee en el panel del documento (?panel=doc-<id>), no en la lista.
    const salida = await contador.pedir(`/salida?vista=enviar&panel=doc-${id}`);
    expect(salida.html).toContain(`data-panel-documento="${id}"`);
    const texto = visible(salida.html);
    for (const campo of ["editarCompra", "idCompra", "reglones", "idCentroCosto", "idBodega"]) expect(texto).toContain(campo);
    expect(texto).not.toContain("crearCompra");
    expect(texto).toContain("ningún formato está verificado contra la API real");
    const token = process.env.WO_API_TOKEN ?? "";
    expect(token.length).toBeGreaterThan(0);
    expect(salida.html.includes(token)).toBe(false);

    const enviado = await contador.oprimir("/salida", "Enviar");
    expect(enviado.parametros.get("error")).toBeNull();
    expect(enviado.parametros.get("aviso")).toContain("1 quedó en World Office");
    const despues = await ver(contador, "/salida");
    expect(despues).toContain("Quedan 99 de 100 documentos este mes");
    expect(await ver(contador, ruta)).toContain("En World Office");
    // No queda nada por enviar: la pantalla ya no ofrece el botón, y la corrección salió una sola vez.
    expect(despues).not.toMatch(/Enviar \d+ documentos? a World Office/);
    const [cola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${id}`;
    expect(cola?.n).toBe(1);
  }, 300_000);

  it("cada documento dice por qué tiene esa cuenta, ese centro de costo y esa sede, y la bitácora dice quién lo aprobó", async () => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and estado = 'confirmado' and sede_id = ${CENTRO} order by fecha, id limit 1`;
    const pagina = await ver(contador, `/documentos/${doc?.id ?? ""}`);
    expect(pagina).toContain("Por qué quedó así");
    for (const dato of ["Sede", "Centro de costo", "Bodega", "Proveedor", "Cuenta", "IVA de la compra", "Causada por World Office"]) expect(pagina).toContain(dato);
    for (const origen of ["De World Office", "De una regla", "De un parámetro"]) expect(pagina).toContain(origen);
    expect(pagina).toContain("CC-01");
    expect(pagina).toContain("En World Office");
    expect(pagina).toMatch(/supuesto/i);
    expect(pagina).not.toContain("Guardar la corrección");
    expect(pagina).not.toContain("Descartar");

    const todo = await ver(contador, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */;
    for (const rastro of ["Leyó de World Office las compras que causó desde la DIAN", "Procesó fuentes", "Creó una regla", "quedó revisada, sin enviarse", "Envió un documento y World Office lo recibió"]) expect(todo).toContain(rastro);
  }, 240_000);

  it("un mes con pendientes no se cierra, y la pantalla dice qué falta", async () => {
    const cierre = await contador.oprimir("/modulos/compras?pestana=fuentes", "Cerrar octubre de 2026 en Cable");
    expect(cierre.parametros.get("aviso")).toBeNull();
    expect(cierre.parametros.get("error")).toMatch(/Todavía no se puede cerrar/);
    expect(cierre.parametros.get("error")).toMatch(/necesitan atención/);
  }, 120_000);

  it("la colaboradora ya no carga compras: World Office las causa; no entra a la bandeja ni a la cola de salida", async () => {
    const colaboradora = new Navegador();
    expect((await colaboradora.ingresar("Yuliana Cardona")).destino).toBe("/mi-sede");
    // R17: «Cargar otro archivo» vive en «Lo que cargaste».
    const miSede = await ver(colaboradora, "/mi-sede/cargaste");
    expect(miSede).not.toContain("Cargar en Compras");
    expect(miSede).toContain("Cargar en Inventarios");

    const pantalla = await ver(colaboradora, "/modulos/compras?pestana=fuentes");
    expect(pantalla).toContain("Compras causadas por World Office");
    expect(pantalla).toContain("Las lee quien revisa las compras de todas las sedes");
    expect(pantalla).not.toContain("Cargar un archivo");
    expect(pantalla).not.toMatch(/Sede Cable|Sede Circunvalar/);

    expect((await colaboradora.pedir("/bandeja")).html).not.toContain("Lo que espera revisión");
    expect(await ver(colaboradora, "/salida")).not.toContain("La única puerta de salida");
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and sede_id <> ${CENTRO} limit 1`;
    expect(await ver(colaboradora, `/documentos/${doc?.id ?? ""}`)).not.toContain("Por qué quedó así");
  }, 300_000);
});
