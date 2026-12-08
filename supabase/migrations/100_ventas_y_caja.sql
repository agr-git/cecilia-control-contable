-- R6 · Ventas, cierre de caja y datáfonos (decisión 0005, e y f; tasks/r6-ventas-y-caja.md).
--   1. Cada sede dice de dónde salen sus ventas: World Office POS (se leen por la API) u otro punto de venta (la sede
--      sube su exportación). Abrir una sede lo pregunta.
--   2. ventas_pos: las ventas leídas, una fila por tiquete, sin duplicar. La lectura de World Office POS deja además una
--      fuente de inventarios con las ventas por plato, la misma que antes cargaba la sede: inventarios, planeación e
--      impuestos no cambian.
--   3. arqueos_caja: el efectivo que contó la sede al cuadrar la caja de un día. Se corrige con otro registro.
--   4. Cinco motivos nuevos de excepción: caja sin cuadrar, diferencia de efectivo, día sin ventas, forma de pago
--      desconocida y datáfono distinto a las ventas.
--   5. El doble guarda las ventas de World Office POS.
-- El cierre de caja no se envía a World Office: las ventas ya están allá. La plataforma no escribe ninguna venta.

-- ---------------------------------------------------------------------------------------------
-- 1. El origen de las ventas de cada sede
-- ---------------------------------------------------------------------------------------------

alter table sedes add column origen_ventas text not null default 'otro_pos' check (origen_ventas in ('wo_pos', 'otro_pos'));

drop function sede_abrir(text, text, text, text, text, text[], text[], uuid);

create function sede_abrir(
  p_nombre text, p_municipio text, p_codigo_municipio text, p_centro_costo text, p_bodega text,
  p_cuentas text[], p_datafonos text[], p_hereda_de uuid, p_origen_ventas text
) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_quien uuid := (select auth.uid());
  v_empresa uuid := public.mi_empresa();
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_municipio text := btrim(coalesce(p_municipio, ''));
  v_centro text := btrim(coalesce(p_centro_costo, ''));
  v_bodega text := btrim(coalesce(p_bodega, ''));
  v_origen public.sedes;
  v_sede uuid;
  v_reglas integer;
  v_generales integer;
  v_meses text[];
