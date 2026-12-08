// Criterio de hecho de B10, puntos 2 y 3: el recorrido de docs/recorrido.md pasa completo como dueña, contador y
// colaborador sobre la base que deja `ENTORNO=pruebas pnpm demo`, y en ninguna pantalla aparece una contraseña,
// un token o una llave. Además: ninguna pantalla del recorrido muestra un término interno («Palabras en
// pantalla» del PRD), y /panel y /mi-sede no piden desplazarse de lado en un teléfono.
// Necesita la aplicación con el doble y la base recién preparada:
//   ENTORNO=pruebas pnpm demo
//   pnpm dev:doble 3001
//   ENTORNO=pruebas pnpm recorrido http://localhost:3001 --demo
// Aprueba en cámara el lote de Circunvalar y autoriza la nómina de Cable (R8: Centro ya cerró): para repetirlo, `pnpm demo` otra vez.
// R10: cuatro roles con la historia nueva. El demo deja el modelo apagado (D64): la dueña lo enciende con la llave de
// demostración, ve una cuenta que eligió el modelo (en respuestas grabadas) y lo apaga antes de seguir. Ninguna pantalla
// trae un texto de la historia anterior (tests/_historia-anterior.ts).
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { lectorLocalDisponible } from "../lib/soportes/lector-local";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fechaHoraLarga } from "../nucleo/calendario";
import { terminosInternosEn } from "../nucleo/palabras";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { hojaFicticia } from "../simulador/fotos-de-soportes";
import { elemento, panelAbierto, panelFijo, textoDe, traspasosDe } from "./_bandeja";
import { Navegador, URL_APP, visible } from "./_navegador";
import { causarBotiquin, reprocesarPendientes } from "../scripts/_demo-paso";
import { navegacionViejaEnHtml, restosEn } from "./_historia-anterior";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "" && process.env.RECORRIDO_DEMO === "1";

