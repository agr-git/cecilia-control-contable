-- R25 · La tarjeta de crédito y el crédito bancario son de toda la empresa (D117 [S]): sus fuentes van sin sede.
-- Hasta hoy, una fuente sin sede la leía cualquiera que viera ese módulo en alguna sede (tiene_permiso con sede nula y
-- «ver»), que está bien para las recetas, que usa cada sede. El extracto de la tarjeta y la tabla del crédito no son
-- de una sede: una fuente de conciliación sin sede solo la lee quien ve conciliación en toda la empresa (la dueña, el
-- contador y la auxiliar). Lo demás no cambia. tests/permisos.test.ts («R25: la tarjeta y el crédito…») lo comprueba.

create function ve_toda_la_empresa(modulo text) returns boolean
  language sql stable security definer
  set search_path = ''
  as $$
    select exists (
      select 1
      from public.permisos pe
      join public.perfiles pf on pf.id = pe.perfil_id
      where pe.perfil_id = (select public.quien_mira())
        and pf.activo and pf.eliminada_en is null
        and pe.empresa_id = pf.empresa_id
        and pe.modulo = ve_toda_la_empresa.modulo
        and pe.accion = 'ver'
        and pe.sede_id is null
    )
  $$;
revoke all on function ve_toda_la_empresa(text) from public, anon;
grant execute on function ve_toda_la_empresa(text) to authenticated, service_role;

drop policy fuentes_leer on fuentes;
create policy fuentes_leer on fuentes for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'ver')
         and (sede_id is not null or modulo <> 'conciliacion' or ve_toda_la_empresa('conciliacion')));
