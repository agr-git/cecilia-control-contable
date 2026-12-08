-- R11: quien todavía no acepta su invitación no sale en «Usuarios de prueba» del ingreso: no tiene contraseña y su
-- botón no lo dejaría entrar. Lo demás de la lista no cambia (102).
create or replace function usuarios_del_demo() returns table (id uuid, nombre text, correo text, rol text, sede text)
  language sql stable security definer
  set search_path = ''
  as $$
    select p.id, p.nombre, p.correo, p.rol, s.nombre
    from public.perfiles p
    left join public.sedes s on s.id = p.sede_id
    where p.activo and p.correo like '%.test'
      and not exists (
        select 1 from public.enlaces_de_acceso e
        where e.perfil_id = p.id and e.tipo = 'invitacion' and e.usado_en is null and e.eliminado_en is null and e.reemplazado_por is null)
    order by case p.rol when 'dueno' then 1 when 'contador' then 2 when 'auxiliar' then 3 else 4 end, p.creado_en, p.nombre
  $$;
