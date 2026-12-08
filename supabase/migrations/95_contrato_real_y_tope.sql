-- R1 · El contrato real de World Office y el tope de 100 documentos al mes (decisión 0005; docs/contrato-wo.md).
--   1. El espejo catalogo_wo guarda el id de World Office de cada cosa: los cuerpos reales piden id, no códigos.
--   2. El doble guarda lo que llega por las rutas reales, numera los documentos contables, tiene las compras de
--      octubre causadas desde la DIAN (y unas en «Error al crear» que ninguna ruta real lista) y su propio tope.
--   3. El tope de la plataforma: tope_wo por empresa y mes en hora de Bogotá. Se descuenta al entrar a la cola,
--      junto a la puerta 5; sin cupo, la cola rechaza con CC012. Lo devuelto por World Office devuelve su cupo.
-- Qué cuenta contra el tope es SUPUESTO: lo confirmado, lo incierto y lo que espera en la cola; no lo devuelto.

-- ---------------------------------------------------------------------------------------------
-- 1. Espejo del catálogo con el id de World Office
-- ---------------------------------------------------------------------------------------------

alter table catalogo_wo add column id_wo bigint;
alter table catalogo_wo drop constraint catalogo_wo_tipo_check;
alter table catalogo_wo add constraint catalogo_wo_tipo_check
  check (tipo in ('tercero', 'cuenta', 'centro_costo', 'bodega', 'tipo_documento', 'producto', 'prefijo', 'forma_pago'));
create unique index catalogo_wo_por_id_wo on catalogo_wo (empresa_id, tipo, id_wo) where id_wo is not null;

-- ---------------------------------------------------------------------------------------------
-- 2. Servidor doble
-- ---------------------------------------------------------------------------------------------

alter table doble_wo.catalogo add column id_wo bigint;
alter table doble_wo.catalogo drop constraint catalogo_tipo_check;
alter table doble_wo.catalogo add constraint catalogo_tipo_check
  check (tipo in ('tercero', 'cuenta', 'centro_costo', 'bodega', 'tipo_documento', 'producto', 'prefijo', 'forma_pago', 'empresa'));
-- Los terceros que crea el doble (crearTercero) toman su id de aquí.
create sequence doble_wo.terceros_nuevos start with 18001;
revoke all on sequence doble_wo.terceros_nuevos from public, anon, authenticated;

-- Lo que llega por crearDocContable, crearCompra y crearSalidaAlmacen. La llave de duplicados de la versión 1
-- (prefijo, número, empresa y tipo) ya no sirve: crearDocContable no trae número y el doble lo asigna.
alter table doble_wo.documentos drop constraint documentos_id_empresa_prefijo_numero_tipo_documento_key;
alter table doble_wo.documentos
  add column familia text not null default 'contable' check (familia in ('contable', 'compra', 'salida_almacen')),
  add column fecha date,
  add column concepto text not null default '',
  add column id_tercero bigint,
  add column prefijo_externo text,
  add column numero_externo text,
  add column valor_total numeric(18, 2) not null default 0,
  add column modificado_en timestamptz not null default now();
create unique index documentos_numero_por_tipo on doble_wo.documentos (familia, tipo_documento, numero);
-- DUPLICATE_KEY de crearCompra: el mismo tercero, prefijo externo y número externo (sobre qué campos aplica es supuesto).
create unique index documentos_externo on doble_wo.documentos (familia, id_tercero, prefijo_externo, numero_externo) where prefijo_externo is not null and numero_externo is not null;

-- Las compras de octubre que World Office causó solo desde la DIAN. Las que quedaron en «Error al crear» viven
-- aquí también, y ninguna ruta real las lista: solo /demo/reprocesarDian las pasa a causadas.
create table doble_wo.compras_dian (
  id bigint primary key,
  estado text not null check (estado in ('causada', 'error_al_crear')),
  fecha date not null,
  numero bigint not null,
  prefijo text not null,
  id_tercero bigint not null,
  valor_total numeric(18, 2) not null,
  concepto text not null,
  cufe text not null,
  cuerpo jsonb,
  creado_en timestamptz not null default now(),
  modificado_en timestamptz not null default now()
);

-- Cada escritura que World Office procesó, para su tope del mes.
create table doble_wo.escrituras (
  id bigint generated always as identity primary key,
  id_empresa integer not null,
  creada_en timestamptz not null default now()
);
create index escrituras_por_mes on doble_wo.escrituras (id_empresa, creada_en);

alter table doble_wo.compras_dian enable row level security;
alter table doble_wo.escrituras enable row level security;
revoke all on table doble_wo.compras_dian, doble_wo.escrituras from public, anon, authenticated;