begin
  if v_quien is null or v_empresa is null or public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo la dueña abre una sede.' using errcode = '42501';
  end if;
  if v_nombre = '' or length(v_nombre) > 60 or v_municipio = '' or length(v_municipio) > 60
     or v_centro = '' or length(v_centro) > 30 or v_bodega = '' or length(v_bodega) > 30 then
    raise exception 'Faltan datos de la sede: nombre, municipio, centro de costo y bodega.' using errcode = 'CC009';
  end if;
  if coalesce(p_codigo_municipio, '') !~ '^\d{5}$' then
    raise exception 'El código del municipio son cinco dígitos.' using errcode = 'CC009';
  end if;
  if coalesce(p_origen_ventas, '') not in ('wo_pos', 'otro_pos') then
    raise exception 'Elige de dónde salen las ventas de la sede: World Office POS u otro punto de venta.' using errcode = 'CC009';
  end if;
  if coalesce(array_length(p_cuentas, 1), 0) > 20 or coalesce(array_length(p_datafonos, 1), 0) > 20 then
    raise exception 'Una sede admite hasta veinte cuentas bancarias y veinte datáfonos.' using errcode = 'CC009';
  end if;
  select s.* into v_origen from public.sedes s where s.id = p_hereda_de and s.empresa_id = v_empresa and s.activa;
  if not found then
    raise exception 'Elige de qué sede hereda las reglas.' using errcode = 'CC009';
  end if;
  if exists (select 1 from public.sedes s where s.empresa_id = v_empresa and lower(s.nombre) = lower(v_nombre)) then
    raise exception 'Ya hay una sede con ese nombre.' using errcode = 'CC010';
  end if;

  insert into public.sedes (empresa_id, nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo, cuentas_bancarias, datafonos, hereda_de, origen_ventas)
  values (v_empresa, v_nombre, v_municipio, p_codigo_municipio, v_centro, v_bodega, coalesce(p_cuentas, '{}'), coalesce(p_datafonos, '{}'), v_origen.id, p_origen_ventas)
  returning id into v_sede;

  -- Las reglas propias de la sede de origen, ahora también para la nueva. Empiezan sin confirmaciones: en la
  -- sede nueva nadie las ha confirmado todavía.
  insert into public.reglas (empresa_id, modulo, condicion, resultado, origen, confirmaciones, activa, creada_por)
  select r.empresa_id, r.modulo, jsonb_set(r.condicion, '{sede}', to_jsonb(v_sede::text)), r.resultado, 'manual', 0, true, v_quien
  from public.reglas r
  where r.empresa_id = v_empresa and r.activa and r.condicion ->> 'sede' = v_origen.id::text
  order by r.creada_en, r.id;
  get diagnostics v_reglas = row_count;
  select count(*) into v_generales from public.reglas r
  where r.empresa_id = v_empresa and r.activa and coalesce(r.condicion ->> 'sede', '') = '';

  -- Sus periodos: los meses que la sede de origen tiene abiertos, módulo por módulo. Si no tiene ninguno, el mes en curso.
  insert into public.periodos (empresa_id, sede_id, modulo, mes, estado)
  select v_empresa, v_sede, p.modulo, p.mes, 'abierto'
  from public.periodos p where p.sede_id = v_origen.id and p.estado = 'abierto';
  if not found then
    insert into public.periodos (empresa_id, sede_id, modulo, mes, estado)
    select v_empresa, v_sede, m, public.periodo_de(now()), 'abierto'
    from unnest(array['compras', 'egresos', 'nomina', 'planeacion', 'inventarios', 'conciliacion', 'impuestos']) as m;
  end if;
  select coalesce(array_agg(distinct p.mes::text order by p.mes::text), '{}') into v_meses from public.periodos p where p.sede_id = v_sede;

  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, v_quien, 'sede.abrir', 'sedes', v_sede::text, jsonb_build_object(
    'sede', v_nombre, 'municipio', v_municipio || ' (' || p_codigo_municipio || ')', 'centro_de_costo', v_centro, 'bodega', v_bodega,
    'hereda_de', v_origen.nombre, 'origen_de_las_ventas', case p_origen_ventas when 'wo_pos' then 'World Office POS' else 'Otro punto de venta' end, 'reglas_copiadas', v_reglas, 'meses_abiertos', array_to_string(v_meses, ', ')));

  return jsonb_build_object('id', v_sede, 'nombre', v_nombre, 'reglas_copiadas', v_reglas, 'reglas_generales', v_generales, 'meses', to_jsonb(v_meses));
end $$;

