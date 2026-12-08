-- R25 · El doble de World Office y los gastos bancarios que causa su conciliación (tasks/r25-…; decisión 0005 §a; 6e).
-- World Office concilia el extracto y causa solo la cuota de manejo, las comisiones y el 4×1000. El doble guarda esos
-- documentos contables aparte de lo que llega por la API (como las compras causadas desde la DIAN) y los lista por la
-- ruta real listarDocContable, como generados por World Office (modo AUTOMATICO, supuesto). Qué líneas del extracto
-- concilió no tiene ruta en la especificación: lo devuelve una función que solo usa /demo/conciliacionBancaria.
-- Lo siembra `pnpm sembrar` desde el simulador (simulador/bancos.ts); no cuenta contra el tope (no llegó por la API).

create table doble_wo.contables_causados (
  id bigint primary key,
  tipo text not null,
  fecha date not null,
  numero bigint not null,
  prefijo text not null default '',
  id_tercero bigint not null,
  valor_total numeric(18, 2) not null,
  concepto text not null,
  cuerpo jsonb not null default '{}'::jsonb, -- documentoTipo y asientos, como los de crearDocContable
  conciliado jsonb not null default '[]'::jsonb, -- [{ fecha, descripcion, valor }] del extracto (solo /demo/)
  creado_en timestamptz not null default now()
);
alter table doble_wo.contables_causados enable row level security;
revoke all on table doble_wo.contables_causados from public, anon, authenticated;

create or replace function doble_wo_registros(p_familia text) returns jsonb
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
        'id', c.id, 'familia', 'compra', 'tipo', coalesce(c.cuerpo ->> 'tipo', c.cuerpo ->> 'documentoTipo', 'FC'), 'numero', c.numero, 'prefijo', c.prefijo, 'fecha', c.fecha,
        'concepto', c.concepto, 'idTercero', c.id_tercero, 'prefijoExterno', c.cuerpo ->> 'prefijoExterno', 'numeroExterno', c.cuerpo ->> 'numeroExterno',
        'valorTotal', c.valor_total, 'modo', 'AUTOMATICO', 'creado', c.creado_en, 'modificado', c.modificado_en, 'cufe', c.cufe, 'cuerpo', c.cuerpo)
      from doble_wo.compras_dian c where p_familia = 'compra' and c.estado = 'causada'
      union all
      select jsonb_build_object(
        'id', k.id, 'familia', 'contable', 'tipo', k.tipo, 'numero', k.numero, 'prefijo', k.prefijo, 'fecha', k.fecha, 'concepto', k.concepto,
        'idTercero', k.id_tercero, 'prefijoExterno', null, 'numeroExterno', null, 'valorTotal', k.valor_total, 'modo', 'AUTOMATICO',
        'creado', k.creado_en, 'modificado', k.creado_en, 'cufe', null, 'cuerpo', k.cuerpo)
      from doble_wo.contables_causados k where p_familia = 'contable'
    ) x
  $$;

-- Solo para /demo/conciliacionBancaria: las líneas del extracto que World Office concilió, con su documento.
create function doble_wo_conciliacion_bancaria() returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(jsonb_agg(jsonb_build_object('documentoId', k.id, 'fecha', l ->> 'fecha', 'descripcion', l ->> 'descripcion', 'valor', (l ->> 'valor')::numeric)
      order by k.id, l ->> 'fecha', l ->> 'descripcion'), '[]'::jsonb)
    from doble_wo.contables_causados k cross join lateral jsonb_array_elements(k.conciliado) l
  $$;
revoke all on function doble_wo_conciliacion_bancaria() from public, anon, authenticated;
grant execute on function doble_wo_conciliacion_bancaria() to service_role;
