-- R25 · Modelo de la v3, parte 2: el archivo histórico de la migración (módulo 8; tasks/r25-…; D124 [S]).
-- Las columnas son las del «contrato del archivo de carga» de R23 (docs/migracion/formatos-world-office.md):
--   1. historico_documentos: el encabezado de cada documento del escritorio, con la llave de las plantillas
--      (tipo_documento + prefijo + numero). La sede sale del centro de costo, como en el resto de la plataforma.
--   2. historico_renglones: el asiento renglón por renglón (el libro auxiliar). Un documento cuyos débitos no igualan
--      sus créditos no se guarda (prohibición 3): la base lo comprueba al final de la transacción, como en `lineas`.
--   3. saldos_iniciales_nube: los saldos por cuenta, tercero y centro de costo con que World Office Cloud arranca (el
--      documento SI), para el cuadre de R43.
-- Las tres quedan vacías: las llenan R42 (la carga) y R43 (los saldos). El dinero va en centavos enteros (prohibición 4).
-- Las lee quien ve Migración; nadie las escribe desde la aplicación sin pasar por el servidor (solo service_role).

create table historico_documentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  carga_id uuid references fuentes (id) on delete set null, -- el archivo del que salió (R42)
  tipo_documento text not null check (tipo_documento <> ''),
  prefijo text not null default '',
  numero text not null check (numero <> ''),
  fecha date not null,
  tercero_nit text,
  tercero_nombre text,
  centro_costo text,
  sede_id uuid references sedes (id) on delete set null,
  documento_externo text,
  anulado boolean not null default false,
  cargado_en timestamptz not null default now()
);
-- La llave del documento (y la búsqueda por documento).
create unique index historico_documentos_llave on historico_documentos (empresa_id, tipo_documento, prefijo, numero);
create index historico_documentos_por_fecha on historico_documentos (empresa_id, fecha);
create index historico_documentos_por_tercero on historico_documentos (empresa_id, tercero_nit) where tercero_nit is not null;
create index historico_documentos_por_sede on historico_documentos (empresa_id, sede_id, fecha);

create table historico_renglones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  documento_id uuid not null references historico_documentos (id) on delete cascade,
  orden integer not null check (orden >= 1),
  fecha date not null,
  cuenta text not null check (cuenta ~ '^[0-9]{4,10}$'),
  tercero_nit text,
  tercero_nombre text,
  centro_costo text,
  sede_id uuid references sedes (id) on delete set null,
  detalle text not null default '',
  debito_centavos bigint not null default 0 check (debito_centavos >= 0),
  credito_centavos bigint not null default 0 check (credito_centavos >= 0),
  documento_cruce text, -- tipo, prefijo y número de lo que cruza (Abona_Cruce)
  vencimiento date,
  constraint historico_renglon_debito_o_credito check (debito_centavos = 0 or credito_centavos = 0),
  unique (documento_id, orden)
);
create index historico_renglones_por_tercero on historico_renglones (empresa_id, tercero_nit, fecha) where tercero_nit is not null;
create index historico_renglones_por_cuenta on historico_renglones (empresa_id, cuenta, fecha);
create index historico_renglones_por_sede on historico_renglones (empresa_id, sede_id, fecha);
create index historico_renglones_por_documento on historico_renglones (documento_id);

-- Prohibición 3 en el histórico: débitos igual a créditos por documento, al cerrar la transacción.
create function historico_comprobar_cuadre(p_documento uuid) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  debitos bigint;
  creditos bigint;
begin
  select coalesce(sum(r.debito_centavos), 0), coalesce(sum(r.credito_centavos), 0) into debitos, creditos
    from public.historico_renglones r where r.documento_id = p_documento;
  if debitos <> creditos then
    raise exception 'Documento del histórico descuadrado: débitos % y créditos % (en centavos).', debitos, creditos
      using errcode = 'CC023';
  end if;
end $$;

create function historico_renglones_cuadre() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if tg_op <> 'INSERT' then perform public.historico_comprobar_cuadre(old.documento_id); end if;
  if tg_op <> 'DELETE' then perform public.historico_comprobar_cuadre(new.documento_id); end if;
  return null;
end $$;

create constraint trigger historico_renglones_cuadran after insert or update or delete on historico_renglones
  deferrable initially deferred
  for each row execute function historico_renglones_cuadre();

create table saldos_iniciales_nube (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  carga_id uuid references fuentes (id) on delete set null,
  fecha_corte date not null,
  cuenta text not null check (cuenta ~ '^[0-9]{4,10}$'),
  tercero_nit text not null default '', -- vacío si la cuenta no lleva tercero
  centro_costo text not null default '',
  saldo_debito_centavos bigint not null default 0 check (saldo_debito_centavos >= 0),
  saldo_credito_centavos bigint not null default 0 check (saldo_credito_centavos >= 0),
  cargado_en timestamptz not null default now()
);
create unique index saldos_iniciales_nube_llave on saldos_iniciales_nube (empresa_id, fecha_corte, cuenta, tercero_nit, centro_costo);

alter table historico_documentos enable row level security;
alter table historico_renglones enable row level security;
alter table saldos_iniciales_nube enable row level security;
revoke all on table historico_documentos, historico_renglones, saldos_iniciales_nube from anon, authenticated;
grant select on table historico_documentos, historico_renglones, saldos_iniciales_nube to authenticated;
grant all on table historico_documentos, historico_renglones, saldos_iniciales_nube to service_role;
create policy historico_documentos_leer on historico_documentos for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('migracion', null, 'ver'));
create policy historico_renglones_leer on historico_renglones for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('migracion', null, 'ver'));
create policy saldos_iniciales_nube_leer on saldos_iniciales_nube for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso('migracion', null, 'ver'));
