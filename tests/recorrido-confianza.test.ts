// Criterio de hecho de B8, por las pantallas: cada rol ve su primer uso guiado; una factura sin regla llega a la
// bandeja con la cuenta sugerida y marcada, y aprobarla no la desmarca; el contador corrige una cuenta, la guarda
// como regla y ve los pendientes reprocesados; la dueña activa una política y el panel muestra lo aprobado solo;
// la dueña ve la plataforma como el colaborador de una sede, sin poder actuar; y el resumen semanal está en el panel.
// Recorre la aplicación como un navegador sin JavaScript. La aplicación debe estar levantada con
// `pnpm dev:doble 3001`, que deja el modelo de lenguaje en respuestas grabadas (lib/modelo.ts): aquí no se
// llama a ningún modelo real. Desde R9 el modelo viene apagado: la dueña lo activa en Ajustes, «Modelo de lenguaje» (R15: /modelo; antes, una tarjeta de /accesos).
//   ENTORNO=pruebas pnpm recorrido http://localhost:3001
// Necesita la base recién sembrada y la deja como la encontró. Sin URL_APP queda saltada.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { causarEnElDoble } from "./_compras";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";
import { documentosDe, filaDelDocumento, panelAbierto, panelDelDocumento, panelFijo } from "./_bandeja";
import { Navegador, URL_APP, visible } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";
const EXTINTOR = "Extintor multipropósito ABC de 10 libras";
const BOTIQUIN = "Botiquín de primeros auxilios tipo A"; // el único renglón que el modelo grabado conoce