-- Las funciones de la versión 1 del doble se reemplazan: hablaban el contrato inventado.
drop function doble_wo_terceros();
drop function doble_wo_guardar(integer, text, bigint, text, text, jsonb);
drop function doble_wo_crear_tercero(text, text, text);
drop function doble_wo_buscar(integer, text, bigint, text);
drop function doble_wo_editar_a_mano(integer, text, bigint, text, text);

-- El catálogo del doble, con el id de cada cosa: { tercero: [{ id, codigo, nombre, datos }], … }.
create or replace function doble_wo_catalogo() returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(jsonb_object_agg(t.tipo, t.filas), '{}'::jsonb)
    from (
      select c.tipo, jsonb_agg(jsonb_build_object('id', c.id_wo, 'codigo', c.codigo, 'nombre', c.nombre, 'datos', c.datos) order by c.id_wo nulls last, c.codigo) as filas
      from doble_wo.catalogo c group by c.tipo
    ) t
  $$;

-- Lo que listan las rutas reales de una familia: lo llegado por la API y, en compras, lo causado desde la DIAN.
create function doble_wo_registros(p_familia text) returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(jsonb_agg(r order by (r ->> 'id')::bigint), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', d.id, 'familia', d.familia, 'tipo', d.tipo_documento, 'numero', d.numero, 'prefijo', d.prefijo, 'fecha', d.fecha, 'concepto', d.concepto,
        'idTercero', d.id_tercero, 'prefijoExterno', d.prefijo_externo, 'numeroExterno', d.numero_externo, 'valorTotal', d.valor_total, 'modo', 'API',
        'creado', d.recibido_en, 'modificado', d.modificado_en, 'cufe', null, 'cuerpo', d.cuerpo) as r
      from doble_wo.documentos d where d.familia = p_familia
      union all
      select jsonb_build_object(
        'id', c.id, 'familia', 'compra', 'tipo', 'FC', 'numero', c.numero, 'prefijo', c.prefijo, 'fecha', c.fecha, 'concepto', c.concepto,
        'idTercero', c.id_tercero, 'prefijoExterno', null, 'numeroExterno', null, 'valorTotal', c.valor_total, 'modo', 'AUTOMATICO',
        'creado', c.creado_en, 'modificado', c.modificado_en, 'cufe', c.cufe, 'cuerpo', c.cuerpo)
      from doble_wo.compras_dian c where p_familia = 'compra' and c.estado = 'causada'
    ) x
  $$;

