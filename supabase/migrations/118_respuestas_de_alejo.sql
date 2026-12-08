-- Encargo del 25/11/2026: lo que Alejo respondió el 24/11 (D92, D95) y los dos huecos de R17. Aditiva: columnas
-- nuevas con su valor por omisión, funciones nuevas y funciones reemplazadas con la misma firma; no borra datos.
-- Pruebas: tests/respuestas-alejo.test.ts (en transacciones que se deshacen).
--   1. D92 · el aviso del enlace de la dueña: quien puso una contraseña nueva con un enlace que copió la dueña lo ve
--      en su próximo ingreso, una vez, y queda en la bitácora.
--   2. D95 · la sede ve cuánto falta al cuadrar la caja; un segundo conteo del mismo día queda marcado y la auxiliar
--      lo ve (motivo «caja_contada_otra_vez»).
--   3. R17 · «Completar N soportes» en «Te falta hoy», y el archivo con error dice cuál fue el error.

-- ---------------------------------------------------------------------------------------------
-- 1. D92 · El aviso del enlace de la dueña
-- ---------------------------------------------------------------------------------------------

-- aviso_cambio_en: el ingreso en que se le mostró a la persona (el siguiente al que hizo el enlace).
-- aviso_cambio_visto_en: cuando dijo «Entendido», o el ingreso siguiente si no lo dijo: el aviso sale una vez.
alter table enlaces_de_acceso add column aviso_cambio_en timestamptz;
alter table enlaces_de_acceso add column aviso_cambio_visto_en timestamptz;
grant select (aviso_cambio_en, aviso_cambio_visto_en) on table enlaces_de_acceso to authenticated;

-- Lo llama el servidor justo después de cada ingreso, con la sesión de la persona. p_por_enlace: si este ingreso lo
-- hizo un enlace (entonces el enlace recién usado no se avisa todavía: quien lo usó pudo no ser la persona).
-- Cierra el aviso que ya salió en un ingreso anterior y enciende el de los enlaces de contraseña que copió la dueña
-- (otra persona) y se usaron antes de este ingreso. Devuelve cuántos encendió.
create function aviso_de_enlace_al_entrar(p_por_enlace boolean default false) returns integer
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_yo uuid := (select auth.uid());
  v_ultimo timestamptz;
  v_e public.enlaces_de_acceso;
  v_n integer := 0;
begin
  if v_yo is null or public.en_vista() then
    return 0;
  end if;
  update public.enlaces_de_acceso e set aviso_cambio_visto_en = now()
    where e.perfil_id = v_yo and e.aviso_cambio_en is not null and e.aviso_cambio_visto_en is null;
  select max(e.usado_en) into v_ultimo from public.enlaces_de_acceso e where e.perfil_id = v_yo;
  for v_e in
    select e.* from public.enlaces_de_acceso e
    join public.perfiles autor on autor.id = e.creado_por and autor.rol = 'dueno'
    where e.perfil_id = v_yo and e.tipo = 'contrasena' and e.usado_en is not null and e.creado_por <> v_yo
      and e.aviso_cambio_en is null
      and (not coalesce(p_por_enlace, false) or e.usado_en < v_ultimo)
    for update of e
  loop
    update public.enlaces_de_acceso set aviso_cambio_en = now() where id = v_e.id;
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
    values (v_e.empresa_id, v_yo, 'enlace.avisar', 'enlaces_de_acceso', v_e.id::text, jsonb_build_object(
      'tipo', v_e.tipo, 'copiado_por', public.nombre_en_la_empresa(v_e.creado_por), 'usado_en', v_e.usado_en));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- El aviso encendido y sin ver, de la persona que mira (en la vista como otra persona, ninguno).
create function mi_aviso_de_enlace() returns table (enlace_id uuid, usado_en timestamptz, quien text)
  language sql stable security definer
  set search_path = ''
  as $$
    select e.id, e.usado_en, coalesce(autor.nombre || ' (dueña)', '')
    from public.enlaces_de_acceso e
    left join public.perfiles autor on autor.id = e.creado_por
    where e.perfil_id = (select auth.uid()) and not public.en_vista()
      and e.aviso_cambio_en is not null and e.aviso_cambio_visto_en is null
    order by e.usado_en desc
  $$;

