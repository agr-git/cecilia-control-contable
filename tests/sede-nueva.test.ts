// Criterio de hecho de B7, contra la base de pruebas:
//   - crear una sede copia las reglas de la sede elegida y abre sus periodos; solo la dueña puede;
//   - la sede nueva aparece en la grilla sin tocar código (hecho cuando 1);
//   - impuestos muestra «municipio sin tarifa» para esa sede hasta que el contador agrega la tarifa (hecho cuando 2);
//   - un comentario solo lo lee quien puede leer el documento.
// Cada usuario inicia sesión con la llave pública, como el navegador: todo pasa por la seguridad por fila.
// Necesita la base recién sembrada (ENTORNO=pruebas pnpm sembrar) y la deja como la encontró.
//   ENTORNO=pruebas pnpm vitest run tests/sede-nueva.test.ts
// Sin ENTORNO queda saltada, y `pnpm verificar` lo muestra como «skipped».
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comentar, comentariosDe } from "../lib/comentarios";
import { agregarVigencia } from "../lib/parametros";
import { procesarModulo } from "../lib/procesar";
import { abrirSede } from "../lib/sedes";
import { esperadasDe } from "../nucleo/calendario";
import { resolverExcepcion } from "../nucleo/ciclo";
import { armarGrilla } from "../nucleo/panel";
import { MODULOS_CON_PERIODO } from "../nucleo/permisos";
import { fechaEnBogota, hoy } from "../nucleo/tiempo";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conectorAlDoble, leerYProcesarCompras } from "./_compras";
import { leerVentas } from "../lib/ventas";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("sede nueva y comentarios sobre el mes sembrado (B7)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id ?? "");
  const idDeUsuario = (correo: string): string => String(mes.usuarios.find((u) => u.correo === correo)?.id ?? "");
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");
  const perfilDe = (correo: string) => ({ id: idDeUsuario(correo), empresa_id: empresa });

  const NORTE = {
    nombre: "Norte", municipio: "Armenia", codigo_municipio: "63001", centro_costo_wo: "CC-04", bodega_wo: "BOD-04",
    cuentas_bancarias: "Banco de ejemplo · ahorros 000-000004", datafonos: "DAT-NOR-01\nDAT-NOR-02", hereda_de: CENTRO,
    tiene_aviso: "si", // R40: la sede nueva dice si tiene aviso
  };

  let sql: Base;
  let duena: SupabaseClient;
  let contador: SupabaseClient;
  let centro: SupabaseClient;
  let cable: SupabaseClient;
  let inicio = "";
  let antes: Record<string, number> = {};
  let norte = "";

  const exigir = (nombre: string): string => {
    const valor = process.env[nombre];
    if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
    return valor;
  };
  async function entrar(correo: string): Promise<SupabaseClient> {
    const cliente = createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
    if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
    return cliente;
  }
  const sedesDeLaEmpresa = () => sql<{ id: string; nombre: string }[]>`select id, nombre from sedes where empresa_id = ${empresa} order by nombre`;

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Esta prueba parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    duena = await entrar("cecilia@cecilia.test");
    contador = await entrar("contador@cecilia.test");
    centro = await entrar("centro@cecilia.test");
    cable = await entrar("cable@cecilia.test");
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

  it("un colaborador y un contador no pueden crear una sede, ni por el formulario ni por la API", async () => {
    for (const cliente of [contador, centro]) {
      const resultado = await abrirSede(cliente, NORTE);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.mensaje).toContain("Solo la dueña");

      // Saltándose la aplicación: la función de la base y la tabla dicen lo mismo.
      const directo = await cliente.rpc("sede_abrir", {
        p_nombre: "Norte", p_municipio: "Armenia", p_codigo_municipio: "63001", p_centro_costo: "CC-04", p_bodega: "BOD-04", p_cuentas: [], p_datafonos: [], p_hereda_de: CENTRO, p_origen_ventas: "otro_pos",
      });
      expect(directo.error?.code).toBe("42501");
      const aMano = await cliente.from("sedes").insert({ empresa_id: empresa, nombre: "Norte", municipio: "Armenia", codigo_municipio: "63001", centro_costo_wo: "CC-04", bodega_wo: "BOD-04" });
      expect(aMano.error).not.toBeNull();
    }
    expect((await sedesDeLaEmpresa()).map((s) => s.nombre)).toEqual(["Cable", "Centro", "Circunvalar"]);
  }, 60_000);

  it("la dueña abre Norte en Armenia: copia las reglas propias de la sede elegida, abre sus periodos y deja bitácora", async () => {
    // Dos reglas propias de una sede, que el contador crea antes: la de Centro se hereda; la de Cable, no.
    const propia = (sede: string, cuenta: string) => ({ empresa_id: empresa, modulo: "compras", condicion: { proveedor: "900100001", sede }, resultado: { cuenta, retencion: "compras" }, origen: "manual", creada_por: idDeUsuario("contador@cecilia.test") });
    expect((await contador.from("reglas").insert([propia(CENTRO, "613505"), propia(CABLE, "613510")])).error).toBeNull();

    const resultado = await abrirSede(duena, NORTE);
    expect(resultado).toMatchObject({ ok: true, nombre: "Norte", reglasCopiadas: 1, meses: ["2026-10"], sinTarifaDeIca: true, parametroDeIca: "ica.tarifa.63001" });
    if (!resultado.ok) return;
    norte = resultado.id;
    // Las reglas de toda la empresa (las sembradas) no se copian: ya valen para la sede nueva.
    expect(resultado.reglasGenerales).toBe(mes.tablas.reglas.length);
    // CC-04 y BOD-04 no existen todavía en el catálogo traído de World Office: se avisa, no se inventan.
    expect(resultado.faltanEnWorldOffice).toEqual(["el centro de costo CC-04", "la bodega BOD-04"]);

    const [fila] = await sql<Record<string, unknown>[]>`select nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo, cuentas_bancarias, datafonos, hereda_de, activa, origen_ventas, tiene_aviso from sedes where id = ${norte}`;
    expect(fila).toEqual({
      nombre: "Norte", municipio: "Armenia", codigo_municipio: "63001", centro_costo_wo: "CC-04", bodega_wo: "BOD-04",
      cuentas_bancarias: ["Banco de ejemplo · ahorros 000-000004"], datafonos: ["DAT-NOR-01", "DAT-NOR-02"], hereda_de: CENTRO, activa: true,
      // R6: sin decir otra cosa, otro punto de venta: la sede sube su archivo de ventas.
      origen_ventas: "otro_pos",
      // R40: dijo que tiene aviso, así que su ICA sumará avisos y tableros.
      tiene_aviso: true,
    });

    // Sus periodos: los mismos meses que la sede de origen tiene abiertos (octubre), uno por módulo, y ninguno cerrado.
    const periodos = await sql<{ modulo: string; mes: string; estado: string }[]>`select modulo, mes, estado from periodos where sede_id = ${norte} order by modulo`;
    expect(periodos).toEqual([...MODULOS_CON_PERIODO].sort().map((modulo) => ({ modulo, mes: "2026-10", estado: "abierto" })));

    // La regla propia de Centro quedó copiada para Norte, a nombre de la dueña; la de Cable no.
    const copiadas = await sql<{ condicion: Record<string, string>; resultado: Record<string, string>; origen: string; creada_por: string; confirmaciones: number; activa: boolean }[]>`
      select condicion, resultado, origen, creada_por, confirmaciones, activa from reglas where empresa_id = ${empresa} and condicion ->> 'sede' = ${norte}`;
    expect(copiadas).toEqual([{ condicion: { proveedor: "900100001", sede: norte }, resultado: { cuenta: "613505", retencion: "compras" }, origen: "manual", creada_por: idDeUsuario("cecilia@cecilia.test"), confirmaciones: 0, activa: true }]);
    const [{ n: reglas } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from reglas where empresa_id = ${empresa}`;
    expect(reglas).toBe((antes.reglas ?? 0) + 3);

    const rastro = await sql<{ quien: string; entidad_id: string; detalle: Record<string, unknown> }[]>`select quien, entidad_id, detalle from bitacora where empresa_id = ${empresa} and accion = 'sede.abrir'`;
    expect(rastro).toHaveLength(1);
    expect(rastro[0]).toMatchObject({ quien: idDeUsuario("cecilia@cecilia.test"), entidad_id: norte, detalle: { sede: "Norte", municipio: "Armenia (63001)", hereda_de: "Centro", reglas_copiadas: 1, tiene_aviso: "Sí" } });

    // El mismo nombre no abre dos veces, tampoco con otras mayúsculas; y la sede de origen tiene que existir.
    const repetida = await abrirSede(duena, { ...NORTE, nombre: "NORTE" });
    expect(repetida.ok).toBe(false);
    if (!repetida.ok) expect(repetida.mensaje).toContain("Ya hay una sede");
    expect((await abrirSede(duena, { ...NORTE, nombre: "Sur", hereda_de: "11111111-1111-4111-8111-111111111111" })).ok).toBe(false);
    // R6: un origen de ventas que no es ninguno de los dos no abre.
    const sinOrigen = await abrirSede(duena, { ...NORTE, nombre: "Sur", origen_ventas: "caja registradora" });
    expect(sinOrigen.ok).toBe(false);
    if (!sinOrigen.ok) expect(sinOrigen.mensaje).toContain("World Office POS u otro punto de venta");
    expect((await sedesDeLaEmpresa()).map((s) => s.nombre)).toEqual(["Cable", "Centro", "Circunvalar", "Norte"]);
  }, 120_000);

  it("la sede nueva aparece en la grilla de la dueña sin tocar código, con sus módulos en «con pendientes»", async () => {
    // Lo mismo que lee la pantalla /panel, con la sesión de la dueña.
    const [{ data: sedes }, { data: periodos }, { data: fuentes }] = await Promise.all([
      duena.from("sedes").select("id, nombre, creada_en").eq("activa", true).order("nombre"),
      duena.from("periodos").select("sede_id, modulo, mes, estado").eq("mes", "2026-10"),
      duena.from("fuentes").select("sede_id, modulo, tipo, estado").eq("periodo", "2026-10"),
    ]);
    const grilla = armarGrilla({
      sedes: (sedes ?? []).map((s) => ({ id: String(s.id), nombre: String(s.nombre), abierta_el: fechaEnBogota(String(s.creada_en)) })),
      periodo: "2026-10", hoy: hoy(), periodos: periodos ?? [], fuentes: fuentes ?? [], documentos: [], excepciones: [],
    });
    expect(grilla.filas.map((f) => f.sede.nombre)).toEqual(["Cable", "Centro", "Circunvalar", "Norte"]);
    const fila = grilla.filas.find((f) => f.sede.id === norte);
    for (const modulo of MODULOS_CON_PERIODO) {
      // Con pendientes donde la sede debe cargar algo; al día donde nada se espera de ella todavía. Nunca atrasada el día que abre.
      expect(fila?.celdas[modulo]?.estado, modulo).toBe(esperadasDe(modulo).length > 0 ? "con_pendientes" : "al_dia");
    }
    expect(fila?.celdas.conciliacion?.detalle.join(" ")).toContain("la sede abrió el");

    // El contador también la ve desde ya (trabaja en todas las sedes); un colaborador de otra sede, no.
    expect(((await contador.from("sedes").select("id").eq("id", norte)).data ?? []).length).toBe(1);
    expect(((await centro.from("sedes").select("id").eq("id", norte)).data ?? []).length).toBe(0);
  }, 60_000);

  it("un comentario solo lo lee quien puede leer el documento, y nadie lo cambia ni lo borra", async () => {
    // R2: las compras se leen de World Office antes de procesarlas.
    expect((await leerYProcesarCompras(contador)).ok).toBe(true);
    // R6: las ventas de Centro y Cable se leen de World Office POS; impuestos las usa más abajo.
    expect((await leerVentas(contador, conectorAlDoble(), "2026-10")).ok).toBe(true);
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and modulo = 'compras' and sede_id = ${CENTRO} and estado = 'en_revision' order by fecha, id limit 1`;
    const documento = doc?.id ?? "";
    expect(documento).not.toBe("");

    expect(await comentar(contador, perfilDe("contador@cecilia.test"), documento, "  ¿Esta factura es de la sede Centro o de Cable?  ")).toMatchObject({ ok: true });
    expect(await comentar(centro, perfilDe("centro@cecilia.test"), documento, "Es de Centro: la recibí yo el lunes.")).toMatchObject({ ok: true });
    expect(await comentar(duena, perfilDe("cecilia@cecilia.test"), documento, "Gracias a los dos.")).toMatchObject({ ok: true });

    // Los tres que ven el documento leen el hilo completo, en orden y con el nombre de quien escribió.
    for (const cliente of [contador, centro, duena]) {
      const hilo = await comentariosDe(cliente, documento);
      expect(hilo.map((c) => c.texto)).toEqual(["¿Esta factura es de la sede Centro o de Cable?", "Es de Centro: la recibí yo el lunes.", "Gracias a los dos."]);
      expect(hilo[1]?.autor).toContain("Yuliana Cardona");
    }

    // El colaborador de Cable no ve el documento: ni lee el hilo ni escribe en él.
    expect(await comentariosDe(cable, documento)).toEqual([]);
    const ajeno = await comentar(cable, perfilDe("cable@cecilia.test"), documento, "No debería poder escribir aquí.");
    expect(ajeno.ok).toBe(false);
    // Nadie escribe a nombre de otro, ni deja un comentario vacío o desmedido.
    expect((await centro.from("comentarios").insert({ empresa_id: empresa, documento_id: documento, autor: idDeUsuario("contador@cecilia.test"), texto: "A nombre de otro." })).error).not.toBeNull();
    expect((await comentar(contador, perfilDe("contador@cecilia.test"), documento, "   ")).ok).toBe(false);
    expect((await comentar(contador, perfilDe("contador@cecilia.test"), documento, "x".repeat(2001))).ok).toBe(false);
    // Un comentario no se edita ni se borra, ni por su autor.
    await contador.from("comentarios").update({ texto: "Cambiado." }).eq("documento_id", documento);
    await contador.from("comentarios").delete().eq("documento_id", documento);
    const quedan = await sql<{ texto: string }[]>`select texto from comentarios where documento_id = ${documento} order by creado_en`;
    expect(quedan.map((c) => c.texto)).toEqual(["¿Esta factura es de la sede Centro o de Cable?", "Es de Centro: la recibí yo el lunes.", "Gracias a los dos."]);

    // Cada comentario deja su rastro.
    const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from bitacora where empresa_id = ${empresa} and accion = 'documento.comentar' and entidad_id = ${documento}`;
    expect(n).toBe(3);
  }, 180_000);

  it("impuestos deja «municipio sin tarifa» para Norte hasta que el contador agrega la tarifa de Armenia", async () => {
    // Impuestos cruza contra lo que registraron compras (ya procesado arriba), egresos y conciliación.
    for (const modulo of ["egresos", "conciliacion"]) expect((await procesarModulo(contador, modulo)).ok).toBe(true);
    expect((await procesarModulo(contador, "impuestos")).ok).toBe(true);

    const abiertas = () => sql<{ id: string; sede_id: string; detalle: Record<string, string>; siguiente_accion: string }[]>`
      select id, sede_id, detalle, siguiente_accion from excepciones where empresa_id = ${empresa} and modulo = 'impuestos' and motivo = 'municipio_sin_tarifa' and estado = 'abierta'`;
    const sinTarifa = await abiertas();
    expect(sinTarifa.map((x) => x.sede_id)).toEqual([norte]);
    expect(sinTarifa[0]?.detalle).toMatchObject({ sede: "Norte", municipio: "63001", parametro: "ica.tarifa.63001", ingresos_del_mes: "Sin ventas cargadas" });
    expect(sinTarifa[0]?.siguiente_accion).toContain("Agregue en Parámetros la tarifa ica.tarifa.63001");
    // Las otras tres sedes no se detienen: su ICA queda propuesto.
    const [{ n: propuestos } = { n: 0 }] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'impuestos'`;
    expect(propuestos).toBe(3);

    // El contador agrega la tarifa desde Parámetros y calcula otra vez: ya no vuelve a salir.
    expect(await agregarVigencia(contador, perfilDe("contador@cecilia.test"), { clave: "ica.tarifa.63001", valor: "0.006", vigente_desde: "2026-10-01", fuente: "Acuerdo de ejemplo, no el real", estado: "supuesto" })).toMatchObject({ ok: true });
    expect((await resolverExcepcion(contador, sinTarifa[0]?.id ?? "")).ok).toBe(true);
    expect((await procesarModulo(contador, "impuestos")).ok).toBe(true);
    expect(await abiertas()).toEqual([]);
  }, 300_000);
});