revoke all on function sede_abrir(text, text, text, text, text, text[], text[], uuid, text) from public, anon;
grant execute on function sede_abrir(text, text, text, text, text, text[], text[], uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 2. Las ventas leídas
-- ---------------------------------------------------------------------------------------------

-- Una fila por venta (tiquete), venga de World Office POS (llave «wo:<id>») o del archivo de otro POS (llave
-- «pos:<sede>:<tiquete>»). Leer otra vez no duplica. Los montos en centavos enteros.
create table ventas_pos (
  empresa_id uuid not null references empresas (id) on delete cascade,
  llave text not null,
  origen text not null check (origen in ('wo_pos', 'otro_pos')),
  id_wo bigint,
  sede_id uuid references sedes (id) on delete cascade, -- nula: no se supo de qué sede es
  periodo mes_contable not null,
  fecha date not null,
  numero text not null default '',
  terminal text not null default '',
  forma_pago text not null default '',
  base_centavos bigint not null check (base_centavos >= 0),
  impoconsumo_centavos bigint not null check (impoconsumo_centavos >= 0),
  propina_centavos bigint not null check (propina_centavos >= 0),
  total_centavos bigint not null check (total_centavos >= 0),
  renglones jsonb not null default '[]'::jsonb check (jsonb_typeof(renglones) = 'array'),
  -- La fuente de inventarios con sus ventas por plato: la que dejó la lectura (World Office POS) o el archivo que
  -- subió la sede (otro POS).
  fuente_id uuid references fuentes (id) on delete set null,
  leida_en timestamptz not null default now(),
  primary key (empresa_id, llave),
  constraint ventas_pos_periodo_de_la_fecha check (periodo = to_char(fecha, 'YYYY-MM')),
  constraint ventas_pos_cuadra check (total_centavos = base_centavos + impoconsumo_centavos + propina_centavos)
);
create index ventas_pos_por_sede on ventas_pos (empresa_id, sede_id, fecha);

alter table ventas_pos enable row level security;
revoke all on table ventas_pos from anon, authenticated;
grant select on table ventas_pos to authenticated;
grant all on table ventas_pos to service_role;
-- La ve quien ve conciliación o inventarios de esa sede. Nadie la escribe por la API: solo ventas_guardar_lectura.
create policy ventas_pos_leer on ventas_pos for select to authenticated
  using (empresa_id = (select mi_empresa()) and (tiene_permiso('conciliacion', sede_id, 'ver') or tiene_permiso('inventarios', sede_id, 'ver')));

-- Guarda una lectura de ventas. p_ventas: lista de VentaPos (nucleo/ventas.ts) con su `fuente_id` si ya la tiene (el
-- archivo del otro POS). p_fuentes: las ventas por plato de las ventas nuevas de World Office POS, una por sede y mes:
-- [{sede_id, periodo, nombre, contenido, llaves}]. Una fuente solo se crea si todas sus ventas son nuevas en esta misma
-- llamada; si otra lectura se adelantó, falla entera (CC015) y se lee otra vez. Leer no gasta cupo.
create function ventas_guardar_lectura(p_ventas jsonb, p_fuentes jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_item jsonb;
  v_sede uuid;
  v_fuente uuid;
  v_nuevas text[] := '{}';
  v_llaves text[];
  v_fuentes integer := 0;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_ventas, '[]'::jsonb)) loop
    v_sede := nullif(v_item ->> 'sede_id', '')::uuid;
    if not (public.tiene_permiso('conciliacion', v_sede, 'aprobar') or public.tiene_permiso('inventarios', v_sede, 'aprobar')) then
      raise exception 'Leer las ventas lo hace quien procesa conciliación o inventarios de esa sede.' using errcode = '42501';
    end if;
    insert into public.ventas_pos (empresa_id, llave, origen, id_wo, sede_id, periodo, fecha, numero, terminal, forma_pago,
                                   base_centavos, impoconsumo_centavos, propina_centavos, total_centavos, renglones, fuente_id)
    values (v_empresa, v_item ->> 'llave', v_item ->> 'origen', nullif(v_item ->> 'id_wo', '')::bigint, v_sede, left(v_item ->> 'fecha', 7), (v_item ->> 'fecha')::date,
            coalesce(v_item ->> 'numero', ''), coalesce(v_item ->> 'terminal', ''), coalesce(v_item ->> 'forma_pago', ''),
            (v_item ->> 'base')::bigint, (v_item ->> 'impoconsumo')::bigint, (v_item ->> 'propina')::bigint, (v_item ->> 'total')::bigint,
            coalesce(v_item -> 'renglones', '[]'::jsonb), nullif(v_item ->> 'fuente_id', '')::uuid)
    on conflict (empresa_id, llave) do nothing;
    if found then v_nuevas := v_nuevas || (v_item ->> 'llave'); end if;
  end loop;

  for v_item in select * from jsonb_array_elements(coalesce(p_fuentes, '[]'::jsonb)) loop
    select coalesce(array_agg(x), '{}') into v_llaves from jsonb_array_elements_text(coalesce(v_item -> 'llaves', '[]'::jsonb)) as x;
    if cardinality(v_llaves) = 0 then continue; end if;
    if not (v_llaves <@ v_nuevas) then
      raise exception 'Otra lectura de ventas se adelantó: lea otra vez.' using errcode = 'CC015';
    end if;
    insert into public.fuentes (empresa_id, sede_id, modulo, periodo, tipo, nombre, formato, contenido, huella, ocurrencia, estado, cargada_por)
    values (v_empresa, (v_item ->> 'sede_id')::uuid, 'inventarios', v_item ->> 'periodo', 'ventas', v_item ->> 'nombre', 'csv', v_item ->> 'contenido',
            encode(sha256(convert_to(v_item ->> 'contenido', 'UTF8')), 'hex'), 1, 'pendiente', (select auth.uid()))
    returning id into v_fuente;
    update public.ventas_pos set fuente_id = v_fuente where empresa_id = v_empresa and llave = any (v_llaves);
    v_fuentes := v_fuentes + 1;
  end loop;

  if cardinality(v_nuevas) > 0 then
    insert into public.bitacora (empresa_id, quien, accion, entidad, detalle)
    values (v_empresa, (select auth.uid()), 'ventas.leer', 'ventas_pos', jsonb_build_object('nuevas', cardinality(v_nuevas), 'fuentes_de_inventarios', v_fuentes));
  end if;
  return jsonb_build_object('nuevas', cardinality(v_nuevas), 'fuentes', v_fuentes);