-- «Entendido»: solo la persona a la que se le cambió la contraseña.
create function aviso_de_enlace_visto(p_enlace uuid) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_e public.enlaces_de_acceso;
begin
  if (select auth.uid()) is null or public.en_vista() then
    return;
  end if;
  update public.enlaces_de_acceso e set aviso_cambio_visto_en = now()
    where e.id = p_enlace and e.perfil_id = (select auth.uid()) and e.aviso_cambio_en is not null and e.aviso_cambio_visto_en is null
    returning * into v_e;
  if v_e.id is not null then
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
    values (v_e.empresa_id, (select auth.uid()), 'enlace.aviso_visto', 'enlaces_de_acceso', v_e.id::text, jsonb_build_object('tipo', v_e.tipo));
  end if;
end $$;

revoke all on function aviso_de_enlace_al_entrar(boolean), mi_aviso_de_enlace(), aviso_de_enlace_visto(uuid) from public, anon;
grant execute on function aviso_de_enlace_al_entrar(boolean), mi_aviso_de_enlace(), aviso_de_enlace_visto(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 2. D95 · El segundo conteo de la caja
-- ---------------------------------------------------------------------------------------------

-- Desde D95 la sede ve cuánto falta al guardar: todo conteo que corrige otro del mismo día vino después de verlo.
alter table arqueos_caja add column despues_de_ver_la_diferencia boolean not null default false;

-- Igual que en la 100, más la marca (en la fila, en la respuesta y en la bitácora). La firma no cambia.
create or replace function caja_cuadrar(p_sede uuid, p_fecha date, p_contado bigint, p_nota text) returns jsonb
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
  insert into public.arqueos_caja (empresa_id, sede_id, fecha, contado_centavos, nota, registrado_por, reemplaza, despues_de_ver_la_diferencia)
  values (v_empresa, p_sede, p_fecha, p_contado, left(btrim(coalesce(p_nota, '')), 280), v_quien, v_anterior, v_anterior is not null)
  returning id into v_id;
  insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
  values (v_empresa, v_quien, 'caja.cuadrar', 'arqueos_caja', v_id::text, jsonb_build_object(
    'sede', v_nombre, 'fecha', p_fecha::text, 'efectivo_contado', (p_contado / 100)::text, 'corrige_otro_registro', v_anterior is not null,
    'despues_de_ver_la_diferencia', v_anterior is not null));
  return jsonb_build_object('id', v_id, 'reemplaza', v_anterior, 'despues_de_ver_la_diferencia', v_anterior is not null);
end $$;

-- El motivo nuevo de la lista cerrada (la lista entera de la 100, más uno).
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
  'caja_sin_cuadrar', 'diferencia_de_efectivo', 'dia_sin_ventas', 'forma_de_pago_desconocida', 'datafono_distinto_a_ventas',
  -- D95: la caja contada otra vez después de ver la diferencia
  'caja_contada_otra_vez'
));

-- Igual que en la 100, con el motivo nuevo entre los que el cierre de caja cierra solos.
create or replace function caja_cerrar_resueltas(p_periodo text, p_sedes uuid[], p_vigentes text[]) returns integer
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
      and x.motivo in ('caja_sin_cuadrar', 'diferencia_de_efectivo', 'dia_sin_ventas', 'forma_de_pago_desconocida', 'caja_contada_otra_vez')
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

-- ---------------------------------------------------------------------------------------------
-- 3. R17 · Los soportes por completar y la razón del archivo con error
-- ---------------------------------------------------------------------------------------------

-- Por qué una fuente quedó con error: la razón y el motivo de su excepción abierta más reciente (las mismas filas
-- que la persona puede leer: es de invocador).
create function error_de_la_fuente(p_fuente uuid) returns jsonb
  language sql stable
  set search_path = ''
  as $$
    select jsonb_build_object('razon', coalesce(x.detalle ->> 'razon', ''), 'motivo', x.motivo)
    from public.excepciones x
    where x.fuente_id = p_fuente and x.estado = 'abierta'
    order by x.creada_en desc
    limit 1
  $$;
revoke all on function error_de_la_fuente(uuid) from public, anon;
grant execute on function error_de_la_fuente(uuid) to authenticated, service_role;

