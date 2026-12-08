-- R5 · Soportes que no son factura electrónica (decisión 0005, d y g; decisión 0006; tasks/r5-soportes-no-electronicos.md).
--   1. soportes: un recibo, una cuenta de cobro, un servicio público sin factura electrónica, un gasto de caja menor o
--      una compra a un no obligado a facturar. Entra por la foto o el archivo desde Mi sede, o por el buzón (R4).
--      Cada dato guarda su origen (foto, persona, correo, regla). Lo leído en la foto por el modelo va «Sugerido».
--   2. soportes_imagenes: hasta tres fotos (o un PDF) por soporte, reducidas en el navegador. Quedan siempre como
--      soporte adjunto. Nada de esto sale a World Office.
--   3. El tratamiento lo decide el contador de una lista cerrada de cuatro; la elección queda como regla del proveedor
--      (reglas.condicion.proveedor_soporte), con vigencia, y la propone desde el segundo soporte.
--   4. Los que salen por la API (documento soporte y nota de contabilidad) los agrupa un motor puro
--      (motores/soportes/motor.ts); esta base guarda en cada soporte en qué documento quedó.
-- Todo se escribe por funciones: la API no inserta ni cambia estas tablas.

-- ---------------------------------------------------------------------------------------------
-- 1 y 2. Las tablas
-- ---------------------------------------------------------------------------------------------

create table soportes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid references sedes (id) on delete cascade, -- nula: llegó por el buzón y todavía no se sabe de qué sede es
  origen text not null check (origen in ('sede', 'buzon')),
  fuente_id uuid references fuentes (id) on delete set null, -- la fuente «soporte_buzon» de la que salió (R4)
  estado text not null default 'por_completar' check (estado in (
    'por_completar', 'por_decidir', 'listo', 'en_documento', 'esperando_factura', 'a_mano', 'hecho', 'es_factura')),
  -- Los datos (nucleo/soportes/tipos.ts, DatosDelSoporte) y el origen de cada uno.
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  origenes jsonb not null default '{}'::jsonb check (jsonb_typeof(origenes) = 'object'),
  -- Lo que leyó el modelo, ya validado por esquema: {modelo, leidos, datos}. Vacío si estaba apagado o falló.
  lectura jsonb not null default '{}'::jsonb check (jsonb_typeof(lectura) = 'object'),
  -- La validación por script (nucleo/soportes/validar.ts): validaciones y confianza por campo.
  validacion jsonb not null default '{}'::jsonb check (jsonb_typeof(validacion) = 'object'),
  proveedor text not null default '', -- identificación sin dígito de verificación, o '' si no la tiene
  fecha date,
  valor_centavos bigint check (valor_centavos is null or valor_centavos >= 0),
  periodo mes_contable,
  huella text not null default '' check (huella = '' or huella ~ '^[0-9a-f]{64}$'), -- sha256 de las imágenes
  tratamiento text check (tratamiento in ('documento_soporte', 'nota_contabilidad', 'pedir_factura', 'a_mano')),
  tratamiento_origen text check (tratamiento_origen in ('contador', 'regla')),
  cuenta text,
  no_deducible boolean not null default false,
  decidido_por uuid references perfiles (id) on delete set null,
  decidido_en timestamptz,
  pedida_en date, -- pedir la factura electrónica: cuándo se pidió
  recordar_en date, -- y cuándo recordarlo
  llave_documento text, -- la llave de origen del documento en que quedó (motor de soportes)
  tarde boolean not null default false, -- llegó después de propuesta su semana
  hecho_por uuid references perfiles (id) on delete set null,
  hecho_en timestamptz,
  cargado_por uuid references perfiles (id) on delete set null,
  cargado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint soportes_periodo_de_la_fecha check (fecha is null or periodo = to_char(fecha, 'YYYY-MM')),
  constraint soportes_listo_con_tratamiento check (estado not in ('listo', 'en_documento') or tratamiento in ('documento_soporte', 'nota_contabilidad')),
  constraint soportes_sede_al_decidir check (estado in ('por_completar', 'es_factura') or sede_id is not null)
);
create index soportes_por_estado on soportes (empresa_id, estado, sede_id);
create index soportes_por_proveedor on soportes (empresa_id, proveedor);
create unique index soportes_una_vez_por_fuente on soportes (fuente_id) where fuente_id is not null;