describe.skipIf(!activa)("recorrido de confianza, modelo y comunicación (hecho cuando 2 a 7)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const CABLE = String(mes.tablas.sedes.find((s) => s.nombre === "Cable")?.id ?? "");
  const DE_CABLE = mes.usuarios.find((u) => u.correo === "cable@cecilia.test")?.id ?? "";
  // R2: las compras las causó World Office; la del extintor es una compra del doble.
  const causadas = mes.doble.comprasDian.filter((c) => c.estado === "causada").length;
  const delExtintor = mes.doble.comprasDian.find((c) => c.reglones.some((r) => r.concepto === EXTINTOR));
  const duena = new Navegador();
  const contador = new Navegador();
  const deCable = new Navegador();
  let sql: Base;
  let inicio = "";
  let antes: Record<string, number> = {};

  const ver = async (navegador: Navegador, ruta: string): Promise<string> => visible((await navegador.pedir(ruta)).html);
  // R55: el estado del modelo es una píldora junto al título («Apagado» o «Activo»), marcada con data-estado-modelo.
  const estadoDelModelo = async (navegador: Navegador): Promise<string> => /data-estado-modelo="(\w+)"/.exec((await navegador.pedir("/modelo")).html)?.[1] ?? "";
  // R2: otra compra con los mismos renglones (otro id, otro número y otro CUFE), causada por World Office en el doble.
  const documentoDe = async (idWo: number): Promise<string> => {
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and llave_origen = ${`wo:${idWo}`} and estado <> 'descartado'`;
    if (!doc) throw new Error(`No hay documento para la compra ${idWo}`);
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
    expect((await duena.ingresar("Cecilia Marulanda")).destino).toBe("/panel");
    // R19 (DR-20): el contador entra a su inicio, ya no a la bandeja.
    expect((await contador.ingresar("Hernán Ospina")).destino).toBe("/inicio");
    expect((await deCable.ingresar("Brayan Giraldo")).destino).toBe("/mi-sede");
  }, 180_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      // R9: el modelo vuelve a quedar apagado, como lo deja la siembra.
      await sql`delete from vault.secrets where id in (select llave_id from modelo_empresa where empresa_id = ${empresa} and llave_id is not null)`;
      await sql`delete from modelo_empresa where empresa_id = ${empresa}`;
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  it("cada rol ve su primer uso guiado sobre su pantalla de inicio, lo recorre paso a paso, lo cierra y lo vuelve a abrir desde la ayuda", async () => {
    // R7: el contador tiene cinco pasos. R19: el primero es su inicio (/inicio). R59 (M3, A): en su inicio, «Por dónde
    // empiezo» en tres pasos que llevan al lugar real, como la dueña; los cinco de antes siguen en Ayuda («La primera
    // vez») y en el manual. Antes: «Tus primeros pasos · paso N de 5», uno a la vez (?guia=N).
    const GUIA = 'aria-label="Por dónde empiezo"';
    const inicioConGuia = (await contador.pedir("/inicio")).html;
    const delContador = visible(inicioConGuia);
    expect(inicioConGuia).toContain(GUIA);
    expect(delContador).toMatch(/Por dónde empiezo [0-3] de 3/);
    for (const titulo of ["Resuelve lo que te toca", "Mira la bandeja", "Revisa el cierre por sede"]) expect(delContador, titulo).toContain(titulo);
    for (const destino of ["/inicio#te-toca", "/bandeja", "/cierre"]) expect(inicioConGuia, destino).toContain(`href="${destino}"`);
    expect(delContador).not.toContain("Tus primeros pasos");
    const ayudaDelContador = await ver(contador, "/ayuda");
    expect(ayudaDelContador).toContain("La primera vez");
    expect(ayudaDelContador).toContain("Abre tu inicio: arriba, «Te toca a ti»");
    expect(ayudaDelContador).toContain("La trabaja el auxiliar contable");
    expect(await ver(contador, "/bandeja")).not.toContain("Por dónde empiezo");

    // R49: la guía de la dueña es «Por dónde empiezo», a la vista en su inicio: tres pasos que llevan al lugar real
    // (el primero, «Te toca a ti» de su inicio), su avance «N de 3» y «Cerrar». Ya no es «Tus primeros pasos · paso 1 de 4».
    const GUIA_DE_LA_DUENA = 'aria-label="Por dónde empiezo"';
    const panelDeLaDuena = (await duena.pedir("/panel")).html;
    const deLaDuena = visible(panelDeLaDuena);
    expect(panelDeLaDuena).toContain(GUIA_DE_LA_DUENA);
    expect(deLaDuena).toMatch(/Por dónde empiezo [0-3] de 3/);
    expect(deLaDuena).toContain("Autoriza lo que te toca"); // R16: su primer paso es su inicio
    for (const destino of ["/panel#te-toca", "/cierre", "/accesos"]) expect(panelDeLaDuena, destino).toContain(`href="${destino}"`);
    expect(deLaDuena).not.toContain("Tus primeros pasos");
    // R61 (M3, A): la de la sede también es «Por dónde empiezo», en Mi sede; antes, «Tus primeros pasos · paso 1 de 3»
    // con «Abre «Mi sede»…» (ese texto sigue en Ayuda y en el manual).
    const miSedeDeCable = (await deCable.pedir("/mi-sede")).html;
    const deLaSede = visible(miSedeDeCable);
    expect(miSedeDeCable).toContain(GUIA_DE_LA_DUENA);
    expect(deLaSede).toMatch(/Por dónde empiezo [0-3] de 3/);
    expect(deLaSede).toContain("Haz lo que te falta hoy");
    for (const destino of ["/mi-sede#te-falta", "/mi-sede/subir", "/mi-sede/cargaste"]) expect(miSedeDeCable, destino).toContain(`href="${destino}"`);
    expect(deLaSede).not.toContain("Tus primeros pasos");

    // El contador lo cierra («Cerrar», R59): no vuelve a salir, hasta que lo abre otra vez desde la ayuda.
    const cerrado = await contador.oprimir("/inicio", "Cerrar", [], "Cerrar la guía");
    expect(cerrado.destino).toBe("/inicio");
    expect(cerrado.parametros.get("aviso")).toContain("se pueden volver a abrir desde «Ayuda»");
    expect((await contador.pedir("/inicio")).html).not.toContain(GUIA);
    // Los de los demás siguen ahí: cada quien cierra el suyo. (R49: el de la dueña, «Por dónde empiezo».)
    expect((await duena.pedir("/panel")).html).toContain(GUIA_DE_LA_DUENA);
    const otraVez = await contador.oprimir("/ayuda", "Volver a ver mis primeros pasos");
    expect(otraVez.destino).toBe("/inicio");
    expect((await contador.pedir("/inicio")).html).toContain(GUIA);
    await contador.oprimir("/inicio", "Cerrar", [], "Cerrar la guía");

    // R49: la dueña cierra «Por dónde empiezo» con «Cerrar» (el mismo cierre de los primeros pasos): ya no sale en su
    // inicio y «Lo que debes saber» ofrece «Ver otra vez»; se ve otra vez con /panel?guia=1 y se reabre desde la ayuda.
    const cerradaLaGuia = await duena.oprimir("/panel", "Cerrar", [], "Cerrar la guía");
    expect(cerradaLaGuia.destino).toBe("/panel");
    expect(cerradaLaGuia.parametros.get("aviso")).toContain("se pueden volver a abrir desde «Ayuda»");
    const sinGuia = (await duena.pedir("/panel")).html;
    expect(sinGuia).not.toContain(GUIA_DE_LA_DUENA);
    expect(sinGuia).toContain('href="/panel?guia=1"');
    expect(visible(sinGuia)).toContain("Por dónde empiezo Ver otra vez");
    expect((await duena.pedir("/panel?guia=1")).html).toContain(GUIA_DE_LA_DUENA);
    const reabiertaLaGuia = await duena.oprimir("/ayuda", "Volver a ver mis primeros pasos");
    expect(reabiertaLaGuia.destino).toBe("/panel");
    // Queda abierta, como la dejó la siembra.
    expect((await duena.pedir("/panel")).html).toContain(GUIA_DE_LA_DUENA);
  }, 240_000);

  // R9: la llave del modelo, por la pantalla. El proveedor es un servidor falso compatible con la API de OpenAI en
  // 127.0.0.1: la aplicación lo llama al probar la llave. La llave nunca aparece en una pantalla ni en la bitácora.
  // R15: el modelo se mudó de la tarjeta al final de /accesos a su propia pantalla, /modelo (Ajustes); los textos son los mismos.
  it("la dueña pone una llave, la prueba, la activa, la apaga y la quita, sin verla nunca completa (R9)", async () => {
    const LLAVE = `sk-recorrido-r9-${"q".repeat(20)}k9z3`;
    const llamadas: string[] = [];
    const servidor = createServer((req, res) => {
      llamadas.push(`${req.method} ${req.url} ${req.headers.authorization === `Bearer ${LLAVE}` ? "con la llave" : "sin la llave"}`);
      req.resume();
      req.on("end", () => {
        const bien = req.headers.authorization === `Bearer ${LLAVE}`;
        res.writeHead(bien ? 200 : 401, { "content-type": "application/json" });
        res.end(JSON.stringify(bien ? { choices: [{ message: { content: "ok" } }] } : { error: { message: "bad key" } }));
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    const direccion = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`;
    try {
      const antesDeLaLlave = await ver(duena, "/modelo");
      expect(await estadoDelModelo(duena)).toBe("apagado");
      expect(antesDeLaLlave).toContain("Sin llave.");
      const campos = (llave: string): [string, string][] => [["proveedor", "compatible_openai"], ["direccion", direccion], ["nombre_modelo", "modelo-falso"], ["llave", llave]];

      // Una llave que el proveedor no acepta no se guarda ni se activa.
      const mala = await duena.oprimir("/modelo", "Probar y guardar la llave", campos(`sk-otra-${"x".repeat(20)}`));
      expect(mala.parametros.get("error")).toBe("La llave no se guardó ni se activó: El proveedor no aceptó la llave (401). Revisa que esté completa y vigente.");
      const puesta = await duena.oprimir("/modelo", "Probar y guardar la llave", campos(LLAVE));
      expect(puesta.parametros.get("error")).toBeNull();
      expect(puesta.parametros.get("aviso")).toBe("La llave respondió y quedó guardada: terminada en …k9z3. El modelo sigue apagado hasta que lo actives.");
      expect(llamadas).toEqual(["POST /v1/chat/completions sin la llave", "POST /v1/chat/completions con la llave"]);
      const conLlave = (await duena.pedir("/modelo")).html;
      expect(visible(conLlave)).toContain("Llave terminada en …k9z3, de Compatible con la API de OpenAI, modelo modelo-falso. La puso Cecilia Marulanda");
      expect(conLlave).not.toContain(LLAVE);
      expect(JSON.stringify([...puesta.parametros])).not.toContain(LLAVE);

      expect((await duena.oprimir("/modelo", "Probar la llave")).parametros.get("aviso")).toBe("La llave terminada en …k9z3 respondió.");
      expect((await duena.oprimir("/modelo", "Activar el modelo")).parametros.get("error")).toBeNull();
      expect(await estadoDelModelo(duena)).toBe("activo");
      expect((await duena.oprimir("/modelo", "Apagar el modelo")).parametros.get("error")).toBeNull();
      expect(await estadoDelModelo(duena)).toBe("apagado");
      const quitada = await duena.oprimir("/modelo", "Quitar la llave");
      expect(quitada.parametros.get("aviso")).toBe("La llave se borró. Sin llave, el modelo queda apagado.");
      expect(await ver(duena, "/modelo")).toContain("Sin llave.");

      // La bitácora lo cuenta sin la llave ni su final; la pantalla de la bitácora tampoco la muestra.
      const filas = await sql<{ accion: string; detalle: unknown }[]>`
        select accion, detalle from bitacora where empresa_id = ${empresa} and entidad = 'modelo_empresa' and creado_en >= ${inicio}::timestamptz order by creado_en`;
      expect(filas.map((f) => f.accion)).toEqual(["modelo.llave_puesta", "modelo.activado", "modelo.apagado", "modelo.llave_quitada"]);
      expect(JSON.stringify(filas)).not.toContain(LLAVE);
      expect((await duena.pedir("/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).html).not.toContain(LLAVE);
    } finally {
      await new Promise<void>((ok) => servidor.close(() => ok()));
    }
  }, 240_000);

  it("una factura sin regla llega a la bandeja con la cuenta sugerida y marcada, y aprobarla no le quita la marca", async () => {
    if (!delExtintor) throw new Error("Falta la compra sembrada del ítem sin regla");
    // El mes sembrado: nada aprobado se parece al extintor y el modelo viene apagado: ese renglón queda «sin regla».
    const sembrado = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer de World Office y procesar");
    // 7 del motor y 2 del recibo del bien (R3).
    expect(sembrado.parametros.get("aviso")).toContain(`${causadas - 7} quedaron por revisar y 9 necesitan atención`);
    expect(sembrado.parametros.get("aviso")).not.toContain("sugerida por");

    // R9: para que el modelo responda, la dueña lo activa con la llave de demostración de la plataforma (con
    // `pnpm dev:doble` el modelo va en respuestas grabadas: no se gasta nada).
    expect((await duena.oprimir("/modelo", "Usar la llave de demostración de la plataforma")).parametros.get("error")).toBeNull();
    expect((await duena.oprimir("/modelo", "Activar el modelo")).parametros.get("error")).toBeNull();
    expect(await ver(duena, "/modelo")).toContain("Usa la llave de demostración de la plataforma (Anthropic, claude-haiku-5-5).");

    // World Office causa otra compra del mismo mayorista con un renglón que ninguna regla cubre y que el modelo sí responde.
    const factura = await causarEnElDoble(sql, delExtintor, 79101, "bq", (r) => (r.concepto === EXTINTOR ? { ...r, concepto: BOTIQUIN } : r));
    const procesado = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer de World Office y procesar");
    expect(procesado.parametros.get("error")).toBeNull();
    expect(procesado.parametros.get("aviso")).toContain("1 nueva");
    // R3: la compra nueva es a crédito, de octubre, y la sede no la ha confirmado: «Sin recibo del bien».
    expect(procesado.parametros.get("aviso")).toContain("1 quedó por revisar y 1 necesita atención");
    expect(procesado.parametros.get("aviso")).toContain("1 compra necesita el recibo de su sede");
    expect(procesado.parametros.get("aviso")).toContain("1 trae una cuenta sugerida por el modelo, marcada como «Sugerido»");

    const id = await documentoDe(factura.id);
    const html = (await contador.pedir("/bandeja")).html;
    // R52: el párrafo va en el panel fijo «Lo que la plataforma hizo por su cuenta» (en el HTML, cerrado).
    expect(panelFijo(html, "por-su-cuenta")).toContain("1 documento por revisar trae una cuenta sugerida por el modelo, marcada «Sugerido»");
    // La marca va junto al documento, en su fila de «Distintos»: el proveedor (sin su NIT en la fila; el NIT, en el panel),
    // el soporte y «Sugerido», y lo distinto.
    expect(documentosDe(html, "data-distintos"), "el botiquín, entre los distintos").toContain(id);
    const suFila = filaDelDocumento(html, id);
    for (const dato of ["Surtimax Mayorista S.A.S.", `${factura.prefijoExterno}-${factura.numeroExterno}`, "Sugerido", `Cuenta sugerida por el modelo para «${BOTIQUIN}»: 519530, centro de costo CC-02`]) expect(suFila, dato).toContain(dato);
    // Y en su panel por dirección (?panel=doc-<id>): el título con el soporte, el proveedor y la marca.
    const panel = panelAbierto((await contador.pedir(panelDelDocumento(id))).html);
    expect(panel).toContain(`Factura de compra ${factura.prefijoExterno}-${factura.numeroExterno}`);
    for (const dato of ["Surtimax Mayorista S.A.S. (NIT 900100014)", "Sugerido", `Cuenta sugerida por el modelo para «${BOTIQUIN}»: 519530, centro de costo CC-02`]) expect(panel, dato).toContain(dato);

    const documento = await ver(contador, `/documentos/${id}`);
    for (const dato of ["Sugerido: trae una cuenta que eligió un modelo de lenguaje", "No fijó ningún monto", "Cuenta sugerida", "Sugerencia del modelo", "respuestas-grabadas-de-prueba", "sugerencia-cuenta-v1", "nunca se aprueba solo"]) expect(documento).toContain(dato);
    // El monto es el del archivo: 2 × 185.000 más 19 % de IVA como mayor valor.
    expect(documento).toContain("$ 440.300");

    const aprobado = await contador.oprimir(`/documentos/${id}`, "Aprobar este documento");
    expect(aprobado.parametros.get("error")).toBeNull();
    // R2: World Office ya la tiene con la sede de Cable: aprobarla la deja revisada allá, sin enviarla.
    const despues = await ver(contador, `/documentos/${id}`);
    expect(despues).toContain("En World Office");
    expect(despues).toContain("Sugerido: trae una cuenta que eligió un modelo de lenguaje");
    expect(despues).toContain("Lo aprobó Hernán Ospina");
    const [fila] = await sql<{ sugerido: boolean; estado: string; aprobacion_automatica: boolean }[]>`select sugerido, estado, aprobacion_automatica from documentos where id = ${id}`;
    expect(fila).toEqual({ sugerido: true, estado: "confirmado", aprobacion_automatica: false });
    const [guardada] = await sql<{ modelo: string; aceptada: boolean; respuesta: Record<string, string> }[]>`select modelo, aceptada, respuesta from sugerencias where documento_id = ${id}`;
    expect(guardada).toEqual({ modelo: "respuestas-grabadas-de-prueba", aceptada: true, respuesta: { cuenta: "519530", centro_costo: "CC-02" } });
  }, 300_000);

  // R2: en una compra que World Office causó, la cuenta sale del producto de World Office; lo que la plataforma
  // corrige y devuelve es el centro de costo. La corrección que enseña es la del centro de costo.
  it("el contador corrige un centro de costo, lo guarda como regla en el mismo documento y ve los pendientes reprocesados", async () => {
    const [elegida] = await sql<{ id: string; tercero: string; linea: string; descripcion: string; cuenta: string; centro: string; otros: number }[]>`
      select d.id, d.tercero, l.id as linea, l.descripcion, l.cuenta, l.centro_costo as centro,
             (select count(distinct d2.id)::int from documentos d2 join lineas l2 on l2.documento_id = d2.id
               where d2.empresa_id = d.empresa_id and d2.id <> d.id and d2.estado = 'en_revision' and d2.tercero = d.tercero and l2.descripcion = l.descripcion) as otros
      from documentos d join lineas l on l.documento_id = d.id
      where d.empresa_id = ${empresa} and d.modulo = 'compras' and d.estado = 'en_revision' and d.tipo_documento = 'FC' and not d.sugerido and l.explicacion ->> 'origen' = 'regla'
      order by otros desc, d.fecha, d.id, l.orden limit 1`;
    if (!elegida || elegida.otros < 2) throw new Error("No hay un proveedor con varias facturas por revisar que compartan un ítem");
    // Uno que ningún pendiente tiene ya (el ítem se compra en las tres sedes): así la regla cambia a todos.
    const otroCentro = elegida.centro === "CC-00" ? "CC-01" : "CC-00";
    const ruta = `/documentos/${elegida.id}`;
    expect(await ver(contador, ruta)).not.toContain("Guardar la corrección como regla");

    const corregido = await contador.oprimir(ruta, "Guardar la corrección de cuenta, centro de costo o proveedor", [[`centro:${elegida.linea}`, otroCentro]]);
    expect(corregido.parametros.get("error")).toBeNull();
    expect(corregido.parametros.get("aviso")).toContain("más abajo puedes guardarla como regla");

    const conOferta = await ver(contador, ruta);
    expect(conOferta).toContain("Guardar la corrección como regla");
    expect(conOferta).toContain(`«${elegida.descripcion}»`);
    expect(conOferta).toContain(otroCentro);
    expect(conOferta).toContain(`Aplicaría a ${elegida.otros} documentos por revisar en todas las sedes`);

    // R53: el botón dice «Para todas las sedes» (junto a «Solo para {sede}»), bajo «¿Guardar la corrección como regla?».
    const guardada = await contador.oprimir(ruta, "Para todas las sedes");
    expect(guardada.parametros.get("error")).toBeNull();
    expect(guardada.parametros.get("aviso")).toContain(`Aplicaba a ${elegida.otros} documentos por revisar: ${elegida.otros} se procesaron otra vez`);
    expect(await ver(contador, ruta)).not.toContain("Guardar la corrección como regla");

    const [pendientes] = await sql<{ n: number }[]>`
      select count(distinct d.id)::int as n from documentos d join lineas l on l.documento_id = d.id
      where d.empresa_id = ${empresa} and d.estado = 'en_revision' and d.id <> ${elegida.id} and d.tercero = ${elegida.tercero} and l.descripcion = ${elegida.descripcion} and l.cuenta = ${elegida.cuenta} and l.centro_costo = ${otroCentro} and l.explicacion ->> 'origen' = 'regla'`;
    expect(pendientes?.n).toBe(elegida.otros);
    const bitacora = await ver(contador, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */;
    expect(bitacora).toContain("Creó una regla");
    expect(bitacora).toContain(`pendientes a los que aplicaba: ${elegida.otros}`);
    expect(bitacora).toContain("Procesó otra vez un documento con una regla nueva");
  }, 300_000);

  it("el contador propone qué se aprueba solo, la dueña lo activa, una factura que lo cumple se aprueba sola y el panel lo muestra", async () => {
    // Primero el contador aprueba a mano lo que coincide con su regla: así las reglas quedan confirmadas y los proveedores, conocidos.
    const lote = await contador.oprimir("/bandeja", "Aprobar los marcados", [["grupo", "coinciden"]]);
    expect(lote.parametros.get("error")).toBeNull();
    // R2: son compras que World Office ya tiene: quedan revisadas.
    expect(lote.parametros.get("aviso")).toMatch(/\d+ compras causadas por World Office quedaron revisadas/);

    expect(await ver(contador, "/aprobacion")).toContain("Hoy nada se aprueba solo. Todo espera revisión.");
    // La nómina no admite aprobación automática, y un tope mal escrito no entra.
    const mala = await contador.oprimir("/aprobacion", "Proponer", [["modulo", "nomina"], ["confirmaciones", "1"], ["tope", "100000000"]]);
    expect(mala.parametros.get("error")).toContain("La nómina no se aprueba sola");
    const propuesta = await contador.oprimir("/aprobacion", "Proponer", [["modulo", "compras"], ["confirmaciones", "1"], ["tope", "100.000.000"]]);
    expect(propuesta.parametros.get("error")).toBeNull();
    expect(propuesta.parametros.get("aviso")).toContain("la activa la dueña");
    const frase = "Compras: se aprueba solo cuando sale de una regla confirmada a mano al menos 1 vez, el proveedor es conocido y el total no pasa de $ 100.000.000";
    const delContador = await ver(contador, "/aprobacion");
    expect(delContador).toContain("Propuestas por activar (1)");
    expect(delContador).toContain(frase);
    // Solo la dueña activa: el contador no tiene el botón.
    await expect(contador.oprimir("/aprobacion", "Activar")).rejects.toThrow(/No hay un botón/);

    // R16: la propuesta es una fila de «Te toca a ti», con quién la propuso.
    const conPropuesta = await ver(duena, "/panel");
    expect(conPropuesta).toContain("Decidir si las compras se aprueban solas");
    expect(conPropuesta).toContain("Lo propuso Hernán Ospina, el contador.");
    const activada = await duena.oprimir("/aprobacion", "Activar");
    expect(activada.parametros.get("error")).toBeNull();
    expect(activada.parametros.get("aviso")).toContain("Activada. Desde ahora, en Compras se aprueba solo cuando");
    const deLaDuena = await ver(duena, "/aprobacion");
    expect(deLaDuena).toContain("Lo que rige hoy");
    expect(deLaDuena).toContain(`Activa ${frase}`);
    expect(deLaDuena).toContain("la activó Cecilia Marulanda");
    // R55: en la hoja «Nunca se aprueba solo», cada caso empieza con mayúscula (maqueta).
    expect(deLaDuena.toLowerCase()).toContain("lo que trae una cuenta sugerida por el historial o por el modelo");

    // World Office causa una factura igual a una que el contador ya aprobó a mano: sale de reglas confirmadas y de
    // un proveedor conocido (R2: la compra llega al doble y la plataforma la lee).
    const [modelo] = await sql<{ llave_origen: string }[]>`
      select d.llave_origen from documentos d
      where d.empresa_id = ${empresa} and d.sede_id = ${CABLE} and d.modulo = 'compras' and d.tipo_documento = 'FC' and d.aprobado_por is not null and not d.sugerido
        and coalesce(jsonb_array_length(d.explicacion -> 'alertas'), 0) = 0 and coalesce(jsonb_array_length(d.explicacion -> 'correcciones'), 0) = 0
      order by d.fecha, d.id limit 1`;
    const original = mes.doble.comprasDian.find((c) => `wo:${c.id}` === modelo?.llave_origen);
    if (!original) throw new Error("No hay una compra de Cable aprobada a mano para copiar");
    const nueva = await causarEnElDoble(sql, original, 79201, "s1");
    // La aprobación es de la plataforma, no de quien oprime el botón.
    const procesado = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer de World Office y procesar");
    expect(procesado.parametros.get("error")).toBeNull();
    expect(procesado.parametros.get("aviso")).toContain("1 se aprobó solo");

    const id = await documentoDe(nueva.id);
    const [fila] = await sql<{ estado: string; aprobacion_automatica: boolean; aprobado_por: string | null; con_politica: boolean; total: string }[]>`
      select estado, aprobacion_automatica, aprobado_por, politica_id is not null as con_politica, total_centavos::text as total from documentos where id = ${id}`;
    expect(fila).toMatchObject({ aprobacion_automatica: true, aprobado_por: null, con_politica: true });
    // R2: World Office ya la tiene y nada cambió: queda en World Office sin salir.
    expect(["aprobado", "confirmado"]).toContain(fila?.estado);
    const documento = await ver(contador, `/documentos/${id}`);
    expect(documento).toContain("Se aprobó solo: nadie lo revisó. En Compras se aprueba solo cuando sale de una regla confirmada a mano al menos 1 vez");

    // Cuánto se aprobó solo en el mes y bajo qué condición: en «Cierre por sede» (R16: /cierre; R50: en el panel «Se
    // aprobó solo», que va en el HTML aunque esté cerrado) y, en una línea, en «Lo que debes saber» del inicio.
    expect(await ver(duena, "/panel")).toMatch(/Se aprobó solo en octubre 1 por \$ [\d.]+/);
    const panel = await ver(duena, "/cierre");
    expect(panel).toContain("Se aprobó solo en octubre de 2026");
    expect(panel).toMatch(/1 documento, por \$ [\d.]+\. Cada uno lo dice por dentro y en la bitácora\./);
    expect(panel).toContain(`${frase}.`);
    expect(await ver(duena, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).toContain("Un documento se aprobó solo, por cumplir lo que la dueña activó");
    expect(await ver(duena, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).toContain("Activó qué se aprueba solo en un módulo");
    // R2: ya está en World Office (no había nada que enviar), así que no espera en la bandeja del contador.
    expect(await ver(contador, "/bandeja")).not.toContain("1 documento se aprobó solo y está por enviar a World Office");
  }, 420_000);

  it("el resumen semanal aparece en el panel de la dueña, con sus cinco líneas y las cifras de las consultas", async () => {
    const html = (await duena.pedir("/panel")).html;
    const panel = visible(html);
    expect(panel).toContain("Resumen de la semana");
    // R49: el resumen ya no es un plegable: es un panel (<dialog id="resumen-semana">) que abre el botón «Resumen de la
    // semana» de «Lo que debes saber»; llega en el HTML aunque esté cerrado.
    expect(html).toMatch(/<dialog[^>]*id="resumen-semana"/);
    // El modelo grabado no redacta: se muestra la versión sin redactar, y la pantalla lo dice (R49: dentro de «De dónde
    // salen estas líneas», en el panel).
    expect(panel).toContain("De dónde salen estas líneas");
    expect(panel).toContain("Versión sin redactar: las cifras tal como salen de las consultas");
    for (const linea of ["Sedes al día: ", "Enviado a World Office en los últimos 7 días: ", "Se aprobó solo: 1 documento por $ ", "Necesita atención: ", "Espera tu decisión: "]) expect(panel).toContain(linea);
    const [abiertas] = await sql<{ n: number }[]>`select count(*)::int as n from excepciones where empresa_id = ${empresa} and estado = 'abierta'`;
    expect(panel).toContain(`Necesita atención: ${abiertas?.n ?? -1} casos abiertos.`);
    // Solo la dueña lo ve: es su panel.
    expect(await ver(contador, "/bandeja")).not.toContain("Resumen de la semana");
  }, 180_000);

  it("la dueña ve la plataforma como el colaborador de una sede, sin poder actuar, y vuelve a su vista; queda en la bitácora", async () => {
    // R15: «Ver como esta persona» ya no está en la lista de /accesos sino en la ficha de cada persona (/accesos/<id>).
    const lista = (await duena.pedir("/accesos")).html;
    expect(lista).toContain(`href="/accesos/${DE_CABLE}"`);
    expect(visible(lista)).toContain("Brayan Giraldo");
    expect(visible(lista)).not.toContain("Ver como esta persona");
    const ficha = await ver(duena, `/accesos/${DE_CABLE}`);
    expect(ficha).toContain("Ver como esta persona");
    const entrada = await duena.oprimir(`/accesos/${DE_CABLE}`, "Ver como esta persona");
    expect(entrada.destino).toBe("/mi-sede");

    const comoCable = await ver(duena, "/mi-sede");
    expect(comoCable).toContain("Estás viendo la plataforma como Brayan Giraldo.");
    expect(comoCable).toContain("En esta vista no se puede actuar");
    expect(comoCable).toContain("Sede Cable");
    expect(comoCable).not.toContain("Tus primeros pasos");
    // Ve lo que él ve: su menú, su sede, y nada de la dueña.
    expect(comoCable).not.toContain("Accesos");
    // Las pantallas de la dueña y del contador no le muestran nada: la página manda a «Mi sede» desde adentro
    // (el contenido se arma después del encabezado, así que no llega como redirección HTTP sino en la página),
    // igual que a un colaborador de verdad (tests/recorrido.test.ts).
    // R12 (S15): ahora la pantalla dice «No tienes acceso a esta parte. Pídeselo a <dueña>.» (R26), con el título de la pantalla y sin su contenido.
    for (const [ruta, propio] of [["/panel", "Tus sedes en"], ["/cierre", "Ventas y caja"], ["/bandeja", "Lo que espera revisión"], ["/accesos", "Invitar a una persona"], ["/aprobacion", "Lo que rige hoy"]] as const) {
      const pagina = await duena.pedir(ruta);
      expect(visible(pagina.html), ruta).not.toContain(propio);
      expect(visible(pagina.html), ruta).toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");
      expect(pagina.html, ruta).toContain("/mi-sede");
    }
    const compras = await ver(duena, "/modulos/compras?pestana=fuentes");
    expect(compras).not.toMatch(/Sede Centro|Sede Circunvalar/);
    // De nómina no ve nada: no está en su menú y el servidor tampoco la abre (R12, S15).
    const nomina = await ver(duena, "/modulos/nomina");
    expect(nomina).toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");
    expect(nomina).not.toMatch(/\.csv|Neto a pagar|Fuentes \(/);
    expect(await ver(duena, "/ayuda")).toContain("Ayuda para el colaborador de sede");

    // No puede actuar: el formulario vuelve con el porqué y no se guarda nada.
    const [antesDeActuar] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where empresa_id = ${empresa}`;
    // Desde R2 la sede carga en inventarios, no en compras.
    const intento = await duena.oprimir("/modulos/inventarios?pestana=fuentes", "Cargar", [["tipo", "conteo"], ["archivo", { archivo: "en-la-vista.csv", contenido: "producto,cantidad\nP001,1" }]], 'name="archivo"');
    expect(intento.parametros.get("error")).toContain("en esta vista no se puede actuar");
    expect(intento.parametros.get("aviso")).toBeNull();
    const [despuesDeActuar] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where empresa_id = ${empresa}`;
    expect(despuesDeActuar?.n).toBe(antesDeActuar?.n);

    // R15: el botón de la franja dice «Volver a ser tú» y regresa a la ficha de la persona, no a la lista.
    const salida = await duena.oprimir("/mi-sede", "Volver a ser tú");
    expect(salida.destino).toBe(`/accesos/${DE_CABLE}`);
    expect(await ver(duena, `/accesos/${DE_CABLE}?${salida.parametros.toString()}`)).toContain("Volviste a ser tú.");
    const panel = await ver(duena, "/panel");
    expect(panel).toContain("Lo que debes saber"); // R16: su inicio
    expect(panel).not.toContain("Estás viendo la plataforma como");
    const bitacora = await ver(duena, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */;
    expect(bitacora).toContain("Empezó a ver la plataforma como otra persona");
    expect(bitacora).toContain("Dejó de ver la plataforma como otra persona");
    expect(bitacora).toContain("usuario: Brayan Giraldo");

    // Nadie más puede: el contador no tiene accesos, y no hay vista como la dueña.
    expect(await ver(contador, "/accesos")).not.toContain("Ver como esta persona");
    expect(await ver(contador, `/accesos/${DE_CABLE}`)).not.toContain("Ver como esta persona");
  }, 300_000);
});
