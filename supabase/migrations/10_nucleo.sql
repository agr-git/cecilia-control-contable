-- B1 · Núcleo: tablas, restricciones y puertas del dominio.
-- Nombres en español y sin tildes. Dinero en centavos enteros (bigint). Marcas de tiempo en UTC;
-- el periodo contable se calcula en hora de Bogotá.
-- Códigos propios de las puertas (los usan las pruebas y, más adelante, la interfaz):
--   CC001 documento descuadrado · CC002 cola sin aprobación · CC003 periodo cerrado · CC004 parámetro editado

-- Quien no ha ingresado no entra a ninguna tabla, ni a las que creen los bloques siguientes.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

create domain clave_modulo as text
  check (value in ('compras', 'egresos', 'nomina', 'planeacion', 'inventarios', 'conciliacion', 'impuestos', 'migracion'));

create domain mes_contable as text check (value ~ '^\d{4}-(0[1-9]|1[0-2])$');

-- La única función de periodo de la base: el mes en hora de Bogotá (UTC-5 todo el año).
create function periodo_de(instante timestamptz) returns text
  language sql immutable parallel safe
  set search_path = ''
  as $$ select to_char(instante at time zone 'America/Bogota', 'YYYY-MM') $$;

-- ---------------------------------------------------------------------------------------------
-- Empresa, sedes, personas y permisos
-- ---------------------------------------------------------------------------------------------

create table empresas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  nit text not null,
  creada_en timestamptz not null default now()
);

create table sedes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  nombre text not null,
  municipio text not null,
  codigo_municipio text not null,
  centro_costo_wo text not null,
  bodega_wo text not null,
  activa boolean not null default true,
  creada_en timestamptz not null default now(),
  unique (empresa_id, nombre)
);

-- Uno por usuario de Auth.
create table perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  empresa_id uuid not null references empresas (id) on delete cascade,
  nombre text not null,
  correo text not null,
  rol text not null check (rol in ('dueno', 'contador', 'colaborador')),
  -- Sede de trabajo del colaborador; nula para la dueña y el contador.
  sede_id uuid references sedes (id) on delete set null,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table permisos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  perfil_id uuid not null references perfiles (id) on delete cascade,
  modulo clave_modulo not null,
  sede_id uuid references sedes (id) on delete cascade, -- nula significa todas las sedes
  accion text not null check (accion in ('ver', 'cargar', 'aprobar', 'cerrar')),
  creado_en timestamptz not null default now(),
  unique nulls not distinct (perfil_id, modulo, sede_id, accion)
);

-- ---------------------------------------------------------------------------------------------
-- Catálogo de World Office, parámetros y reglas
-- ---------------------------------------------------------------------------------------------

-- Espejo de lo que existe en World Office. En la versión 1 lo llena el simulador.
create table catalogo_wo (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  tipo text not null check (tipo in ('tercero', 'cuenta', 'centro_costo', 'bodega', 'tipo_documento', 'producto')),
  codigo text not null,
  nombre text not null,
  datos jsonb not null default '{}'::jsonb,
  sincronizado_en timestamptz not null default now(),
  unique (empresa_id, tipo, codigo)
);

-- Tarifas y valores legales. No se editan: se agrega una vigencia nueva.
-- Rige la fila de mayor vigente_desde que no pase de la fecha del documento.
create table parametros (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  clave text not null,
  valor text not null, -- texto: una tasa se escribe «0.19»; nunca punto flotante
  unidad text not null,
  vigente_desde date not null,
  fuente text not null,
  estado text not null check (estado in ('verificado', 'supuesto')),
  creado_por uuid references perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  unique (empresa_id, clave, vigente_desde)
);

create function parametros_no_se_editan() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  -- Lo único que puede cambiar es el autor, cuando su perfil se borra (on delete set null).
  if new.creado_por is distinct from old.creado_por
     and (to_jsonb(new) - 'creado_por') = (to_jsonb(old) - 'creado_por') then
    return new;
  end if;
  raise exception 'Un parámetro no se edita: se agrega una vigencia nueva (%).', old.clave
    using errcode = 'CC004';
end $$;

create trigger parametros_sin_edicion before update on parametros
  for each row execute function parametros_no_se_editan();

