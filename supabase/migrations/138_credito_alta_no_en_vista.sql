-- R32 · Arreglo de la revisión: credito_alta (migración 137) no paraba en la vista como otra persona, como las demás
-- funciones que escriben (134, ciclo_aprobar): la dueña viendo como el contador habría dado de alta un crédito a nombre
-- de él. Misma función, con las dos guardas de siempre al empezar.

create or replace function credito_alta(p_numero text, p_banco text, p_sede uuid, p_valor_centavos bigint, p_tasa_mensual text, p_plazo integer, p_desembolso date) returns uuid
  language plpgsql security definer
  set search_path = ''
  as $$
  declare
    empresa uuid := (select public.mi_empresa());
    nuevo uuid;
  begin
    if (select auth.uid()) is null then
      raise exception 'Sin sesión.' using errcode = '42501';
    end if;
    if public.en_vista() then
      raise exception 'En la vista como otra persona no se actúa.' using errcode = '42501';
    end if;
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
