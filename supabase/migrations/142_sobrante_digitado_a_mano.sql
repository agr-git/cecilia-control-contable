-- D150 (A) · «Ya lo digité en World Office»: quien aprueba inventarios de la sede marca a mano que el sobrante aprobado
-- ya se digitó allá como entrada de almacén. La plataforma no escribe nada en World Office (como la compra revisada de
-- R2) y deja quién y cuándo en la bitácora. Sirve para el aseo, los empaques y la sede sin World Office POS, cuya
-- existencia no se lee, y para la materia prima cuando una venta tapa la lectura (R35, D131 [S]).
-- El documento no cambia: la marca vive en su propia tabla, porque el mes del sobrante puede estar cerrado (el sobrante
-- no frena el cierre, 141) y un periodo cerrado no acepta cambios en sus documentos (puerta 7).
create table sobrantes_digitados (
  documento_id uuid primary key references documentos (id) on delete cascade,
  empresa_id uuid not null references empresas (id) on delete cascade,
  sede_id uuid not null references sedes (id) on delete cascade,
  digitado_por uuid references perfiles (id) on delete set null,
  digitado_en timestamptz not null default now()
);
create index sobrantes_digitados_empresa on sobrantes_digitados (empresa_id);

alter table sobrantes_digitados enable row level security;
-- Se lee con «ver» de inventarios de la sede; no se escribe sino por la función de abajo.
create policy sobrantes_digitados_leer on sobrantes_digitados for select to authenticated
  using (empresa_id = (select public.mi_empresa()) and public.tiene_permiso('inventarios', sede_id, 'ver'));
revoke all on sobrantes_digitados from anon;
grant select on sobrantes_digitados to authenticated;
grant all on sobrantes_digitados to service_role;

create function inventario_marcar_digitado(p_documento uuid) returns void
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_doc public.documentos;
begin
  if (select auth.uid()) is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  if public.en_vista() then
    raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
  end if;
  select d.* into v_doc from public.documentos d where d.id = p_documento and d.empresa_id = public.mi_empresa() for update;
  if not found or not public.tiene_permiso('inventarios', v_doc.sede_id, 'aprobar') then
    raise exception 'No tienes permiso de aprobar inventarios de esta sede.' using errcode = '42501';
  end if;
  if v_doc.modulo <> 'inventarios' or v_doc.tipo_documento <> 'AI' or v_doc.llave_origen not like '%:por-digitar' then
    raise exception 'Solo un sobrante de inventario se marca como digitado en World Office.' using errcode = 'CC005';
  end if;
  if v_doc.estado <> 'aprobado' then
    raise exception 'El sobrante no está aprobado.' using errcode = 'CC005';
  end if;
  if exists (select 1 from public.sobrantes_digitados s where s.documento_id = p_documento) then
    raise exception 'Ese sobrante ya estaba marcado como digitado en World Office.' using errcode = 'CC005';
  end if;
  insert into public.sobrantes_digitados (documento_id, empresa_id, sede_id, digitado_por)
  values (v_doc.id, v_doc.empresa_id, v_doc.sede_id, (select auth.uid()));
  perform public.ciclo_anotar('documento.digitado_en_wo', v_doc,
    jsonb_build_object('nota', 'Quien aprueba inventarios dijo que ya lo digitó en World Office como entrada de almacén: la plataforma no escribió nada en World Office.'));
end $$;
revoke all on function inventario_marcar_digitado(uuid) from public, anon;
grant execute on function inventario_marcar_digitado(uuid) to authenticated, service_role;
