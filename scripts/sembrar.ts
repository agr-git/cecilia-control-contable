// Siembra octubre de 2026 con semilla fija. Solo corre con ENTORNO=pruebas.
// Solo borra los datos de la empresa sembrada (y las cuentas que se le crearon desde /accesos), y los vuelve a escribir en una sola transacción:
// sembrar dos veces seguidas deja la base idéntica. Al final imprime la huella de los datos.
// Nunca imprime un valor de .env.local, ni la contraseña del demo.
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { cuerpoDeCompraDian, generarMes, SEMILLA, TABLAS_SEMBRADAS, type Fila, type MesSembrado } from "../simulador/index";
import { abrirBase, type Base, type Transaccion } from "./_base";
import { codigoDe, ErrorDeConfiguracion, exigirVariable, principal } from "./_arranque";

const LOTE = 200;

// Los usuarios sembrados se crean ya confirmados, con la llave de servicio y la contraseña de DEMO_PASSWORD.
// Su identificador es fijo: volver a sembrar no crea usuarios nuevos, solo repone la contraseña.
async function sembrarUsuarios(mes: MesSembrado, sql: Base): Promise<void> {
  const url = exigirVariable("NEXT_PUBLIC_SUPABASE_URL");
  const llaveDeServicio = exigirVariable("SUPABASE_SERVICE_ROLE_KEY");
  const contrasena = exigirVariable("DEMO_PASSWORD");
  const admin = createClient(url, llaveDeServicio, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;

  // Las cuentas que se crearon desde /accesos durante el demo pertenecen a la empresa sembrada: se van con ella.
  // Sin esto quedarían en Auth sin perfil y su correo no podría volver a usarse.
  const sembrados = mes.usuarios.map((u) => u.id);
  const sobrantes = await sql<{ id: string }[]>`select id from perfiles where empresa_id = ${mes.empresaId} and id not in ${sql(sembrados)}`;
  for (const { id } of sobrantes) {
    const { error } = await admin.deleteUser(id);
    // R27: un perfil sin cuenta (quedó huérfano mientras la migración 130 no tenía la llave a auth.users) se va con la
    // empresa; que su cuenta ya no esté no es error.
    if (error && error.status !== 404) throw new ErrorDeConfiguracion("sembrar: no se pudo borrar una cuenta creada durante el demo. Revisar SUPABASE_SERVICE_ROLE_KEY.");
  }

  for (const usuario of mes.usuarios) {
    const datos = { email: usuario.correo, password: contrasena, email_confirm: true, user_metadata: { nombre: usuario.nombre } };
    const existente = await admin.getUserById(usuario.id);
    // D93: si Auth no responde (504 con la instancia saturada), no se toma la cuenta por inexistente.
    if (existente.error && existente.error.status !== 404) {
      throw new ErrorDeConfiguracion(`sembrar: el ingreso de Supabase no respondió al buscar ${usuario.correo} (${existente.error.code ?? `HTTP_${String(existente.error.status ?? "sin estado")}`}); espera a que se recupere (D93).`);
    }
    const { error } = existente.data.user
      ? await admin.updateUserById(usuario.id, datos)
      : await admin.createUser({ id: usuario.id, ...datos });
    if (error) {
      // El mensaje de error podría repetir la contraseña rechazada: solo sale el código.
      const codigo = typeof error.code === "string" ? error.code : `HTTP_${String(error.status ?? "desconocido")}`;
      throw new ErrorDeConfiguracion(
        `sembrar: no se pudo crear el usuario ${usuario.correo} (${codigo}). ` +
          "Revisar SUPABASE_SERVICE_ROLE_KEY y que DEMO_PASSWORD cumpla la política de contraseñas del proyecto.",
      );
    }
  }
}

async function insertar(tx: Transaccion, tabla: string, filas: Fila[]): Promise<void> {
  const primera = filas[0];
  if (!primera) return;
  const columnas = Object.keys(primera).map((c) => `"${c}"`).join(", ");
  for (let desde = 0; desde < filas.length; desde += LOTE) {
    const lote = JSON.stringify(filas.slice(desde, desde + LOTE));
    // jsonb_populate_recordset convierte cada valor al tipo de su columna: bigint, fecha, jsonb.
    // El lote viaja como texto ($1::text) para que el controlador no lo vuelva a codificar como JSON.
    await tx.unsafe(
      `insert into public."${tabla}" (${columnas}) select ${columnas} from jsonb_populate_recordset(null::public."${tabla}", $1::text::jsonb)`,
      [lote],
    );
  }
}

// Huella de todas las tablas del esquema público, menos el registro de migraciones.
async function huellaDeDatos(sql: Base): Promise<{ total: string; tablas: { tabla: string; filas: number; huella: string }[] }> {
  const nombres = await sql<{ tabla: string }[]>`
    select c.relname as tabla from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'migraciones' order by c.relname`;
  const tablas: { tabla: string; filas: number; huella: string }[] = [];
  // D93: ordenar cada tabla como texto no cabe en los 2 MB de work_mem de la instancia y se derramaba a disco; para
  // esta lectura, en su propia transacción, se le da más memoria.
  await sql.begin(async (tx) => {
    await tx`set local work_mem = '32MB'`;
    for (const { tabla } of nombres) {
      if (!/^[a-z_][a-z0-9_]*$/.test(tabla)) throw new ErrorDeConfiguracion(`sembrar: nombre de tabla inesperado en el esquema público`);
      const [fila] = await tx.unsafe<{ filas: number; huella: string }[]>(
        `select count(*)::int as filas,
                encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text, E'\\n' order by to_jsonb(t)::text), ''), 'UTF8')), 'hex') as huella
         from public."${tabla}" t`,
      );
      if (!fila) throw new ErrorDeConfiguracion(`sembrar: no se pudo calcular la huella de ${tabla}`);
      tablas.push({ tabla, filas: fila.filas, huella: fila.huella });
    }
  });
  const total = createHash("sha256").update(tablas.map((t) => `${t.tabla}:${t.filas}:${t.huella}`).join("\n")).digest("hex");
  return { total, tablas };
}

principal(async (entorno) => {
  const mes = generarMes(SEMILLA);
  const sql = abrirBase();
  try {
    await sembrarUsuarios(mes, sql);

    await sql.begin(async (tx) => {
      // D93 (migración 113): mientras se borra y se vuelve a escribir la empresa, el cuadre no se comprueba línea por
      // línea; se comprueba toda la empresa una vez, al final de esta misma transacción.
      await tx`select set_config('cecilia.siembra', 'on', true)`;
      // Primero los periodos: con un periodo cerrado, las líneas de sus documentos no se dejan borrar.
      await tx`delete from periodos where empresa_id = ${mes.empresaId}`;
      // R9: la llave del modelo vive cifrada en Vault, fuera de la cascada: se borra antes. La configuración del modelo
      // cae con la empresa, así que la base sembrada queda con el modelo apagado, como por omisión.
      await tx`delete from vault.secrets where id in (select llave_id from modelo_empresa where empresa_id = ${mes.empresaId} and llave_id is not null)`;
      // El resto cae en cascada desde la empresa sembrada. Ninguna otra empresa se toca.
      await tx`delete from empresas where id = ${mes.empresaId}`;
      // R14: los intentos de ingreso no son de ninguna empresa (guardan la huella de un correo): en pruebas, la siembra
      // los vacía, como al doble. Así las cuentas ficticias de `pnpm capturas` no cambian la huella de la siembra.
      await tx`delete from intentos_de_ingreso`;
      for (const tabla of TABLAS_SEMBRADAS) await insertar(tx, tabla, mes.tablas[tabla]);

      // El servidor doble de World Office tiene su propio esquema y su propio catálogo (B3). Se vacía y se
      // vuelve a llenar desde el simulador: lo que el doble recibió en una corrida anterior no sobrevive.
      await tx`truncate doble_wo.documentos restart identity`;
      await tx`delete from doble_wo.catalogo`;
      // Las fallas que una prueba armó y no alcanzó a usar (B9) tampoco sobreviven.
      await tx`delete from doble_wo.fallas`;
      // R1: el tope del doble y sus compras causadas desde la DIAN vuelven a empezar.
      await tx`delete from doble_wo.escrituras`;
      await tx`delete from doble_wo.compras_dian`;
      // R6: las ventas de World Office POS de Centro y Cable.
      await tx`delete from doble_wo.ventas_pos`;
      // R25: los gastos bancarios que World Office causó con su conciliación.
      await tx`delete from doble_wo.contables_causados`;
      await tx`select setval('doble_wo.terceros_nuevos', 18001, false)`;
      const delDoble: { tipo: string; codigo: string; nombre: string; datos: Record<string, unknown>; id_wo: number | null }[] = [
        ...mes.doble.terceros.map((x) => ({ tipo: "tercero", codigo: x.codigo, nombre: x.nombre, datos: { dv: x.dv }, id_wo: x.id })),
        ...mes.doble.cuentas.map((x) => ({ tipo: "cuenta", codigo: x.codigo, nombre: x.nombre, datos: {}, id_wo: x.id })),
        ...mes.doble.centrosCosto.map((x) => ({ tipo: "centro_costo", codigo: x.codigo, nombre: x.nombre, datos: {}, id_wo: x.id })),
        ...mes.doble.bodegas.map((x) => ({ tipo: "bodega", codigo: x.codigo, nombre: x.nombre, datos: {}, id_wo: x.id })),
        ...mes.doble.tiposDocumento.map((x) => ({ tipo: "tipo_documento", codigo: x.codigo, nombre: x.nombre, datos: {}, id_wo: null })),
        // R8: la existencia por bodega de Centro y Cable, para GET inventarios/{id}/existencias/bodega.
        ...mes.doble.productos.map((x) => ({ tipo: "producto", codigo: x.codigo, nombre: x.nombre, datos: { unidad: x.unidad, ...(x.existencias ? { existencias: x.existencias } : {}) }, id_wo: x.id })),
        ...mes.doble.prefijos.map((x) => ({ tipo: "prefijo", codigo: x.codigo, nombre: x.nombre, datos: {}, id_wo: x.id })),
        ...mes.doble.formasPago.map((x) => ({ tipo: "forma_pago", codigo: x.codigo, nombre: x.nombre, datos: {}, id_wo: x.id })),
        ...mes.doble.empresas.map((x) => ({ tipo: "empresa", codigo: x.codigo, nombre: x.nombre, datos: {}, id_wo: x.id })),
      ];
      await tx.unsafe(
        `insert into doble_wo.catalogo (tipo, codigo, nombre, datos, id_wo, creado_en)
         select tipo, codigo, nombre, datos, id_wo, '2026-10-01T05:00:00Z'::timestamptz from jsonb_to_recordset($1::text::jsonb) as x(tipo text, codigo text, nombre text, datos jsonb, id_wo bigint)`,
        [JSON.stringify(delDoble)],
      );
      // R2: cada compra causada guarda en `cuerpo` su tipo, la numeración del proveedor y sus renglones (R3: y su forma de pago).
      const comprasDian = mes.doble.comprasDian.map((c) => ({ ...c, cuerpo: cuerpoDeCompraDian(c) }));
      await tx.unsafe(
        `insert into doble_wo.compras_dian (id, estado, fecha, numero, prefijo, id_tercero, valor_total, concepto, cufe, cuerpo, creado_en, modificado_en)
         select id, estado, fecha, numero, prefijo, "idTerceroExterno", "valorTotal", concepto, cufe, cuerpo, (fecha + time '08:00') at time zone 'America/Bogota', (fecha + time '08:00') at time zone 'America/Bogota'
         from jsonb_to_recordset($1::text::jsonb) as x(id bigint, estado text, fecha date, numero bigint, prefijo text, "idTerceroExterno" bigint, "valorTotal" numeric, concepto text, cufe text, cuerpo jsonb)`,
        [JSON.stringify(comprasDian)],
      );
      await tx.unsafe(
        `insert into doble_wo.ventas_pos (id, tipo, fecha, numero, prefijo, terminal, id_forma_pago, valor_total, cuerpo)
         select id, tipo, fecha, numero, prefijo, terminal, "idFormaPago", "valorTotal", jsonb_build_object('reglones', reglones)
         from jsonb_to_recordset($1::text::jsonb) as x(id bigint, tipo text, fecha date, numero bigint, prefijo text, terminal text, "idFormaPago" bigint, "valorTotal" numeric, reglones jsonb)`,
        [JSON.stringify(mes.doble.ventasPos)],
      );
      // R25 [S]: lo que World Office causó de los gastos bancarios del extracto, con lo que concilió (solo /demo/).
      await tx.unsafe(
        `insert into doble_wo.contables_causados (id, tipo, fecha, numero, prefijo, id_tercero, valor_total, concepto, cuerpo, conciliado, creado_en)
         select id, tipo, fecha, numero, prefijo, "idTercero", "valorTotal", concepto,
                jsonb_build_object('documentoTipo', tipo, 'asientos', asientos) || case when modo is null then '{}'::jsonb else jsonb_build_object('modo', modo) end, conciliado,
                (fecha + time '23:00') at time zone 'America/Bogota'
         from jsonb_to_recordset($1::text::jsonb) as x(id bigint, tipo text, fecha date, numero bigint, prefijo text, "idTercero" bigint, "valorTotal" numeric, concepto text, asientos jsonb, conciliado jsonb, modo text)`,
        // R30: también el egreso que el contador registró a mano en World Office (modo MANUAL).
        [JSON.stringify([...mes.doble.contablesCausados, ...mes.doble.egresosEnWo])],
      );
      await tx`select comprobar_cuadre_de_empresa(${mes.empresaId})`;
    });

    const { total, tablas } = await huellaDeDatos(sql);
    console.log(`sembrar (${entorno}): octubre de 2026, semilla ${mes.semilla}, ${mes.usuarios.length} usuarios con acceso`);
    for (const t of tablas) console.log(`  ${t.tabla.padEnd(22)} ${String(t.filas).padStart(5)} filas  ${t.huella.slice(0, 12)}`);
    const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear").length;
    console.log(`  doble de World Office: ${mes.doble.terceros.length} terceros, ${mes.doble.cuentas.length} cuentas, ${mes.doble.comprasDian.length - enError} compras causadas desde la DIAN y ${enError} en «Error al crear», ${mes.doble.ventasPos.length} ventas de World Office POS, ${mes.doble.contablesCausados.length} documentos de gastos bancarios de su conciliación, ${mes.doble.egresosEnWo.length} egreso registrado a mano; sin documentos recibidos por la API`);
    console.log(`  anomalías sembradas: ${mes.anomalias.length} (lista en simulador/index.ts)`);
    console.log(`huella de datos: ${total}`);
  } catch (error) {
    if (codigoDe(error) === "42P01") {
      throw new ErrorDeConfiguracion("sembrar: faltan tablas. Corre antes: ENTORNO=pruebas pnpm migrar");
    }
    throw error;
  } finally {
    await sql.end({ timeout: 5 });
  }
});
