// Criterio de hecho de B9, por las pantallas: un documento pasa por «sin confirmar» y queda en World Office sin
// duplicarse; el contador reversa un documento confirmado; la edición simulada en World Office aparece en
// «Necesita atención»; /migracion muestra el plan, el archivo, el control de saldos y las partidas abiertas; y las
// fallas inyectadas no se activan desde la interfaz.
// Recorre la aplicación levantada con `pnpm dev:doble 3001` como un navegador sin JavaScript. Las fallas se arman
// con la conexión de migraciones en doble_wo.fallas: la aplicación no tiene con qué armarlas.
//   ENTORNO=pruebas pnpm recorrido http://localhost:3001
// Necesita la base recién sembrada y la deja como la encontró. Sin URL_APP queda saltada.
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { archivosDeLaExportacion } from "../simulador/historico";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, enElDobleDe, limpiarDesde } from "./_limpieza";
import { Navegador, URL_APP, visible } from "./_navegador";
import { panelFijo } from "./_bandeja";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

describe.skipIf(!activa)("recorrido de robustez de la salida, reverso y archivo histórico (B9)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const CABLE = String(mes.tablas.sedes.find((s) => s.nombre === "Cable")?.id ?? "");
  const contador = new Navegador();
  const duena = new Navegador();
  let sql: Base;
  let inicio = "";
  let antes: Record<string, number> = {};
  let primero = "";

  const ver = async (navegador: Navegador, ruta: string): Promise<string> => visible((await navegador.pedir(ruta)).html);
  const documento = async (id: string) => {
    const [doc] = await sql<{ estado: string; prefijo: string | null; numero: string | null; tipo_documento: string; reversa_a: string | null; id_wo: string | null }[]>`
      select estado, prefijo, numero::text, tipo_documento, reversa_a, id_wo from documentos where id = ${id}`;
    if (!doc) throw new Error(`No existe el documento ${id}`);
    return doc;
  };
  // R1: el envío se reconoce en el doble por la marca del concepto ([PLT-<tipo>-<número>]).
  const enElDoble = async (id: string): Promise<number> => enElDobleDe(sql, await documento(id));
  const aprobarUno = async (): Promise<string> => {
    const [doc] = await sql<{ id: string }[]>`
      select id from documentos where empresa_id = ${empresa} and sede_id = ${CABLE} and modulo = 'egresos' and estado = 'en_revision' and tipo_documento = 'CE'
        -- R30: el que World Office ya tiene no sale hacia allá; esta prueba sigue uno que sí sale.
        and explicacion -> 'datos' ->> 'ya_en_world_office' is null order by fecha, id limit 1`;
    if (!doc) throw new Error("No quedan egresos por revisar en Cable");
    const aprobado = await contador.oprimir(`/documentos/${doc.id}`, "Aprobar este documento");
    expect(aprobado.parametros.get("error")).toBeNull();
    return doc.id;
  };
  const alDoble = (ruta: string, cuerpo: unknown, token = process.env.WO_API_TOKEN ?? "") =>
    fetch(new URL(`/api/doble-wo${ruta}`, URL_APP), { method: "POST", headers: { authorization: `WO ${token}`, "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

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
    // R2: las compras se leen de World Office y, sin cambios, no salen. Lo que recorre la salida son los egresos.
    const procesado = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer de World Office y procesar");
    expect(procesado.parametros.get("error")).toBeNull();
    const egresos = await contador.oprimir("/modulos/egresos?pestana=fuentes", "Procesar");
    expect(egresos.parametros.get("error")).toBeNull();
  }, 240_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await sql`delete from doble_wo.fallas`;
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("desde /salida un documento pasa por «sin confirmar» y queda en World Office sin duplicarse", async () => {
    primero = await aprobarUno();
    // El doble guarda el documento y corta la respuesta a la mitad.
    await sql`insert into doble_wo.fallas (tipo, guardar, demora_ms, en) values ('corte', true, 0, 'crear')`;
    const enviado = await contador.oprimir("/salida", "Enviar");
    expect(enviado.parametros.get("error")).toBeNull();
    expect(enviado.parametros.get("aviso")).toContain("1 quedó sin confirmar");
    // R60: una ficha por estado; la lista de la elegida dice su número (y el «?» explica qué se pregunta).
    const sinConfirmar = await ver(contador, "/salida?vista=sin-confirmar");
    expect(sinConfirmar).toContain("Sin confirmar (1)");
    expect(sinConfirmar).toContain("Antes de reintentar, la plataforma pregunta a World Office si ya lo tiene");
    expect((await documento(primero)).estado).toBe("incierto");
    expect(await enElDoble(primero)).toBe(1);

    const verificado = await contador.oprimir("/salida", "Preguntar a World Office por los sin confirmar");
    expect(verificado.parametros.get("error")).toBeNull();
    expect(verificado.parametros.get("aviso")).toContain("1 ya estaba en World Office: quedó allá sin enviarlo otra vez");
    expect(await ver(contador, "/salida?vista=sin-confirmar")).toContain("Sin confirmar (0)");
    expect(await ver(contador, "/salida?vista=en-wo")).toContain("En World Office (1)");
    expect((await documento(primero)).estado).toBe("confirmado");
    expect(await enElDoble(primero)).toBe(1);
    const [intentos] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${primero}`;
    expect(intentos?.n).toBe(1);
    expect(await ver(contador, `/documentos/${primero}`)).toContain("World Office ya lo tenía: se confirmó al consultarlo, sin enviarlo otra vez");
  }, 240_000);

  it("el contador reversa un documento confirmado: el reverso queda por revisar, enlazado, y sale por el mismo ciclo", async () => {
    const ruta = `/documentos/${primero}`;
    // R53: el reverso va en «Más» (la hoja `dialog#mas`), plegado en «Corregir con un reverso…», con su campo y su
    // botón; sin JavaScript sigue en el HTML y se envía igual.
    const html = (await contador.pedir(ruta)).html;
    const mas = panelFijo(html, "mas");
    expect(mas).toContain("Corregir con un reverso…");
    expect(mas).toContain("Reversar este documento");
    expect(mas).toContain("se corrige con un documento de reverso");

    const sinMotivo = await contador.oprimir(ruta, "Reversar este documento", [["motivo", ""]]);
    expect(sinMotivo.parametros.get("error")).toMatch(/motivo/i);
    const reversado = await contador.oprimir(ruta, "Reversar este documento", [["motivo", "Se registró con la cuenta equivocada"]]);
    expect(reversado.parametros.get("error")).toBeNull();
    expect(reversado.destino).toMatch(/^\/documentos\//);
    const reverso = (reversado.destino ?? "").split("/").pop() ?? "";
    expect(reverso).not.toBe(primero);
    expect(reversado.parametros.get("aviso")).toContain("El reverso quedó por revisar");

    expect(await documento(reverso)).toMatchObject({ estado: "en_revision", reversa_a: primero, tipo_documento: "CC" });
    const original = await documento(primero);
    expect(original.estado).toBe("reversado");
    const delReverso = await ver(contador, `/documentos/${reverso}`);
    expect(delReverso).toContain(`Reversa el documento CE ${original.prefijo ?? ""}-${original.numero ?? ""}`);
    expect(delReverso).toContain("Se registró con la cuenta equivocada");
    expect(await ver(contador, ruta)).toContain("Reversado");

    expect((await contador.oprimir(`/documentos/${reverso}`, "Aprobar este documento")).parametros.get("error")).toBeNull();
    const enviado = await contador.oprimir("/salida", "Enviar");
    expect(enviado.parametros.get("aviso")).toContain("1 quedó en World Office");
    expect((await documento(reverso)).estado).toBe("confirmado");
  }, 240_000);

  it("la edición simulada en World Office aparece en «Necesita atención» del módulo", async () => {
    const id = await aprobarUno();
    expect((await contador.oprimir("/salida", "Enviar")).parametros.get("aviso")).toContain("1 quedó en World Office");
    const doc = await documento(id);
    const editado = await alDoble("/demo/editarDocumento", { id: Number(doc.id_wo), codigoDocumento: doc.tipo_documento, accion: "editar" });
    expect(editado.status).toBe(200);

    const revisado = await contador.oprimir("/salida", "Revisar en World Office lo que ya recibió");
    expect(revisado.parametros.get("error")).toBeNull();
    expect(revisado.parametros.get("aviso")).toContain("1 cambió en World Office");
    const atencion = await ver(contador, "/modulos/egresos?pestana=atencion");
    expect(atencion).toContain("Cambiado en World Office");
    expect(atencion).toContain(`${doc.tipo_documento} ${doc.prefijo ?? ""}-${doc.numero ?? ""}`);
    expect(atencion).toMatch(/Qué sigue:[^.]*World Office/);
    // La dueña lo ve también en el panel de la sede, como algo que necesita atención.
    expect(await ver(duena, "/modulos/egresos?pestana=atencion")).toContain("Cambiado en World Office");
  }, 240_000);

  it("/migracion muestra el plan, carga el histórico (y rechaza un archivo sin el contrato), lo cuadra contra la nube, busca en él, y muestra el control de saldos con su diferencia y las partidas abiertas", async () => {
    // Egresos ya se procesó al empezar (R2): el pago de la partida abierta ya cruzó.
    const vacia = await ver(contador, "/migracion");
    for (const dato of ["Los seis pasos", "4. Archivo histórico", "Construido con datos de prueba", "Prototipo con datos de prueba", "Partidas abiertas al corte (6)", "Cargar al histórico"]) expect(vacia).toContain(dato);
    const [{ n: antes } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from historico_documentos where empresa_id = ${empresa}`;
    if (antes === 0) expect(vacia).toContain("Todavía no hay histórico cargado.");
    expect(vacia).toContain("Pagada en octubre");
    expect(vacia.match(/Sigue abierta/g)).toHaveLength(5);

    // R42: un archivo con las columnas de B9 se rechaza diciendo cuáles faltan, y no deja nada.
    const ejemplo = generarMes().exportacionDelEscritorio.movimiento;
    const malo = await contador.oprimir("/migracion", "Cargar al histórico", [["tipo", "historico_movimiento"], ["archivo", { archivo: "viejo.csv", contenido: "fecha,tipo_documento,numero,sede,cuenta,tercero,descripcion,debito,credito\n2026-01-01,CC,SI-1,,111005,,x,1,0\n", tipo: "text/csv" }]]);
    expect(malo.parametros.get("error")).toMatch(/faltan las columnas .*Las columnas van separadas por punto y coma/);
    const cargado = await contador.oprimir("/migracion", "Cargar al histórico", [["tipo", "historico_movimiento"], ["archivo", { archivo: "historico-movimiento.csv", contenido: ejemplo, tipo: "text/csv" }]]);
    expect(cargado.parametros.get("error")).toBeNull();
    expect(cargado.parametros.get("aviso")).toContain("1.084 documentos de 2024 a 2026, ninguno con problemas.");

    // R43: sin los saldos iniciales de la nube, «Cuadre» dice qué archivo falta; con ellos, las tres diferencias sembradas.
    // Otro archivo del recorrido (el del contador) puede haberlos cargado ya: entonces no falta, y no se cargan otra vez
    // (un archivo nuevo del mismo corte reemplaza al anterior, y al limpiar se perderían los de ese archivo).
    const [{ n: enLaNube } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from saldos_iniciales_nube where empresa_id = ${empresa}`;
    if (enLaNube === 0) {
      expect(await ver(contador, "/migracion")).toContain("Falta el archivo de saldos iniciales de la nube");
      const nube = archivosDeLaExportacion(generarMes().exportacionDelEscritorio).find((a) => a.nombre === "saldos-iniciales-nube.csv")?.contenido ?? "";
      const conNube = await contador.oprimir("/migracion", "Cargar al histórico", [["tipo", "saldos_iniciales_nube"], ["archivo", { archivo: "saldos-iniciales-nube.csv", contenido: nube, tipo: "text/csv" }]]);
      expect(conNube.parametros.get("error")).toBeNull();
      expect(conNube.parametros.get("aviso")).toMatch(/^Saldos iniciales de la nube: \d+ saldos por cuenta, tercero y centro de costo, al 30\/09\/2026\./);
    }

    const pagina = await ver(contador, "/migracion");
    for (const dato of ["Cuadre", "3 diferencias", "Falta en el histórico un documento: CE ", "Bebidas del Eje S.A.S. está en la nube con el NIT 9001000074", "La cuenta 510506 está en la nube como 510515", "Ver los documentos de cada tipo, mes por mes"]) expect(pagina).toContain(dato);
    for (const dato of ["Archivo histórico de 2024 a 2026", "Solo consulta", "Buscar en el histórico", "Control de saldos", "Partidas abiertas al corte (6)"]) expect(pagina).toContain(dato);
    expect(pagina).toMatch(/143505[^]*Inventario[^]*250\.000/);
    expect(pagina).toContain("1 cuenta no cuadra");

    const porTercero = await ver(contador, "/migracion?tercero=900100001&desde=2024-01-01&hasta=2024-12-31");
    expect(porTercero).toMatch(/\d+ documentos encontrados/);
    expect(porTercero).toContain("Carnes La Pradera");
    const porNombre = await ver(contador, "/migracion?tercero=Pradera&desde=2024-01-01&hasta=2024-12-31");
    expect(porNombre.match(/(\d+) documentos encontrados/)?.[1]).toBe(porTercero.match(/(\d+) documentos encontrados/)?.[1]);
    const porDocumento = await ver(contador, "/migracion?documento=NC+SI+2");
    expect(porDocumento).toContain("1 documento encontrado");
    expect(porDocumento).toContain("Toda la empresa");
    const [{ id: si } = { id: "" }] = await sql<{ id: string }[]>`select id::text from historico_documentos where empresa_id = ${empresa} and tipo_documento = 'NC' and prefijo = 'SI' and numero = '2'`;
    const abierto = await ver(contador, `/migracion?documento=NC+SI+2&doc=${si}`);
    expect(abierto).toContain("NC SI 2 del");
    expect(abierto).toContain("Saldo inicial de inventario");
    expect(await ver(contador, "/migracion?tercero=Nadie+con+este+nombre")).toContain("Ningún documento cumple esas condiciones.");
    // La dueña también lo ve.
    expect(await ver(duena, "/migracion")).toContain("Archivo histórico de 2024 a 2026");

    // Lo único que se envía por POST, además de «Salir», es la carga; la búsqueda va por la dirección.
    const html = (await contador.pedir("/migracion")).html;
    const enviables = [...html.matchAll(/<form[^>]*method="post"[^>]*>([\s\S]*?)<\/form>/gi)].map((m) => visible(m[1] ?? "").trim());
    expect(enviables.some((e) => e.includes("Cargar al histórico"))).toBe(true);
    expect(enviables.every((e) => e === "Salir" || e.includes("Cargar al histórico"))).toBe(true);
    expect(html).toMatch(/<form[^>]*method="get"[^>]*action="\/migracion#historico"|<form[^>]*action="\/migracion#historico"[^>]*method="get"/i);
  }, 240_000);

  it("las fallas inyectadas no se activan desde la interfaz: ninguna pantalla ni ruta las arma", async () => {
    for (const ruta of ["/salida", "/migracion", "/modulos/compras", `/documentos/${primero}`]) {
      for (const html of [(await contador.pedir(ruta)).html, (await duena.pedir(ruta)).html]) expect(html, ruta).not.toMatch(/falla|tiempo_agotado|inyect/i);
    }
    for (const ruta of ["/fallas", "/demo/fallas", "/demo/armarFalla"]) expect((await alDoble(ruta, { tipo: "corte", guardar: true }) ).status, ruta).toBe(404);
    // La ruta del demo pide el token del doble.
    expect((await alDoble("/demo/editarDocumento", { accion: "borrar" }, "otro")).status).toBe(401);
    const [armadas] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.fallas`;
    expect(armadas?.n).toBe(0);
  }, 120_000);
});