create table reglas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  modulo clave_modulo not null,
  condicion jsonb not null, -- proveedor, ítem, sede, texto
  resultado jsonb not null, -- cuenta, centro de costo, retención
  origen text not null default 'manual' check (origen in ('sembrada', 'manual', 'correccion')),
  confirmaciones integer not null default 0 check (confirmaciones >= 0),
  activa boolean not null default true,
  creada_por uuid references perfiles (id) on delete set null,
  creada_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Fuentes, documentos y líneas
-- ---------------------------------------------------------------------------------------------

create table fuentes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid references sedes (id) on delete cascade, -- nula: fuente de toda la empresa (recetas)
  modulo clave_modulo not null,
  periodo mes_contable not null,
  tipo text not null,
  nombre text not null,
  formato text not null check (formato in ('xml', 'csv', 'json')),
  contenido text not null,
  huella text not null, -- sha256 del contenido
  ocurrencia integer not null default 1 check (ocurrencia >= 1),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'procesada', 'con_error')),
  cargada_por uuid references perfiles (id) on delete set null,
  cargada_en timestamptz not null default now(),
  procesada_en timestamptz,
  -- La misma fuente no entra dos veces sin que se note: la segunda carga lleva ocurrencia 2.
  unique (empresa_id, huella, ocurrencia)
);
create index fuentes_por_sede on fuentes (empresa_id, sede_id, modulo, periodo);

create table documentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid not null references sedes (id) on delete cascade,
  modulo clave_modulo not null,
  periodo mes_contable not null,
  fecha date not null,
  -- Contable: lleva líneas y debe cuadrar. Operativo: no es un asiento (sugerencia de compra).
  clase text not null default 'contable' check (clase in ('contable', 'operativo')),
  tipo_documento text not null,
  prefijo text,
  numero bigint,
  tercero text,
  estado text not null default 'en_revision'
    check (estado in ('en_revision', 'aprobado', 'en_cola', 'incierto', 'confirmado', 'rechazado', 'descartado', 'reversado')),
  version integer not null default 1 check (version >= 1),
  llave_origen text not null,
  fuente_id uuid references fuentes (id) on delete set null,
  regla_id uuid references reglas (id) on delete set null,
  explicacion jsonb not null default '{}'::jsonb, -- campo por campo: de dónde salió cada valor
  total_centavos bigint not null check (total_centavos >= 0),
  aprobado_por uuid references perfiles (id) on delete set null,
  aprobado_en timestamptz,
  aprobacion_automatica boolean not null default false,
  reversa_a uuid references documentos (id) on delete set null, -- documento que este reversa
  id_wo text, -- identificador que devuelve World Office al confirmar
  motivo_descarte text,
  creado_por uuid references perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  -- El periodo es el de la fecha del documento. La fecha ya es un día de calendario de Bogotá.
  constraint documentos_periodo_de_la_fecha check (periodo = to_char(fecha, 'YYYY-MM'))
);
-- El mismo documento de origen no se propone dos veces. Un descartado libera la llave.
create unique index documentos_llave_origen on documentos (empresa_id, llave_origen) where estado <> 'descartado';
create index documentos_por_sede on documentos (empresa_id, sede_id, modulo, periodo, estado);

create table lineas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  documento_id uuid not null references documentos (id) on delete cascade,
  orden integer not null,
  cuenta text not null,
  tercero text,
  centro_costo text,
  descripcion text,
  debito_centavos bigint not null default 0 check (debito_centavos >= 0),
  credito_centavos bigint not null default 0 check (credito_centavos >= 0),
  explicacion jsonb not null default '{}'::jsonb,
  unique (documento_id, orden)
);

-- Puerta 3. Un documento contable descuadrado no se guarda.
-- Disparador de restricción diferido: se comprueba al confirmar la transacción, cuando ya están todas las líneas.
create function comprobar_cuadre(documento uuid) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  debitos numeric;
  creditos numeric;
begin
  if not exists (select 1 from public.documentos d where d.id = documento and d.clase = 'contable') then
    return; -- el documento se borró en la misma transacción, o no es un asiento
  end if;
  select coalesce(sum(l.debito_centavos), 0), coalesce(sum(l.credito_centavos), 0)
    into debitos, creditos
    from public.lineas l where l.documento_id = documento;
  if debitos <> creditos then
    raise exception 'Documento descuadrado: débitos % y créditos % (en centavos).', debitos, creditos
      using errcode = 'CC001';
  end if;
end $$;

create function lineas_cuadre() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if tg_op <> 'INSERT' then perform public.comprobar_cuadre(old.documento_id); end if;
  if tg_op <> 'DELETE' then perform public.comprobar_cuadre(new.documento_id); end if;
  return null;
