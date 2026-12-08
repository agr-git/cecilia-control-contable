-- R24 · Modelo de la v3, parte 1: nómina (tasks/r24-…md). La novedad de horas dice la jornada (de día o de noche) y si
-- cayó en domingo o festivo. Lo segundo no lo escribe nadie: lo deduce la base de la fecha y del calendario de
-- festivos, que es un parámetro con vigencia por año (nomina.festivos, fechas separadas por comas; R37 lo usa para
-- pagar). Un año sin calendario sembrado solo reconoce los domingos: R37 avisa antes de liquidar. Los parámetros de
-- prestaciones (R38) son filas de parametros y no piden esquema.

alter table novedades_nomina
  add column jornada text check (jornada in ('diurna', 'nocturna')),
  add column dominical_o_festivo boolean not null default false,
  -- La jornada es de las horas; un día de ausencia, incapacidad o vacaciones no la tiene. Un recargo nocturno es de noche.
  -- Nula en una novedad de horas: todavía nadie la dijo (Mi sede la pregunta desde R37).
  add constraint novedades_jornada_de_las_horas check (
    (tipo in ('horas_extra', 'recargo_nocturno', 'recargo_dominical') or jornada is null)
    and (tipo <> 'recargo_nocturno' or jornada is distinct from 'diurna'));

-- ¿La fecha es domingo o festivo para esa empresa? El festivo, según la vigencia del calendario a esa fecha.
create function es_dominical_o_festivo(p_empresa uuid, p_fecha date) returns boolean
  language sql stable
  set search_path = ''
  as $$
    select extract(isodow from p_fecha) = 7 or coalesce((
      select p_fecha::text = any (string_to_array(p.valor, ','))
      from public.parametros p
      where p.empresa_id = p_empresa and p.clave = 'nomina.festivos' and p.vigente_desde <= p_fecha
      order by p.vigente_desde desc limit 1), false)
  $$;
revoke all on function es_dominical_o_festivo(uuid, date) from public, anon;
grant execute on function es_dominical_o_festivo(uuid, date) to authenticated, service_role;

create function novedades_dia_festivo() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  new.dominical_o_festivo := public.es_dominical_o_festivo(new.empresa_id, new.fecha);
  return new;
end $$;
revoke all on function novedades_dia_festivo() from public, anon, authenticated;

create trigger novedades_dia_festivo before insert or update of fecha, empresa_id on novedades_nomina
  for each row execute function novedades_dia_festivo();