// R7: cuatro roles. La auxiliar contable trabaja la bandeja (pasos 11 a 13, 15, 20 y 21); el contador supervisa.
describe.skipIf(!activa)("recorrido del demo por los cuatro roles (hecho cuando 2 y 3; R7)", { timeout: 240_000 }, () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const sedeId = (nombre: string) => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  let sql: Base;
  const duena = new Navegador();
  const contador = new Navegador();
  const auxiliar = new Navegador();
  const colaboradora = new Navegador();
  let inicioDelContador = new URLSearchParams();
  const secretos: [string, string][] = [];
  const vistas: { rol: string; ruta: string; html: string }[] = [];

  // Pide una página, la guarda para las revisiones de secretos y de palabras, y devuelve su texto visible.
  async function ver(rol: string, quien: Navegador, ruta: string): Promise<string> {
    return visible(await verHtml(rol, quien, ruta));
  }
  // Lo mismo, pero devuelve el HTML (R50: para leer la tarjeta de una sede o un panel de «Cierre por sede»).
  async function verHtml(rol: string, quien: Navegador, ruta: string): Promise<string> {
    const pagina = await quien.pedir(ruta);
    expect(pagina.estado, `${rol} ${ruta}`).toBe(200);
    vistas.push({ rol, ruta, html: pagina.html });
    return pagina.html;
  }
  // R50: la tarjeta de una sede en «Cierre por sede» (del `data-sede` de su <li> al de la siguiente, o a «Más de …»).
  const tarjetaDe = (html: string, id: string): string => {
    const desde = html.indexOf(`data-sede="${id}"`);
    if (desde < 0) return "";
    const fin = html.slice(desde + 1).search(/data-sede="|data-mas=/);
    return html.slice(desde, fin < 0 ? undefined : desde + 1 + fin);
  };
  // R50: un panel de la página por su id (`parte`, `fuera-<sede>`, …), hasta su </dialog>.
  const dialogo = (html: string, id: string): string => {
    const desde = html.indexOf(`id="${id}"`);
    return desde < 0 ? "" : html.slice(desde, html.indexOf("</dialog>", desde));
  };
  const PARTES_DEL_CIERRE = ["compras", "soportes", "caja", "datafonos", "nomina", "inventario", "ica"] as const;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    for (const nombre of ["DEMO_PASSWORD", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL", "WO_API_TOKEN", "ANTHROPIC_API_KEY"]) {
      const valor = process.env[nombre];
      if (valor && valor.length >= 6) secretos.push([nombre, valor]);
    }
    sql = abrirBase();
    // R2: el demo deja una corrección de compra ya en World Office.
    const [correccion] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where empresa_id = ${empresa} and estado = 'confirmado' and cuerpo ->> 'operacion' = 'editarCompra'`;
    if ((correccion?.n ?? 0) !== 1) throw new Error("La base no está preparada para el demo: ENTORNO=pruebas pnpm demo");
    expect((await duena.ingresar("Cecilia Marulanda")).destino).toBe("/panel");
    const delContador = await contador.ingresar("Hernán Ospina");
    // R19 (DR-20): el inicio del contador es /inicio.
    expect(delContador.destino).toBe("/inicio");
    inicioDelContador = delContador.parametros;
    // R18 (DR-19): el inicio de la auxiliar es «Tu día».
    expect((await auxiliar.ingresar("Natalia Restrepo")).destino).toBe("/tu-dia");
    expect((await colaboradora.ingresar("Luz Dary Henao")).destino).toBe("/mi-sede");
  }, 120_000);

  afterAll(async () => {
    if (sql) await sql.end({ timeout: 5 });
  });

  describe("dueña", () => {
    // R49: la fecha sin «Hoy es» ni el año, la nómina con «Cable · …» en su segunda línea, el mes sin año y «Por dónde
    // empiezo» en lugar de «Tus primeros pasos» (antes → después en docs/estado.md, R49).
    // R16 (pasos 1 y 2): la dueña llega a su inicio («Te toca a ti», «Tus sedes», «Lo que debes saber»); las siete
    // partes de cada sede están en «Cierre por sede» (/cierre; R50: en su tarjeta) y cada parte, en su panel, dice quién actúa.
    it("1. el inicio dice qué le toca y cómo va cada sede en palabras (paso 1; P1, P7, P31)", async () => {
      const inicio = await ver("dueña", duena, "/panel");
      for (const texto of ["Hola, Cecilia", "10 de noviembre", "Te toca a ti", "Autorizar 1 nómina de octubre", "Cable · El contador ya la validó.", "Cálculo sin validar por un contador", "Autorizar la nómina", "Verla", "Tus sedes en octubre", "Lo que debes saber", "Quedan 62 de 100 documentos este mes", "Por revisar", "Necesitan atención", "Las resuelve Hernán Ospina, el contador", "Resumen de la semana", "Por dónde empiezo"]) expect(inicio, texto).toContain(texto);
      // La nómina de Circunvalar la devolvió la dueña al contador (R11): no le toca a ella.
      expect(inicio).not.toContain("Cable y Circunvalar");
      expect(inicio).toMatch(/Circunvalar Atrasada \d+ días?/);
      expect(inicio).toContain("Cable Con pendientes, sin atraso");
      expect(inicio).toContain("Centro Cerró el mes");
      // R28 (paso 1): «Toda la empresa» y las cifras del mes de cada sede; las ventas de Cable abren su módulo.
      expect(inicio).toContain("Toda la empresa");
      expect(inicio).toMatch(/Ventas \$ [1-9][\d.]* \(Cable, octubre de 2026\)/);
      const [cable] = await sql<{ id: string }[]>`select id::text as id from sedes where empresa_id = ${empresa} and nombre = 'Cable'`;
      expect(vistas.at(-1)?.html).toContain(`href="/modulos/conciliacion?sede=${cable!.id}"`);
      const ventasDeCable = await ver("dueña", duena, `/modulos/conciliacion?sede=${cable!.id}`);
      expect(ventasDeCable).toContain("Conciliación bancaria");
      expect(ventasDeCable).toMatch(/Solo Cable ?\./);
      expect(ventasDeCable).toMatch(/Ventas de octubre de 2026: ?\$ [1-9][\d.]* ?\./);
      expect(ventasDeCable).toContain("Ver todas las sedes");
      // R9 (paso 3): el resumen sale sin redactar; con respuestas grabadas el modelo no redacta.
      expect(inicio).toContain("Versión sin redactar: las cifras tal como salen de las consultas");
      // Lo que no cambia con el mes (DR-16): septiembre de 2025 dice lo mismo en «Te toca a ti».
      const septiembre = await ver("dueña", duena, "/panel?mes=2025-09");
      expect(septiembre).toContain("Tus sedes en septiembre de 2025");
      expect(septiembre).toContain("Autorizar 1 nómina de octubre");
      expect(septiembre).toContain("Cable · El contador ya la validó.");
    });

    it("1b. «Cierre por sede» tiene una tarjeta por sede con sus siete partes, y Circunvalar dice qué falta y a quién le toca (paso 2; P1, P7)", async () => {
      // R50: una tarjeta por sede (antes, la grilla de sedes × partes); las líneas de cada parte, en su panel
      // (/cierre?panel=parte-<sede>-<clave>); la pantalla de una sede, /cierre/<sede>, es la lista con esa sede abierta.
      const html = await verHtml("dueña", duena, "/cierre");
      const panel = visible(html);
      expect(panel).toContain("Cierre por sede");
      for (const sede of ["Centro", "Cable", "Circunvalar"]) expect(panel).toContain(sede);
      expect(panel).toMatch(/Atrasado \d+ días?/);
      const circunvalar = sedeId("Circunvalar");
      const cableId = sedeId("Cable");
      // R6: Circunvalar va atrasada por la caja sin cuadrar, ya no por el extracto. R50: la línea, en el panel de la caja.
      const caja = visible(dialogo(await verHtml("dueña", duena, `/cierre?panel=parte-${circunvalar}-caja`), "parte"));
      expect(caja).toContain("Falta: cuadrar la caja del 28 de octubre de 2026 y 3 días más");
      // R8 (paso 2): las siete partes del cierre en cada sede; Centro cerró, Cable espera la nómina; planeación no cuenta.
      for (const parte of ["Compras causadas y recibidas", "Soportes no electrónicos", "Ventas y caja", "Datáfonos", "Nómina", "Inventario", "ICA de la sede"]) expect(panel).toContain(parte);
      expect(panel).toContain("Cerró el mes");
      const nominaDeCable = visible(dialogo(await verHtml("dueña", duena, `/cierre?panel=parte-${cableId}-nomina`), "parte"));
      expect(nominaDeCable).toContain("Falta que la dueña la autorice: el contador ya la validó");
      // Antes, «No ha cerrado el mes: N de 7 partes listas. Atrasada N días»; ahora, en la cabecera de su tarjeta.
      const deCircunvalar = visible(tarjetaDe(html, circunvalar));
      expect(deCircunvalar).toMatch(/Atrasada \d+ días?/);
      expect(deCircunvalar).toMatch(/\b\d de 7\b/);
      // En el «?» junto al título (sigue en el HTML).
      expect(panel).toContain("Planeación de compras no es parte del cierre");
      expect(panel).toContain("Impuestos de la empresa");
      // Circunvalar, abierta desde su dirección: lo atrasado primero y quién actúa en cada parte (en su panel).
      const conCircunvalar = await verHtml("dueña", duena, `/cierre/${circunvalar}`);
      const detalle = tarjetaDe(conCircunvalar, circunvalar);
      expect(visible(conCircunvalar)).toContain("Cierre por sede");
      expect(detalle, "Circunvalar abierta").toMatch(/<details[^>]*\sopen=""/);
      // Antes, «Lo que falta para cerrar (N)»; ahora, «Falta: Caja, …» en la cabecera.
      expect(visible(detalle)).toMatch(/Falta: Caja\b/);
      expect(detalle.indexOf("Ventas y caja")).toBeLessThan(detalle.indexOf("Compras causadas y recibidas"));
      const paneles: string[] = [];
      for (const clave of PARTES_DEL_CIERRE) paneles.push(visible(dialogo(await verHtml("dueña", duena, `/cierre/${circunvalar}?panel=parte-${circunvalar}-${clave}`), "parte")));
      expect(paneles[2], "el panel de la caja, con la sede y el mes").toContain("Circunvalar · octubre de 2026");
      for (const quien of ["Le toca a Luz Dary Henao (sede)", "Le toca a Natalia Restrepo (auxiliar contable)", "Le toca a Hernán Ospina (contador)"]) expect(paneles.join(" "), quien).toContain(quien);
      const cable = visible(tarjetaDe(await verHtml("dueña", duena, `/cierre/${cableId}`), cableId));
      expect(cable).toContain("Te toca a ti");
    });

    // R15 (pasos 3, 4 y 5): /accesos es la lista de personas; cada una tiene su ficha (/accesos/<id>), con «Cambiar por
    // sede» y «Ver como esta persona». El modelo de lenguaje se mudó a su pantalla (/modelo, en Ajustes). La invitación
    // con su enlace («Crear la invitación» → «Copiar el enlace») responde sin cambiar de dirección: la recorre con
    // Playwright tests/recorrido-accesos.test.ts; aquí solo se comprueba que el formulario está.
    it("2. personas y accesos: la lista, la ficha de Brayan con «Cambiar por sede», la invitación y «Ver como esta persona» (pasos 4 y 5; P2, P6, P3)", async () => {
      const accesos = await ver("dueña", duena, "/accesos");
      for (const texto of ["Personas y accesos", "Solo tú das y quitas accesos.", "Invitar a una persona", "Cecilia Marulanda", "(tú)", "Natalia Restrepo", "Auxiliar contable", "Brayan Giraldo", "Entró:"]) expect(accesos, texto).toContain(texto);
      // R15: las dos invitaciones del demo son del 10 de noviembre; con el reloj de hoy pueden salir vencidas (el estado
      // se mide con la hora real; `pnpm demo --enlace` renueva la de Camilo). Lo que importa es que se vean con su estado.
      expect(accesos).toMatch(/Invitación (pendiente|vencida)/);
      // R55: el correo ya no está en la fila: está dentro de la persona (fila «Correo»).
      // R15: el modelo ya no está al final de /accesos.
      expect(accesos).not.toContain("Modelo de lenguaje: apagado");
      const [brayan] = await sql<{ id: string }[]>`select id from perfiles where empresa_id = ${empresa} and nombre like 'Brayan Giraldo%' limit 1`;
      const deBrayan = `/accesos/${brayan?.id ?? ""}`;
      const ficha = await ver("dueña", duena, deBrayan);
      // R55: «Cambiar por sede» es la fila «Módulos y sedes, Cambiar» (?panel=sede); «Puede / No puede», en su hoja.
      for (const texto of ["Colaborador de sede", "Puede", "No puede", "Módulos y sedes", "Cable", "Nómina", "Ver como esta persona", "Quitar el acceso", "cable@cecilia.test"]) expect(ficha, texto).toContain(texto);
      expect(await verHtml("dueña", duena, deBrayan)).toContain(`href="${deBrayan}?panel=sede"`);
      const porSede = await ver("dueña", duena, `${deBrayan}?cambiar=sede`);
      for (const texto of ["Marca qué puede hacer en cada sede. Lo que no marques, no lo ve.", "Guardar los permisos"]) expect(porSede, texto).toContain(texto);
      const invitar = await ver("dueña", duena, "/accesos/invitar");
      for (const texto of ["Invitar a una persona", "Nombre", "Correo", "Colaborador de sede", "Sedes", "Módulos", "Crear la invitación"]) expect(invitar, texto).toContain(texto);
      // Paso 5: desde la ficha, «Ver como esta persona»; la franja y «Volver a ser tú», que regresa a la ficha.
      const entrada = await duena.oprimir(deBrayan, "Ver como esta persona");
      expect(entrada.destino).toBe("/mi-sede");
      const comoBrayan = await ver("dueña como Brayan", duena, "/mi-sede");
      expect(comoBrayan).toContain("Estás viendo la plataforma como Brayan Giraldo");
      expect(comoBrayan).toContain("Sede Cable");
      expect(comoBrayan).not.toMatch(/Sede Centro|Sede Circunvalar/);
      const salida = await duena.oprimir("/mi-sede", "Volver a ser tú");
      expect(salida.destino).toBe(deBrayan);
      expect(await ver("dueña", duena, `${deBrayan}?${salida.parametros.toString()}`)).toContain("Volviste a ser tú.");
    });

    // R10 (paso 3; D64), R15: el modelo, en Ajustes › «Modelo de lenguaje» (/modelo); la llave y los proveedores, plegados.
    it("2a. «Modelo de lenguaje» está apagado, con la llave de demostración disponible y sin marcar (paso 3; P8, P34)", async () => {
      const modelo = await ver("dueña", duena, "/modelo");
      // R55: el estado, en una píldora junto al título (data-estado-modelo); la llave y las fotos, en filas con su panel.
      for (const texto of ["Solo tú lo enciendes o lo apagas. Viene apagado.", "La llave y los proveedores", "Usar la llave de demostración de la plataforma", "Cómo se leen las fotos de los soportes", "Leer fotos de soportes"]) expect(modelo, texto).toContain(texto);
      expect(await verHtml("dueña", duena, "/modelo")).toContain('data-estado-modelo="apagado"');
    });

    // R10 (paso 3b; D64): la dueña enciende el modelo, ve una cuenta que eligió el modelo y lo apaga; la base queda apagada.
    // R15: en /modelo (antes, la tarjeta al final de /accesos).
    it("2b. enciende el modelo con la llave de demostración, ve una cuenta que eligió un modelo de lenguaje y lo apaga (paso 3b; P13, P21)", async () => {
      expect((await duena.oprimir("/modelo", "Usar la llave de demostración de la plataforma")).parametros.get("error")).toBeNull();
      expect((await duena.oprimir("/modelo", "Activar el modelo")).parametros.get("error")).toBeNull();
      const encendido = await ver("dueña", duena, "/modelo");
      expect(await verHtml("dueña", duena, "/modelo")).toContain('data-estado-modelo="activo"');
      expect(encendido).toContain("Usa la llave de demostración de la plataforma (Anthropic, claude-haiku-5-5).");
      // World Office causa otra compra del mayorista de Cable con un renglón que nadie ha aprobado (en el doble, fuera de
      // cámara): ni una regla ni el historial lo cubren, y el modelo (respuestas grabadas) sí lo responde.
      // R29 (#3): el mismo código que `pnpm demo:paso 3b`.
      const { factura, yaEstaba } = await causarBotiquin(sql, mes);
      expect(yaEstaba, "el botiquín ya estaba en el doble: ENTORNO=pruebas pnpm demo otra vez").toBe(false);
      const procesado = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer de World Office y procesar");
      expect(procesado.parametros.get("error")).toBeNull();
      expect(procesado.parametros.get("aviso")).toContain("1 trae una cuenta sugerida por el modelo, marcada como «Sugerido»");
      const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and llave_origen = ${`wo:${factura.id}`}`;
      // R53: junto a la cuenta, arriba, la píldora «Sugerido» y su «?» con la frase de siempre (en el HTML, cerrado).
      const delBotiquin = await verHtml("dueña", duena, `/documentos/${doc?.id ?? ""}`);
      expect(delBotiquin).toContain('aria-label="Qué es esto: Sugerido"');
      const cuentaDelBotiquin = textoDe(delBotiquin, "div", 'data-dato="cuenta"');
      for (const texto of ["Sugerido: trae una cuenta que eligió un modelo de lenguaje", "No fijó ningún monto", "nunca se aprueba solo"]) expect(cuentaDelBotiquin, texto).toContain(texto);
      // Lo apaga antes de seguir y deja la llave de demostración: la base queda como la dejó el demo.
      expect((await duena.oprimir("/modelo", "Apagar el modelo")).parametros.get("error")).toBeNull();
      expect((await duena.oprimir("/modelo", "Dejar la llave de demostración")).parametros.get("error")).toBeNull();
      expect(await verHtml("dueña", duena, "/modelo")).toContain('data-estado-modelo="apagado"');
      const [modelo] = await sql<{ activo: boolean; usar_llave_demo: boolean }[]>`select activo, usar_llave_demo from modelo_empresa where empresa_id = ${empresa}`;
      expect(modelo).toEqual({ activo: false, usar_llave_demo: false });
    });

    // R15 (paso 6): abrir una sede va en dos pasos. El paso 1 es un formulario GET a /sedes/nueva?paso=2; aquí se pide esa
    // dirección con lo escrito. Abrir Norte de verdad lo prueba tests/recorrido-sede.test.ts sobre el mes sembrado: el
    // demo no se abre aquí para que la base quede como la grabación la necesita.
    it("3. abrir una sede es un formulario en dos pasos (paso 6; P28)", async () => {
      const primero = await ver("dueña", duena, "/sedes/nueva");
      for (const texto of ["Abrir una sede", "Paso 1 de 2 · la sede", "Municipio", "Centro de costo en World Office", "Seguir"]) expect(primero, texto).toContain(texto);
      const datos = new URLSearchParams([["paso", "2"], ["nombre", "Norte"], ["municipio", "Armenia"], ["codigo_municipio", "63001"], ["centro_costo_wo", "CC-04"], ["bodega_wo", "BOD-04"]]);
      const segundo = await ver("dueña", duena, `/sedes/nueva?${datos.toString()}`);
      for (const texto of ["Paso 2 de 2 · lo que hereda", "¿De qué sede copia las reglas?", "Centro", "¿Cómo llegan sus ventas?", "Abrir la sede"]) expect(segundo, texto).toContain(texto);
    });

    // R27 (paso 6b): «Sedes», la confirmación de «Dejar de operar la sede» y la de «Eliminar», sin confirmar nada: el demo
    // queda como la grabación lo necesita. Eliminar y dejar de operar de verdad lo recorre tests/recorrido-accesos.test.ts.
    it("3b. «Sedes» y «Dejar de operar la sede» dicen lo que queda pendiente, y «Eliminar» dice qué pasa (paso 6b; R27)", async () => {
      const sedes = await ver("dueña", duena, "/sedes");
      // R51: «3 sedes» era el título de la lista de antes; ahora son tres tarjetas (`li[data-sede]`).
      for (const texto of ["Sedes", "Abrir una sede", "Centro", "Cable", "Circunvalar"]) expect(sedes, texto).toContain(texto);
      expect((await verHtml("dueña", duena, "/sedes")).match(/<li[^>]*data-sede="/g)?.length ?? 0, "una tarjeta por sede").toBe(3);
      const [circunvalar] = await sql<{ id: string }[]>`select id from sedes where empresa_id = ${empresa} and nombre = 'Circunvalar'`;
      const deCircunvalar = `/sedes/${circunvalar?.id ?? ""}`;
      const sede = await ver("dueña", duena, deCircunvalar);
      // R51: «Opera.» → «Opera»; «Datos de la sede» (el título de la tarjeta) → sus filas «Nombre», «Municipio» y «Aviso a la calle».
      for (const texto of ["Circunvalar", "Opera", "Nombre", "Municipio", "Aviso a la calle", "Pereira (66001)", "Dejar de operar la sede"]) expect(sede, texto).toContain(texto);
      // R51: la dirección de antes abre la hoja «Dejar de operar», con los cuatro pendientes en cuatro filas.
      const antes = await ver("dueña", duena, `${deCircunvalar}?cambiar=operar&desde=2026-12-01`);
      for (const texto of [
        "Lo que queda pendiente",
        "Pierde el acceso",
        "Luz Dary Henao",
        "Desde ese día, porque solo trabajan en Circunvalar.",
        "Su historia",
        "Se sigue viendo",
        "No sale en Inicio ni en la planeación desde ese día.",
        "Dejar de operar Circunvalar desde el 1 de diciembre de 2026",
        "No cambiar nada",
      ]) expect(antes, texto).toContain(texto);
      const [brayan] = await sql<{ id: string }[]>`select id from perfiles where empresa_id = ${empresa} and nombre like 'Brayan Giraldo%' limit 1`;
      const eliminar = await ver("dueña", duena, `/accesos/${brayan?.id ?? ""}?cambiar=eliminar`);
      for (const texto of ["Eliminar a Brayan Giraldo", "Sale de la lista y no podrá entrar. Lo que hizo queda en la bitácora.", "Tendrás 5 segundos para deshacerlo.", "No eliminar"]) expect(eliminar, texto).toContain(texto);
      const [sigue] = await sql<{ activo: boolean; pedido: boolean }[]>`select activo, eliminar_pedido_en is not null as pedido from perfiles where id = ${brayan?.id ?? ""}`;
      expect(sigue).toEqual({ activo: true, pedido: false });
    });

    // R8: la de Centro ya la autorizó antes de la cámara (Centro cerró octubre); en cámara, la de Cable. R16 (paso 7):
    // desde «Te toca a ti», en un toque, con 5 s para deshacer (el deshacer lo recorre tests/recorrido-inicio-duena.test.ts).
    it("4. autoriza desde «Te toca a ti» la nómina de Cable que el contador ya validó, y queda por enviar (paso 7; P5)", async () => {
      const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and modulo = 'nomina' and sede_id = ${sedeId("Cable")} and periodo = '2026-10'`; // R11: la de octubre; las de la historia ya salieron
      const hecho = await duena.oprimir("/panel", "Autorizar la nómina");
      expect(hecho.parametros.get("error")).toBeNull();
      expect(hecho.parametros.get("aviso")).toBe("Autorizaste 1 nómina.");
      expect(hecho.parametros.get("deshacer")).toMatch(/^[0-9a-f-]{36}$/);
      const [despues] = await sql<{ estado: string; aprobado_por: string | null }[]>`select estado, aprobado_por from documentos where id = ${doc?.id ?? ""}`;
      expect(despues?.aprobado_por).not.toBeNull();
      expect(["aprobado", "en_cola", "confirmado"]).toContain(despues?.estado);
      // Ya no le toca: «Te toca a ti» no la trae, y el comprobante dice quién la validó y quién la autorizó.
      expect(await ver("dueña", duena, "/panel")).not.toContain("Autorizar 1 nómina de octubre");
      expect(await ver("dueña", duena, `/documentos/${doc?.id ?? ""}`)).toMatch(/Hernán Ospina/);
      expect(await ver("dueña", duena, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).toMatch(/Hernán Ospina/);
    });

    it("5. /limites dice qué cubre cada módulo, qué es supuesto en World Office y los supuestos abiertos (P33)", async () => {
      const limites = await ver("dueña", duena, "/limites");
      for (const texto of ["Compras", "Nómina", "Conciliación bancaria", "Impuestos", "Migración", "World Office", "Supuesto", "Supuestos abiertos"]) expect(limites).toContain(texto);
      // R54: lo que hace y lo que no cada módulo, en su panel (?panel=modulo-<clave>).
      expect(await ver("dueña", duena, "/limites?panel=modulo-compras")).toContain("No hace");
      // R8 (paso 9): lo que no entra, ni en el cierre ni en la plataforma.
      for (const texto of ["Lo que no entra", "PILA", "depreciación, diferidos y otras provisiones", "sí las causa la nómina de cada sede", "balance de prueba", "exógena", "eventos RADIAN", "Causar las facturas electrónicas", "Conciliar el extracto", "Más de 100 documentos al mes"]) expect(limites, texto).toContain(texto);
      // R42: el demo deja el histórico sin cargar; lo carga el contador en el paso 24.
      const migracion = await ver("dueña", duena, "/migracion");
      for (const texto of ["Partidas abiertas al corte (6)", "Cargar al histórico"]) expect(migracion, texto).toContain(texto);
      expect(await ver("dueña", duena, "/aprobacion")).toContain("Se aprueba solo");
      // R16 (paso 10): su ayuda empieza por sus tres momentos.
      const ayuda = await ver("dueña", duena, "/ayuda");
      for (const momento of ["Cuando entras", "Al cierre del mes", "Cuando llega alguien nuevo"]) expect(ayuda, momento).toContain(momento);
    });
  });

  describe("auxiliar contable", () => {
    it("1. entra a la bandeja: el lote «Causada por World Office» de Circunvalar se aprueba de un golpe, con «Deshacer» (P10, P9; R7)", async () => {
      const bandeja = await ver("auxiliar", auxiliar, "/bandeja");
      expect(bandeja).toContain("La trabaja cada día el auxiliar contable");
      expect(bandeja).toContain("Circunvalar");
      expect(bandeja).toContain("Causada por World Office");
      expect(bandeja).toContain("Al aprobarla sale una corrección a World Office");
      const porRevisar = async (): Promise<number> => {
        const [fila] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and sede_id = ${sedeId("Circunvalar")} and modulo = 'compras' and estado = 'en_revision'`;
        return fila?.n ?? 0;
      };
      const antes = await porRevisar();
      // R18 (DR-19): «Coinciden con su regla», arriba, con «Aprobar las N».
      expect(bandeja).toContain("Coinciden con su regla");
      expect(bandeja).toMatch(/Aprobar las \d+/);
      const hecho = await auxiliar.oprimir("/bandeja", "Aprobar las", [["grupo", "coinciden"]]);
      expect(hecho.parametros.get("error")).toBeNull();
      expect(hecho.parametros.get("aviso")).toMatch(/compras causadas por World Office quedaron revisadas/);
      expect(await porRevisar()).toBeLessThan(antes);
      // «Deshacer» dentro de los 5 segundos: todo vuelve a «Por revisar», y se aprueba otra vez.
      expect(hecho.parametros.get("deshacer") ?? "").toMatch(/^[0-9a-f-]{36}$/);
      const ruta = `/bandeja?${hecho.parametros.toString()}`;
      expect(await ver("auxiliar", auxiliar, ruta)).toContain("Deshacer");
      const deshecho = await auxiliar.oprimir(ruta, "Deshacer");
      expect(deshecho.parametros.get("error")).toBeNull();
      expect(deshecho.parametros.get("aviso")).toMatch(/Se deshizo la aprobación/);
      expect(await porRevisar()).toBe(antes);
      const otraVez = await auxiliar.oprimir("/bandeja", "Aprobar las", [["grupo", "coinciden"]]);
      expect(otraVez.parametros.get("error")).toBeNull();
      expect(await porRevisar()).toBeLessThan(antes);
    });

    it("2. una compra dice de dónde salió cada valor: de World Office, de una regla o de un parámetro (P9)", async () => {
      const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and modulo = 'compras' and estado = 'confirmado' and periodo = '2026-10' order by fecha, id limit 1`; // R11: de octubre; la historia no guarda los orígenes de cada valor
      const documento = await ver("auxiliar", auxiliar, `/documentos/${doc?.id ?? ""}`);
      expect(documento).toContain("De World Office");
      expect(documento).toContain("De una regla");
      expect(documento).toContain("Causada por World Office");
      expect(documento).toContain("En World Office");
      // R9 (paso 13): el extintor de Cable trae su cuenta del historial de lo aprobado, con su porqué y su confianza.
      const [extintor] = await sql<{ id: string }[]>`select documento_id as id from sugerencias where empresa_id = ${empresa} and item = 'Extintor multipropósito ABC de 10 libras' and valida and documento_id is not null`;
      // R53: la cuenta va arriba, en la tarjeta de cuatro datos, con su origen, «Sugerido», «Confianza media» y el «?»
      // que dice de dónde salió (antes, en la caja «Sugerido» a la vista).
      const delExtintor = await verHtml("auxiliar", auxiliar, `/documentos/${extintor?.id ?? ""}`);
      const sugerido = visible(delExtintor);
      for (const texto of ["Sugerido: trae una cuenta del historial de lo aprobado", "Así se aprobó 1 vez para un renglón parecido: «Recarga del extintor multipropósito ABC de la cocina»", "Confianza media", "Sugerencia del historial de lo aprobado por personas"]) {
        expect(sugerido, texto).toContain(texto);
      }
      expect(sugerido).not.toContain("eligió un modelo de lenguaje");
      const cuentaDelExtintor = textoDe(delExtintor, "div", 'data-dato="cuenta"');
      for (const texto of ["Sugerido: trae una cuenta del historial de lo aprobado", "Así se aprobó 1 vez para un renglón parecido", "Confianza media"]) expect(cuentaDelExtintor, `junto a la cuenta: ${texto}`).toContain(texto);
      expect(delExtintor).toContain('aria-label="Qué es esto: Sugerido"');
      // Los cuatro datos de arriba, cada uno con su origen.
      for (const dato of ["cuenta", "centro", "sede", "total"]) expect(visible(elemento(delExtintor, "dd", "data-origen", delExtintor.indexOf(`data-dato="${dato}"`))).trim(), `el origen de ${dato}`).not.toBe("");
    });

    it("3. «Por enviar a World Office» muestra el cuerpo exacto y envía el lote aprobado (P23)", async () => {
      const salida = await ver("auxiliar", auxiliar, "/salida");
      expect(salida).toMatch(/Enviar \d+ documentos? a World Office/);
      // R1: el cupo de World Office del mes. R6: con los datáfonos por semana, lo de Centro y Cable ya cabe y sobra cupo
      // (el aviso del 80 % y «Se acabó el cupo» los prueba tests/tope.test.ts).
      const [antes] = await sql<{ usados: number }[]>`select usados from tope_wo where empresa_id = ${empresa} and periodo = periodo_de(now())`;
      expect(salida).toContain(`Quedan ${100 - (antes?.usados ?? 0)} de 100 documentos este mes`);
      // R60: una fila por documento; su cuerpo exacto, en su panel (?panel=doc-<id>).
      // (Lo que no sale por la API, como el gasto bancario, no trae cuerpo: se busca el primero que sí.)
      const filas = [...(await auxiliar.pedir("/salida")).html.matchAll(/data-doc="([0-9a-f-]{36})"/g)].map((m) => m[1] ?? "");
      expect(filas.length, "una fila por documento").toBeGreaterThan(0);
      let conCuerpo = "";
      for (const id of filas.slice(0, 8)) {
        const panel = (await auxiliar.pedir(`/salida?panel=doc-${id}`)).html;
        expect(panel).toContain(`data-panel-documento="${id}"`);
        if (/aria-label="Cuerpo exacto que sale"[^>]*>\{/.test(panel)) {
          conCuerpo = id;
          break;
        }
      }
      expect(conCuerpo, "el panel de un documento trae su cuerpo exacto").not.toBe("");
      const envio = await auxiliar.oprimir("/salida", "a World Office", [], "");
      expect(envio.parametros.get("aviso")).toMatch(/quedaron en World Office/);
      expect(envio.parametros.get("error")).toBeNull();
      // R7: la nómina que autorizó la dueña (R8: la de Cable) no la ve la auxiliar (sin permiso de nómina): la envía el contador.
      const delContador = await contador.oprimir("/salida", "a World Office", [], "");
      expect(delContador.parametros.get("error")).toBeNull();
      // Sale todo lo aprobado, sin quedar a medio enviar.
      const [aMedias] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and estado in ('en_cola', 'incierto')`;
      expect(aMedias?.n).toBe(0);
      const [tope] = await sql<{ usados: number }[]>`select usados from tope_wo where empresa_id = ${empresa} and periodo = periodo_de(now())`;
      expect(tope?.usados).toBeLessThan(100);
      const [nomina] = await sql<{ estado: string }[]>`select d.estado from documentos d join sedes s on s.id = d.sede_id where d.empresa_id = ${empresa} and d.modulo = 'nomina' and s.nombre = 'Cable' and d.periodo = '2026-10'`; // R11: la de octubre
      expect(nomina?.estado).toBe("confirmado");
      const despues = await ver("auxiliar", auxiliar, "/salida");
      expect(despues).toContain(`Quedan ${100 - (tope?.usados ?? 0)} de 100 documentos este mes`);
    });

    it("4. la compra del cuarto frío: la regla de sede la asignó a Cable y su corrección ya está en World Office, una sola vez (P17)", async () => {
      const frio = mes.doble.comprasDian.find((c) => c.historia === "sede_por_regla")?.id ?? 0;
      const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and llave_origen = ${`wo:${frio}`}`;
      const documento = await ver("auxiliar", auxiliar, `/documentos/${doc?.id ?? ""}`);
      expect(documento).toContain("En World Office");
      expect(documento).toContain("Causada por World Office");
      expect(documento).toContain("Regla de sede");
      const [cola] = await sql<{ n: number }[]>`select count(*)::int as n from cola_salida where documento_id = ${doc?.id ?? ""}`;
      expect(cola?.n).toBe(1);
    });

    // R12 (decisión 0007, S15): «Se aprueba solo» y Parámetros ya no están en su menú, y el servidor tampoco los abre.
    it("5. lo que no le toca lo dice la pantalla: «Se aprueba solo» y Parámetros no son de su rol; la bitácora; su ayuda (P2, P31)", async () => {
      const aprobacion = await ver("auxiliar", auxiliar, "/aprobacion");
      expect(aprobacion).toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");
      expect(aprobacion).not.toMatch(/Tope del documento, en pesos/);
      expect(await ver("auxiliar", auxiliar, "/parametros")).toContain("No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.");
      expect(await ver("auxiliar", auxiliar, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */).toContain("Hernán Ospina");
      const ayuda = await ver("auxiliar", auxiliar, "/ayuda");
      expect(ayuda).toContain("Ayuda para el auxiliar contable");
      expect(ayuda).toContain("No cierras ni reabres un mes");
    });
  });

  describe("contador", () => {
    // R19 (paso 13b): su inicio, en vez de «Necesita atención» de la bandeja.
    it("0. entra a su inicio: lo que le toca, lo que necesita atención por motivo, el cierre por sede y lo que espera (paso 13b; R19)", async () => {
      expect(inicioDelContador.get("vista")).toBeNull();
      const inicio = await ver("contador", contador, "/inicio");
      // R21: sin «Espera a la dueña»: en el recorrido la dueña ya autorizó la nómina de Cable (su paso 7, antes que el contador).
      // R59: «Necesita atención» plegado con «n tuyos · …» y quién actúa por fila; «N de 7 partes» por sede.
      for (const texto of ["Hola, Hernán", "Te toca a ti", "Necesita atención", "Lo revisa la auxiliar", "Cierre de octubre", "Cerró el mes", "Esperando a otros", "Espera a la sede", "Cálculo sin validar por un contador"]) expect(inicio, texto).toContain(texto);
      expect(inicio).toMatch(/Necesita atención \d+ tuyos?/);
      expect(inicio).toMatch(/Te lo pasó Natalia Restrepo: /);
      expect(inicio).toMatch(/\d de 7 partes/);
    });

    it("0b. el caso de las frutas dice cómo llegó hasta él y qué decidir, sin gastar cupo (paso 13c; R19)", async () => {
      const inicio = (await contador.pedir("/inicio")).html;
      const enlaces = [...inicio.matchAll(/href="(\/documentos\/[0-9a-f-]{36})"/g)].map((m) => m[1] ?? "");
      let caso = "";
      for (const ruta of enlaces) {
        const html = await ver("contador", contador, ruta);
        if (html.includes("Llegaron seis aguacates menos")) {
          caso = html;
          break;
        }
      }
      for (const texto of ["Cómo llegó hasta ti", "Natalia Restrepo", "Decides.", "Decide cómo queda", "Pedirle la nota crédito al proveedor", "Dejarlo como llegó", "Ninguna de las dos usa documentos del cupo"]) expect(caso, texto).toContain(texto);
      // R53: la nota de Natalia, a la vista en una línea; el recorrido completo, en el bloque plegado «Cómo llegó hasta ti».
      expect(caso).toContain("Te lo pasó Natalia: «Llegaron seis aguacates menos");
    });

    it("0c. Nómina por sede: la de Circunvalar devuelta con su motivo; las novedades con sus tres salidas; en la sede, «Fuera de la plataforma» y «Cerrar» inactivo (paso 18b; R19)", async () => {
      const nomina = await ver("contador", contador, "/modulos/nomina");
      for (const texto of ["Por sede", "Te la devolvió la dueña", "Validar y pasar a la dueña", "Incluir", "Preguntarle a la sede", "Descartar", "Cálculo sin validar por un contador"]) expect(nomina, texto).toContain(texto);
      // R50: lo del contador va al pie de la tarjeta de cada sede en /cierre (antes, en la pantalla de la sede). El botón
      // dice el mes y la sede («Cerrar octubre de Circunvalar»), inactivo con su razón («Faltan N»; antes, «Se puede
      // cuando las 7 partes estén listas»); «Fuera de la plataforma» abre su panel, que va en el HTML aunque esté cerrado.
      const id = sedeId("Circunvalar");
      const cierre = await verHtml("contador", contador, "/cierre");
      const pie = tarjetaDe(cierre, id);
      const circunvalar = visible(pie);
      for (const texto of ["Fuera de la plataforma", "Cerrar octubre de Circunvalar"]) expect(circunvalar, texto).toContain(texto);
      expect(circunvalar).toMatch(/Faltan \d+/);
      const inactivo = /<button[^>]*aria-disabled="true"[^>]*>([\s\S]*?)<\/button>/.exec(pie)?.[1] ?? "";
      expect(visible(inactivo).trim(), "«Cerrar» inactivo").toBe("Cerrar octubre de Circunvalar");
      const fuera = visible(dialogo(cierre, `fuera-${id}`));
      for (const texto of ["Fuera de la plataforma", "Circunvalar · octubre de 2026", "La PILA", "Bloquear el periodo en World Office"]) expect(fuera, texto).toContain(texto);
    });

    // R8 (pasos 17 y 18): el conteo de Centro y Cable contra la existencia de World Office y el de Circunvalar contra el
    // consumo teórico; planeación como herramienta; los impuestos de la empresa, aparte del cierre por sede.
    it("5d. inventarios dice contra qué compara cada sede, y los impuestos de la empresa suman las tres sedes (pasos 17 y 18; P22)", async () => {
      const inventarios = await ver("contador", contador, "/modulos/inventarios?pestana=revisar");
      expect(inventarios).toContain("Conteo físico contra la existencia de World Office");
      expect(inventarios).toContain("Inventario teórico contra conteo físico");
      const deLaEmpresa = await ver("contador", contador, "/modulos/impuestos?pestana=empresa");
      for (const texto of ["Impuestos de la empresa", "Retención en la fuente de octubre de 2026", "Practicada a proveedores", "Le retuvieron los datáfonos", "Toda la empresa", "Retención de ICA de octubre de 2026", "Que le practicaron los datáfonos", "Impuesto al consumo de las ventas", "bimestre de septiembre y octubre de 2026", "Diferencias de toda la empresa", "Cálculo sin validar por un contador"]) expect(deLaEmpresa, texto).toContain(texto);
      // R40 y R41 (retención de ICA, y retención en la fuente e impuesto al consumo contra lo contabilizado): paso 18e (R47).
      expect(await ver("dueña", duena, "/modulos/impuestos?pestana=empresa")).toContain("Retención en la fuente de octubre de 2026");
      // La auxiliar no la ve.
      expect(await ver("auxiliar", auxiliar, "/modulos/impuestos?pestana=empresa")).toContain("para el contador y la dueña");
    });

    it("5. cada módulo dice qué necesita atención, por qué y qué sigue (P12)", async () => {
      for (const modulo of ["compras", "egresos", "nomina", "inventarios", "conciliacion"]) {
        const atencion = await ver("contador", contador, `/modulos/${modulo}?pestana=atencion`);
        expect(atencion, modulo).toContain("Qué sigue");
      }
      // R3 (paso 14): el recibo del bien, con su «Qué sigue».
      const compras = visible((await contador.pedir("/modulos/compras?pestana=atencion")).html);
      expect(compras).toContain("Sin recibo del bien");
      expect(compras).toContain("Recibido distinto a lo facturado");
      // R6 (paso 16): la caja y los datáfonos, con su «Qué sigue»; ningún gasto bancario por revisar.
      const conciliacion = visible((await contador.pedir("/modulos/conciliacion?pestana=atencion")).html);
      // R8: la diferencia de efectivo de Centro ya la explicó el contador antes de cerrar Centro: no está abierta.
      for (const texto of ["Depósito de datáfono con diferencia", "Caja sin cuadrar", "Venta con forma de pago desconocida"]) expect(conciliacion).toContain(texto);
      expect(conciliacion).not.toContain("-$ 20.000");
      const cierre = visible((await contador.pedir("/modulos/conciliacion?pestana=revisar")).html);
      expect(cierre).toContain("Cierre de caja diario");
      expect(cierre).not.toContain("Nota bancaria");
      // R31 y R33: la tarjeta de crédito, el extracto entero y los gastos bancarios, en los pasos 16c y 16e (R47).
      expect(compras).toMatch(/Aguacate: facturado \d+, recibido \d+ \(faltan 6\)/);
      expect(compras).toContain("nota crédito");
    });

    // R47: los pasos de la versión 3 (16b a 18e). Solo leen: no aprueban, no cargan ni cambian nada, así que el orden no
    // importa. Lo que el demo deja procesado lo dice docs/recorrido.md, «Lo que deja pnpm demo».
    it("16b. Egresos: el anticipo de Cable cruza con su factura y dice el saldo; los demás dicen en qué van (paso 16b; P12, P22)", async () => {
      const egresos = await ver("contador", contador, "/modulos/egresos?pestana=revisar");
      for (const texto of [
        "Anticipos a proveedores", "Un pago sin factura queda abierto hasta que llega la factura del mismo proveedor y la misma sede.", "World Office no recibe por la API a qué factura se cruza", "Proponer los cruces listos",
        "Anticipo a Mantenimiento Frío Seguro S.A.S.", "$ 619.160", "Llegó la factura FS-1482", "Saldo al cruzar: Ninguno: el anticipo cubre lo que se debía de la factura.",
        "Llegó la factura AL-1297", "De la factura AL-1297 quedan $ 321.760 por pagar.", "Llegó GC-1410, en «Necesita atención» de Compras", "Esperando su factura",
      ]) expect(egresos, texto).toContain(texto);
      expect(egresos).toMatch(/Cable · 29 de septiembre de 2026 · CE [A-Z]+-\d+ \(id \d+ en World Office\)/);
    });

    it("16c. Conciliación: la tarjeta de crédito de la empresa, lo cruzado, lo que falta y la nota del mes (paso 16c; P12, P22)", async () => {
      const revisar = await ver("contador", contador, "/modulos/conciliacion?pestana=revisar&mes=2026-10");
      for (const texto of [
        "Tarjeta de crédito · Toda la empresa · octubre de 2026", "1 compra cruzada por $ 347.760, 2 sin factura por $ 300.400, 1 por revisar e intereses y cuota de manejo por $ 74.280", "La nota del mes es por $ 422.040.",
        "Cruzada con la factura AL-1298 (Circunvalar)", "Sin factura", "Llegó la factura GC-1408, en «Necesita atención» de Compras", "Pago a la tarjeta: lo trae el extracto del banco, no va en la nota", "En la nota del mes",
      ]) expect(revisar, texto).toContain(texto);
      const atencion = await ver("contador", contador, "/modulos/conciliacion?pestana=atencion&mes=2026-10");
      for (const texto of ["Compra de la tarjeta sin factura", "PAPELERIA LA ESTRELLA DEL EJE", "RESTAURANTE MIRADOR DEL NEVADO", "Pida la factura al comercio", "documento soporte"]) expect(atencion, texto).toContain(texto);
      const [nota] = await sql<{ id: string }[]>`select id::text as id from documentos where empresa_id = ${empresa} and llave_origen = 'tarjeta:2026-10-30'`;
      const documento = await ver("contador", contador, `/documentos/${nota?.id ?? ""}`);
      for (const texto of ["Tarjeta de crédito, corte del 2026-10-30", "En World Office", "210520", "530520", "530505", "AL-1298", "$ 41.380", "$ 32.900"]) expect(documento, texto).toContain(texto);
    });

    it("16d. Conciliación: el crédito bancario, su saldo, la cuota de octubre y lo que el banco cobró de más (paso 16d; P12, P22)", async () => {
      const revisar = await ver("contador", contador, "/modulos/conciliacion?pestana=revisar&mes=2026-10");
      for (const texto of [
        "Créditos · Toda la empresa · octubre de 2026", "Crédito CR-4410-0326", "$ 60.000.000 desembolsados el 2026-03-13", "36 cuotas al 1,45 % mes vencido", "Saldo después de la cuota 7 (2026-10-13): $ 50.632.443.",
        "el banco cobró $ 2.166.427 y la cuota recalculada es $ 2.151.127: diferencia de $ 15.300", "Desembolso", "En World Office", "El banco cobró distinto: por revisar",
      ]) expect(revisar, texto).toContain(texto);
      const atencion = await ver("contador", contador, "/modulos/conciliacion?pestana=atencion&mes=2026-10");
      for (const texto of ["Crédito bancario por revisar", "El banco cobró distinto en la cuota 7", "$ 15.300", "Cómo se calcula", "Reclame la diferencia al banco"]) expect(atencion, texto).toContain(texto);
      const [nota] = await sql<{ id: string }[]>`select id::text as id from documentos where empresa_id = ${empresa} and llave_origen = 'credito:CR-4410-0326:cuota:7'`;
      const documento = await ver("contador", contador, `/documentos/${nota?.id ?? ""}`);
      for (const texto of ["Crédito CR-4410-0326, cuota 7 de 36", "210505", "530520", "111005", "$ 2.166.427", "DEBITO CUOTA CREDITO"]) expect(documento, texto).toContain(texto);
    });

    it("16e. Conciliación: el extracto de Centro y de Cable por estados, y los gastos bancarios contra lo que causó World Office (paso 16e; P12, P22)", async () => {
      const [antes] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'conciliacion'`;
      const revisar = await ver("contador", contador, "/modulos/conciliacion?pestana=revisar&mes=2026-10");
      for (const texto of [
        "Extracto del banco · Sede Centro · octubre de 2026", "Extracto del banco · Sede Cable · octubre de 2026", "World Office causa y concilia; la plataforma controla que esté bien",
        "Cruzó la plataforma", "La concilia World Office", "Sin cruzar", "Total del extracto", "CE-7101, registrado en World Office (el pago LP-1040)", "Gasto bancario que World Office no causó",
        "Gastos bancarios · Sede Cable · octubre de 2026", "El extracto trae $ 130.929 en gastos bancarios; World Office causó $ 126.729 (diferencia: $ 4.200)", "Cuota de manejo", "Comisiones", "4×1000",
        "COMISION TRANSFERENCIA del 2026-10-12 por $ 4.200", "pídele a World Office",
        "Gastos bancarios · Sede Centro · octubre de 2026", "El extracto trae $ 206.837 en gastos bancarios; World Office causó $ 206.837 (diferencia: $ 0)",
      ]) expect(revisar, texto).toContain(texto);
      expect(revisar).toMatch(/Cruzó la plataforma: \d+ líneas?, [-$ \d.,]+ · La concilia World Office: \d+ líneas?, [-$ \d.,]+ · Sin cruzar: \d+ líneas?, [-$ \d.,]+\. Total del extracto: /);
      expect(revisar).toMatch(/Ver las \d+ filas/);
      // Mirarlo no propone ningún gasto bancario.
      const [despues] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'conciliacion'`;
      expect(despues?.n).toBe(antes?.n);
    });

    it("17b. Inventarios: aseo y empaques con su clase, el ajuste de Cable en un solo documento y el sobrante de Centro por digitar (paso 17b; P12, P22)", async () => {
      const cable = `/modulos/inventarios?pestana=revisar&mes=2026-10&sede=${sedeId("Cable")}`;
      const todas = await ver("contador", contador, cable);
      for (const texto of ["Todas las clases", "Materia prima", "Aseo", "Empaques", "Materia prima (20)", "Aseo (8)", "Empaques (6)"]) expect(todas, texto).toContain(texto);
      const empaques = await ver("contador", contador, `${cable}&clase=empaque`);
      expect(empaques).toContain("Aquí se ve solo empaques.");
      expect(empaques).toContain("En los empaques, el consumo teórico es lo que gastan los platos para llevar");
      expect(empaques).toMatch(/Caja para llevar \(E001\)( [\d.,]+ und){4,5} Faltan \d+ und [\d,]+ und Ajuste por revisar/);
      expect(empaques).not.toContain("Carne de res (P001)");
      const aseo = await ver("contador", contador, `${cable}&clase=aseo`);
      for (const texto of ["Consumo del mes", "Detergente industrial (galón) (A001)"]) expect(aseo, texto).toContain(texto);
      expect(aseo).not.toContain("Caja para llevar (E001)");
      // R35: una sola salida de almacén por sede y conteo, con un renglón por producto (el sobrante va aparte, por digitar).
      const ajustes = await sql<{ id: string }[]>`select id::text as id from documentos where empresa_id = ${empresa} and modulo = 'inventarios' and sede_id = ${sedeId("Cable")} and periodo = '2026-10' and estado <> 'descartado' and llave_origen not like '%:por-digitar'`;
      expect(ajustes).toHaveLength(1);
      const ajuste = await ver("contador", contador, `/documentos/${ajustes[0]?.id ?? ""}`);
      // Las líneas se pueden corregir (sus campos no son texto visible): las cuentas de las tres clases dicen que va todo junto.
      // R53: la línea de datos es «{proveedor} · {módulo} · {fecha}», como la maqueta; la sede va en la tarjeta de arriba.
      for (const texto of ["Ajuste de inventario Faltantes del 2026-10-31", "Inventarios · 31 de octubre de 2026", "Sede Cable De la sede que cargó", "Por producto: débito a la merma (o al gasto de aseo) y crédito a su inventario.", "143505", "145530", "145535"]) expect(ajuste, texto).toContain(texto);
      // R35: el sobrante de Centro no sale por la API: se digita en World Office y no gasta cupo.
      const salida = await ver("contador", contador, "/salida");
      // Cuántos hay depende de lo que la auxiliar aprobó antes en la bandeja (paso 12: también los sobrantes de Cable y
      // Circunvalar); el de Centro, que dejó el demo, siempre está.
      expect(salida).toMatch(/Por digitar en World Office \(\d+\)/);
      for (const texto of ["Ajuste de inventario Sobrantes del 2026-10-31 · Sede Centro", "Descargar la entrada de almacén de", "Ya lo digité en World Office", "el ajuste de inventario sale como uno por sede y conteo"]) expect(salida, texto).toContain(texto);
    });

    it("17c. Planeación de compras: la sugerencia de cada sede, por proveedor, con de dónde sale cada cifra (paso 17c; P9, P22)", async () => {
      const planeacion = await ver("contador", contador, "/modulos/planeacion?pestana=revisar");
      for (const sede of ["Centro", "Cable", "Circunvalar"]) expect(planeacion, sede).toContain(`Sugerencia de compra de la semana · Sede ${sede} · octubre de 2026`);
      for (const texto of [
        "El proveedor es el de la última compra del producto en la sede o, sin compras, el habitual del catálogo (supuesto).", "Copiar el pedido para Aseo Total S.A.S.", "Copiar el pedido para Empaques Andinos S.A.S.",
        "Existencia: Conteo físico del 2026-10-31.", "Proveedor: La última compra de este producto en la sede", "Aseo, sin receta:", "Es un reporte: no es un asiento ni sale hacia World Office.",
      ]) expect(planeacion, texto).toContain(texto);
      expect(planeacion).toMatch(/\d+ por pedir · total estimado \$ [\d.]+/);
    });

    it("18c. Nómina: las extras en domingo y festivo con su recargo y su norma, y la prima de junio contra lo provisionado (paso 18c; P22, P29)", async () => {
      const octubre = await ver("contador", contador, "/modulos/nomina?pestana=revisar&mes=2026-10");
      for (const texto of [
        "Desprendibles de nómina · Sede Cable · octubre de 2026", "3 horas extra nocturnas en festivo, con el 165 %", "2 horas extra diurnas en domingo, con el 115 %", "horas dominicales o festivas, 90 %, solo el recargo",
        "Ley 2466 de 2025, art. 14: 90 % desde el 1 de julio de 2026", "Cálculo sin validar por un contador",
      ]) expect(octubre, texto).toContain(texto);
      const [nomina] = await sql<{ id: string }[]>`select id::text as id from documentos where empresa_id = ${empresa} and modulo = 'nomina' and sede_id = ${sedeId("Cable")} and periodo = '2026-10'`;
      const comprobante = await ver("contador", contador, `/documentos/${nomina?.id ?? ""}`);
      for (const texto of ["Recargo de la hora extra nocturna en domingo o festivo 165 %", "Recargo de la hora extra diurna en domingo o festivo 115 %", "Recargo dominical y festivo 90 %", "vigente desde el 2026-07-01"]) expect(comprobante, texto).toContain(texto);
      const junio = await ver("contador", contador, "/modulos/nomina?mes=2026-06");
      for (const texto of [
        "Prestaciones · junio de 2026", "En junio de 2026 se liquida la prima de servicios, por persona y contra lo que provisionó la nómina de cada mes", "Prima de servicios · de enero a junio de 2026",
        "Liquidado", "Provisionado", "Diferencia", "La cuenta de", "El mes ya está cerrado en Centro: este documento no se puede proponer.", "Cálculo sin validar por un contador",
      ]) expect(junio, texto).toContain(texto);
      expect(await ver("contador", contador, "/modulos/nomina?mes=2026-10")).not.toContain("Prestaciones · octubre de 2026");
    });

    it("18d. Nómina: «Seguridad social» dice que llegó el pago de la planilla y qué archivo cargar en cada sede (paso 18d; P12, P22)", async () => {
      const nomina = await ver("contador", contador, "/modulos/nomina?mes=2026-10");
      const pago = "Llegó el pago de la planilla N.º 00000002 el 7 de octubre de 2026.";
      for (const texto of [
        "Seguridad social · octubre de 2026", "cruzada por persona con lo que calculó la nómina: pensión, salud, riesgos laborales, caja de compensación, SENA e ICBF", pago,
        "El correo no dice de qué mes es: míralo en el operador antes de cargarla. Falta cargar su archivo para cruzarla: bájalo del operador y carga en cada sede las filas de su gente.", "Sin planilla", "La carga el contador.", "Cargar la planilla de Cable", "Cargar la planilla de Centro", "Cargar la planilla de Circunvalar",
      ]) expect(nomina, texto).toContain(texto);
      expect(nomina.split(pago).length - 1).toBe(1);
    });

    it("18e. Impuestos: avisos y tableros en el ICA de Centro, la retención de ICA practicada y los cruces contra lo contabilizado (paso 18e; P12, P22)", async () => {
      const [ica] = await sql<{ id: string }[]>`select id::text as id from documentos where empresa_id = ${empresa} and sede_id = ${sedeId("Centro")} and modulo = 'impuestos' and periodo = '2026-10' and estado <> 'descartado' order by id limit 1`;
      const documento = await ver("contador", contador, `/documentos/${ica?.id ?? ""}`);
      for (const texto of ["Avisos y tableros de 2026-10 en el municipio 17001: 0.15 del ICA", "Ley 14 de 1983, art. 37", "Cálculo sin validar por un contador"]) expect(documento, texto).toContain(texto);
      expect(documento).toMatch(/La sede tiene aviso \(se cambia en Sedes\): \$ [\d.]+ × 0\.15 = \$ [\d.]+/);
      const empresaTexto = await ver("contador", contador, "/modulos/impuestos?pestana=empresa&mes=2026-10");
      for (const texto of [
        "Retención de ICA de octubre de 2026", "Practicada a proveedores", "Manizales (17001)", "Pereira (66001)", "Según la tarifa", "En World Office", "A declarar, toda la empresa", "Circunvalar · Factura AT-1373", "Que le practicaron los datáfonos",
        // R41: la retención en la fuente y el impuesto al consumo contra lo contabilizado en World Office, con lo que lo explica.
        "Contra lo contabilizado en World Office", "Por compras", "Dicen las ventas", "Compras que explican la diferencia", "BE-1261", "Días de venta que explican la diferencia", "Ventas del 2026-10-17",
      ]) expect(empresaTexto, texto).toContain(texto);
      expect(empresaTexto).toMatch(/Incluye \$ [\d.]+ de \d+ retenci(?:ón|ones) que World Office registró y la plataforma no pudo recalcular/);
      // #60: la diferencia de Centro (BE-1260), descartada al cerrar octubre, sigue explicando el total por compras.
      expect(empresaTexto).toContain("Compras que explican la diferencia (2)");
      expect(empresaTexto).toMatch(/Centro\s*·\s*Factura BE-1260 del 2026-10-09\s*\(ya explicada\)\s*:\s*calculado\s*\$\s[\d.]+\s*,\s*en World Office\s*\$\s[\d.]+\s*,\s*diferencia\s*-\$\s10\.000/);
    });

    // R4 (paso 14b): lo que World Office dejó en «Error al crear» se ve por el buzón, y se cierra solo al reprocesarlo.
    it("5b. «No llegó a World Office»: las dos de Circunvalar con qué hacer y quién; se reprocesan en el doble y se cierran solas (paso 14b; P12)", async () => {
      const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear");
      const fuentes = await ver("contador", contador, "/modulos/compras?pestana=fuentes");
      expect(fuentes).toContain("Buzón de recepción");
      expect(fuentes).toContain("Leer el buzón");
      expect(fuentes).toContain("Soporte sin factura electrónica");
      // R41.5: los dos correos del operador de PILA, sin «Es un soporte»; y cómo se lee el buzón, según lo anotado: el demo
      // lee a mano, así que nunca dice «Se lee sola».
      expect(fuentes).toContain("Planilla de seguridad social");
      expect(fuentes).toContain("Se lee cuando alguien oprime «Leer el buzón».");
      expect(fuentes).not.toContain("Se lee sola");
      expect(fuentes).toMatch(/Última lectura: [^<]+, por /);
      // «Leer el buzón» contra el buzón simulado de `pnpm dev:doble`: el demo ya leyó octubre, así que no trae nada.
      const leido = await contador.oprimir("/modulos/compras?pestana=fuentes", "Leer el buzón");
      expect(leido.parametros.get("error")).toBeNull();
      expect(leido.parametros.get("aviso")).toContain("No llegó nada nuevo al buzón");
      const atencion = await ver("contador", contador, "/modulos/compras?pestana=atencion");
      expect(atencion).toContain("No llegó a World Office");
      expect(atencion).toContain("reprocesar los documentos DIAN pendientes, o corregir el proveedor o el producto que falló");
      expect(atencion).toContain("auxiliar contable");
      for (const c of enError) expect(atencion).toContain(`${c.prefijoExterno}-${c.numeroExterno}`);
      expect(atencion).toContain("Revisar si World Office ya la causó");

      // En World Office (el doble, ruta solo del demo): se reprocesan los documentos DIAN pendientes. R29 (#3): el mismo
      // código que `pnpm demo:paso 14b`.
      expect((await reprocesarPendientes(mes)).map((c) => c.id).sort()).toEqual(enError.map((c) => c.id).sort());
      const hecho = await contador.oprimir("/modulos/compras?pestana=atencion", "Revisar si World Office ya la causó");
      expect(hecho.parametros.get("error")).toBeNull();
      expect(hecho.parametros.get("aviso")).toContain("World Office ya la causó");
      const abiertas = await sql<{ n: number }[]>`select count(*)::int as n from excepciones where empresa_id = ${empresa} and motivo = 'no_llego_a_world_office' and estado = 'abierta'`;
      expect(abiertas[0]?.n).toBe(0);
      const bitacora = await ver("contador", contador, "/bitacora?ver=200") /* R16: de 50 en 50; ver=200 es lo que se veía antes */;
      expect(bitacora).toMatch(/[Ll]legó a World Office/);
    });

    // R5 (paso 14c): los soportes en papel. La foto «Sugerido» espera a una persona; el del buzón se completa.
    it("5c. «Soportes»: la foto con sus datos «Sugerido», el del buzón por completar y uno de cada tratamiento (paso 14c; P15, P16)", async () => {
      expect(await ver("contador", contador, "/bandeja")).toContain("Soportes en papel");
      const ruta = "/modulos/compras?pestana=soportes";
      // R56: una fila por soporte; su foto, sus datos, el tratamiento y el formulario, en su panel (?panel=soporte-<id>).
      const ids = [...(await contador.pedir(ruta)).html.matchAll(/data-soporte="([0-9a-f-]{36})"/g)].map((m) => m[1] ?? "");
      expect(ids.length).toBeGreaterThan(0);
      const soportes = [await ver("contador", contador, ruta), ...(await Promise.all(ids.map((id) => ver("contador", contador, `${ruta}&panel=soporte-${id}`))))].join(" ");
      for (const texto of ["Soportes sin factura electrónica", "Sugerido", "Según la regla del proveedor", "Del buzón: sin sede todavía", "Ficha para digitar en World Office", "Se le pidió la factura electrónica", "Lo que se sabe del proveedor", "Documento soporte", "Nota de contabilidad", "Lo registro yo en World Office"]) {
        expect(soportes, texto).toContain(texto);
      }
      // R10: el recibo de caja menor de Circunvalar, por completar.
      expect(soportes).toContain("Gaseosas para el turno de la noche");
      // R9: quién leyó cada foto: el modelo (grabado) o la plataforma, sin llave.
      expect(soportes).toContain("Leído con el modelo de lenguaje");
      if (lectorLocalDisponible()) expect(soportes).toContain("Leído en la plataforma, sin llave");
      // Completar el soporte del buzón: el contador le pone sede y datos.
      const [delBuzon] = await sql<{ id: string }[]>`select id from soportes where empresa_id = ${empresa} and origen = 'buzon' and estado = 'por_completar' order by cargado_en, id limit 1`;
      const completado = await contador.oprimir(`${ruta}&panel=soporte-${delBuzon?.id ?? ""}`, "Guardar los datos", [
        ["sede_soporte", sedeId("Cable")], ["proveedor_nombre", "Fumigaciones del Eje"], ["proveedor_identificacion", "1053777888"], ["fecha", "2026-10-15"], ["valor", "150.000"], ["concepto", "Fumigación de octubre"],
      ], delBuzon?.id ?? "");
      expect(completado.parametros.get("error")).toBeNull();
      expect(completado.parametros.get("aviso")).toContain("Soporte completo");
      // Decidir la foto leída por el modelo grabado: al guardar, lo «Sugerido» queda confirmado por el contador.
      const [foto] = await sql<{ id: string; datos: Record<string, string> }[]>`select id, datos from soportes where empresa_id = ${empresa} and estado = 'por_decidir' and lectura ->> 'modelo' = 'respuestas-grabadas-de-prueba' limit 1`;
      const d = foto?.datos ?? {};
      const decidido = await contador.oprimir(`${ruta}&panel=soporte-${foto?.id ?? ""}`, "Guardar el tratamiento", [
        ["proveedor_nombre", d.proveedor_nombre ?? ""], ["proveedor_identificacion", d.proveedor_identificacion ?? ""], ["fecha", d.fecha ?? ""], ["valor", String(BigInt(d.valor ?? "0") / 100n)], ["concepto", d.concepto ?? ""], ["caja_menor", "si"],
        ["tratamiento", "nota_contabilidad"], ["cuenta", "519530"],
      ], foto?.id ?? "");
      expect(decidido.parametros.get("error")).toBeNull();
      expect(decidido.parametros.get("aviso")).toContain("Nota de contabilidad");
      const [despues] = await sql<{ estado: string; origenes: Record<string, string> }[]>`select estado, origenes from soportes where id = ${foto?.id ?? ""}`;
      expect(despues?.estado).toBe("listo");
      expect(Object.values(despues?.origenes ?? {})).not.toContain("foto");
    });

    it("6. parámetros con fecha de inicio y el plan de migración (P29)", async () => {
      expect(await ver("contador", contador, "/parametros")).toMatch(/desde/i);
      expect(await ver("contador", contador, "/migracion")).toContain("Partidas abiertas al corte");
      // R42 (paso 24): carga el archivo de ejemplo del escritorio y busca en el histórico.
      const ejemplo = readFileSync("public/ejemplos/historico-movimiento.csv", "utf8");
      const cargado = await contador.oprimir("/migracion", "Cargar al histórico", [["tipo", "historico_movimiento"], ["archivo", { archivo: "historico-movimiento.csv", contenido: ejemplo, tipo: "text/csv" }]]);
      expect(cargado.parametros.get("error")).toBeNull();
      expect(cargado.parametros.get("aviso")).toContain("1.084 documentos de 2024 a 2026, ninguno con problemas.");
      // R43 (paso 24): carga los saldos iniciales de la nube del ejemplo y «Cuadre» muestra las tres diferencias.
      const nube = readFileSync("public/ejemplos/saldos-iniciales-nube.csv", "utf8");
      const conNube = await contador.oprimir("/migracion", "Cargar al histórico", [["tipo", "saldos_iniciales_nube"], ["archivo", { archivo: "saldos-iniciales-nube.csv", contenido: nube, tipo: "text/csv" }]]);
      expect(conNube.parametros.get("error")).toBeNull();
      const cuadre = await ver("contador", contador, "/migracion");
      for (const texto of ["3 diferencias", "Falta en el histórico un documento: CE ", "está en la nube con el NIT 9001000074", "La cuenta 510506 está en la nube como 510515"]) expect(cuadre, texto).toContain(texto);
      const migracion = await ver("contador", contador, "/migracion?tercero=900100001&desde=2024-01-01&hasta=2024-12-31");
      expect(migracion).toMatch(/\d+ documentos encontrados/);
      expect(migracion).toContain("1 cuenta no cuadra");
      expect(await ver("contador", contador, "/ayuda")).toContain("Cada día");
    });
  });

  describe("colaboradora de Circunvalar", () => {
    // R17 (DR-18): «Te falta hoy» junta los días de caja en una fila («Cuadrar la caja de 13 días», del 28 de octubre al 9
    // de noviembre) y el conteo se escribe en /mi-sede/caja, un campo por día; de dónde salen sus ventas, también ahí.
    it("1. su sede le dice qué le falta hoy: la caja sin cuadrar, con sus días (P14)", async () => {
      const miSede = await ver("colaboradora", colaboradora, "/mi-sede");
      expect(miSede).toContain("Circunvalar");
      expect(miSede).toContain("Te falta hoy");
      expect(miSede).toContain("Cuadrar la caja de 13 días");
      expect(miSede).toContain("Del 28 de octubre al 9 de noviembre");
      expect(miSede).toMatch(/Atrasado \d+ días?/);
      expect(miSede).not.toMatch(/extracto bancario/i);
      expect(miSede).not.toContain("Centro");
      const caja = await ver("colaboradora", colaboradora, "/mi-sede/caja");
      expect(caja).toContain("Guardar los 13 días");
      expect(caja).toContain("Las ventas de tu sede salen del archivo de tu punto de venta");
    });

    it("1b. cuadra la caja desde el teléfono: escribe lo que contó y pasa al día siguiente (P14, paso 25b)", async () => {
      const cuadrada = await colaboradora.oprimir("/mi-sede/caja", "Guardar los 13 días", [["contado-2026-10-28", "640.000"]]);
      expect(cuadrada.parametros.get("error")).toBeNull();
      expect(cuadrada.parametros.get("aviso")).toContain("Listo: quedó la caja del 2026-10-28 con $ 640.000 contados.");
      // D95: vuelve a «Cuadrar la caja» con lo que contó y ahí ve si cuadra o cuánto falta o sobra.
      expect(cuadrada.parametros.get("contados")).toBe("2026-10-28");
      expect(await ver("colaboradora", colaboradora, "/mi-sede/caja?contados=2026-10-28")).toMatch(/Contaste \$ 640\.000: (cuadra|faltan \$ [\d.]+|sobran \$ [\d.]+)\./);
      const despues = await ver("colaboradora", colaboradora, "/mi-sede");
      expect(despues).toContain("Cuadrar la caja de 12 días");
      expect(despues).toContain("Del 29 de octubre al 9 de noviembre");
    });

    // R47 (paso 25c; R36): lo que le toca pedir a su sede, por proveedor; solo lee.
    it("25c. Mi sede: lo que le toca pedir esta semana, por proveedor, y la planeación solo de Circunvalar (paso 25c; P14, P3)", async () => {
      const miSede = await ver("colaboradora", colaboradora, "/mi-sede");
      for (const texto of ["Lo que te toca pedir esta semana", "Por proveedor, con lo que se consumió en las últimas semanas y lo que hay en la sede.", "total estimado $", "Copiar el pedido para Empaques Andinos S.A.S."]) expect(miSede, texto).toContain(texto);
      // #65: los proveedores plegados, con cuántos son y el total arriba.
      expect(miSede).toMatch(/\d+ proveedores? · total estimado \$ [\d.]+/);
      expect(miSede).toMatch(/\d+ productos? · total estimado \$ [\d.]+/);
      expect(miSede).toMatch(/\d+ und de Caja para llevar/);
      expect(miSede).not.toMatch(/\((P|A|E)\d{3}\)/);
      const planeacion = await ver("colaboradora", colaboradora, "/modulos/planeacion?pestana=revisar");
      expect(planeacion).toContain("Sugerencia de compra de la semana · Sede Circunvalar · octubre de 2026");
      expect(planeacion).not.toMatch(/Sede Centro|Sede Cable/);
    });

    it("2. puede cargar un soporte desde Inventarios; las compras ya no se cargan: World Office las causa (P15)", async () => {
      const inventarios = await ver("colaboradora", colaboradora, "/modulos/inventarios?pestana=fuentes");
      expect(inventarios).toMatch(/Cargar/);
      const compras = await ver("colaboradora", colaboradora, "/modulos/compras?pestana=fuentes");
      expect(compras).toContain("Compras causadas por World Office");
      expect(compras).not.toContain("Cargar un archivo");
      expect(await ver("colaboradora", colaboradora, "/ayuda")).toContain("Cada día");
      expect(await ver("colaboradora", colaboradora, "/limites")).toContain("Supuestos abiertos");
    });

    it("3. confirma en un toque lo que llegó del aseo, y lo deshace dentro de los 5 segundos (paso 27; P14, P15)", async () => {
      const miSede = await ver("colaboradora", colaboradora, "/mi-sede");
      expect(miSede).toContain("Confirmar lo que llegó de Aseo Total S.A.S.");
      expect(miSede).toContain("Llegó distinto");
      const hecho = await colaboradora.oprimir("/mi-sede", "Llegó todo", [], "Aseo Total");
      expect(hecho.parametros.get("error")).toBeNull();
      const recibo = hecho.parametros.get("recibo") ?? "";
      expect(recibo).toMatch(/^[0-9a-f-]{36}$/);
      const ruta = `/mi-sede?${hecho.parametros.toString()}`;
      const confirmada = await ver("colaboradora", colaboradora, ruta);
      expect(confirmada).toContain("Recibido en la sede");
      expect(confirmada).not.toContain("Confirmar lo que llegó de Aseo Total S.A.S.");
      const deshecho = await colaboradora.oprimir(ruta, "Deshacer");
      expect(deshecho.parametros.get("error")).toBeNull();
      expect(await ver("colaboradora", colaboradora, "/mi-sede")).toContain("Confirmar lo que llegó de Aseo Total S.A.S.");
      const [fila] = await sql<{ deshecho: boolean }[]>`select deshecho_en is not null as deshecho from recibos_bien where id = ${recibo}`;
      expect(fila?.deshecho).toBe(true);
    });

    // R5 (paso 26b; hecho cuando 2 y 9): «Tomar la foto» abre la cámara trasera; el recibo sube con «Deshacer» y queda en
    // su lista. Lo que sí comprueba la sesión es el atributo y el manifiesto; la cámara de verdad, Alejo a mano.
    // R17 (DR-18): subir pasa a /mi-sede/subir, tres preguntas en un solo formulario; al enviar dice «Listo. Lo recibió
    // Natalia Restrepo, la auxiliar contable.» y la lista de soportes vive en «Lo que cargaste».
    it("4. sube un recibo con la cámara en menos de un minuto, con «Deshacer», y lo ve en su lista (paso 26b; P15)", async () => {
      expect(visible((await colaboradora.pedir("/mi-sede")).html)).toContain("Subir un recibo o una factura en papel");
      const subirPagina = await colaboradora.pedir("/mi-sede/subir");
      expect(visible(subirPagina.html)).toContain("Tomar la foto");
      expect(visible(subirPagina.html)).toContain("Elegir una foto que ya tengo");
      expect(visible(subirPagina.html)).toContain("¿Qué es?");
      expect(subirPagina.html).toMatch(/capture="environment"/);
      const manifiesto = await fetch(new URL("/manifest.webmanifest", URL_APP));
      expect(manifiesto.status).toBe(200);
      expect(await manifiesto.json()).toMatchObject({ display: "standalone", start_url: "/" });
      const foto = hojaFicticia(77001, "Recibo del hielo");
      const subir = async () => colaboradora.oprimir("/mi-sede/subir", "Enviar el soporte", [
        ["foto", { archivo: "recibo.png", contenido: Buffer.from(foto.base64, "base64"), tipo: "image/png" }],
        ["caja_menor", "si"], ["proveedor_nombre", ""], ["valor", "15.000"],
      ]);
      // El primero se queda: lo ve en «Lo que cargaste», de su sede. (En `pnpm dev`, la primera subida además compila
      // la acción; por eso «Deshacer» se prueba con la segunda.)
      const inicio = Date.now();
      const primero = await subir();
      expect(Date.now() - inicio).toBeLessThan(60_000);
      expect(primero.parametros.get("error")).toBeNull();
      expect(await ver("colaboradora", colaboradora, `/mi-sede/subir?${primero.parametros.toString()}`)).toContain("Listo. Lo recibió Natalia Restrepo");
      // R21: desde R17 «Lo que cargaste» va por mes y abre en el mes de trabajo (octubre); lo subido hoy está en noviembre,
      // el mes del demo, aunque el reloj ya esté en otro mes (#73).
      const lista = await ver("colaboradora", colaboradora, "/mi-sede/cargaste?mes=2026-11");
      expect(lista).toContain("Tus soportes en papel");
      // R10: el recibo de caja menor que subió sin todos sus datos espera a la auxiliar o al contador.
      expect(lista).toContain("Gaseosas para el turno de la noche");
      expect(lista).not.toContain("Resma de papel para comandas"); // los de Centro no los ve
      // #73: lo que acaba de subir está en la lista del mes del demo, aunque la base lo guarde con la hora real.
      const subido = primero.parametros.get("soporte") ?? "";
      expect(subido).toMatch(/^[0-9a-f-]{36}$/);
      const [delSubido] = await sql<{ cargado_en: Date }[]>`select cargado_en from soportes where id = ${subido}`;
      expect(lista).toContain(`Subido ${fechaHoraLarga(delSubido!.cargado_en.toISOString())}`);
      // El segundo se deshace dentro de los 5 segundos.
      const otra = hojaFicticia(77002, "Recibo repetido por error");
      const segundo = await colaboradora.oprimir("/mi-sede/subir", "Enviar el soporte", [["foto", { archivo: "otro.png", contenido: Buffer.from(otra.base64, "base64"), tipo: "image/png" }]]);
      const id = segundo.parametros.get("soporte") ?? "";
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
      const ruta = `/mi-sede/subir?${segundo.parametros.toString()}`;
      const deshecho = await colaboradora.oprimir(ruta, "Deshacer");
      expect(deshecho.parametros.get("error")).toBeNull();
      expect(await sql`select id from soportes where id = ${id}`).toHaveLength(0);
    });
  });

  // R21 (paso 13d; guion, minutos 10 a 14): un traspaso de ida y vuelta, visto en las dos pantallas. Natalia le pasa
  // una compra por revisar al contador con su nota; Hernán la ve en «Te toca a ti» y se la devuelve; Natalia la ve en
  // su bandeja con el nombre y la nota de Hernán, y la da por atendida.
  describe("un traspaso de ida y vuelta (R21)", () => {
    const NOTA_IDA = "Recorrido R21: ¿esta compra va a la cuenta de aseo?";
    const NOTA_VUELTA = "Recorrido R21: sí, apruébala así";

    it("Natalia pasa una compra al contador, Hernán se la devuelve y ella la atiende (paso 13d; P12, P5)", async () => {
      const [doc] = await sql<{ id: string }[]>`
        select d.id from documentos d where d.empresa_id = ${empresa} and d.modulo = 'compras' and d.estado = 'en_revision'
          and not exists (select 1 from traspasos t where t.objeto_id = d.id and t.estado = 'abierto')
        order by d.fecha, d.id limit 1`;
      const ruta = `/documentos/${doc?.id ?? ""}`;
      // R53: «Pasar al contador…» va en la hoja «Más acciones» del documento (`dialog#mas`); sin JavaScript, su
      // formulario sigue en el HTML y se envía igual.
      expect(panelFijo(await verHtml("auxiliar", auxiliar, ruta), "mas")).toContain("Pasar al contador…");
      const ida = await auxiliar.oprimir(ruta, "Pasárselo al contador", [["nota", NOTA_IDA]]);
      expect(ida.parametros.get("error")).toBeNull();
      // La pantalla de quien lo recibe: el contador lo ve en «Te toca a ti» con el nombre y la nota.
      const inicio = await ver("contador", contador, "/inicio");
      expect(inicio).toMatch(new RegExp(`Te lo pasó Natalia Restrepo: [^«]*«${NOTA_IDA.replace(/[?¿]/g, ".")}»`));
      const [abierto] = await sql<{ id: string }[]>`select id from traspasos where objeto_id = ${doc?.id ?? ""} and tipo = 'pasar_al_contador' and estado = 'abierto'`;
      expect(abierto?.id ?? "").toMatch(/^[0-9a-f-]{36}$/);
      const vuelta = await contador.oprimir("/inicio", "Devolvérselo a Natalia", [["nota", NOTA_VUELTA]], abierto?.id ?? "");
      expect(vuelta.parametros.get("error")).toBeNull();
      expect(await ver("contador", contador, "/inicio")).not.toContain(NOTA_IDA);
      // Y de vuelta en la pantalla de Natalia: «Te lo devolvió Hernán», con su nota y «Ya lo atendí».
      const bandeja = await ver("auxiliar", auxiliar, "/bandeja");
      expect(bandeja).toContain("Te lo devolvió Hernán");
      expect(bandeja).toContain(NOTA_VUELTA);
      expect(bandeja).toContain("Ya lo atendí");
      const [devuelto] = await sql<{ id: string }[]>`select id from traspasos where objeto_id = ${doc?.id ?? ""} and tipo = 'devolver_a_la_auxiliar' and estado = 'abierto'`;
      // R52: «Ya lo atendí» sigue a la vista en su fila; la nota y «Abrir y corregir» (antes el enlace «Revisar»), también
      // en su panel por dirección.
      expect(traspasosDe(await verHtml("auxiliar", auxiliar, "/bandeja")), "la fila del traspaso").toContain(devuelto?.id ?? "");
      const panel = panelAbierto(await verHtml("auxiliar", auxiliar, `/bandeja?panel=traspaso-${devuelto?.id ?? ""}`));
      for (const texto of [NOTA_VUELTA, "Abrir y corregir", "Ya lo atendí"]) expect(panel, texto).toContain(texto);
      const atendido = await auxiliar.oprimir("/bandeja", "Ya lo atendí", [], devuelto?.id ?? "");
      expect(atendido.parametros.get("error")).toBeNull();
      const [cerrado] = await sql<{ estado: string }[]>`select estado from traspasos where id = ${devuelto?.id ?? ""}`;
      expect(cerrado?.estado).toBe("resuelto");
      // La bitácora dice quién pasó y quién devolvió, y a quién.
      const bitacora = await ver("dueña", duena, "/bitacora");
      expect(bitacora).toContain("Natalia Restrepo · Le pasó un caso al contador, con una nota");
      expect(bitacora).toContain("Hernán Ospina · Le devolvió un caso a la auxiliar contable");
      expect(bitacora).toContain("Natalia Restrepo · Resolvió lo que le pasaron");
    });
  });

  describe("en todas las pantallas del recorrido", () => {
    it("no aparece ninguna contraseña, token ni llave (hecho cuando 3)", () => {
      expect(vistas.length).toBeGreaterThan(15);
      expect(secretos.length).toBeGreaterThan(0);
      for (const { rol, ruta, html } of vistas) {
        for (const [nombre, valor] of secretos) expect(html.includes(valor), `${nombre} en ${rol} ${ruta}`).toBe(false);
        // La llave pública es pública, pero tampoco se muestra en pantalla.
        const publica = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
        if (publica) expect(visible(html).includes(publica), `llave pública visible en ${ruta}`).toBe(false);
        expect(visible(html), `${rol} ${ruta}`).not.toMatch(/contraseña:|password|Bearer |WO [A-Za-z0-9._-]{20,}/i);
      }
    });

    it("ninguna pantalla dice que se emitió un evento ante la DIAN (R3)", () => {
      for (const { rol, ruta, html } of vistas) {
        expect(visible(html), `${rol} ${ruta}`).not.toMatch(/(evento|acuse|032)[^.]{0,40}\b(emitid|enviad|transmitid)|\bse (emitió|envió|transmitió)\b[^.]{0,40}(evento|acuse|032)/i);
      }
    });

    it("no aparece ningún término interno", () => {
      // El cuerpo exacto que sale hacia World Office (<pre>) va tal cual: es lo que recibe World Office, no una frase.
      const hallados = vistas.flatMap(({ rol, ruta, html }) => terminosInternosEn(visible(html.replace(/<pre[\s\S]*?<\/pre>/g, " "))).map((t) => `${rol} ${ruta}: ${t}`));
      expect([...new Set(hallados)]).toEqual([]);
    });

    // R10 (hecho cuando 6): ninguna pantalla del recorrido cuenta la historia anterior a la decisión 0005.
    it("no aparece ningún texto de la historia anterior (R10)", () => {
      const hallados = vistas.flatMap(({ rol, ruta, html }) => restosEn(visible(html.replace(/<pre[\s\S]*?<\/pre>/g, " "))).map((r) => `${rol} ${ruta}: ${r}`));
      expect([...new Set(hallados)]).toEqual([]);
    });

    // R21 (hecho cuando 5): ni la navegación vieja («Más», «Accesos» como entrada) en ninguna pantalla del recorrido.
    it("no aparece ningún texto de la navegación vieja (R21)", () => {
      const hallados = vistas.flatMap(({ rol, ruta, html }) => navegacionViejaEnHtml(html).map((r) => `${rol} ${ruta}: ${r}`));
      expect([...new Set(hallados)]).toEqual([]);
    });

    it("/panel y /mi-sede no piden desplazarse de lado en un teléfono", () => {
      for (const { ruta, html } of vistas.filter((v) => v.ruta === "/panel" || v.ruta === "/mi-sede")) {
        // Una tabla solo se muestra en pantalla ancha; en el teléfono va su versión en tarjetas.
        const partes = html.split("<table");
        for (let i = 1; i < partes.length; i += 1) {
          const antes = partes.slice(0, i).join("<table");
          const ultimoAncho = Math.max(antes.lastIndexOf("hidden md:"), antes.lastIndexOf("hidden sm:"));
          const ultimaTablaCerrada = antes.lastIndexOf("</table>");
          expect(ultimoAncho > ultimaTablaCerrada, `${ruta}: tabla visible en el teléfono`).toBe(true);
        }
        // Ninguna rejilla de varias columnas sin su versión de una columna en el teléfono.
        for (const clase of html.matchAll(/class="([^"]*)"/g)) {
          for (const pieza of (clase[1] ?? "").split(/\s+/)) expect(/^grid-cols-[2-9]$/.test(pieza), `${ruta}: ${pieza}`).toBe(false);
          // Sin prefijo de pantalla ancha: `md:w-[440px]` (el panel de R48, a la derecha en escritorio) no rige en el
          // teléfono. Antes se miraba la clase entera y cualquier `w-[NNNpx]` contaba (R49).
          for (const pieza of (clase[1] ?? "").split(/\s+/)) expect(/^(min-w|w)-\[\d{3,}px\]$/.test(pieza), `${ruta}: ancho fijo ${pieza}`).toBe(false);
        }
      }
    });
  });
});