end $$;

create constraint trigger lineas_cuadran after insert or update or delete on lineas
  deferrable initially deferred
  for each row execute function lineas_cuadre();

-- Un documento operativo que pasa a contable también debe cuadrar.
create function documentos_cuadre() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  perform public.comprobar_cuadre(new.id);
  return null;
end $$;

create constraint trigger documentos_cuadran after update of clase on documentos
  deferrable initially deferred
  for each row execute function documentos_cuadre();

-- ---------------------------------------------------------------------------------------------
-- Periodos
-- ---------------------------------------------------------------------------------------------

create table periodos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid not null references sedes (id) on delete cascade,
  modulo clave_modulo not null,
  mes mes_contable not null,
  estado text not null default 'abierto' check (estado in ('abierto', 'cerrado')),
  cerrado_por uuid references perfiles (id) on delete set null,
  cerrado_en timestamptz,
  reabierto_por uuid references perfiles (id) on delete set null,
  reabierto_en timestamptz,
  motivo_reapertura text,
  unique (sede_id, modulo, mes),
  constraint periodos_cierre_con_fecha check (estado <> 'cerrado' or cerrado_en is not null)
);

-- Puerta 7. Un periodo cerrado no acepta documentos: ni insertar ni cambiar.
create function documentos_periodo_abierto() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if exists (
    select 1 from public.periodos p
    where p.estado = 'cerrado'
      and ((p.sede_id = new.sede_id and p.modulo = new.modulo and p.mes = new.periodo)
        or (tg_op = 'UPDATE' and p.sede_id = old.sede_id and p.modulo = old.modulo and p.mes = old.periodo))
  ) then
    raise exception 'El periodo % de % está cerrado para esta sede: no acepta documentos.', new.periodo, new.modulo
      using errcode = 'CC003';
  end if;
  if tg_op = 'UPDATE' then new.actualizado_en := now(); end if;
  return new;
end $$;

create trigger documentos_en_periodo_abierto before insert or update on documentos
  for each row execute function documentos_periodo_abierto();

-- Las líneas de un documento de periodo cerrado tampoco cambian.
create function lineas_periodo_abierto() returns trigger
  language plpgsql
  set search_path = ''
  as $$
declare
  documento uuid := case when tg_op = 'DELETE' then old.documento_id else new.documento_id end;
begin
  if exists (
    select 1 from public.documentos d
    join public.periodos p on p.sede_id = d.sede_id and p.modulo = d.modulo and p.mes = d.periodo
    where d.id = documento and p.estado = 'cerrado'
  ) then
    raise exception 'El periodo del documento está cerrado: sus líneas no cambian.' using errcode = 'CC003';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger lineas_en_periodo_abierto before insert or update or delete on lineas
  for each row execute function lineas_periodo_abierto();

-- ---------------------------------------------------------------------------------------------
-- Excepciones y cola de salida
-- ---------------------------------------------------------------------------------------------

create table excepciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid references sedes (id) on delete cascade,
  modulo clave_modulo not null,
  periodo mes_contable not null,
  fuente_id uuid references fuentes (id) on delete cascade,
  documento_id uuid references documentos (id) on delete cascade,
  -- Lista cerrada de motivos. Cada bloque agrega aquí los suyos con una migración.
  motivo text not null check (motivo in (
    'proveedor_nuevo', 'sin_regla', 'factura_duplicada', 'total_distinto_a_renglones',
    'pago_sin_factura', 'factura_ya_pagada', 'diferencia_fuera_de_tolerancia',
    'novedad_incompleta', 'empleado_sin_parametros', 'parametro_sin_vigencia',
    'receta_sin_ingrediente', 'sede_sin_historia_de_ventas', 'conteo_incompleto',
    'linea_sin_cruce', 'deposito_datafono_con_diferencia',
    'municipio_sin_tarifa', 'ingreso_distinto_al_libro', 'diferencia_de_retenciones',
    'world_office_no_responde', 'cambiado_en_world_office', 'saldo_migrado_no_cuadra',
    'fuente_ilegible'
  )),
  detalle jsonb not null default '{}'::jsonb,
  siguiente_accion text not null,
  estado text not null default 'abierta' check (estado in ('abierta', 'resuelta', 'descartada')),
  llave text, -- para no abrir dos veces la misma excepción al reprocesar
  creada_en timestamptz not null default now(),
  resuelta_por uuid references perfiles (id) on delete set null,
  resuelta_en timestamptz
);
create unique index excepciones_llave on excepciones (empresa_id, llave) where llave is not null and estado = 'abierta';
create index excepciones_por_sede on excepciones (empresa_id, sede_id, modulo, periodo, estado);