-- Igual que en la 108, más: los soportes de la sede que subió la persona y siguen «por completar» (sin un traspaso
-- abierto: lo devuelto ya sale como traspaso), y la razón del archivo con error.
create or replace function te_falta_hoy(p_hoy date default null)
  returns table (tipo text, objeto text, objeto_id uuid, sede_id uuid, fecha date, creado_en timestamptz, detalle jsonb)
  language sql stable
  set search_path = ''
  as $$
    with yo as (
      select p.id, p.sede_id, p.empresa_id, coalesce(p_hoy, (now() at time zone 'America/Bogota')::date) as hoy
      from public.mi_perfil() p where p.rol = 'colaborador'
    ),
    desde as (
      select yo.*, coalesce(
        (select to_date(min(pe.mes), 'YYYY-MM') from public.periodos pe where pe.sede_id = yo.sede_id and pe.modulo = 'conciliacion' and pe.estado = 'abierto'),
        date_trunc('month', yo.hoy)::date) as inicio
      from yo
    )
    select 'traspaso', t.objeto, t.objeto_id, t.sede_id, null::date, t.creado_en,
      jsonb_build_object('traspaso', t.id, 'tipo', t.tipo, 'de', t.de_perfil, 'de_nombre', public.nombre_en_la_empresa(t.de_perfil), 'motivo', t.motivo, 'nota', t.nota)
    from public.traspasos t, yo
    where t.empresa_id = yo.empresa_id and t.estado = 'abierto' and t.para_perfil = yo.id
    union all
    select 'archivo_con_error', 'fuente', f.id, f.sede_id, null, f.cargada_en,
      jsonb_build_object('nombre', f.nombre, 'modulo', f.modulo, 'periodo', f.periodo) || coalesce(public.error_de_la_fuente(f.id), '{}'::jsonb)
    from public.fuentes f, yo
    where f.empresa_id = yo.empresa_id and f.sede_id = yo.sede_id and f.estado = 'con_error'
    union all
    select 'compra_por_confirmar', 'documento', d.id, d.sede_id, d.fecha, d.creado_en, jsonb_build_object('tercero', d.tercero, 'id_wo', substring(d.llave_origen from 4))
    from public.documentos d, yo
    where d.empresa_id = yo.empresa_id and d.sede_id = yo.sede_id and d.modulo = 'compras' and d.tipo_documento = 'FC' and d.llave_origen like 'wo:%'
      and d.estado not in ('descartado', 'reversado')
      and not exists (select 1 from public.recibos_bien r where r.empresa_id = d.empresa_id and r.id_wo = substring(d.llave_origen from 4)::bigint
                        and r.deshecho_en is null and r.reemplazado_por is null)
    union all
    select 'caja_sin_cuadrar', 'dia', null, desde.sede_id, dia::date, null, '{}'::jsonb
    from desde, generate_series(desde.inicio, desde.hoy - 1, interval '1 day') as dia
    where not exists (select 1 from public.arqueos_caja a where a.sede_id = desde.sede_id and a.fecha = dia::date)
    union all
    select 'pregunta', 'documento', q.documento_id, null, null, q.creado_en, jsonb_build_object('comentario', q.id, 'de', q.autor, 'de_nombre', public.nombre_en_la_empresa(q.autor), 'texto', q.texto)
    from public.preguntas_sin_responder() q, yo
    where q.para = yo.id
    union all
    select 'novedad_con_pregunta', 'novedad', n.id, n.sede_id, n.fecha, n.revisada_en, jsonb_build_object('pregunta', n.pregunta, 'tipo', n.tipo)
    from public.novedades_nomina n, yo
    where n.empresa_id = yo.empresa_id and n.sede_id = yo.sede_id and n.estado = 'con_pregunta'
    union all
    select 'soporte_por_completar', 'soporte', s.id, s.sede_id, (s.cargado_en at time zone 'America/Bogota')::date, s.cargado_en,
      jsonb_build_object('concepto', coalesce(s.datos ->> 'concepto', ''))
    from public.soportes s, yo
    where s.empresa_id = yo.empresa_id and s.sede_id = yo.sede_id and s.origen = 'sede' and s.cargado_por = yo.id and s.estado = 'por_completar'
      and not exists (select 1 from public.traspasos t where t.objeto = 'soporte' and t.objeto_id = s.id and t.estado = 'abierto')
  $$;

