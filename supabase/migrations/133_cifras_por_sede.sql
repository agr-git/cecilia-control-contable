-- R28 · Las cifras del mes de cada sede para el inicio de la dueña (tasks/r28-cifras-por-sede-y-textos-de-limites.md).
-- Una sola lectura: lo que ya está en la base, en centavos, sumado por sede, rubro y día. El día deja que
-- nucleo/panel.ts (cifrasPorSede) no cuente nada desde que una sede deja de operar (R27). Corre con la sesión de quien
-- mira (security invoker): cada fila pasa por las políticas de ventas_pos y documentos.
--
-- Rubros [S] (D140):
--   ventas   la base de las ventas del POS (sin impuesto al consumo ni propina), la misma base del ICA;
--   compras  los documentos de Compras de la sede (facturas causadas por World Office, documento soporte y nota de
--            los soportes), menos las notas crédito de compra (tipo_wo = NCC); sin descartados, devueltos ni reversos;
--   nomina   el comprobante de nómina de la sede, con el mismo filtro;
--   ica      lo causado en Impuestos para la sede, con el mismo filtro;
--   enviados los documentos de la sede y el mes que World Office recibió por la cola (confirmados).

create index documentos_del_mes on documentos (empresa_id, periodo, modulo);

create function cifras_por_sede(p_mes text)
  returns table (sede_id uuid, rubro text, fecha date, centavos bigint, documentos integer)
  language sql stable security invoker
  set search_path = ''
  as $$
    with mes as (select to_date(p_mes || '-01', 'YYYY-MM-DD') as desde)
    select v.sede_id, 'ventas'::text, v.fecha, sum(v.base_centavos)::bigint, count(*)::int
      from public.ventas_pos v, mes
     where v.empresa_id = public.mi_empresa() and v.sede_id is not null
       and v.fecha >= mes.desde and v.fecha < (mes.desde + interval '1 month')::date
     group by v.sede_id, v.fecha
    union all
    select d.sede_id,
           case d.modulo when 'compras' then 'compras' when 'nomina' then 'nomina' else 'ica' end,
           d.fecha,
           sum(case when d.explicacion -> 'datos' ->> 'tipo_wo' = 'NCC' then -d.total_centavos else d.total_centavos end)::bigint,
           count(*)::int
      from public.documentos d
     where d.empresa_id = public.mi_empresa() and d.periodo = p_mes
       and d.modulo in ('compras', 'nomina', 'impuestos')
       and d.estado not in ('descartado', 'rechazado', 'reversado') and d.reversa_a is null
     group by d.sede_id, d.modulo, d.fecha
    union all
    select d.sede_id, 'enviados'::text, d.fecha, sum(d.total_centavos)::bigint, count(*)::int
      from public.documentos d
     where d.empresa_id = public.mi_empresa() and d.periodo = p_mes
       and exists (select 1 from public.cola_salida c where c.documento_id = d.id and c.estado = 'confirmado')
     group by d.sede_id, d.fecha
  $$;
revoke all on function cifras_por_sede(text) from public, anon;
grant execute on function cifras_por_sede(text) to authenticated, service_role;
