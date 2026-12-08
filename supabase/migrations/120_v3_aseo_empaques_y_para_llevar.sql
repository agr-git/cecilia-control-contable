-- R24 · Modelo de la v3, parte 1: inventario (tasks/r24-modelo-y-siembra-personas-inventario-nomina.md; D118 [S]).
--   1. La clase de cada producto del catálogo: materia prima, aseo o empaque. Vive en datos (como el resto del espejo de
--      World Office); la columna la expone, la base comprueba sus valores y sirve para filtrar.
--   2. El conteo de aseo y empaques de fin de mes de la historia, por sede y producto, con lo que entró ese mes. El mes
--      en curso llega en el archivo de conteo de la sede (fuentes); esta tabla guarda los meses ya trabajados. La lee
--      quien ve inventarios de la sede; solo la escribe la siembra (y R34, si lo necesita, por una función).
--   3. La venta para llevar: cada renglón de ventas_pos puede traer «para_llevar» (cuántos de ese plato); la venta se
--      marca sola si alguno lo trae. Qué empaque consume cada plato está en el catálogo (datos.empaques).
-- Todo dato es supuesto [S] hasta que Cecilia diga cómo los tiene parametrizados en World Office.

alter table catalogo_wo
  add column clase_producto text generated always as (case when tipo = 'producto' then datos->>'clase_producto' end) stored,
  add constraint catalogo_clase_producto_valida check (clase_producto is null or clase_producto in ('materia_prima', 'aseo', 'empaque'));
create index catalogo_por_clase_de_producto on catalogo_wo (empresa_id, clase_producto) where clase_producto is not null;

create table conteos_inventario (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid not null references sedes (id) on delete cascade,
  periodo mes_contable not null,
  fecha date not null,
  producto text not null, -- el código del catálogo
  clase text not null check (clase in ('materia_prima', 'aseo', 'empaque')),
  cantidad_milesimas bigint not null check (cantidad_milesimas >= 0), -- milésimas de la unidad de compra
  entradas_milesimas bigint check (entradas_milesimas is null or entradas_milesimas >= 0), -- lo que entró por compras en el mes [S]
  unidad text not null,
  contado_por uuid references perfiles (id) on delete set null,
  contado_en timestamptz not null default now(),
  constraint conteos_periodo_de_la_fecha check (periodo = to_char(fecha, 'YYYY-MM')),
  unique (sede_id, producto, fecha)
);
create index conteos_por_sede_y_clase on conteos_inventario (empresa_id, sede_id, clase, periodo);

alter table conteos_inventario enable row level security;
revoke all on table conteos_inventario from anon, authenticated;
grant select on table conteos_inventario to authenticated;
grant all on table conteos_inventario to service_role;
create policy conteos_leer on conteos_inventario for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('inventarios', sede_id, 'ver'));

alter table ventas_pos
  add column para_llevar boolean generated always as (jsonb_path_exists(renglones, '$[*] ? (@.para_llevar > 0)')) stored;
