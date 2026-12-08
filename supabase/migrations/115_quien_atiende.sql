-- R17 · Mi sede del colaborador: «Lo tiene Natalia», «Listo. Lo recibió Natalia Restrepo» y «Le mandaste la novedad a
-- Hernán Ospina, el contador» (DR-18, DR-21). La colaboradora no lee perfiles ajenos (perfiles_leer, migración 80), y
-- lo que todavía no tiene traspaso no trae el nombre de quien lo recibe. Esta lectura da solo el nombre de quien atiende
-- un rol en la empresa de quien pregunta: la persona activa con ese rol que entró primero a la empresa (creada antes) y,
-- si hay empate, la primera por nombre [S: con una sola auxiliar y un solo contador, como el demo, no hay que elegir].
-- Ni correo, ni identificador, ni nada de otra empresa. Nada de esto escribe.

create function quien_atiende(p_rol text) returns text
  language sql stable security definer
  set search_path = ''
  as $$
    select p.nombre from public.perfiles p
    where p.empresa_id = public.mi_empresa() and p.rol = p_rol and p.activo and p_rol in ('dueno', 'contador', 'auxiliar')
    order by p.creado_en, p.nombre
    limit 1
  $$;
revoke all on function quien_atiende(text) from public, anon;
grant execute on function quien_atiende(text) to authenticated, service_role;
