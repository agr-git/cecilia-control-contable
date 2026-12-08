-- R32 · El crédito bancario: el ingreso del desembolso y la cuota del mes (D117 [S]).
--   · creditos: el alta de cada crédito (banco, la sede cuya cuenta lo recibe y paga sus cuotas, valor, tasa mensual
--     vencida como texto decimal, plazo y fecha del desembolso). La tabla de amortización del banco llega como fuente
--     «tabla_credito» de toda la empresa (migración 127) y el motor la recalcula con estos datos.
--     La lee quien ve conciliación en toda la empresa; la da de alta, por credito_alta, quien además aprueba
--     conciliación (la dueña y el contador). Queda en la bitácora.
--   · Un motivo nuevo de la lista cerrada, de toda la empresa (sede nula) y de conciliación: «credito_por_revisar» (el
--     banco cobró distinto a la tabla recalculada, el extracto no trae el abono o el débito, la tabla no es la del
--     alta o no hay alta).
--   Las notas del desembolso y de cada cuota (tipo interno CC, salen como NC) no necesitan nada nuevo en la base:
--   entran a la cola solo aprobadas (puerta 5), con su llave de origen (puerta 6) y gastan cupo (puerta 11).

create table creditos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  numero text not null check (numero ~ '^[A-Za-z0-9-]{3,40}$'),
  banco text not null check (banco ~ '^[0-9]{5,15}$'), -- NIT del tercero, sin dígito de verificación
  sede_id uuid not null references sedes (id),
  valor_centavos bigint not null check (valor_centavos > 0),
  tasa_mensual text not null check (tasa_mensual ~ '^0\.[0-9]{1,8}$' and tasa_mensual !~ '^0\.0+$'),
  plazo integer not null check (plazo between 1 and 600),
  desembolso date not null,
  creado_por uuid references perfiles (id),
  creado_en timestamptz not null default now(),
  unique (empresa_id, numero)
);

alter table creditos enable row level security;
revoke all on table creditos from anon, authenticated;
grant select on table creditos to authenticated;
grant all on table creditos to service_role;
create policy creditos_leer on creditos for select to authenticated
  using (empresa_id = (select mi_empresa()) and ve_toda_la_empresa('conciliacion'));

create function credito_alta(p_numero text, p_banco text, p_sede uuid, p_valor_centavos bigint, p_tasa_mensual text, p_plazo integer, p_desembolso date) returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
  declare
    empresa uuid := (select public.mi_empresa());
    nuevo uuid;
  begin
    if empresa is null or not public.ve_toda_la_empresa('conciliacion') or not public.tiene_permiso('conciliacion', null, 'aprobar') then
      raise exception 'Solo da de alta un crédito quien aprueba Conciliación bancaria en toda la empresa' using errcode = '42501';
    end if;
    if not exists (select 1 from public.sedes s where s.id = p_sede and s.empresa_id = empresa) then
      raise exception 'La sede no es de la empresa' using errcode = '23503';
    end if;
    insert into public.creditos (empresa_id, numero, banco, sede_id, valor_centavos, tasa_mensual, plazo, desembolso, creado_por)
      values (empresa, upper(trim(p_numero)), trim(p_banco), p_sede, p_valor_centavos, trim(p_tasa_mensual), p_plazo, p_desembolso, (select public.quien_mira()))
      returning id into nuevo;
    insert into public.bitacora (empresa_id, quien, accion, entidad, entidad_id, detalle)
      values (empresa, (select public.quien_mira()), 'credito.alta', 'creditos', nuevo::text,
              jsonb_build_object('numero', upper(trim(p_numero)), 'plazo', p_plazo, 'desembolso', p_desembolso));
    return nuevo;
  end
  $$;
revoke all on function credito_alta(text, text, uuid, bigint, text, integer, date) from public, anon;
grant execute on function credito_alta(text, text, uuid, bigint, text, integer, date) to authenticated, service_role;

-- La lista entera de la 136, más uno.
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
  'caja_contada_otra_vez',
  -- R30
  'anticipo_con_dos_facturas',
  -- R31
  'tarjeta_sin_factura', 'tarjeta_por_revisar',
  -- R32
  'credito_por_revisar'
));
