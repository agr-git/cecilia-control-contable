-- R21 · De una lista de personas, cuáles son colaboradores activos de la empresa (la gente de las sedes).
-- La revisión de R20 ofrecía «Devolver a la sede…» solo si quien subió el soporte o dijo qué llegó es de la sede, y
-- lo averiguaba leyendo `perfiles`. La política perfiles_leer (80) solo deja a la dueña y al contador leer perfiles
-- ajenos: a la auxiliar nunca se le ofrecía. Esta función responde sin abrir los perfiles: solo los id que son de la
-- sede, y solo a la oficina (dueña, contador y auxiliar). A una colaboradora no le dice nada.
-- Es la misma condición que exige traspaso_devolver_a_la_sede (106) para aceptar la devolución (CC019).

create function son_de_la_sede(p_perfiles uuid[]) returns uuid[]
  language sql stable security definer
  set search_path = ''
  as $$
    select coalesce(array_agg(p.id order by p.id), '{}'::uuid[])
    from public.perfiles p
    where p.id = any (p_perfiles)
      and p.empresa_id = public.mi_empresa()
      and p.rol = 'colaborador'
      and p.activo
      and public.mi_rol() in ('dueno', 'contador', 'auxiliar')
  $$;
revoke all on function son_de_la_sede(uuid[]) from public, anon;
grant execute on function son_de_la_sede(uuid[]) to authenticated, service_role;
