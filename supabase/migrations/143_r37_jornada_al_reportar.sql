-- R37 · La sede dice la jornada de las horas al reportar (tasks/r37-extras-dominicales-y-festivas.md). El domingo o
-- festivo no lo escribe nadie: lo deduce la base (migración 121) y el motor de nómina con el mismo calendario.
-- novedad_reportar recibe p_jornada ('diurna' o 'nocturna'). En las horas extra y el recargo dominical es obligatoria;
-- el recargo nocturno siempre es de noche; en los días (ausencia, incapacidad, vacaciones) no va.
-- Lo demás de la función es igual a la de la migración 107.

drop function novedad_reportar(text, text, date, integer, numeric, text);

create function novedad_reportar(p_empleado text, p_tipo text, p_fecha date, p_minutos integer default null, p_dias numeric default null, p_nota text default '', p_jornada text default null)
  returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_yo public.perfiles := public.mi_perfil();
  v_n public.novedades_nomina;
  v_jornada text := nullif(trim(coalesce(p_jornada, '')), '');
begin
  if v_yo.id is null or (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  if v_yo.rol <> 'colaborador' or v_yo.sede_id is null then
    raise exception 'Las novedades de nómina las reporta la sede.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.empleados_de_la_sede(v_yo.sede_id) e where e.identificacion = trim(p_empleado)) then
    raise exception 'Esa persona no está en la lista de empleados de tu sede.' using errcode = 'CC021';
  end if;
  if exists (select 1 from public.periodos p where p.sede_id = v_yo.sede_id and p.modulo = 'nomina' and p.mes = to_char(p_fecha, 'YYYY-MM') and p.estado = 'cerrado') then
    raise exception 'La nómina de % está cerrada para esta sede: no acepta novedades.', to_char(p_fecha, 'YYYY-MM') using errcode = 'CC003';
  end if;
  if p_tipo = 'recargo_nocturno' then
    v_jornada := coalesce(v_jornada, 'nocturna');
  elsif p_tipo in ('horas_extra', 'recargo_dominical') then
    if v_jornada is null then
      raise exception 'Di si las horas fueron de día o de noche.' using errcode = 'CC026';
    end if;
  else
    v_jornada := null;
  end if;
  insert into public.novedades_nomina (empresa_id, sede_id, periodo, empleado, tipo, fecha, minutos, dias, nota, reportada_por, jornada)
  values (v_yo.empresa_id, v_yo.sede_id, to_char(p_fecha, 'YYYY-MM'), trim(p_empleado), p_tipo, p_fecha, p_minutos, p_dias, coalesce(trim(p_nota), ''), (select auth.uid()), v_jornada)
  returning * into v_n;
  perform public.novedad_anotar('novedad.reportar', v_n);
  return v_n.id;
end $$;
revoke all on function novedad_reportar(text, text, date, integer, numeric, text, text) from public, anon;
grant execute on function novedad_reportar(text, text, date, integer, numeric, text, text) to authenticated, service_role;
