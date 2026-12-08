-- B5. Reportes: lo que un motor calcula y no es un asiento.
-- La sugerencia de compra por sede (planeación) y la comparación del inventario teórico contra el conteo
-- (inventarios) se guardan aquí para verlas en la pantalla genérica del módulo. No llevan líneas, no pasan por la
-- bandeja y nunca entran a la cola de salida: nada de esta tabla va a World Office.
-- Hay un reporte por módulo, sede y mes: calcular otra vez reemplaza al anterior.

create table reportes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid references sedes (id) on delete cascade, -- nula: de toda la empresa
  modulo clave_modulo not null,
  periodo mes_contable not null,
  titulo text not null,
  nota text not null default '', -- con qué se calculó: fechas de corte y parámetros
  filas jsonb not null default '[]'::jsonb check (jsonb_typeof(filas) = 'array'), -- cada fila, un objeto de textos
  generado_por uuid references perfiles (id) on delete set null,
  generado_en timestamptz not null default now(),
  unique nulls not distinct (empresa_id, modulo, sede_id, periodo)
);

alter table reportes enable row level security;
revoke all on table reportes from public, anon, authenticated;
grant all on table reportes to service_role;
-- Un reporte no se edita: se reemplaza entero.
grant select, insert, delete on table reportes to authenticated;

-- Lo lee quien ve el módulo en esa sede. Lo guarda y lo reemplaza quien carga o aprueba ahí, a su nombre.
create policy reportes_leer on reportes for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'ver'));
create policy reportes_guardar on reportes for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and generado_por = (select auth.uid())
    and (tiene_permiso(modulo, sede_id, 'cargar') or tiene_permiso(modulo, sede_id, 'aprobar')));
create policy reportes_reemplazar on reportes for delete to authenticated
  using (empresa_id = (select mi_empresa()) and (tiene_permiso(modulo, sede_id, 'cargar') or tiene_permiso(modulo, sede_id, 'aprobar')));

-- Guarda los reportes que devolvió un motor. Corre con la identidad de quien procesa: las políticas deciden.
-- Cada uno reemplaza al que hubiera para el mismo módulo, sede y mes, en la misma transacción.
create function ciclo_guardar_reportes(p_modulo text, p_reportes jsonb) returns integer
  language plpgsql
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_item jsonb;
  v_sede uuid;
  v_guardados integer := 0;
begin
  if v_empresa is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_reportes, '[]'::jsonb)) loop
    v_sede := nullif(v_item ->> 'sede_id', '')::uuid;
    delete from public.reportes r
      where r.empresa_id = v_empresa and r.modulo = p_modulo and r.sede_id is not distinct from v_sede and r.periodo = v_item ->> 'periodo';
    insert into public.reportes (empresa_id, sede_id, modulo, periodo, titulo, nota, filas, generado_por)
    values (v_empresa, v_sede, p_modulo, v_item ->> 'periodo', v_item ->> 'titulo', coalesce(v_item ->> 'nota', ''),
            coalesce(v_item -> 'filas', '[]'::jsonb), (select auth.uid()));
    v_guardados := v_guardados + 1;
  end loop;

  return v_guardados;
end $$;

revoke all on function ciclo_guardar_reportes(text, jsonb) from public, anon;
grant execute on function ciclo_guardar_reportes(text, jsonb) to authenticated, service_role;