-- Guarda un documento llegado por la API. Si no trae número, el doble le da el siguiente de su tipo.
-- Devuelve el registro, o null si es un duplicado por número externo.
create function doble_wo_guardar(p_registro jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_familia text := p_registro ->> 'familia';
  v_tipo text := p_registro ->> 'tipo';
  v_numero bigint := nullif(p_registro ->> 'numero', '')::bigint;
  v_fila doble_wo.documentos;
begin
  perform pg_advisory_xact_lock(hashtext('doble_wo.numero:' || v_familia || ':' || v_tipo));
  if v_numero is null then
    select coalesce(max(d.numero), 0) + 1 into v_numero from doble_wo.documentos d where d.familia = v_familia and d.tipo_documento = v_tipo;
  end if;
  begin
    insert into doble_wo.documentos (id_empresa, prefijo, numero, tipo_documento, ruta, cuerpo, familia, fecha, concepto, id_tercero, prefijo_externo, numero_externo, valor_total)
    values (1, coalesce(p_registro ->> 'prefijo', ''), v_numero, v_tipo, v_familia, coalesce(p_registro -> 'cuerpo', 'null'::jsonb), v_familia,
            (p_registro ->> 'fecha')::date, coalesce(p_registro ->> 'concepto', ''), (p_registro ->> 'idTercero')::bigint,
            p_registro ->> 'prefijoExterno', p_registro ->> 'numeroExterno', coalesce((p_registro ->> 'valorTotal')::numeric, 0))
    returning * into v_fila;
  exception when unique_violation then
    return null;
  end;
  return jsonb_build_object(
    'id', v_fila.id, 'familia', v_fila.familia, 'tipo', v_fila.tipo_documento, 'numero', v_fila.numero, 'prefijo', v_fila.prefijo, 'fecha', v_fila.fecha,
    'concepto', v_fila.concepto, 'idTercero', v_fila.id_tercero, 'prefijoExterno', v_fila.prefijo_externo, 'numeroExterno', v_fila.numero_externo,
    'valorTotal', v_fila.valor_total, 'modo', 'API', 'creado', v_fila.recibido_en, 'modificado', v_fila.modificado_en, 'cufe', null, 'cuerpo', v_fila.cuerpo);
end $$;

-- editarCompra (compras de la API o causadas desde la DIAN) y la edición a mano simulada del demo.
create function doble_wo_editar(p_familia text, p_id bigint, p_concepto text, p_fecha date, p_cuerpo jsonb) returns boolean
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  update doble_wo.documentos d
    set concepto = coalesce(p_concepto, d.concepto), fecha = coalesce(p_fecha, d.fecha), cuerpo = coalesce(p_cuerpo, d.cuerpo),
        modificado_en = clock_timestamp(), editado_en = clock_timestamp()
    where d.familia = p_familia and d.id = p_id;
  if found then return true; end if;
  if p_familia = 'compra' then
    update doble_wo.compras_dian c
      set concepto = coalesce(p_concepto, c.concepto), fecha = coalesce(p_fecha, c.fecha), cuerpo = coalesce(p_cuerpo, c.cuerpo), modificado_en = clock_timestamp()
      where c.id = p_id and c.estado = 'causada';
    return found;
  end if;
  return false;
end $$;

create function doble_wo_borrar(p_familia text, p_id bigint) returns boolean
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  delete from doble_wo.documentos d where d.familia = p_familia and d.id = p_id;
  return found;
end $$;

create function doble_wo_reprocesar_dian(p_id bigint) returns boolean
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  update doble_wo.compras_dian c set estado = 'causada', creado_en = now(), modificado_en = now() where c.id = p_id and c.estado = 'error_al_crear';
  return found;
end $$;

-- Devuelve el id nuevo, o null si ya existía un tercero con esa identificación.
create function doble_wo_nuevo_tercero(p_identificacion text, p_nombre text) returns bigint
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_id bigint;
begin
  if exists (select 1 from doble_wo.catalogo c where c.tipo = 'tercero' and c.codigo = p_identificacion) then return null; end if;
  v_id := nextval('doble_wo.terceros_nuevos');
  insert into doble_wo.catalogo (tipo, codigo, nombre, datos, id_wo) values ('tercero', p_identificacion, p_nombre, '{}'::jsonb, v_id)
  on conflict (tipo, codigo) do nothing;
  if not found then return null; end if;
  return v_id;
end $$;

-- Cuenta una escritura del mes en hora de Bogotá contra el tope del doble (100). false: no queda cupo.
create function doble_wo_escribir(p_id_empresa integer) returns boolean
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_usadas integer;
begin
  perform pg_advisory_xact_lock(hashtext('doble_wo.tope:' || p_id_empresa::text));
  select count(*) into v_usadas from doble_wo.escrituras e
    where e.id_empresa = p_id_empresa and public.periodo_de(e.creada_en) = public.periodo_de(now());
  if v_usadas >= 100 then return false; end if;
  insert into doble_wo.escrituras (id_empresa) values (p_id_empresa);
  return true;
end $$;

revoke all on function doble_wo_catalogo(), doble_wo_registros(text), doble_wo_guardar(jsonb), doble_wo_editar(text, bigint, text, date, jsonb),
  doble_wo_borrar(text, bigint), doble_wo_reprocesar_dian(bigint), doble_wo_nuevo_tercero(text, text), doble_wo_escribir(integer) from public, anon, authenticated;
grant execute on function doble_wo_catalogo(), doble_wo_registros(text), doble_wo_guardar(jsonb), doble_wo_editar(text, bigint, text, date, jsonb),
  doble_wo_borrar(text, bigint), doble_wo_reprocesar_dian(bigint), doble_wo_nuevo_tercero(text, text), doble_wo_escribir(integer) to service_role;

-- ---------------------------------------------------------------------------------------------
-- 3. El tope de la plataforma (prohibición 11)
-- ---------------------------------------------------------------------------------------------

create table tope_wo (
  empresa_id uuid not null references empresas (id) on delete cascade,
  periodo mes_contable not null, -- el mes en hora de Bogotá en que el documento entró a la cola
  usados integer not null default 0 check (usados >= 0),
  limite integer not null check (limite >= 0),
  actualizado_en timestamptz not null default now(),
  primary key (empresa_id, periodo)
);
alter table tope_wo enable row level security;
revoke all on table tope_wo from anon;
grant all on table tope_wo to service_role;
grant select on table tope_wo to authenticated;
create policy tope_leer on tope_wo for select to authenticated using (empresa_id = (select mi_empresa()));

-- De qué mes descontó cada fila de la cola, y si ya devolvió su cupo.
alter table cola_salida
  add column cupo_periodo mes_contable,
  add column cupo_devuelto boolean not null default false;

-- El límite que rige en un instante: el parámetro wo.tope_documentos_mes con vigencia (rige la fila de mayor
-- vigente_desde que no pase del día en Bogotá). Sin parámetro, 100.
create function tope_limite(p_empresa uuid, p_instante timestamptz default now()) returns integer
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce((
      select p.valor::integer from public.parametros p
      where p.empresa_id = p_empresa and p.clave = 'wo.tope_documentos_mes' and p.valor ~ '^\d+$'
        and p.vigente_desde <= (p_instante at time zone 'America/Bogota')::date
      order by p.vigente_desde desc limit 1), 100)
  $$;

-- Descuenta un documento del cupo del mes de `p_instante` en hora de Bogotá y devuelve ese mes.
-- Sin cupo, falla con CC012 y no descuenta nada.
create function tope_descontar(p_empresa uuid, p_instante timestamptz default now()) returns text
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_periodo text := public.periodo_de(p_instante);
  v_limite integer := public.tope_limite(p_empresa, p_instante);
  v_usados integer;
begin
  insert into public.tope_wo (empresa_id, periodo, usados, limite) values (p_empresa, v_periodo, 0, v_limite)
    on conflict (empresa_id, periodo) do nothing;
  update public.tope_wo t set usados = t.usados + 1, limite = v_limite, actualizado_en = now()
    where t.empresa_id = p_empresa and t.periodo = v_periodo and t.usados < v_limite
    returning t.usados into v_usados;
  if v_usados is null then
    raise exception 'Se acabó el cupo de documentos de World Office de este mes (% de %): espera al mes siguiente o hazlo a mano con el archivo.', v_limite, v_limite
      using errcode = 'CC012';
  end if;
  return v_periodo;
end $$;

-- Devuelve un cupo al mes del que salió.
create function tope_devolver(p_empresa uuid, p_periodo text) returns void
  language sql security definer
  set search_path = ''
  as $$
    update public.tope_wo t set usados = greatest(t.usados - 1, 0), actualizado_en = now() where t.empresa_id = p_empresa and t.periodo = p_periodo
  $$;

revoke all on function tope_limite(uuid, timestamptz), tope_descontar(uuid, timestamptz), tope_devolver(uuid, text) from public, anon;
grant execute on function tope_limite(uuid, timestamptz) to authenticated, service_role;
grant execute on function tope_descontar(uuid, timestamptz), tope_devolver(uuid, text) to service_role;

-- Junto a la puerta 5: toda fila que entra a la cola, por la función del ciclo o por la API, descuenta su cupo.
-- Corre después de cola_con_aprobacion (los disparadores van en orden alfabético): sin aprobación no descuenta.
create function cola_cuenta_cupo() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  new.cupo_periodo := public.tope_descontar(new.empresa_id, now());
  new.cupo_devuelto := false;
  return new;
end $$;
create trigger cola_cuenta_cupo before insert on cola_salida
  for each row execute function cola_cuenta_cupo();

-- Lo devuelto por World Office devuelve su cupo (supuesto: World Office no lo contó).
create function cola_devuelve_cupo() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
begin
  if new.estado = 'rechazado' and old.estado <> 'rechazado' and not new.cupo_devuelto and new.cupo_periodo is not null then
    perform public.tope_devolver(new.empresa_id, new.cupo_periodo);
    new.cupo_devuelto := true;
  end if;
  return new;
end $$;
create trigger cola_devuelve_cupo before update of estado on cola_salida
  for each row execute function cola_devuelve_cupo();

-- Un sin confirmar que World Office no tenía tampoco lo contó: al saberlo, su intento devuelve el cupo, y el
-- reenvío descuenta otra vez al entrar a la cola.
create function verificacion_devuelve_cupo() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_cola public.cola_salida;
begin
  if new.resultado <> 'no_existe' then return new; end if;
  select c.* into v_cola from public.cola_salida c
    where c.documento_id = new.documento_id and c.version = new.version and c.estado = 'incierto' and not c.cupo_devuelto and c.cupo_periodo is not null
    order by c.intento desc limit 1 for update;
  if found then
    perform public.tope_devolver(v_cola.empresa_id, v_cola.cupo_periodo);
    update public.cola_salida set cupo_devuelto = true where id = v_cola.id;
  end if;
  return new;
end $$;
create trigger verificacion_devuelve_cupo after insert on verificaciones_wo
  for each row execute function verificacion_devuelve_cupo();

-- Lo que muestra /salida: los usados y el límite del mes en curso, en hora de Bogotá.
create function tope_del_mes() returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select jsonb_build_object(
      'periodo', public.periodo_de(now()),
      'usados', coalesce((select t.usados from public.tope_wo t where t.empresa_id = public.mi_empresa() and t.periodo = public.periodo_de(now())), 0),
      'limite', public.tope_limite(public.mi_empresa(), now()))
  $$;
revoke all on function tope_del_mes() from public, anon;
grant execute on function tope_del_mes() to authenticated, service_role;
