// Criterio de hecho de B2: los permisos se hacen cumplir en la base, no en la pantalla.
// Cada usuario sembrado inicia sesión con la llave pública, igual que el navegador, y se comprueba
// qué lee y qué puede escribir. Es lo que corre `ENTORNO=pruebas pnpm permisos`.
// Lo que la prueba crea (dos documentos, un usuario y sus rastros en la bitácora) lo borra al terminar
// con la conexión de migraciones, que es la misma que usa la siembra: la base queda como estaba.
// Sin ENTORNO queda saltada, y `pnpm verificar` lo muestra como «skipped».
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearUsuario } from "../lib/accesos";
import { generarMes } from "../simulador/index";
import { abrirBase, type Base } from "../scripts/_base";
import { navegacionDe, puedeAbrir } from "../components/marco/navegacion";
import { accesoDe, type Permiso } from "../nucleo/acceso";
import { ACCIONES, MODULOS, esAccion, esModulo } from "../nucleo/permisos";

const conBase = process.env.ENTORNO === "pruebas";
const SIN_PERMISO = "42501";

describe.skipIf(!conBase)("permisos por rol (hecho cuando 1 y 3)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const idDeUsuario = (correo: string): string => {
    const usuario = mes.usuarios.find((u) => u.correo === correo);
    if (!usuario) throw new Error(`No está sembrado ${correo}`);
    return usuario.id;
  };
  const idDeSede = (nombre: string): string => {
    const sede = mes.tablas.sedes.find((s) => s.nombre === nombre);
    if (!sede) throw new Error(`No está sembrada la sede ${nombre}`);
    return String(sede.id);
  };
  const CENTRO = idDeSede("Centro");
  const CABLE = idDeSede("Cable");

  let sql: Base;
  let url: string;
  let llavePublica: string;
  let admin: SupabaseClient;
  let duena: SupabaseClient;
  let contador: SupabaseClient;
  let centro: SupabaseClient;
  let inicio: string;
  const docCentro = randomUUID();
  const docCable = randomUUID();
  const correoNuevo = `prueba-${randomUUID().slice(0, 8)}@cecilia.test`;
  let usuarioNuevo: string | null = null;

  const exigir = (nombre: string): string => {
    const valor = process.env[nombre];
    if (!valor) throw new Error(`Falta ${nombre} en .env.local`);
    return valor;
  };
  const sinSesion = (): SupabaseClient => createClient(url, llavePublica, { auth: { persistSession: false, autoRefreshToken: false } });
  async function entrar(correo: string): Promise<SupabaseClient> {
    const cliente = sinSesion();
    const { error } = await cliente.auth.signInWithPassword({ email: correo, password: exigir("DEMO_PASSWORD") });
    // El mensaje podría repetir datos del intento: solo sale el código.
    if (error) throw new Error(`No se pudo iniciar sesión como ${correo} (${error.code ?? String(error.status)})`);
    return cliente;
  }

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    url = exigir("NEXT_PUBLIC_SUPABASE_URL");
    llavePublica = exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    admin = createClient(url, exigir("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    sql = abrirBase();
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    // La prueba escribe en octubre de Centro y Cable: el demo deja octubre de Centro cerrado (#8).
    const [cerrados] = await sql<{ n: number }[]>`
      select count(*)::int as n from periodos where sede_id in (${CENTRO}, ${CABLE}) and modulo = 'compras' and mes = '2026-10' and estado = 'cerrado'`;
    if ((cerrados?.n ?? 0) > 0) {
      throw new Error("pnpm permisos corre sobre la base recién sembrada y octubre de compras está cerrado (¿quedó la base de pnpm demo?). Corre antes ENTORNO=pruebas pnpm sembrar.");
    }
    for (const [id, sede] of [[docCentro, CENTRO], [docCable, CABLE]] as const) {
      await sql`
        insert into documentos (id, empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, llave_origen, total_centavos)
        values (${id}, ${empresa}, ${sede}, 'compras', '2026-10', '2026-10-15', 'operativo', 'FC', ${`prueba-permisos:${id}`}, 10000000)`;
    }
    duena = await entrar("cecilia@cecilia.test");
    contador = await entrar("contador@cecilia.test");
    centro = await entrar("centro@cecilia.test");
  }, 60_000);

  afterAll(async () => {
    if (!sql) return;
    await sql`delete from documentos where id in (${docCentro}, ${docCable})`;
    // Los rastros de esta corrida en la bitácora, antes de borrar al usuario que los dejó.
    if (inicio) await sql`delete from bitacora where empresa_id = ${empresa} and creado_en >= ${inicio}::timestamptz`;
    if (usuarioNuevo) await admin.auth.admin.deleteUser(usuarioNuevo);
    await sql.end({ timeout: 5 });
  }, 60_000);

  it("sin sesión no se lee nada; desde R22 tampoco la lista de usuarios del ingreso, que ya no existe", async () => {
    const anonimo = sinSesion();
    for (const tabla of ["fuentes", "documentos", "perfiles", "permisos", "bitacora"]) {
      const { data } = await anonimo.from(tabla).select("id").limit(1);
      expect(data ?? [], tabla).toEqual([]);
    }
    const { data: usuarios, error } = await anonimo.rpc("usuarios_del_demo");
    expect(error?.code, "la función ya no existe").toBe("PGRST202");
    expect(usuarios).toBeNull();
  });

  it("R22: la dueña es cecilia@cecilia.test y el correo de antes no existe en la base ni en Auth", async () => {
    const viejo = ["duena", "cecilia.test"].join("@");
    expect(await sql`select id from perfiles where correo = ${viejo}`).toEqual([]);
    expect(await sql`select id from auth.users where email = ${viejo}`).toEqual([]);
    const [duena] = await sql<{ correo: string; rol: string }[]>`select correo, rol from perfiles where id = ${mes.usuarios.find((u) => u.rol === "dueno")?.id ?? ""}`;
    expect(duena).toEqual({ correo: "cecilia@cecilia.test", rol: "dueno" });
  });

  it("el colaborador de una sede lee cero filas de fuentes y documentos de otra sede", async () => {
    const propias = await centro.from("fuentes").select("id, sede_id").eq("sede_id", CENTRO);
    expect(propias.error).toBeNull();
    expect(propias.data?.length ?? 0).toBeGreaterThan(0);

    const ajenas = await centro.from("fuentes").select("id").eq("sede_id", CABLE);
    expect(ajenas.error).toBeNull();
    expect(ajenas.data).toEqual([]);

    const todas = await centro.from("fuentes").select("sede_id");
    expect(todas.data?.every((f) => f.sede_id === CENTRO || f.sede_id === null)).toBe(true);

    const documentos = await centro.from("documentos").select("id, sede_id");
    expect(documentos.error).toBeNull();
    expect(documentos.data?.map((d) => d.id)).toContain(docCentro);
    expect(documentos.data?.map((d) => d.id)).not.toContain(docCable);
    expect(documentos.data?.every((d) => d.sede_id === CENTRO)).toBe(true);

    const sedes = await centro.from("sedes").select("id");
    expect(sedes.data?.map((s) => s.id)).toEqual([CENTRO]);
  });

  it("R25: la tarjeta y el crédito de la empresa solo los lee quien ve conciliación en toda la empresa; el histórico, quien ve migración", async () => {
    const tipos = ["extracto_tarjeta", "tabla_credito"];
    const deLaSede = await centro.from("fuentes").select("tipo").in("tipo", tipos);
    expect(deLaSede.error).toBeNull();
    expect(deLaSede.data).toEqual([]);
    expect((await contador.from("fuentes").select("tipo").in("tipo", tipos)).data?.map((f) => f.tipo).sort()).toEqual(tipos);
    expect((await duena.from("fuentes").select("tipo").in("tipo", tipos)).data?.length).toBe(2);
    // Las recetas, que también son de toda la empresa, la sede las sigue leyendo.
    expect((await centro.from("fuentes").select("tipo").eq("tipo", "recetas")).data?.length).toBe(1);
    // El auxiliar de impuestos: la sede no tiene impuestos.
    expect((await centro.from("fuentes").select("tipo").eq("tipo", "auxiliar_cuenta")).data).toEqual([]);
    // R42: también los terceros del histórico (migración 150).
    for (const tabla of ["historico_documentos", "historico_renglones", "saldos_iniciales_nube", "historico_terceros"]) {
      const leido = await centro.from(tabla).select(tabla === "historico_terceros" ? "tercero_nit" : "id").limit(1);
      expect(leido.error, tabla).toBeNull();
      expect(leido.data, tabla).toEqual([]);
      expect((await centro.from(tabla).insert({ empresa_id: empresa })).error?.code, tabla).toBe("42501");
    }
  });

  it("un usuario sin permiso de nómina lee cero filas de empleados y novedades; el contador sí las lee", async () => {
    const delColaborador = await centro.from("fuentes").select("id").or("modulo.eq.nomina,tipo.in.(empleados,novedades)");
    expect(delColaborador.error).toBeNull();
    expect(delColaborador.data).toEqual([]);

    const delContador = await contador.from("fuentes").select("id, tipo").eq("modulo", "nomina");
    expect(delContador.error).toBeNull();
    expect(new Set(delContador.data?.map((f) => f.tipo))).toEqual(new Set(["empleados", "novedades"]));
    expect(delContador.data?.length).toBe(6);
  });

  it("R39: la planilla PILA (cédulas, salarios e IBC) solo la leen la dueña y el contador; la auxiliar y las sedes no", async () => {
    const id = randomUUID();
    await sql`
      insert into fuentes (id, empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, cargada_por)
      values (${id}, ${empresa}, ${CABLE}, 'nomina', '2026-10', 'planilla_pila', 'planilla-prueba-permisos.csv', 'csv', 'periodo', ${`prueba-permisos-${id}`}, 1, ${idDeUsuario("contador@cecilia.test")})`;
    try {
      const auxiliar = await entrar("auxiliar@cecilia.test");
      const brayan = await entrar("cable@cecilia.test");
      for (const [quien, cliente, esperadas] of [["la dueña", duena, 1], ["el contador", contador, 1], ["la auxiliar", auxiliar, 0], ["Brayan (Cable)", brayan, 0], ["Yuliana (Centro)", centro, 0]] as const) {
        const { data, error } = await cliente.from("fuentes").select("id").eq("id", id);
        expect(error, quien).toBeNull();
        expect(data?.length, quien).toBe(esperadas);
      }
    } finally {
      await sql`delete from fuentes where id = ${id}`;
    }
  });

  it("R41.5: el correo del operador de PILA lo ve en el buzón quien ve compras de la empresa, sin adjuntos; su número solo la dueña y el contador; las sedes nada", async () => {
    const id = randomUUID();
    await sql`
      insert into buzon_mensajes (id, empresa_id, huella, message_id, remitente, asunto, recibido_en, recibido_dia, clase, motivo, adjuntos)
      values (${id}, ${empresa}, ${"e".repeat(64)}, 'permisos@operador-pila.test', 'aportes@operador-pila.test', 'Pago Seguridad Social', now(), current_date, 'planilla_pila', '',
              ${sql.json([{ nombre: "Planilla.zip", mime: "application/octet-stream", clase: "zip", bytes: 10, huella: "a".repeat(64), de_zip: null }])})`;
    await sql`insert into buzon_planillas (mensaje_id, empresa_id, operador, tipo, numero, fecha, recibido_en) values (${id}, ${empresa}, 'Operador de Aportes', 'pago', '00000099', current_date, now())`;
    const registro = randomUUID();
    await sql`insert into buzon_registro (id, empresa_id, origen, ok, nuevos) values (${registro}, ${empresa}, 'sola', true, 1)`;
    try {
      const auxiliar = await entrar("auxiliar@cecilia.test");
      const brayan = await entrar("cable@cecilia.test");
      for (const [quien, cliente, correo, planilla, lectura] of [["la dueña", duena, 1, 1, 1], ["el contador", contador, 1, 1, 1], ["la auxiliar", auxiliar, 1, 0, 1], ["Brayan (Cable)", brayan, 0, 0, 0], ["Yuliana (Centro)", centro, 0, 0, 0]] as const) {
        const [m, pl, r] = await Promise.all([
          cliente.from("buzon_mensajes").select("id, soportes, texto").eq("id", id),
          cliente.from("buzon_planillas").select("numero").eq("mensaje_id", id),
          cliente.from("buzon_registro").select("id").eq("id", registro),
        ]);
        expect([m.error, pl.error, r.error], quien).toEqual([null, null, null]);
        expect([m.data?.length, pl.data?.length, r.data?.length], quien).toEqual([correo, planilla, lectura]);
        for (const fila of m.data ?? []) expect([fila.soportes, fila.texto], quien).toEqual([[], ""]);
      }
      // Nadie escribe el registro ni las planillas por la API.
      const { error } = await contador.from("buzon_registro").insert({ empresa_id: empresa, origen: "sola", ok: true });
      expect(error).not.toBeNull();
    } finally {
      await sql`delete from buzon_registro where id = ${registro}`;
      await sql`delete from buzon_mensajes where id = ${id}`;
    }
  });

  it("la nómina no tiene excepción por rol: la dueña sin ese permiso tampoco la lee", async () => {
    // Dentro de una transacción que se deshace, con la identidad de la dueña y el rol de la API.
    class Deshacer extends Error {}
    let filas = -1;
    await sql
      .begin(async (tx) => {
        await tx`delete from permisos where perfil_id = ${idDeUsuario("cecilia@cecilia.test")} and modulo = 'nomina'`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: idDeUsuario("cecilia@cecilia.test"), role: "authenticated" })}, true)`;
        await tx`set local role authenticated`;
        const [cuenta] = await tx<{ n: number }[]>`select count(*)::int as n from fuentes where modulo = 'nomina'`;
        filas = cuenta?.n ?? -1;
        throw new Deshacer();
      })
      .catch((error: unknown) => {
        if (!(error instanceof Deshacer)) throw error;
      });
    expect(filas).toBe(0);
  });

  it("un colaborador no puede aprobar un documento ni escribir en permisos", async () => {
    await centro
      .from("documentos")
      .update({ estado: "aprobado", aprobado_por: idDeUsuario("centro@cecilia.test"), aprobado_en: new Date().toISOString() })
      .eq("id", docCentro);
    const [doc] = await sql<{ estado: string; aprobado_en: string | null }[]>`select estado, aprobado_en from documentos where id = ${docCentro}`;
    expect(doc).toEqual({ estado: "en_revision", aprobado_en: null });

    const nuevo = await centro.from("permisos").insert({ empresa_id: empresa, perfil_id: idDeUsuario("centro@cecilia.test"), modulo: "nomina", sede_id: null, accion: "ver" });
    expect(nuevo.error?.code).toBe(SIN_PERMISO);

    await centro.from("perfiles").update({ rol: "dueno" }).eq("id", idDeUsuario("centro@cecilia.test"));
    await centro.from("permisos").update({ modulo: "nomina" }).eq("perfil_id", idDeUsuario("centro@cecilia.test"));
    const [perfil] = await sql<{ rol: string }[]>`select rol from perfiles where id = ${idDeUsuario("centro@cecilia.test")}`;
    expect(perfil?.rol).toBe("colaborador");
    const [conNomina] = await sql<{ n: number }[]>`select count(*)::int as n from permisos where perfil_id = ${idDeUsuario("centro@cecilia.test")} and modulo = 'nomina'`;
    expect(conNomina?.n).toBe(0);

    // El contador sí aprueba, y tampoco da permisos: eso es solo de la dueña.
    const delContador = await contador.from("permisos").insert({ empresa_id: empresa, perfil_id: idDeUsuario("contador@cecilia.test"), modulo: "compras", sede_id: null, accion: "cargar" });
    expect(delContador.error?.code).toBe(SIN_PERMISO);
  });

  it("quitar un permiso tiene efecto en la consulta siguiente, sin cerrar sesión, y deja bitácora", async () => {
    // Desde R2 las compras no son archivos de la sede: se prueba con los de inventarios, que la sede sí carga.
    const compras = () => centro.from("fuentes").select("id").eq("modulo", "inventarios");
    expect((await compras()).data?.length ?? 0).toBeGreaterThan(0);

    const [permiso] = await sql<{ id: string; creado_en: string }[]>`
      select id, creado_en::text from permisos
      where perfil_id = ${idDeUsuario("centro@cecilia.test")} and modulo = 'inventarios' and accion = 'ver' and sede_id = ${CENTRO}`;
    if (!permiso) throw new Error("Falta el permiso sembrado de inventarios para el colaborador de Centro");

    const quitar = await duena.from("permisos").delete().eq("id", permiso.id).select("id");
    expect(quitar.error).toBeNull();
    expect(quitar.data).toHaveLength(1);
    try {
      expect((await compras()).data).toEqual([]);
    } finally {
      // Se repone la misma fila, con su identificador y su fecha, para no cambiar la huella de la siembra.
      const dar = await duena.from("permisos").insert({
        id: permiso.id, empresa_id: empresa, perfil_id: idDeUsuario("centro@cecilia.test"), modulo: "inventarios", sede_id: CENTRO, accion: "ver", creado_en: permiso.creado_en,
      });
      expect(dar.error).toBeNull();
    }
    expect((await compras()).data?.length ?? 0).toBeGreaterThan(0);

    const rastro = await duena.from("bitacora").select("accion, quien, entidad_id").eq("entidad_id", permiso.id).gte("creado_en", inicio);
    expect(new Set(rastro.data?.map((b) => b.accion))).toEqual(new Set(["permiso.quitar", "permiso.dar"]));
    expect(rastro.data?.every((b) => b.quien === idDeUsuario("cecilia@cecilia.test"))).toBe(true);
  });

  it("nadie actualiza ni borra una fila de la bitácora, y solo la leen la dueña y el contador", async () => {
    const [antes] = await sql<{ n: number; huella: string }[]>`
      select count(*)::int as n, md5(string_agg(to_jsonb(b)::text, '' order by b.id)) as huella from bitacora b where creado_en < ${inicio}::timestamptz`;
    for (const [nombre, cliente] of [["dueña", duena], ["contador", contador], ["colaborador", centro]] as const) {
      const cambio = await cliente.from("bitacora").update({ accion: "alterada" }).eq("empresa_id", empresa);
      expect(cambio.error?.code, nombre).toBe(SIN_PERMISO);
      const borrado = await cliente.from("bitacora").delete().eq("empresa_id", empresa);
      expect(borrado.error?.code, nombre).toBe(SIN_PERMISO);
    }
    const servicio = await admin.from("bitacora").delete().eq("empresa_id", empresa);
    expect(servicio.error?.code, "llave de servicio").toBe(SIN_PERMISO);
    const [despues] = await sql<{ n: number; huella: string }[]>`
      select count(*)::int as n, md5(string_agg(to_jsonb(b)::text, '' order by b.id)) as huella from bitacora b where creado_en < ${inicio}::timestamptz`;
    expect(despues).toEqual(antes);
    expect(antes?.n).toBeGreaterThan(0);

    expect((await duena.from("bitacora").select("id").limit(5)).data?.length).toBeGreaterThan(0);
    expect((await contador.from("bitacora").select("id").limit(5)).data?.length).toBeGreaterThan(0);
    expect((await centro.from("bitacora").select("id").limit(5)).data).toEqual([]);

    // Cualquier sesión deja su rastro, pero solo a su propio nombre.
    const propio = await centro.from("bitacora").insert({ empresa_id: empresa, quien: idDeUsuario("centro@cecilia.test"), accion: "prueba.permisos", entidad: "prueba" });
    expect(propio.error).toBeNull();
    const ajeno = await centro.from("bitacora").insert({ empresa_id: empresa, quien: idDeUsuario("cecilia@cecilia.test"), accion: "prueba.permisos", entidad: "prueba" });
    expect(ajeno.error?.code).toBe(SIN_PERMISO);
    // R8: unas catorce idas y vueltas a la base remota; con 5 s falló 2 de 4 veces por latencia (22/11/2026).
  }, 30_000);

  // R7 · el auxiliar contable (decisión 0005, h). Todo con su propia sesión y la llave pública.
  describe("auxiliar contable (R7)", () => {
    let auxiliar: SupabaseClient;
    const docAuxiliar = randomUUID();
    const docNomina = randomUUID();
    beforeAll(async () => {
      auxiliar = await entrar("auxiliar@cecilia.test");
      await sql`
        insert into documentos (id, empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, llave_origen, total_centavos)
        values (${docAuxiliar}, ${empresa}, ${CABLE}, 'compras', '2026-10', '2026-10-15', 'operativo', 'FC', ${`prueba-permisos:${docAuxiliar}`}, 0)`;
    }, 60_000);
    afterAll(async () => {
      if (!sql) return;
      await sql`delete from cola_salida where documento_id in (${docAuxiliar}, ${docNomina})`;
      await sql`delete from documentos where id in (${docAuxiliar}, ${docNomina})`;
    }, 60_000);

    it("la plantilla sembrada es la de nucleo/permisos.ts: ver, cargar y aprobar en todas las sedes, sin cerrar ni nómina", async () => {
      const { plantillaDePermisos } = await import("../nucleo/permisos");
      const esperada = plantillaDePermisos("auxiliar", { sedes: [], modulos: [] }).map((p) => `${p.modulo}|${p.sede_id ?? "todas"}|${p.accion}`).sort();
      const { data } = await auxiliar.from("permisos").select("modulo, sede_id, accion");
      expect((data ?? []).map((p) => `${String(p.modulo)}|${p.sede_id === null ? "todas" : String(p.sede_id)}|${String(p.accion)}`).sort()).toEqual(esperada);
    });

    it("aprueba una compra de cualquier sede y lee las tres sedes", async () => {
      const { aprobar } = await import("../nucleo/ciclo");
      const sedes = await auxiliar.from("sedes").select("id");
      expect(sedes.data?.length).toBe(3);
      const resultado = await aprobar(auxiliar, [docAuxiliar]);
      // El documento de prueba no tiene líneas: no cuadra. Lo que importa aquí es que el motivo no sea de permisos.
      expect(resultado.fallidos.map((f) => f.codigo)).not.toContain(SIN_PERMISO);
      const puede = await auxiliar.rpc("tiene_permiso", { modulo: "compras", sede: CENTRO, accion: "aprobar" });
      expect(puede.data).toBe(true);
    });

    it("no cierra un mes ni reabre uno cerrado: la base lo rechaza con 42501 y un mensaje en palabras", async () => {
      const { cerrarPeriodo, reabrirPeriodo } = await import("../nucleo/ciclo");
      const cierre = await cerrarPeriodo(auxiliar, { sede: CENTRO, modulo: "compras", mes: "2026-10" });
      expect(cierre).toMatchObject({ ok: false, codigo: SIN_PERMISO });
      if (!cierre.ok) expect(cierre.mensaje).toMatch(/permiso de cerrar/);
      const reapertura = await reabrirPeriodo(auxiliar, { sede: CENTRO, modulo: "compras", mes: "2026-09", motivo: "Prueba de permisos" });
      expect(reapertura).toMatchObject({ ok: false, codigo: SIN_PERMISO });
      // Aunque alguien le diera el permiso de cerrar, el rol no cierra: el disparador lo dice en palabras.
      class Deshacer extends Error {}
      let mensaje = "";
      await sql
        .begin(async (tx) => {
          await tx`insert into permisos (empresa_id, perfil_id, modulo, sede_id, accion) values (${empresa}, ${idDeUsuario("auxiliar@cecilia.test")}, 'compras', null, 'cerrar')`;
          await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: idDeUsuario("auxiliar@cecilia.test"), role: "authenticated" })}, true)`;
          await tx`set local role authenticated`;
          await tx`update periodos set estado = 'cerrado' where sede_id = ${CENTRO} and modulo = 'compras' and mes = '2026-10'`.catch((e: unknown) => {
            mensaje = e instanceof Error ? e.message : String(e);
          });
          throw new Deshacer();
        })
        .catch((error: unknown) => {
          if (!(error instanceof Deshacer)) throw error;
        });
      expect(mensaje).toMatch(/El auxiliar contable no cierra el mes/);
      const [periodo] = await sql<{ estado: string }[]>`select estado from periodos where sede_id = ${CENTRO} and modulo = 'compras' and mes = '2026-10'`;
      expect(periodo?.estado).toBe("abierto");
    });

    it("no valida la nómina, ni con permiso de nómina", async () => {
      const { validar } = await import("../nucleo/ciclo");
      await sql`
        insert into documentos (id, empresa_id, sede_id, modulo, periodo, fecha, clase, tipo_documento, llave_origen, total_centavos)
        values (${docNomina}, ${empresa}, ${CENTRO}, 'nomina', '2026-10', '2026-10-31', 'contable', 'CC', ${`prueba-permisos:${docNomina}`}, 0)`;
      const sinPermiso = await validar(auxiliar, [docNomina]);
      expect(sinPermiso.validados).toEqual([]);
      expect(sinPermiso.fallidos[0]?.motivo).toMatch(/No tienes permiso de validar/);
      class Deshacer extends Error {}
      let mensaje = "";
      await sql
        .begin(async (tx) => {
          for (const accion of ["ver", "aprobar"]) {
            await tx`insert into permisos (empresa_id, perfil_id, modulo, sede_id, accion) values (${empresa}, ${idDeUsuario("auxiliar@cecilia.test")}, 'nomina', null, ${accion})`;
          }
          await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: idDeUsuario("auxiliar@cecilia.test"), role: "authenticated" })}, true)`;
          await tx`set local role authenticated`;
          await tx`update documentos set validado_por = ${idDeUsuario("auxiliar@cecilia.test")}, validado_en = now() where id = ${docNomina}`.catch((e: unknown) => {
            mensaje = e instanceof Error ? e.message : String(e);
          });
          throw new Deshacer();
        })
        .catch((error: unknown) => {
          if (!(error instanceof Deshacer)) throw error;
        });
      expect(mensaje).toMatch(/El auxiliar contable no valida la nómina/);
    });

    it("no lee salarios: cero fuentes y documentos de nómina sin ese permiso", async () => {
      expect((await auxiliar.from("fuentes").select("id").eq("modulo", "nomina")).data).toEqual([]);
      expect((await auxiliar.from("fuentes").select("id").in("tipo", ["empleados", "novedades"])).data).toEqual([]);
      expect((await auxiliar.from("documentos").select("id").eq("modulo", "nomina")).data).toEqual([]);
    });

    it("no da accesos ni cambia permisos, y de los perfiles solo lee el suyo", async () => {
      const dar = await auxiliar.from("permisos").insert({ empresa_id: empresa, perfil_id: idDeUsuario("auxiliar@cecilia.test"), modulo: "nomina", sede_id: null, accion: "ver" });
      expect(dar.error?.code).toBe(SIN_PERMISO);
      await auxiliar.from("permisos").update({ accion: "cerrar" }).eq("perfil_id", idDeUsuario("auxiliar@cecilia.test"));
      await auxiliar.from("perfiles").update({ rol: "contador" }).eq("id", idDeUsuario("auxiliar@cecilia.test"));
      const [perfil] = await sql<{ rol: string }[]>`select rol from perfiles where id = ${idDeUsuario("auxiliar@cecilia.test")}`;
      expect(perfil?.rol).toBe("auxiliar");
      const [cerrar] = await sql<{ n: number }[]>`select count(*)::int as n from permisos where perfil_id = ${idDeUsuario("auxiliar@cecilia.test")} and accion = 'cerrar'`;
      expect(cerrar?.n).toBe(0);
      const negado = await crearUsuario({ cliente: auxiliar, admin, empresaId: empresa, contrasena: exigir("DEMO_PASSWORD"), datos: { nombre: "No", correo: `aux-${correoNuevo}`, rol: "colaborador", sedes: [CABLE], modulos: [] } });
      expect(negado.ok).toBe(false);
      expect((await auxiliar.from("perfiles").select("id")).data?.map((p) => p.id)).toEqual([idDeUsuario("auxiliar@cecilia.test")]);
    });

    it("lee la bitácora, con los nombres de quien hizo cada cosa, y no la edita", async () => {
      expect((await auxiliar.from("bitacora").select("id").limit(5)).data?.length).toBeGreaterThan(0);
      const nombres = await auxiliar.rpc("nombres_de_la_empresa");
      expect(nombres.error).toBeNull();
      expect((nombres.data as { nombre: string }[]).map((n) => n.nombre)).toContain("Hernán Ospina");
      expect(Object.keys((nombres.data as Record<string, unknown>[])[0] ?? {}).sort()).toEqual(["id", "nombre"]);
      expect((await auxiliar.from("bitacora").update({ accion: "alterada" }).eq("empresa_id", empresa)).error?.code).toBe(SIN_PERMISO);
      expect((await auxiliar.from("bitacora").delete().eq("empresa_id", empresa)).error?.code).toBe(SIN_PERMISO);
      // El colaborador no lee los nombres.
      expect(((await centro.rpc("nombres_de_la_empresa")).data as unknown[] | null) ?? []).toEqual([]);
    });

    it("ve qué se aprueba solo y los parámetros, pero no propone ni agrega", async () => {
      const { proponerPolitica } = await import("../lib/politicas");
      expect((await auxiliar.from("parametros").select("id").limit(1)).data?.length).toBe(1);
      expect((await auxiliar.from("politicas_aprobacion").select("id")).error).toBeNull();
      const propuesta = await proponerPolitica(auxiliar, { id: idDeUsuario("auxiliar@cecilia.test"), empresa_id: empresa }, { modulo: "compras", confirmaciones: 3, topePesos: 500000 });
      expect(propuesta.ok).toBe(false);
      if (!propuesta.ok) expect(propuesta.mensaje).toMatch(/lo propone el contador/);
      const parametro = await auxiliar.from("parametros").insert({ empresa_id: empresa, clave: "prueba.auxiliar", valor: "1", unidad: "dias", vigente_desde: "2026-10-01", fuente: "Prueba", estado: "supuesto", creado_por: idDeUsuario("auxiliar@cecilia.test") });
      expect(parametro.error?.code).toBe(SIN_PERMISO);
    });
  });

  it("R7: la dueña crea un auxiliar contable desde Accesos, con su plantilla, y aparece en la matriz", async () => {
    const correo = `aux-nuevo-${randomUUID().slice(0, 8)}@cecilia.test`;
    const creado = await crearUsuario({ cliente: duena, admin, empresaId: empresa, contrasena: exigir("DEMO_PASSWORD"), datos: { nombre: "Auxiliar de prueba", correo, rol: "auxiliar", sedes: [], modulos: [] } });
    expect(creado.ok).toBe(true);
    if (!creado.ok) return;
    try {
      expect(creado.permisos).toBe(15);
      // La matriz de Accesos lee perfiles y permisos con la sesión de la dueña.
      const perfil = await duena.from("perfiles").select("rol, sede_id").eq("id", creado.id).single();
      expect(perfil.data).toEqual({ rol: "auxiliar", sede_id: null });
      const permisos = await duena.from("permisos").select("modulo, sede_id, accion").eq("perfil_id", creado.id);
      expect(permisos.data?.length).toBe(15);
      expect(permisos.data?.some((p) => p.accion === "cerrar" || p.modulo === "nomina")).toBe(false);
      const nuevo = await entrar(correo);
      expect((await nuevo.rpc("mi_rol")).data).toBe("auxiliar");
      expect((await nuevo.from("sedes").select("id")).data?.length).toBe(3);
    } finally {
      await admin.auth.admin.deleteUser(creado.id);
    }
  }, 60_000);

  it("la dueña crea un colaborador con una sola sede y un solo módulo, y ese usuario ve solo eso", async () => {
    const datos = { nombre: "Persona de prueba", correo: correoNuevo, rol: "colaborador" as const, sedes: [CABLE], modulos: ["inventarios" as const] };

    // Solo la dueña da accesos: al contador la base se lo niega.
    const negado = await crearUsuario({ cliente: contador, admin, empresaId: empresa, contrasena: exigir("DEMO_PASSWORD"), datos: { ...datos, correo: `no-${correoNuevo}` } });
    expect(negado.ok).toBe(false);
    const [huerfano] = await sql<{ n: number }[]>`select count(*)::int as n from auth.users where email = ${`no-${correoNuevo}`}`;
    expect(huerfano?.n).toBe(0);

    const creado = await crearUsuario({ cliente: duena, admin, empresaId: empresa, contrasena: exigir("DEMO_PASSWORD"), datos });
    expect(creado.ok).toBe(true);
    if (!creado.ok) return;
    usuarioNuevo = creado.id;

    const nuevo = await entrar(correoNuevo);
    const fuentes = await nuevo.from("fuentes").select("modulo, sede_id");
    expect(fuentes.error).toBeNull();
    expect(fuentes.data?.length ?? 0).toBeGreaterThan(0);
    expect(fuentes.data?.every((f) => f.modulo === "inventarios" && (f.sede_id === CABLE || f.sede_id === null))).toBe(true);
    expect(fuentes.data?.some((f) => f.sede_id === CABLE)).toBe(true);
    expect((await nuevo.from("documentos").select("id")).data).toEqual([]);
    expect((await nuevo.from("sedes").select("id")).data?.map((s) => s.id)).toEqual([CABLE]);
    expect((await nuevo.from("perfiles").select("id")).data?.map((p) => p.id)).toEqual([creado.id]);

    const rastro = await duena.from("bitacora").select("accion").eq("entidad_id", creado.id).gte("creado_en", inicio);
    expect(rastro.data?.map((b) => b.accion)).toContain("usuario.crear");

    // Desactivarlo le quita todo en la consulta siguiente.
    const baja = await duena.from("perfiles").update({ activo: false }).eq("id", creado.id).select("id");
    expect(baja.data).toHaveLength(1);
    expect((await nuevo.from("fuentes").select("id")).data).toEqual([]);
    expect((await nuevo.from("sedes").select("id")).data).toEqual([]);
  }, 60_000);


  // R24: la persona eliminada (D114) no ve nada, ni en la consulta siguiente; tampoco sale en la lista de la dueña.
  it("R24: la persona eliminada no ve nada y no sale en la lista", async () => {
    const correo = `eliminada-${correoNuevo}`;
    const creado = await crearUsuario({ cliente: duena, admin, empresaId: empresa, contrasena: exigir("DEMO_PASSWORD"), datos: { nombre: "Persona eliminada de prueba", correo, rol: "colaborador", sedes: [CENTRO], modulos: ["inventarios"] } });
    expect(creado.ok).toBe(true);
    if (!creado.ok) return;
    try {
      const ella = await entrar(correo);
      expect((await ella.from("sedes").select("id")).data?.map((s) => s.id)).toEqual([CENTRO]);
      await sql`update perfiles set eliminada_en = now(), eliminada_por = ${idDeUsuario("cecilia@cecilia.test")}, activo = false where id = ${creado.id}`;
      for (const tabla of ["fuentes", "documentos", "sedes", "perfiles", "permisos", "conteos_inventario", "ventas_pos"]) {
        expect((await ella.from(tabla).select("*").limit(1)).data ?? [], tabla).toEqual([]);
      }
      expect((await ella.rpc("tiene_permiso", { modulo: "inventarios", sede: CENTRO, accion: "ver" })).data).toBe(false);
      const lista = (await duena.rpc("personas_de_la_empresa")).data as { perfil_id: string }[] | null;
      expect((lista ?? []).map((p) => p.perfil_id)).not.toContain(creado.id);
    } finally {
      await admin.auth.admin.deleteUser(creado.id);
    }
  }, 60_000);

  // R11: los casos nuevos del rediseño (arquitectura-de-datos.md, sección 3). Lo que se escribe aquí lo borra el
  // afterAll con el resto, por fecha.
  describe("rediseño (R11)", () => {
    const codigo = async (cliente: SupabaseClient, funcion: string, argumentos: Record<string, unknown>): Promise<string | null> => {
      const { error } = await cliente.rpc(funcion, argumentos);
      return error ? (error.code ?? "sin_codigo") : null;
    };

    it("traspasos: el colaborador no devuelve ni pasa; sin sesión no se leen", async () => {
      const recibo = String(mes.tablas.recibos_bien.find((r) => r.como === "distinto")?.id);
      expect(await codigo(centro, "traspaso_devolver_a_la_sede", { p_objeto: "recibo", p_id: recibo, p_motivo: "otro", p_nota: "" })).toBe(SIN_PERMISO);
      expect(await codigo(centro, "traspaso_pasar_al_contador", { p_objeto: "recibo", p_id: recibo, p_nota: "No sé" })).toBe(SIN_PERMISO);
      expect(await codigo(contador, "traspaso_pasar_al_contador", { p_objeto: "recibo", p_id: recibo, p_nota: "Pasar" })).toBe(SIN_PERMISO);
      expect((await sinSesion().from("traspasos").select("id")).data ?? []).toEqual([]);
      const { error } = await contador.from("traspasos").insert({ empresa_id: empresa, objeto: "recibo", objeto_id: recibo, tipo: "pasar_al_contador", para_rol: "contador", nota: "directo" });
      expect(error).not.toBeNull();
    });

    it("novedades: la sede reporta y no ve salarios; la auxiliar no las lee; nadie las escribe directo", async () => {
      expect(await codigo(contador, "novedad_reportar", { p_empleado: "1000000002", p_tipo: "horas_extra", p_fecha: "2026-10-20", p_minutos: 60 })).toBe(SIN_PERMISO);
      const auxiliar = await entrar("auxiliar@cecilia.test");
      expect((await auxiliar.from("novedades_nomina").select("id")).data ?? []).toEqual([]);
      const { error } = await centro.from("novedades_nomina").insert({ empresa_id: empresa, sede_id: CENTRO, periodo: "2026-10", empleado: "1000000002", tipo: "ausencia", fecha: "2026-10-20", dias: 1 });
      expect(error).not.toBeNull();
      const { data } = await centro.rpc("empleados_de_mi_sede");
      expect(JSON.stringify(data)).not.toMatch(/salario/);
      expect((await centro.rpc("empleados_de_mi_sede", { p_sede: CABLE })).data).toEqual([]);
    });

    it("enlaces, último ingreso y la última dueña: solo la dueña; la única dueña no se quita el acceso", async () => {
      for (const cliente of [contador, centro]) {
        expect((await cliente.from("enlaces_de_acceso").select("id")).data ?? []).toEqual([]);
        expect((await cliente.rpc("ultimos_ingresos")).data).toEqual([]);
        expect((await cliente.rpc("personas_de_la_empresa")).data).toEqual([]);
      }
      expect((await duena.rpc("ultimos_ingresos")).data?.length).toBeGreaterThanOrEqual(6);
      expect((await duena.from("perfiles").update({ activo: false }).eq("id", idDeUsuario("cecilia@cecilia.test"))).error?.code).toBe("CC016");
      expect((await sinSesion().from("intentos_de_ingreso").select("id")).data ?? []).toEqual([]);
    });

    it("nómina devuelta: solo la dueña la devuelve", async () => {
      expect(await codigo(contador, "nomina_devolver", { p_documento: docCable, p_motivo: "Revisar las horas" })).toBe(SIN_PERMISO);
      expect(await codigo(centro, "nomina_devolver", { p_documento: docCable, p_motivo: "Revisar las horas" })).toBe(SIN_PERMISO);
    });
  });
  describe("R26: la pantalla no promete más que la base", () => {
    // Para cada persona sembrada: lo que su menú y su guarda abren y cada acción que la pantalla ofrece, en cada sede, lo
    // permite también tiene_permiso en la base, con su propia sesión. Y lo que la base le deja ver, su menú lo trae.
    it("rol por rol: menú, guarda y acciones salen de los permisos de la persona y coinciden con tiene_permiso", async () => {
      const sedes = mes.tablas.sedes.map((s) => String(s.id));
      for (const u of mes.usuarios) {
        const cliente = await entrar(u.correo);
        const { data, error } = await cliente.from("permisos").select("modulo, sede_id, accion").eq("perfil_id", u.id);
        expect(error, u.correo).toBeNull();
        const permisos: Permiso[] = (data ?? []).flatMap((p) => (esModulo(p.modulo) && esAccion(p.accion) ? [{ modulo: p.modulo, sede_id: p.sede_id as string | null, accion: p.accion }] : []));
        const acceso = accesoDe(u.rol, permisos);
        const menu = new Set(navegacionDe(u.rol, { permisos }).todas.map((e) => e.ruta));
        for (const modulo of MODULOS) {
          const base = await Promise.all(sedes.map(async (sede) => (await cliente.rpc("tiene_permiso", { modulo, sede, accion: "ver" })).data === true));
          // Lo que la base le deja ver en alguna sede, la pantalla lo abre (salvo lo que el tope de su rol no admite).
          if (acceso.modulos.includes(modulo)) expect(base.some(Boolean), `${u.correo} ve ${modulo} sin permiso en la base`).toBe(true);
          if (modulo !== "migracion") expect(puedeAbrir(u.rol, `/modulos/${modulo}`, permisos), `${u.correo} /modulos/${modulo}`).toBe(acceso.modulos.includes(modulo));
          if (modulo !== "migracion" && modulo !== "nomina" && acceso.modulos.includes(modulo)) expect(menu.has(`/modulos/${modulo}`), `${u.correo} menú ${modulo}`).toBe(true);
          for (const accion of ACCIONES) {
            for (const sede of sedes) {
              if (!acceso.puede(accion, modulo, sede)) continue;
              const { data: permite } = await cliente.rpc("tiene_permiso", { modulo, sede, accion });
              expect(permite, `${u.correo} ${accion} ${modulo} en ${sede}`).toBe(true);
            }
          }
        }
        await cliente.auth.signOut();
      }
    }, 180_000);

    it("#6: sin «cargar» en compras de Cable, te_falta_hoy no le ofrece a Brayan confirmar lo que llegó", async () => {
      const brayan = idDeUsuario("cable@cecilia.test");
      const cable = await entrar("cable@cecilia.test");
      const compras = async (): Promise<number> => {
        const { data, error } = await cable.rpc("te_falta_hoy", { p_hoy: "2026-10-31" });
        expect(error).toBeNull();
        return ((data ?? []) as { tipo: string }[]).filter((f) => f.tipo === "compra_por_confirmar").length;
      };
      const antes = await compras();
      const quitados = await sql<{ id: string; empresa_id: string; perfil_id: string; modulo: string; sede_id: string | null; accion: string; creado_en: string }[]>`
        delete from permisos where perfil_id = ${brayan} and modulo = 'compras' and accion = 'cargar'
        returning id, empresa_id, perfil_id, modulo, sede_id, accion, creado_en::text`;
      try {
        expect(quitados.length).toBeGreaterThan(0);
        expect(await compras()).toBe(0);
      } finally {
        // Se reponen las mismas filas, con su identificador y su fecha, para no cambiar la huella de la siembra.
        for (const q of quitados) {
          await sql`insert into permisos (id, empresa_id, perfil_id, modulo, sede_id, accion, creado_en)
            values (${q.id}, ${q.empresa_id}, ${q.perfil_id}, ${q.modulo}, ${q.sede_id}, ${q.accion}, ${q.creado_en}::timestamptz)`;
        }
      }
      expect(await compras()).toBe(antes);
      await cable.auth.signOut();
    }, 60_000);

    // R36: la sede ve su sugerencia de compra en Mi sede (permiso «ver» de Planeación, plantilla del colaborador). La de
    // otra sede no se lee por la API: la base filtra (reportes_leer con tiene_permiso), no la pantalla.
    it("R36: Brayan ve la planeación de Cable y la de Centro no se lee por la API", async () => {
      const brayan = idDeUsuario("cable@cecilia.test");
      const titulo = `prueba-permisos-r36-${randomUUID().slice(0, 8)}`;
      // Un mes que ningún cálculo usa: los reportes de prueba no reemplazan ninguno de verdad.
      const ids = [randomUUID(), randomUUID()];
      await sql`insert into reportes (id, empresa_id, sede_id, modulo, periodo, titulo, filas) values
        (${ids[0] ?? ""}, ${empresa}, ${CABLE}, 'planeacion', '2031-01', ${titulo}, '[]'::jsonb),
        (${ids[1] ?? ""}, ${empresa}, ${CENTRO}, 'planeacion', '2031-01', ${titulo}, '[]'::jsonb)`;
      const cable = await entrar("cable@cecilia.test");
      try {
        const permisos = await cable.from("permisos").select("modulo, sede_id, accion").eq("perfil_id", brayan).eq("modulo", "planeacion");
        expect(permisos.data).toEqual([{ modulo: "planeacion", sede_id: CABLE, accion: "ver" }]);
        const leidos = await cable.from("reportes").select("sede_id").eq("modulo", "planeacion").eq("titulo", titulo);
        expect(leidos.error).toBeNull();
        expect(leidos.data).toEqual([{ sede_id: CABLE }]);
        const deCentro = await cable.from("reportes").select("id").eq("id", ids[1] ?? "");
        expect(deCentro.data).toEqual([]);
        // Solo la ve: no la calcula ni la borra.
        const puede = await cable.rpc("tiene_permiso", { modulo: "planeacion", sede: CABLE, accion: "cargar" });
        expect(puede.data).toBe(false);
        await cable.from("reportes").delete().eq("id", ids[0] ?? "");
        const [quedan] = await sql<{ n: number }[]>`select count(*)::int as n from reportes where titulo = ${titulo}`;
        expect(quedan?.n).toBe(2);
      } finally {
        await sql`delete from reportes where titulo = ${titulo}`;
        await cable.auth.signOut();
      }
    }, 60_000);
  });
});

// R46 · Lo que entra en caché no se ve desde otra persona ni otra empresa. La única caché de datos de la aplicación es
// la de React (`cache` de "react"), que vive lo que dura una petición y tiene por llave el cliente de la sesión de quien
// navega (lib/sesion.ts, lib/inicio.ts, lib/ventas.ts). Ninguna caché entre peticiones ("use cache", unstable_cache, cacheLife,
// cacheTag): si una llega, esta prueba falla hasta que se agregue aquí con su llave por persona y empresa, y su prueba.
// Corre sin base, con `pnpm verificar`.
describe("R46: nada de una persona queda en caché entre peticiones", () => {
  it("ningún archivo de app/, lib/, components/ ni nucleo/ usa una caché entre peticiones", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const archivos = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const ruta = join(dir, n);
        return statSync(ruta).isDirectory() ? archivos(ruta) : /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [ruta] : [];
      });
    const conCache = ["app", "lib", "components", "nucleo"].flatMap(archivos).filter((f) => /["']use cache|unstable_cache|cacheLife\(|cacheTag\(/.test(readFileSync(f, "utf8")));
    expect(conCache).toEqual([]);
  });

  it("las cachés de React por petición tienen por llave el cliente de la sesión", async () => {
    const { readFileSync } = await import("node:fs");
    // leerTeTocaDeLaPeticion recibe el cliente; sesion() y misPermisos() no reciben nada y leen las cookies de la petición.
    expect(readFileSync("lib/inicio.ts", "utf8")).toMatch(/export const leerTeTocaDeLaPeticion = cache\(leerTeToca\);/);
    expect(readFileSync("lib/inicio.ts", "utf8")).toMatch(/export async function leerTeToca\(cliente: SupabaseClient\)/);
    expect(readFileSync("lib/inicio.ts", "utf8")).toMatch(/import \{ cache \} from "react";/);
    // estadoDeCajasDeLaPeticion recibe el cliente, el mes y el día.
    expect(readFileSync("lib/ventas.ts", "utf8")).toMatch(/export const estadoDeCajasDeLaPeticion = cache\(estadoDeCajas\);/);
    expect(readFileSync("lib/ventas.ts", "utf8")).toMatch(/export async function estadoDeCajas\(cliente: SupabaseClient, periodo: string, hoy: string\)/);
  });
});