create table cola_salida (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  documento_id uuid not null references documentos (id) on delete cascade,
  version integer not null check (version >= 1),
  intento integer not null check (intento >= 1),
  cuerpo jsonb not null, -- el cuerpo exacto que sale hacia World Office
  respuesta jsonb,
  codigo_error text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviado', 'confirmado', 'rechazado', 'incierto')),
  creado_en timestamptz not null default now(),
  enviado_en timestamptz,
  respondido_en timestamptz,
  unique (documento_id, version, intento)
);

-- Puerta 5. Nada entra a la cola de salida sin una aprobación registrada.
-- Los reintentos de un documento que ya está en la cola o incierto conservan su aprobación.
create function cola_exige_aprobacion() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if not exists (
    select 1 from public.documentos d
    where d.id = new.documento_id
      and d.empresa_id = new.empresa_id
      and d.estado in ('aprobado', 'en_cola', 'incierto')
      and d.aprobado_en is not null
      and (d.aprobado_por is not null or d.aprobacion_automatica)
  ) then
    raise exception 'El documento no tiene una aprobación registrada: no entra a la cola de salida.'
      using errcode = 'CC002';
  end if;
  return new;
end $$;

create trigger cola_con_aprobacion before insert on cola_salida
  for each row execute function cola_exige_aprobacion();

-- ---------------------------------------------------------------------------------------------
-- Bitácora, comentarios, políticas y sugerencias
-- ---------------------------------------------------------------------------------------------

-- Solo inserción. Ningún rol de la API la actualiza ni la borra (ver permisos al final).
create table bitacora (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  quien uuid references perfiles (id) on delete set null,
  accion text not null,
  entidad text not null,
  entidad_id text,
  detalle jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now()
);
create index bitacora_por_fecha on bitacora (empresa_id, creado_en desc);

create table comentarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  documento_id uuid not null references documentos (id) on delete cascade,
  autor uuid references perfiles (id) on delete set null,
  texto text not null check (length(texto) > 0),
  creado_en timestamptz not null default now()
);

create table politicas_aprobacion (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  modulo clave_modulo not null,
  confirmaciones_minimas integer not null check (confirmaciones_minimas >= 1),
  tope_centavos bigint not null check (tope_centavos >= 0),
  propuesta_por uuid references perfiles (id) on delete set null,
  propuesta_en timestamptz not null default now(),
  activada_por uuid references perfiles (id) on delete set null,
  activada_en timestamptz,
  activa boolean not null default false,
  -- Una política solo rige si alguien la activó.
  constraint politicas_activa_con_autor check (not activa or (activada_por is not null and activada_en is not null))
);

-- Sugerencias del modelo de lenguaje: solo identificadores del catálogo, nunca un monto.
create table sugerencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  linea_id uuid references lineas (id) on delete cascade,
  documento_id uuid references documentos (id) on delete cascade,
  modelo text not null,
  version_prompt text not null,
  candidatos jsonb not null,
  respuesta jsonb not null,
  aceptada boolean,
  creada_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------
-- Seguridad por fila y permisos
-- ---------------------------------------------------------------------------------------------

-- Activada en todas las tablas desde ya. Las políticas se escriben en B2; mientras tanto solo entra
-- la llave de servicio, que se salta la seguridad por fila.
do $$
declare
  tabla text;
begin
  for tabla in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('alter table public.%I enable row level security', tabla);
    execute format('revoke all on table public.%I from anon', tabla);
    -- Explícito, para no depender de los permisos por defecto del proyecto.
    execute format('grant all on table public.%I to service_role', tabla);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', tabla);
  end loop;
end $$;

-- Puerta de la bitácora: sin permiso de actualizar, borrar ni vaciar para ningún rol de la API.
-- Solo el dueño de la tabla (la conexión de migraciones y de la siembra) puede borrar, y la siembra
-- solo borra la empresa sembrada.
revoke update, delete, truncate on table bitacora from anon, authenticated, service_role;

-- Un parámetro tampoco se borra desde la API.
revoke delete, truncate on table parametros from anon, authenticated, service_role;