end $$;

revoke all on function ventas_guardar_lectura(jsonb, jsonb) from public, anon;
grant execute on function ventas_guardar_lectura(jsonb, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 3. Cuadrar la caja
-- ---------------------------------------------------------------------------------------------

-- Lo que contó la sede al cerrar la caja de un día. No se edita: se corrige con un registro nuevo, que lo reemplaza
-- (el anterior queda, con su hora y su autor).
create table arqueos_caja (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid not null references sedes (id) on delete cascade,
  fecha date not null,
  contado_centavos bigint not null check (contado_centavos >= 0),
  nota text not null default '' check (char_length(nota) <= 280),
  registrado_por uuid references perfiles (id) on delete set null,
  registrado_en timestamptz not null default now(),
  reemplaza uuid references arqueos_caja (id) on delete set null
);
create index arqueos_caja_por_dia on arqueos_caja (empresa_id, sede_id, fecha, registrado_en desc);

alter table arqueos_caja enable row level security;
revoke all on table arqueos_caja from anon, authenticated;
grant select on table arqueos_caja to authenticated;
grant all on table arqueos_caja to service_role;
create policy arqueos_caja_leer on arqueos_caja for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('conciliacion', sede_id, 'ver'));

create function arqueos_caja_no_se_editan() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  raise exception 'Lo que se contó no se edita: se registra otra vez y el registro nuevo manda.' using errcode = 'CC013';
end $$;
create trigger arqueos_caja_no_se_editan before update on arqueos_caja
  for each row execute function arqueos_caja_no_se_editan();

-- La sede registra el efectivo que contó de un día. Lo hace quien carga o aprueba conciliación en esa sede: la
-- colaboradora, solo en la suya. Un día futuro o de un mes cerrado no se registra.
create function caja_cuadrar(p_sede uuid, p_fecha date, p_contado bigint, p_nota text) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_quien uuid := (select auth.uid());
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_anterior uuid;
  v_id uuid;
  v_nombre text;
begin
  if v_empresa is null or v_quien is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  select s.nombre into v_nombre from public.sedes s where s.id = p_sede and s.empresa_id = v_empresa;
  if v_nombre is null or not (public.tiene_permiso('conciliacion', p_sede, 'cargar') or public.tiene_permiso('conciliacion', p_sede, 'aprobar')) then
    raise exception 'Solo se cuadra la caja de una sede en la que se tiene permiso.' using errcode = '42501';
  end if;
  if p_fecha is null or p_fecha > v_hoy then
    raise exception 'La caja se cuadra de un día que ya empezó, no de uno futuro.' using errcode = 'CC009';
  end if;
  if p_contado is null or p_contado < 0 or p_contado > 100000000000 then
    raise exception 'Escribe el efectivo contado en pesos, sin signo.' using errcode = 'CC009';
  end if;
  if exists (select 1 from public.periodos p where p.sede_id = p_sede and p.modulo = 'conciliacion' and p.mes = to_char(p_fecha, 'YYYY-MM') and p.estado = 'cerrado') then
    raise exception 'El mes de ese día está cerrado para la sede.' using errcode = 'CC003';
  end if;
  select a.id into v_anterior from public.arqueos_caja a
    where a.empresa_id = v_empresa and a.sede_id = p_sede and a.fecha = p_fecha order by a.registrado_en desc limit 1;
  insert into public.arqueos_caja (empresa_id, sede_id, fecha, contado_centavos, nota, registrado_por, reemplaza)
  values (v_empresa, p_sede, p_fecha, p_contado, left(btrim(coalesce(p_nota, '')), 280), v_quien, v_anterior)
  returning id into v_id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, v_quien, 'caja.cuadrar', 'arqueos_caja', v_id::text, jsonb_build_object(
    'sede', v_nombre, 'fecha', p_fecha::text, 'efectivo_contado', (p_contado / 100)::text, 'corrige_otro_registro', v_anterior is not null));
  return jsonb_build_object('id', v_id, 'reemplaza', v_anterior);