create table soportes_imagenes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  soporte_id uuid not null references soportes (id) on delete cascade,
  orden integer not null check (orden between 1 and 3),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  base64 text not null check (char_length(base64) between 1 and 2800000),
  bytes integer not null check (bytes > 0),
  unique (soporte_id, orden)
);

alter table soportes enable row level security;
alter table soportes_imagenes enable row level security;
revoke all on table soportes, soportes_imagenes from anon, authenticated;
grant select on table soportes, soportes_imagenes to authenticated;
grant all on table soportes, soportes_imagenes to service_role;
-- La sede ve los suyos; los del buzón sin sede, quien revisa compras de todas las sedes.
create policy soportes_leer on soportes for select to authenticated
  using (empresa_id = (select mi_empresa()) and (case when sede_id is null then tiene_permiso('compras', null, 'aprobar') else tiene_permiso('compras', sede_id, 'ver') end));
create policy soportes_imagenes_leer on soportes_imagenes for select to authenticated
  using (empresa_id = (select mi_empresa()) and exists (select 1 from soportes s where s.id = soporte_id));

-- ---------------------------------------------------------------------------------------------
-- Motivos nuevos de la lista cerrada
-- ---------------------------------------------------------------------------------------------

alter table excepciones drop constraint excepciones_motivo_check;
alter table excepciones add constraint excepciones_motivo_check check (motivo in (
  'proveedor_nuevo', 'sin_regla', 'factura_duplicada', 'total_distinto_a_renglones',
  'pago_sin_factura', 'factura_ya_pagada', 'diferencia_fuera_de_tolerancia',
  'novedad_incompleta', 'empleado_sin_parametros', 'parametro_sin_vigencia',
  'receta_sin_ingrediente', 'sede_sin_historia_de_ventas', 'conteo_incompleto',
  'linea_sin_cruce', 'deposito_datafono_con_diferencia',
  'municipio_sin_tarifa', 'ingreso_distinto_al_libro', 'diferencia_de_retenciones',
  'world_office_no_responde', 'cambiado_en_world_office', 'saldo_migrado_no_cuadra',
  'fuente_ilegible',
  'sin_sede', 'cuenta_distinta_a_la_regla', 'compra_fuera_de_tolerancia',
  'sin_recibo_del_bien', 'recibido_distinto',
  'no_llego_a_world_office',
  -- R5: los soportes que no son factura electrónica
  'soporte_sin_datos', 'proveedor_sin_identificacion', 'valor_ilegible', 'soporte_repetido', 'soporte_periodo_cerrado'
));

-- ---------------------------------------------------------------------------------------------
-- Ayudas
-- ---------------------------------------------------------------------------------------------

create function soporte_exigir_sesion() returns uuid
  language plpgsql stable security definer
  set search_path = ''
  as $$
begin
  if (select auth.uid()) is null or public.mi_empresa() is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  return public.mi_empresa();
end $$;
revoke all on function soporte_exigir_sesion() from public, anon, authenticated;

-- Las columnas que salen de los datos: proveedor sin dígito de verificación, fecha, valor y periodo.
create function soporte_columnas(p_datos jsonb) returns table (proveedor text, fecha date, valor bigint, periodo text)
  language plpgsql immutable
  set search_path = ''
  as $$
declare
  v_id text := coalesce(p_datos ->> 'proveedor_identificacion', '');
  v_fecha date;