-- Igual que en la 116, más la razón del archivo con error.
create or replace function lo_que_mande(p_desde date)
  returns table (objeto text, objeto_id uuid, sede_id uuid, cuando timestamptz, estado text, detalle jsonb, traspaso jsonb)
  language sql stable
  set search_path = ''
  as $$
    with yo as (select public.quien_mira() as id, public.mi_empresa() as empresa, (p_desde::timestamp at time zone 'America/Bogota') as desde),
    mio as (
      select 'soporte' as objeto, s.id, s.sede_id, s.cargado_en as cuando, s.estado, jsonb_build_object('concepto', s.datos ->> 'concepto') as detalle
      from public.soportes s, yo where s.empresa_id = yo.empresa and s.cargado_por = yo.id and s.cargado_en >= yo.desde
      union all
      select 'fuente', f.id, f.sede_id, f.cargada_en, f.estado,
        jsonb_build_object('nombre', f.nombre, 'modulo', f.modulo) || case when f.estado = 'con_error' then coalesce(public.error_de_la_fuente(f.id), '{}'::jsonb) else '{}'::jsonb end
      from public.fuentes f, yo where f.empresa_id = yo.empresa and f.cargada_por = yo.id and f.cargada_en >= yo.desde
      union all
      select 'recibo', r.id, r.sede_id, r.registrado_en, r.como, jsonb_build_object('id_wo', r.id_wo)
      from public.recibos_bien r, yo where r.empresa_id = yo.empresa and r.registrado_por = yo.id and r.registrado_en >= yo.desde
        and r.como = 'distinto' and r.deshecho_en is null and r.reemplazado_por is null
      union all
      select 'caja', a.id, a.sede_id, a.registrado_en, 'cuadrada', jsonb_build_object('fecha', a.fecha)
      from public.arqueos_caja a, yo where a.empresa_id = yo.empresa and a.registrado_por = yo.id and a.registrado_en >= yo.desde
      union all
      select 'novedad', n.id, n.sede_id, n.reportada_en, n.estado, jsonb_build_object('tipo', n.tipo, 'fecha', n.fecha)
      from public.novedades_nomina n, yo where n.empresa_id = yo.empresa and n.reportada_por = yo.id and n.reportada_en >= yo.desde
    )
    select m.objeto, m.id, m.sede_id, m.cuando, m.estado, m.detalle,
      (select jsonb_build_object('tipo', t.tipo, 'de', t.de_perfil, 'de_nombre', public.nombre_en_la_empresa(t.de_perfil), 'para', t.para_perfil, 'para_nombre', public.nombre_en_la_empresa(t.para_perfil), 'para_rol', t.para_rol, 'motivo', t.motivo)
       from public.traspasos t where t.objeto = m.objeto and t.objeto_id = m.id and t.estado = 'abierto')
    from mio m
    order by m.cuando desc
  $$;

-- Igual que en la 106, más: quien subió un soporte de su sede lo completa mientras siga «por completar» (R17: la
-- maqueta de Brayan, «Completar 2 soportes»). Los datos que no se escriben no se borran: eso lo cuida el servidor.
create or replace function soporte_completar(p_soporte uuid, p_sede uuid, p_datos jsonb, p_origenes jsonb, p_validacion jsonb) returns jsonb
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.soporte_exigir_sesion();
  v_fila public.soportes;
  v_col record;
  v_sede uuid;
  v_devuelto boolean;
  v_propio boolean;
begin
  select s.* into v_fila from public.soportes s where s.id = p_soporte and s.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró ese soporte.' using errcode = '42501';
  end if;
  v_sede := coalesce(p_sede, v_fila.sede_id);
  v_devuelto := v_sede is not distinct from v_fila.sede_id and exists (
    select 1 from public.traspasos t where t.objeto = 'soporte' and t.objeto_id = v_fila.id and t.estado = 'abierto'
      and t.tipo = 'devolver_a_la_sede' and t.para_perfil = (select auth.uid()));
  v_propio := v_sede is not distinct from v_fila.sede_id and v_fila.origen = 'sede' and v_fila.cargado_por = (select auth.uid())
    and v_fila.estado = 'por_completar' and public.tiene_permiso('compras', v_fila.sede_id, 'cargar');
  if v_sede is null or not (v_devuelto or v_propio or public.tiene_permiso('compras', v_sede, 'aprobar')) then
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
  if v_devuelto then
    perform public.traspasos_resolver_objeto('soporte', v_fila.id, 'completado');
  end if;
  perform public.soporte_anotar('soporte.completar', v_fila);
  return jsonb_build_object('id', v_fila.id, 'estado', v_fila.estado);
end $$;
