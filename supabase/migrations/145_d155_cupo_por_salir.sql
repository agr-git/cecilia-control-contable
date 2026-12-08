-- D155 (A) · La proyección del cupo de World Office en /salida es la de la empresa, no la de lo que cada rol lee.
-- Antes (R35) la página contaba los documentos que la persona puede leer: la auxiliar, que no lee la nómina, veía
-- «quedan 48» donde la dueña y el contador veían 46 (#53). Esta función cuenta por sede, sin devolver filas, con las
-- mismas reglas que nucleo/cupo.ts (gastaCupo, esPorDigitar y proyeccionDelCupo); tests/cupo-por-rol.test.ts compara
-- las dos sobre la base sembrada. La auxiliar sigue sin leer la nómina: solo recibe cuántos documentos son.
--   · por_enviar: aprobado o en la cola, y gasta cupo;
--   · en_revision: en la bandeja, y gastaría al salir;
--   · por_digitar: sobrantes de inventario aprobados que nadie marcó «Ya lo digité en World Office» (no gastan);
--   · gasta: lo que todavía no descontó el cupo (lo en revisión y lo aprobado sin fila en la cola, #48).
-- No gasta: el gasto bancario (NB), el sobrante por digitar, la compra que World Office causó (llave «wo:») y el egreso
-- que World Office ya tiene (datos.ya_en_world_office). Solo la llaman los roles que ven /salida.
create function cupo_por_salir() returns table (sede_id uuid, por_enviar integer, en_revision integer, por_digitar integer, gasta integer)
  language sql stable security definer
  set search_path = ''
  as $$
    with docs as (
      select d.sede_id, d.estado, d.tipo_documento, d.llave_origen,
        coalesce(d.explicacion -> 'datos', '{}'::jsonb) as datos,
        exists (select 1 from public.cola_salida c where c.documento_id = d.id) as en_la_cola
      from public.documentos d
      where d.empresa_id = public.mi_empresa()
        and d.estado in ('aprobado', 'en_cola', 'en_revision')
        and public.mi_rol() in ('auxiliar', 'contador', 'dueno')
        and not exists (select 1 from public.sobrantes_digitados s where s.documento_id = d.id)
    ), clasificados as (
      select docs.*,
        (docs.tipo_documento = 'AI' and (
          docs.datos ->> 'ajuste' = 'sobrantes'
          or (coalesce(docs.datos ->> 'ajuste', '') <> 'faltantes'
              and jsonb_typeof(docs.datos -> 'diferencia_milesimas') = 'string'
              and docs.datos ->> 'diferencia_milesimas' like '-%'))) as es_por_digitar,
        (case jsonb_typeof(docs.datos -> 'ya_en_world_office')
          when 'string' then docs.datos ->> 'ya_en_world_office' <> ''
          when 'boolean' then (docs.datos ->> 'ya_en_world_office')::boolean
          when 'number' then (docs.datos ->> 'ya_en_world_office')::numeric <> 0
          when 'object' then true
          when 'array' then true
          else false end) as ya_en_wo
      from docs
    ), con_gasto as (
      select c.*, (c.tipo_documento <> 'NB' and not c.es_por_digitar and c.llave_origen not like 'wo:%' and not c.ya_en_wo) as gasta_cupo
      from clasificados c
    )
    select g.sede_id,
      (count(*) filter (where g.estado in ('aprobado', 'en_cola') and g.gasta_cupo))::int,
      (count(*) filter (where g.estado = 'en_revision' and g.gasta_cupo))::int,
      (count(*) filter (where g.estado in ('aprobado', 'en_cola') and g.es_por_digitar))::int,
      (count(*) filter (where g.gasta_cupo and (g.estado = 'en_revision' or (g.estado = 'aprobado' and not g.en_la_cola))))::int
    from con_gasto g
    where g.sede_id is not null
    group by g.sede_id
  $$;
revoke all on function cupo_por_salir() from public, anon;
grant execute on function cupo_por_salir() to authenticated, service_role;