begin
  -- «800.197.268-4» → 800197268; una cédula queda igual, sin puntos.
  proveedor := case when v_id ~ '-\s*\d\s*$' then regexp_replace(regexp_replace(v_id, '-\s*\d\s*$', ''), '\D', '', 'g') else regexp_replace(v_id, '\D', '', 'g') end;
  begin
    v_fecha := nullif(p_datos ->> 'fecha', '')::date;
  exception when others then
    v_fecha := null;
  end;
  fecha := v_fecha;
  valor := case when coalesce(p_datos ->> 'valor', '') ~ '^\d{1,15}$' then (p_datos ->> 'valor')::bigint else null end;
  periodo := case when v_fecha is null then null else to_char(v_fecha, 'YYYY-MM') end;
  return next;
end $$;
revoke all on function soporte_columnas(jsonb) from public, anon, authenticated;

-- ¿Completo? Proveedor (identificación o nombre), fecha, valor mayor que cero y qué se compró.
create function soporte_completo(p_datos jsonb) returns boolean
  language sql immutable
  set search_path = ''
  as $$
    select (coalesce(p_datos ->> 'proveedor_identificacion', '') <> '' or coalesce(btrim(p_datos ->> 'proveedor_nombre'), '') <> '')
       and coalesce(p_datos ->> 'fecha', '') ~ '^\d{4}-\d{2}-\d{2}$'
       and coalesce(p_datos ->> 'valor', '') ~ '^\d{1,15}$' and (p_datos ->> 'valor')::bigint > 0
       and coalesce(btrim(p_datos ->> 'concepto'), '') <> ''
  $$;
revoke all on function soporte_completo(jsonb) from public, anon, authenticated;

-- El estado que le toca a un soporte por sus datos y su validación, si nadie decidió todavía.
create function soporte_estado_por_datos(p_datos jsonb, p_validacion jsonb, p_sede uuid) returns text
  language sql immutable
  set search_path = ''
  as $$
    select case
      when coalesce((p_validacion ->> 'esFactura')::boolean, false) then 'es_factura'
      when public.soporte_completo(p_datos) and p_sede is not null then 'por_decidir'
      else 'por_completar' end
  $$;
revoke all on function soporte_estado_por_datos(jsonb, jsonb, uuid) from public, anon, authenticated;

create function soporte_anotar(p_accion text, p_soporte public.soportes, p_extra jsonb default '{}'::jsonb) returns void
  language sql security definer
  set search_path = ''
  as $$
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
    values (p_soporte.empresa_id, (select auth.uid()), p_accion, 'soportes', p_soporte.id::text, jsonb_build_object(
      'modulo', 'compras', 'sede', (select s.nombre from public.sedes s where s.id = p_soporte.sede_id),
      'proveedor', coalesce(nullif(p_soporte.datos ->> 'proveedor_nombre', ''), p_soporte.proveedor),
      'valor_centavos', p_soporte.valor_centavos::text, 'estado', p_soporte.estado) || coalesce(p_extra, '{}'::jsonb))
  $$;
revoke all on function soporte_anotar(text, public.soportes, jsonb) from public, anon, authenticated;

-- Guarda las imágenes de un soporte (reemplaza las que tenía) y devuelve la huella de todas juntas.
create function soporte_guardar_imagenes(p_soporte uuid, p_empresa uuid, p_imagenes jsonb) returns text
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_item jsonb;
  v_orden integer := 0;
  v_juntas text := '';
begin
  if jsonb_typeof(coalesce(p_imagenes, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_imagenes, '[]'::jsonb)) > 3 then
    raise exception 'Un soporte lleva hasta tres fotos.' using errcode = '22023';
  end if;
  delete from public.soportes_imagenes where soporte_id = p_soporte;
  for v_item in select * from jsonb_array_elements(coalesce(p_imagenes, '[]'::jsonb)) loop
    v_orden := v_orden + 1;
    insert into public.soportes_imagenes (empresa_id, soporte_id, orden, mime, base64, bytes)
    values (p_empresa, p_soporte, v_orden, v_item ->> 'mime', v_item ->> 'base64', greatest(1, (char_length(v_item ->> 'base64') * 3) / 4));
    v_juntas := v_juntas || (v_item ->> 'base64');
  end loop;
  return case when v_juntas = '' then '' else encode(sha256(convert_to(v_juntas, 'UTF8')), 'hex') end;
