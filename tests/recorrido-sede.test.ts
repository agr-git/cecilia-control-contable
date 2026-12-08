// Criterio de hecho de B7, por las pantallas: la dueña abre la sede Norte, en Armenia (R15: en dos pasos), y la ve en «Cierre por sede» (R50: su tarjeta; antes, la grilla); Impuestos
// muestra «municipio sin tarifa» para esa sede hasta que el contador agrega la tarifa en /parametros; los tres roles
// abren su página de ayuda; /migracion muestra el plan; y un documento lleva su hilo de comentarios.
// Recorre la aplicación como un navegador sin JavaScript.
//   ENTORNO=pruebas pnpm recorrido http://localhost:3001
// Necesita la base recién sembrada y la deja como la encontró. Sin URL_APP queda saltada.
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";
import { Navegador, URL_APP, visible } from "./_navegador";

// R50: la tarjeta de una sede en «Cierre por sede» (antes, su fila de la grilla): del `data-sede` de su <li> al de la
// siguiente, o a «Más de …».
function tarjetaDe(html: string, id: string): string {
  const desde = html.indexOf(`data-sede="${id}"`);
  if (desde < 0) return "";
  const fin = html.slice(desde + 1).search(/data-sede="|data-mas=/);
  return html.slice(desde, fin < 0 ? undefined : desde + 1 + fin);
}
// R50: el panel de una parte, que el servidor pinta solo con `?panel=parte-<sede>-<clave>` (antes, las líneas iban en la fila).
function panelDeParte(html: string): string {
  const desde = html.indexOf("data-panel-parte=");
  return desde < 0 ? "" : html.slice(desde);
}
const PARTES = ["compras", "soportes", "caja", "datafonos", "nomina", "inventario", "ica"] as const;

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

describe.skipIf(!activa)("recorrido de sede nueva, ayuda, migración y comentarios (hecho cuando 1 a 4)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  const duena = new Navegador();
  const contador = new Navegador();
  const colaboradora = new Navegador();
  let sql: Base;
  let inicio = "";
  let antes: Record<string, number> = {};
  let norte = "";

  const ver = async (navegador: Navegador, ruta: string): Promise<string> => visible((await navegador.pedir(ruta)).html);
  const NORTE: [string, string][] = [
    ["nombre", "Norte"], ["hereda_de", CENTRO], ["municipio", "Armenia"], ["codigo_municipio", "63001"], ["centro_costo_wo", "CC-04"], ["bodega_wo", "BOD-04"],
    ["cuentas_bancarias", "Banco de ejemplo · ahorros 000-000004"], ["datafonos", "DAT-NOR-01\nDAT-NOR-02"],
    ["tiene_aviso", "si"], // R40: la sede nueva dice si tiene aviso
  ];

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Este recorrido parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    expect((await duena.ingresar("Cecilia Marulanda")).destino).toBe("/panel");
    // R19 (DR-20): el contador entra a su inicio.
    expect((await contador.ingresar("Hernán Ospina")).destino).toBe("/inicio");
    expect((await colaboradora.ingresar("Yuliana Cardona")).destino).toBe("/mi-sede");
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

  it("cada rol abre su propia página de ayuda, y los tres ven el plan de migración", async () => {
    const deLaDuena = await ver(duena, "/ayuda");
    for (const dato of ["Ayuda para la dueña", "La primera vez", "Cada día", "Cada semana", "En cada cierre de mes", "Qué significa cada palabra", "A quién acudir", "Devuelto por World Office", "Ir a Cierre por sede", "Ir a Abrir una sede"]) expect(deLaDuena).toContain(dato);
    expect(deLaDuena).not.toContain("Ayuda para el contador");

    const delContador = await ver(contador, "/ayuda");
    for (const dato of ["Ayuda para el contador", "Cada día", "Cada semana", "En cada cierre de mes", "Necesita atención", "Ir a Bandeja", "Ir a Parámetros", "Cálculo sin validar por un contador"]) expect(delContador).toContain(dato);
    for (const ajeno of ["Ayuda para la dueña", "Ir a Accesos", "Ir a Abrir una sede"]) expect(delContador).not.toContain(ajeno);

    const deLaSede = await ver(colaboradora, "/ayuda");
    for (const dato of ["Ayuda para el colaborador de sede", "Cada día", "Cada semana", "En cada cierre de mes", "Ir a Mi sede", "Atrasado", "A quién acudir"]) expect(deLaSede).toContain(dato);
    for (const ajeno of ["Ir a Bandeja", "Ir a Parámetros", "Ir a Accesos", "Ir a Nómina"]) expect(deLaSede).not.toContain(ajeno);

    // El menú de cada rol lleva a la ayuda; el plan de migración, a la dueña y al contador (en Ajustes y en «Ir a…»).
    // R12 (decisión 0007): el colaborador ya no tiene Migración; el servidor le dice que no es de su rol.
    for (const [navegador, inicioDelRol] of [[duena, "/panel"], [contador, "/bandeja"]] as const) {
      const html = (await navegador.pedir(inicioDelRol)).html;
      expect(html).toContain('href="/ayuda"');
      expect(html).toContain('href="/migracion"');
      const plan = await ver(navegador, "/migracion");
      for (const dato of ["Migración: el plan", "Esto es un plan, no una migración hecha", "1. Inventario de lo que pasa y lo que no", "2. Exportaciones del escritorio", "3. Corte", "4. Archivo histórico", "5. Control de saldos", "6. Partidas abiertas", "El contador de la empresa, desde su World Office de escritorio", "Quién da el visto bueno", "El contador de Cecilia firma los cuadres", "A cargo de quien implemente", "Lo que no está resuelto"]) expect(plan).toContain(dato);
      expect(plan, "sin plazos de la migración (Alejo, 05/12/2026)").not.toMatch(/semana/i);
    }
    const deLaColaboradora = (await colaboradora.pedir("/mi-sede")).html;
    expect(deLaColaboradora).toContain('href="/ayuda"');
    expect(deLaColaboradora).not.toContain('href="/migracion"');
    const sinPlan = await ver(colaboradora, "/migracion");
    expect(sinPlan).toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");
    expect(sinPlan).not.toContain("Esto es un plan, no una migración hecha");
  }, 300_000);

  // R15: abrir una sede va en dos pasos. El paso 1 es un formulario GET que lleva a /sedes/nueva?paso=2 con lo escrito
  // (aquí se pide esa dirección directamente); el paso 2 lleva lo del paso 1 en campos ocultos y pregunta de qué sede
  // copia las reglas. Al terminar, la pantalla dice «Abriste Norte.» e invita a una persona de Norte; los datos de la
  // sede, que antes se leían en el resumen, se comprueban en la base.
  it("solo la dueña llega al formulario; abre Norte en Armenia en dos pasos y la ve en «Cierre por sede», con pendientes y sin atraso", async () => {
    const PASO_1 = NORTE.filter(([campo]) => ["nombre", "municipio", "codigo_municipio", "centro_costo_wo", "bodega_wo"].includes(campo));
    const PASO_2 = NORTE.filter(([campo]) => !PASO_1.some(([c]) => c === campo));
    const paso2 = (datos: [string, string][]) => `/sedes/nueva?${new URLSearchParams([["paso", "2"], ...datos]).toString()}`;
    for (const navegador of [contador, colaboradora]) {
      const pagina = await ver(navegador, "/sedes/nueva");
      expect(pagina).not.toContain("Abrir la sede");
      expect(pagina).not.toContain("Paso 1 de 2");
    }
    expect(await ver(duena, "/panel")).not.toContain("Norte");
    const formulario = await ver(duena, "/sedes/nueva");
    for (const dato of ["Abrir una sede", "Paso 1 de 2 · la sede", "Nombre de la sede", "Municipio", "Código del municipio", "Centro de costo en World Office", "Bodega en World Office", "Seguir"]) expect(formulario).toContain(dato);
    const segundo = await ver(duena, paso2(PASO_1));
    for (const dato of ["Paso 2 de 2 · lo que hereda", "¿De qué sede copia las reglas?", "¿Cómo llegan sus ventas?", "¿Tiene aviso a la calle?", "avisos y tableros", "Se puede cambiar después, en la sede.", "Cuentas bancarias, una por renglón", "Datáfonos, uno por renglón", "Abrir la sede", "Volver"]) expect(segundo).toContain(dato);

    // Un código de municipio mal escrito no pasa del paso 1 (R15: se valida antes de mostrar el paso 2), y no abre nada.
    const mala = await ver(duena, paso2(PASO_1.map(([campo, valor]) => (campo === "codigo_municipio" ? [campo, "6300"] : [campo, valor]))));
    expect(mala).toContain("cinco dígitos");
    expect(mala).toContain("Paso 1 de 2 · la sede");
    expect(mala).not.toContain("Abrir la sede");

    const abierta = await duena.oprimir(paso2(PASO_1), "Abrir la sede", PASO_2);
    expect(abierta.parametros.get("error")).toBeNull();
    expect(abierta.destino).toBe("/sedes/nueva");
    norte = abierta.parametros.get("abierta") ?? "";
    expect(norte).toMatch(/^[0-9a-f-]{36}$/);

    const hecha = (await duena.pedir(`/sedes/nueva?${abierta.parametros.toString()}`)).html;
    const resumen = visible(hecha);
    for (const dato of [
      "Abriste Norte.", "Ya aparece en tu inicio, todavía sin movimientos.", "Invitar a una persona de Norte", "Ir al inicio",
      "Armenia no tiene tarifa de ICA", "ica.tarifa.63001", "Agregar la tarifa en Parámetros",
      // R51: la alerta del catálogo, en una línea como la maqueta (antes: «… no está el centro de costo CC-04 ni la bodega BOD-04»).
      "Falta crear en World Office el centro de costo CC-04 y la bodega BOD-04",
    ]) expect(resumen).toContain(dato);
    expect(hecha).toContain(`/accesos/invitar?sede=${norte}`);
    const [guardada] = await sql<{ municipio: string; codigo_municipio: string; centro_costo_wo: string; bodega_wo: string; hereda_de: string; cuentas_bancarias: unknown; datafonos: unknown; tiene_aviso: boolean }[]>`
      select municipio, codigo_municipio, centro_costo_wo, bodega_wo, hereda_de::text, cuentas_bancarias, datafonos, tiene_aviso from sedes where id = ${norte}`;
    expect(guardada).toMatchObject({ municipio: "Armenia", codigo_municipio: "63001", centro_costo_wo: "CC-04", bodega_wo: "BOD-04", hereda_de: CENTRO, tiene_aviso: true });
    expect(JSON.stringify(guardada?.cuentas_bancarias)).toContain("000-000004");
    expect(JSON.stringify(guardada?.datafonos)).toContain("DAT-NOR-02");
    // «Invitar a una persona de Norte» abre la invitación con Norte ya marcada.
    expect(visible((await duena.pedir(`/accesos/invitar?sede=${norte}`)).html)).toContain("Crear la invitación");

    // R16: Norte aparece en el inicio, en «Tus sedes», sin atraso.
    expect(visible((await duena.pedir("/panel")).html)).toMatch(/Norte (Con pendientes|En curso), sin atraso/);
    // En «Cierre por sede» (R16: /cierre), de inmediato: cuatro sedes, y Norte con pendientes pero sin un día de atraso.
    // R50: una tarjeta por sede (antes, una fila de la grilla); las líneas de cada parte, en su panel.
    const panel = (await duena.pedir("/cierre?mes=2026-10")).html;
    const texto = visible(panel);
    for (const sede of ["Cable", "Centro", "Circunvalar", "Norte"]) expect(texto).toContain(sede);
    const tarjetaDeNorte = visible(tarjetaDe(panel, norte));
    expect(tarjetaDeNorte).toContain("Norte");
    // R8: por las siete partes del cierre. Antes, «No ha cerrado el mes: N de 7 partes listas»; ahora, «N de 7» en la cabecera.
    expect(tarjetaDeNorte).toMatch(/\d de 7/);
    expect(tarjetaDeNorte).toContain("Con pendientes");
    expect(tarjetaDeNorte).not.toContain("Atrasad");
    // «la sede abrió el …»: antes en la fila; ahora en el panel de la parte que espera un archivo.
    const paneles: string[] = [];
    for (const clave of PARTES) paneles.push(visible(panelDeParte((await duena.pedir(`/cierre?mes=2026-10&panel=parte-${norte}-${clave}`)).html)));
    expect(paneles.join(" ")).toContain("la sede abrió el");
    expect(paneles.join(" ")).not.toContain("Atrasad");

    // El mismo nombre no abre dos veces, y queda en la bitácora.
    const repetida = await duena.oprimir(paso2(PASO_1), "Abrir la sede", PASO_2);
    expect(repetida.parametros.get("error")).toContain("Ya hay una sede");
    const bitacora = await ver(duena, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */;
    for (const dato of ["Abrió una sede", "sede: Norte", "municipio: Armenia (63001)", "hereda las reglas de: Centro"]) expect(bitacora).toContain(dato);
  }, 300_000);

  it("Impuestos muestra «municipio sin tarifa» para Norte, lleva a Parámetros y deja de mostrarlo cuando el contador agrega la tarifa", async () => {
    for (const modulo of ["compras", "egresos", "conciliacion"]) {
      // R2: compras se lee de World Office.
      const procesado = await contador.oprimir(`/modulos/${modulo}?pestana=fuentes`, modulo === "compras" ? "Leer de World Office y procesar" : "Procesar");
      expect(procesado.parametros.get("error"), modulo).toBeNull();
    }
    const calculado = await contador.oprimir("/modulos/impuestos?pestana=fuentes", "Calcular con los archivos de Inventarios");
    expect(calculado.parametros.get("error")).toBeNull();

    const atencion = (await contador.pedir("/modulos/impuestos?pestana=atencion")).html;
    const texto = visible(atencion);
    for (const dato of ["Municipio sin tarifa de ICA", "Sede Norte", "ica.tarifa.63001", "Sin ventas cargadas", "Agregue en Parámetros la tarifa ica.tarifa.63001", "Agregar ese valor en Parámetros"]) expect(texto).toContain(dato);
    expect(atencion).toContain('href="/parametros?clave=ica.tarifa.63001"');
    // La dueña lo ve también en «Cierre por sede»: el ICA de Norte necesita atención (R8: la parte «ICA de la sede»; R16:
    // /cierre). R50: en la tarjeta, la píldora de la parte; la línea, en su panel (antes, las dos en la fila de la grilla).
    const conElIca = (await duena.pedir(`/cierre?mes=2026-10&panel=parte-${norte}-ica`)).html;
    const icaDeNorte = visible(/<li[^>]*data-parte="ica"[^>]*>[\s\S]*?<\/li>/.exec(tarjetaDe(conElIca, norte))?.[0] ?? "");
    expect(icaDeNorte).toContain("ICA de la sede");
    expect(icaDeNorte).toContain("Necesita atención");
    expect(visible(panelDeParte(conElIca))).toContain("Necesita atención: Municipio sin tarifa de ICA");

    // El enlace llega a Parámetros con la tarifa ya escrita.
    const parametros = (await contador.pedir("/parametros?clave=ica.tarifa.63001")).html;
    expect(parametros).toMatch(/<input[^>]*name="clave_nueva"[^>]*value="ica\.tarifa\.63001"|<input[^>]*value="ica\.tarifa\.63001"[^>]*name="clave_nueva"/);
    const agregado = await contador.oprimir("/parametros?clave=ica.tarifa.63001", "Agregar la vigencia", [["clave", ""], ["clave_nueva", "ica.tarifa.63001"], ["valor", "0.006"], ["vigente_desde", "2026-10-01"], ["fuente", "Acuerdo municipal de ejemplo, no el real"], ["estado", "supuesto"]]);
    expect(agregado.parametros.get("error")).toBeNull();

    const [pendiente] = await sql<{ id: string }[]>`select id from excepciones where empresa_id = ${empresa} and modulo = 'impuestos' and motivo = 'municipio_sin_tarifa' and sede_id = ${norte} and estado = 'abierta'`;
    const otraVez = await contador.oprimir("/modulos/impuestos?pestana=atencion", "procesar otra vez", [], pendiente?.id ?? "sin-excepcion");
    expect(otraVez.parametros.get("error")).toBeNull();
    const despues = await ver(contador, "/modulos/impuestos?pestana=atencion");
    expect(despues).not.toContain("Municipio sin tarifa de ICA");
    expect(despues).not.toContain("ica.tarifa.63001");
    // Quedan la diferencia del datáfono de Centro, desde R40 las dos de la retención de ICA practicada (AT-1373 y BE-1261)
    // y desde R41 las tres de los cruces contra World Office (BE-1260, BE-1261 y el impuesto al consumo de Cable del 17/10).
    expect(despues).toContain("6 casos necesitan atención.");
    // Norte sigue en la pantalla solo donde debe: tiene su mes abierto, como las otras tres.
    expect(despues).toContain("Cerrar octubre de 2026 en Norte");
  }, 600_000);

  it("un documento lleva su hilo de comentarios: escriben el contador, la sede y la dueña, y la otra sede no lo ve", async () => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and modulo = 'compras' and sede_id = ${CENTRO} and estado = 'en_revision' order by fecha, id limit 1`;
    const ruta = `/documentos/${doc?.id ?? ""}`;
    // R53: «Comentarios» es un bloque plegado (`details#comentarios`) con el número en su resumen, no en el título
    // («Comentarios (0)» → «Comentarios 0»). El hilo y el formulario siguen en el HTML, dentro del plegable.
    const antes = (await contador.pedir(ruta)).html;
    expect(antes).toMatch(/<details[^>]*\bid="comentarios"/);
    expect(visible(antes)).toContain("Comentarios 0");

    const pregunta = await contador.oprimir(ruta, "Comentar", [["texto", "¿Esta factura es de la sede Centro?"]]);
    expect(pregunta.parametros.get("error")).toBeNull();
    expect(pregunta.destino).toBe(ruta);
    expect((await colaboradora.oprimir(ruta, "Comentar", [["texto", "Sí, la recibí yo el lunes."]])).parametros.get("error")).toBeNull();
    expect((await duena.oprimir(ruta, "Comentar", [["texto", "Gracias a los dos."]])).parametros.get("error")).toBeNull();
    expect((await contador.oprimir(ruta, "Comentar", [["texto", "   "]])).parametros.get("error")).toContain("Escribe el comentario");

    // Cada quien ve el hilo completo, con el nombre de los demás y «Tú» en lo suyo.
    const delContador = await ver(contador, ruta);
    for (const dato of ["Comentarios 3", "¿Esta factura es de la sede Centro?", "Sí, la recibí yo el lunes.", "Gracias a los dos.", "Yuliana Cardona", "Cecilia Marulanda", "Tú ·"]) expect(delContador).toContain(dato);
    const deLaSede = await ver(colaboradora, ruta);
    for (const dato of ["Comentarios 3", "¿Esta factura es de la sede Centro?", "Hernán Ospina", "Tú ·"]) expect(deLaSede).toContain(dato);

    // El colaborador de Cable no ve el documento ni su hilo.
    const cable = new Navegador();
    expect((await cable.ingresar("Brayan Giraldo")).destino).toBe("/mi-sede");
    const ajeno = await ver(cable, ruta);
    expect(ajeno).not.toContain("Comentarios");
    expect(ajeno).not.toContain("¿Esta factura es de la sede Centro?");
    expect(await ver(duena, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).toContain("Comentó un documento");
  }, 300_000);
});