end $$;

revoke all on function caja_cuadrar(uuid, date, bigint, text) from public, anon;
grant execute on function caja_cuadrar(uuid, date, bigint, text) to authenticated, service_role;

-- Cierra solas las excepciones de caja de un mes que el cierre de caja ya no da (la sede cuadró, el día tuvo ventas,
-- se corrigió el conteo o la forma de pago). p_sedes: las sedes recalculadas; p_vigentes: las llaves que siguen.
create function caja_cerrar_resueltas(p_periodo text, p_sedes uuid[], p_vigentes text[]) returns integer
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_x public.excepciones;
  v_cerradas integer := 0;
begin
  if v_empresa is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  for v_x in select x.* from public.excepciones x
    where x.empresa_id = v_empresa and x.modulo = 'conciliacion' and x.periodo = p_periodo and x.estado = 'abierta' and x.sede_id = any (p_sedes)
      and x.motivo in ('caja_sin_cuadrar', 'diferencia_de_efectivo', 'dia_sin_ventas', 'forma_de_pago_desconocida')
      and not (x.llave = any (coalesce(p_vigentes, '{}')))
    for update loop
    if not public.tiene_permiso('conciliacion', v_x.sede_id, 'aprobar') then continue; end if;
    update public.excepciones set estado = 'resuelta', resuelta_en = now(), resuelta_por = null where id = v_x.id;
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
    values (v_empresa, (select auth.uid()), 'caja.resuelta', 'excepciones', v_x.id::text, jsonb_build_object(
      'modulo', 'conciliacion', 'motivo', v_x.motivo, 'fecha', v_x.detalle ->> 'fecha', 'como', 'Se cerró sola: el cierre de caja ya no la da'));
    v_cerradas := v_cerradas + 1;
  end loop;
  return v_cerradas;
end $$;

revoke all on function caja_cerrar_resueltas(text, uuid[], text[]) from public, anon;
grant execute on function caja_cerrar_resueltas(text, uuid[], text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. Motivos nuevos de excepción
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
  'soporte_sin_datos', 'proveedor_sin_identificacion', 'valor_ilegible', 'soporte_repetido', 'soporte_periodo_cerrado',
  -- R6: ventas, caja y datáfonos
  'caja_sin_cuadrar', 'diferencia_de_efectivo', 'dia_sin_ventas', 'forma_de_pago_desconocida', 'datafono_distinto_a_ventas'
));

-- ---------------------------------------------------------------------------------------------
-- 5. El doble: las ventas de World Office POS
-- ---------------------------------------------------------------------------------------------

-- Lo que vendió World Office POS en las sedes que lo usan. Las rutas reales las listan (listarDocumentoVenta) y dan sus
-- renglones (getRenglonesByDocumentoEncabezado). `cuerpo` guarda los renglones (`reglones`) con id de producto, bodega
-- y centro de costo. Supuestos del doble: el código del documento, la propina como renglón y el terminal.
create table doble_wo.ventas_pos (
  id bigint primary key,
  tipo text not null,
  fecha date not null,
  numero bigint not null,
  prefijo text not null,
  terminal text not null default '',
  id_forma_pago bigint,
  valor_total numeric(18, 2) not null,
  cuerpo jsonb not null default '{}'::jsonb
);
alter table doble_wo.ventas_pos enable row level security;
revoke all on table doble_wo.ventas_pos from public, anon, authenticated;

create function doble_wo_ventas() returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', v.id, 'tipo', v.tipo, 'fecha', v.fecha, 'numero', v.numero, 'prefijo', v.prefijo, 'terminal', v.terminal,
      'idFormaPago', v.id_forma_pago, 'valorTotal', v.valor_total, 'reglones', coalesce(v.cuerpo -> 'reglones', '[]'::jsonb)) order by v.id), '[]'::jsonb)
    from doble_wo.ventas_pos v
  $$;
revoke all on function doble_wo_ventas() from public, anon, authenticated;
grant execute on function doble_wo_ventas() to service_role;