end $$;
revoke all on function soporte_guardar_imagenes(uuid, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Cargar desde Mi sede y deshacer
-- ---------------------------------------------------------------------------------------------

-- p_datos: DatosDelSoporte. p_origenes: {campo: foto|persona}. p_lectura: lo que leyó el modelo, ya validado por
-- esquema. p_validacion: lo que dijo nucleo/soportes/validar.ts. p_imagenes: [{mime, base64}] (hasta tres).
-- La base decide el estado por los datos: completo → por decidir; con CUFE → es factura; si no, por completar.
create function soporte_cargar(p_sede uuid, p_datos jsonb, p_origenes jsonb, p_lectura jsonb, p_validacion jsonb, p_imagenes jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_fila public.soportes;
  v_col record;
  v_huella text;
begin
  if p_sede is null or not public.tiene_permiso('compras', p_sede, 'cargar') then
    raise exception 'Tu usuario no carga soportes en esa sede.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sedes s where s.id = p_sede and s.empresa_id = v_empresa) then
    raise exception 'Esa sede no es de tu empresa.' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_imagenes, '[]'::jsonb)) = 0 then
    raise exception 'Falta la foto o el archivo del soporte.' using errcode = '22023';
  end if;
  select * into v_col from public.soporte_columnas(coalesce(p_datos, '{}'::jsonb));
  insert into public.soportes (empresa_id, sede_id, origen, estado, datos, origenes, lectura, validacion, proveedor, fecha, valor_centavos, periodo, cargado_por)
  values (v_empresa, p_sede, 'sede', public.soporte_estado_por_datos(coalesce(p_datos, '{}'::jsonb), coalesce(p_validacion, '{}'::jsonb), p_sede),
          coalesce(p_datos, '{}'::jsonb), coalesce(p_origenes, '{}'::jsonb), coalesce(p_lectura, '{}'::jsonb), coalesce(p_validacion, '{}'::jsonb),
          v_col.proveedor, v_col.fecha, v_col.valor, v_col.periodo, (select auth.uid()))
  returning * into v_fila;
  v_huella := public.soporte_guardar_imagenes(v_fila.id, v_empresa, p_imagenes);
  update public.soportes set huella = v_huella where id = v_fila.id returning * into v_fila;
  perform public.soporte_anotar('soporte.cargar', v_fila, jsonb_build_object('fotos', jsonb_array_length(p_imagenes), 'leido_por_el_modelo', coalesce(p_lectura ->> 'modelo', '') <> ''));
  return jsonb_build_object('id', v_fila.id, 'cargado_en', v_fila.cargado_en, 'estado', v_fila.estado, 'huella', v_fila.huella);
end $$;
revoke all on function soporte_cargar(uuid, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function soporte_cargar(uuid, jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated, service_role;

-- «Deshacer» de la carga (decisión 0004): solo quien lo cargó, dentro de la ventana (5 s en pantalla y 3 de margen)
-- y si nadie lo decidió todavía.
create function soporte_retirar(p_soporte uuid) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_fila public.soportes;
begin
  select s.* into v_fila from public.soportes s where s.id = p_soporte and s.empresa_id = v_empresa for update;
  if not found or v_fila.cargado_por is distinct from (select auth.uid()) then
    raise exception 'Solo quien cargó el soporte puede retirarlo.' using errcode = '42501';
  end if;
  if v_fila.estado not in ('por_completar', 'por_decidir', 'es_factura') or v_fila.tratamiento is not null then
    raise exception 'Ya se revisó: el soporte no se retira. Si era otro, avísale al contador.' using errcode = 'CC011';
  end if;
  if v_fila.cargado_en > now() or v_fila.cargado_en < now() - interval '8 seconds' then
    raise exception 'Pasaron los 5 segundos: el soporte ya no se retira. Si era otro, avísale al contador.' using errcode = 'CC011';
  end if;
  perform public.soporte_anotar('soporte.retirar', v_fila);
  delete from public.soportes where id = v_fila.id;
end $$;
revoke all on function soporte_retirar(uuid) from public, anon;
grant execute on function soporte_retirar(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Completar (auxiliar contable; mientras ese rol no exista, el contador)
-- ---------------------------------------------------------------------------------------------

create function soporte_completar(p_soporte uuid, p_sede uuid, p_datos jsonb, p_origenes jsonb, p_validacion jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_fila public.soportes;
  v_col record;
  v_sede uuid;
begin
  select s.* into v_fila from public.soportes s where s.id = p_soporte and s.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró ese soporte.' using errcode = '42501';
  end if;
  v_sede := coalesce(p_sede, v_fila.sede_id);
  if v_sede is null or not public.tiene_permiso('compras', v_sede, 'aprobar') then
    raise exception 'Completa los soportes quien revisa las compras de esa sede.' using errcode = '42501';
  end if;
  if v_fila.estado not in ('por_completar', 'por_decidir', 'es_factura') then
    raise exception 'Ese soporte ya tiene tratamiento: sus datos no cambian.' using errcode = 'CC014';
  end if;
  select * into v_col from public.soporte_columnas(coalesce(p_datos, '{}'::jsonb));
  update public.soportes set
    sede_id = v_sede, datos = coalesce(p_datos, '{}'::jsonb), origenes = coalesce(p_origenes, '{}'::jsonb), validacion = coalesce(p_validacion, '{}'::jsonb),
    proveedor = v_col.proveedor, fecha = v_col.fecha, valor_centavos = v_col.valor, periodo = v_col.periodo,
    estado = public.soporte_estado_por_datos(coalesce(p_datos, '{}'::jsonb), coalesce(p_validacion, '{}'::jsonb), v_sede), actualizado_en = now()
  where id = v_fila.id returning * into v_fila;
  perform public.soporte_anotar('soporte.completar', v_fila);
  return jsonb_build_object('id', v_fila.id, 'estado', v_fila.estado);
end $$;
revoke all on function soporte_completar(uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function soporte_completar(uuid, uuid, jsonb, jsonb, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 3. El tratamiento
-- ---------------------------------------------------------------------------------------------

-- La regla vigente del proveedor de un soporte: por identificación, o por nombre si no la tiene.
create function soporte_clave_de_proveedor(p_soporte public.soportes) returns text
  language sql immutable
  set search_path = ''
  as $$ select case when p_soporte.proveedor <> '' then p_soporte.proveedor else 'nombre:' || upper(btrim(coalesce(p_soporte.datos ->> 'proveedor_nombre', ''))) end $$;
revoke all on function soporte_clave_de_proveedor(public.soportes) from public, anon, authenticated;

-- p_origen: «contador» (lo eligió una persona) o «regla» (lo propuso la regla del proveedor y la persona lo aceptó, o
-- lo aplicó «Procesar»). La elección del contador queda como regla del proveedor, con vigencia desde hoy (Bogotá);
-- la anterior queda inactiva. Pedir la factura deja la fecha y el recordatorio a los N días (compras.soporte_recordar_dias).
create function soporte_decidir(p_soporte uuid, p_tratamiento text, p_cuenta text, p_no_deducible boolean, p_origen text default 'contador') returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_fila public.soportes;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_dias integer;
  v_estado text;
  v_clave text;
begin
  select s.* into v_fila from public.soportes s where s.id = p_soporte and s.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró ese soporte.' using errcode = '42501';
  end if;
  if v_fila.sede_id is null or not public.tiene_permiso('compras', v_fila.sede_id, 'aprobar') then
    raise exception 'El tratamiento lo decide quien revisa las compras de esa sede: el contador.' using errcode = '42501';
  end if;
  if p_tratamiento is null or p_tratamiento not in ('documento_soporte', 'nota_contabilidad', 'pedir_factura', 'a_mano') then
    raise exception 'El tratamiento es uno de los cuatro de la lista.' using errcode = '22023';
  end if;
  if p_origen not in ('contador', 'regla') then
    raise exception 'Origen del tratamiento desconocido.' using errcode = '22023';
  end if;
  if v_fila.estado not in ('por_decidir', 'listo', 'esperando_factura', 'a_mano') then
    raise exception 'Ese soporte no espera un tratamiento (está %).', v_fila.estado using errcode = 'CC014';
  end if;
  if not public.soporte_completo(v_fila.datos) then
    raise exception 'Primero completa el soporte: proveedor, fecha, valor y qué se compró.' using errcode = 'CC014';
  end if;
  if p_tratamiento in ('documento_soporte', 'nota_contabilidad') and coalesce(btrim(p_cuenta), '') !~ '^\d{4,10}$' then
    raise exception 'Elige la cuenta del gasto.' using errcode = '22023';
  end if;
  if p_tratamiento = 'documento_soporte' and v_fila.proveedor = '' then
    raise exception 'Un documento soporte necesita la cédula o el NIT del proveedor.' using errcode = '22023';
  end if;
  v_estado := case p_tratamiento when 'pedir_factura' then 'esperando_factura' when 'a_mano' then 'a_mano' else 'listo' end;
  -- SUPUESTO: 5 días si el parámetro no tiene un valor vigente.
  v_dias := coalesce((select p.valor from public.parametros p where p.empresa_id = v_empresa and p.clave = 'compras.soporte_recordar_dias' and p.vigente_desde <= v_hoy and p.valor ~ '^\d{1,3}$'
                      order by p.vigente_desde desc limit 1), '5')::integer;
  update public.soportes set
    tratamiento = p_tratamiento, tratamiento_origen = p_origen, estado = v_estado,
    cuenta = case when p_tratamiento in ('documento_soporte', 'nota_contabilidad') then btrim(p_cuenta) else nullif(btrim(coalesce(p_cuenta, '')), '') end,
    no_deducible = coalesce(p_no_deducible, false), decidido_por = (select auth.uid()), decidido_en = now(),
    pedida_en = case when p_tratamiento = 'pedir_factura' then v_hoy else null end,
    recordar_en = case when p_tratamiento = 'pedir_factura' then v_hoy + coalesce(v_dias, 5) else null end,
    llave_documento = null, tarde = false, actualizado_en = now()
  where id = v_fila.id returning * into v_fila;

  -- La regla del proveedor: la última elección manda; la anterior queda inactiva.
  v_clave := public.soporte_clave_de_proveedor(v_fila);
  if p_origen = 'contador' then
    update public.reglas set activa = false where empresa_id = v_empresa and modulo = 'compras' and activa and condicion ->> 'proveedor_soporte' = v_clave;
    insert into public.reglas (empresa_id, modulo, condicion, resultado, origen, creada_por)
    values (v_empresa, 'compras', jsonb_build_object('proveedor_soporte', v_clave, 'nombre', coalesce(v_fila.datos ->> 'proveedor_nombre', '')),
            jsonb_build_object('tratamiento', p_tratamiento, 'cuenta', v_fila.cuenta, 'no_deducible', v_fila.no_deducible, 'vigente_desde', v_hoy::text), 'manual', (select auth.uid()));
  end if;
  perform public.soporte_anotar('soporte.decidir', v_fila, jsonb_build_object('tratamiento', p_tratamiento, 'como', p_origen, 'cuenta', v_fila.cuenta));
  return jsonb_build_object('id', v_fila.id, 'estado', v_fila.estado, 'tratamiento', v_fila.tratamiento);
end $$;
revoke all on function soporte_decidir(uuid, text, text, boolean, text) from public, anon;
grant execute on function soporte_decidir(uuid, text, text, boolean, text) to authenticated, service_role;

-- «Lo registro yo en World Office»: el contador lo marca hecho cuando lo digitó allá.
create function soporte_marcar_hecho(p_soporte uuid) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_fila public.soportes;
begin
  select s.* into v_fila from public.soportes s where s.id = p_soporte and s.empresa_id = v_empresa for update;
  if not found or v_fila.sede_id is null or not public.tiene_permiso('compras', v_fila.sede_id, 'aprobar') then
    raise exception 'Lo marca hecho quien revisa las compras de esa sede.' using errcode = '42501';
  end if;
  if v_fila.estado <> 'a_mano' then
    raise exception 'Solo se marca hecho un soporte que se registra a mano en World Office.' using errcode = 'CC014';
  end if;
  update public.soportes set estado = 'hecho', hecho_por = (select auth.uid()), hecho_en = now(), actualizado_en = now() where id = v_fila.id returning * into v_fila;
  perform public.soporte_anotar('soporte.hecho_a_mano', v_fila);
  return jsonb_build_object('id', v_fila.id, 'estado', v_fila.estado);
end $$;
revoke all on function soporte_marcar_hecho(uuid) from public, anon;
grant execute on function soporte_marcar_hecho(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. En qué documento quedó cada soporte
-- ---------------------------------------------------------------------------------------------

-- p_asignaciones: [{soporte_id, llave, tarde}] del motor de soportes. La base comprueba que el documento exista y no
-- esté descartado antes de marcar el soporte.
create function soportes_vincular(p_asignaciones jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_item jsonb;
  v_vinculados integer := 0;
begin
  if not public.tiene_permiso('compras', null, 'aprobar') then
    raise exception 'Procesa los soportes quien revisa las compras de todas las sedes.' using errcode = '42501';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_asignaciones, '[]'::jsonb)) loop
    if not exists (select 1 from public.documentos d where d.empresa_id = v_empresa and d.llave_origen = v_item ->> 'llave' and d.estado <> 'descartado') then continue; end if;
    update public.soportes set llave_documento = v_item ->> 'llave', tarde = coalesce((v_item ->> 'tarde')::boolean, false), estado = 'en_documento', actualizado_en = now()
      where id = (v_item ->> 'soporte_id')::uuid and empresa_id = v_empresa and estado in ('listo', 'en_documento');
    if found then v_vinculados := v_vinculados + 1; end if;
  end loop;
  -- Lo que quedó en un documento que después se descartó vuelve a estar listo, para la próxima vez.
  update public.soportes s set estado = 'listo', llave_documento = null, actualizado_en = now()
    where s.empresa_id = v_empresa and s.estado = 'en_documento'
      and not exists (select 1 from public.documentos d where d.empresa_id = v_empresa and d.llave_origen = s.llave_documento and d.estado <> 'descartado');
  return jsonb_build_object('vinculados', v_vinculados);
end $$;
revoke all on function soportes_vincular(jsonb) from public, anon;
grant execute on function soportes_vincular(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Del buzón (R4) a la lista de soportes, y la factura pedida que llegó
-- ---------------------------------------------------------------------------------------------

-- Cada fuente «soporte_buzon» pendiente deja un soporte por completar, sin sede, con su archivo y lo que dice el
-- correo (remitente, asunto). La fuente queda procesada. Una factura electrónica del buzón cuyo proveedor tiene un
-- soporte «esperando la factura» lo cierra: la factura llegó.
create function soportes_desde_buzon() returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_fuente public.fuentes;
  v_contenido jsonb;
  v_fila public.soportes;
  v_mime text;
  v_huella text;
  v_nuevos integer := 0;
  v_llegaron integer := 0;
begin
  if not public.tiene_permiso('compras', null, 'aprobar') then
    raise exception 'El buzón de la empresa lo lee quien revisa las compras de todas las sedes.' using errcode = '42501';
  end if;
  for v_fuente in select f.* from public.fuentes f where f.empresa_id = v_empresa and f.modulo = 'compras' and f.tipo = 'soporte_buzon' and f.estado = 'pendiente'
      and not exists (select 1 from public.soportes s where s.fuente_id = f.id) order by f.cargada_en, f.id for update loop
    begin
      v_contenido := v_fuente.contenido::jsonb;
    exception when others then
      v_contenido := '{}'::jsonb;
    end;
    insert into public.soportes (empresa_id, sede_id, origen, fuente_id, estado, datos, origenes, cargado_por, cargado_en)
    values (v_empresa, null, 'buzon', v_fuente.id, 'por_completar',
            jsonb_build_object('concepto', left(coalesce(nullif(v_contenido ->> 'asunto', ''), ''), 200)),
            case when coalesce(v_contenido ->> 'asunto', '') <> '' then jsonb_build_object('concepto', 'correo') else '{}'::jsonb end,
            v_fuente.cargada_por, v_fuente.cargada_en)
    returning * into v_fila;
    v_mime := coalesce(v_contenido ->> 'mime', '');
    if coalesce(v_contenido ->> 'base64', '') <> '' and v_mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf') then
      v_huella := public.soporte_guardar_imagenes(v_fila.id, v_empresa, jsonb_build_array(jsonb_build_object('mime', v_mime, 'base64', v_contenido ->> 'base64')));
      update public.soportes set huella = v_huella where id = v_fila.id returning * into v_fila;
    end if;
    update public.soportes set datos = datos || jsonb_build_object('correo', jsonb_build_object(
      'remitente', coalesce(v_contenido ->> 'remitente', ''), 'asunto', coalesce(v_contenido ->> 'asunto', ''), 'archivo', coalesce(v_contenido ->> 'archivo', ''),
      'recibido_en', coalesce(v_contenido ->> 'recibido_en', '')))
      where id = v_fila.id returning * into v_fila;
    update public.fuentes set estado = 'procesada', procesada_en = now() where id = v_fuente.id;
    perform public.soporte_anotar('soporte.desde_buzon', v_fila, jsonb_build_object('archivo', v_contenido ->> 'archivo', 'remitente', v_contenido ->> 'remitente'));
    v_nuevos := v_nuevos + 1;
  end loop;

  for v_fila in select s.* from public.soportes s where s.empresa_id = v_empresa and s.estado = 'esperando_factura' and s.proveedor <> '' for update loop
    if exists (
      select 1 from public.buzon_mensajes m, jsonb_array_elements(m.facturas) as f(valor)
      where m.empresa_id = v_empresa and m.clase = 'factura_electronica'
        and regexp_replace(coalesce(f.valor -> 'proveedor' ->> 'identificacion', ''), '\D', '', 'g') = v_fila.proveedor
        and m.recibido_dia >= coalesce(v_fila.pedida_en, v_fila.fecha)
    ) then
      update public.soportes set estado = 'hecho', hecho_en = now(), actualizado_en = now() where id = v_fila.id returning * into v_fila;
      perform public.soporte_anotar('soporte.llego_la_factura', v_fila, jsonb_build_object('como', 'Se cerró sola: la factura electrónica del proveedor llegó al buzón'));
      v_llegaron := v_llegaron + 1;
    end if;
  end loop;
  return jsonb_build_object('nuevos', v_nuevos, 'llegaron', v_llegaron);
end $$;
revoke all on function soportes_desde_buzon() from public, anon;
grant execute on function soportes_desde_buzon() to authenticated, service_role;
