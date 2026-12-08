-- Encargo del 24/11/2026 (D93): que `pnpm demo` escriba mucho menos en la base de pruebas.
--   1. El cuadre durante la siembra: los disparadores por línea no comprueban nada mientras la siembra lo marca
--      (`cecilia.siembra` = on en su transacción) y la corre el dueño de la base; la siembra comprueba toda la
--      empresa una sola vez al final, con comprobar_cuadre_de_empresa, antes de confirmar. Cualquier otra sesión
--      (la aplicación, la llave de servicio) sigue comprobando cada documento como siempre: la puerta 3 no cambia.
--   2. El historial de compras (lib/procesar.ts) se lee ordenado por fecha sin ordenar en disco.
--   3. La marca del demo: la huella de lo que lo produce y del estado que dejó, para no resembrar en vano. Va en su
--      propio esquema, fuera de `public`: no cambia la huella de la siembra ni se ve por la API.

create or replace function lineas_cuadre() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if current_setting('cecilia.siembra', true) = 'on' and current_user in ('postgres', 'supabase_admin') then
    return null; -- la siembra comprueba toda la empresa al final (comprobar_cuadre_de_empresa)
  end if;
  if tg_op <> 'INSERT' then perform public.comprobar_cuadre(old.documento_id); end if;
  if tg_op <> 'DELETE' then perform public.comprobar_cuadre(new.documento_id); end if;
  return null;
end $$;

create or replace function documentos_cuadre() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if current_setting('cecilia.siembra', true) = 'on' and current_user in ('postgres', 'supabase_admin') then
    return null;
  end if;
  perform public.comprobar_cuadre(new.id);
  return null;
end $$;

-- Todos los documentos contables de una empresa, de una vez. El mismo error que comprobar_cuadre.
create function comprobar_cuadre_de_empresa(p_empresa uuid) returns void
  language plpgsql
  set search_path = ''
  as $$
declare
  v_cuantos integer;
  v_debitos numeric;
  v_creditos numeric;
begin
  select count(*), min(x.debitos), min(x.creditos) into v_cuantos, v_debitos, v_creditos
  from (
    select coalesce(sum(l.debito_centavos), 0) as debitos, coalesce(sum(l.credito_centavos), 0) as creditos
    from public.documentos d left join public.lineas l on l.documento_id = d.id
    where d.empresa_id = p_empresa and d.clase = 'contable'
    group by d.id
    having coalesce(sum(l.debito_centavos), 0) <> coalesce(sum(l.credito_centavos), 0)
  ) x;
  if v_cuantos > 0 then
    raise exception 'Documento descuadrado: débitos % y créditos % (en centavos); % documentos descuadrados en la siembra.', v_debitos, v_creditos, v_cuantos
      using errcode = 'CC001';
  end if;
end $$;

revoke all on function comprobar_cuadre_de_empresa(uuid) from public, anon, authenticated, service_role;

-- El historial de compras revisadas, en el orden en que lo pagina lib/procesar.ts (fecha, id_wo).
create index compras_wo_historial_por_fecha on compras_wo (empresa_id, fecha, id_wo) where revisada_por is not null;

create schema if not exists herramientas;
revoke all on schema herramientas from public, anon, authenticated, service_role;

create table herramientas.marca_del_demo (
  empresa_id uuid primary key,
  entrada text not null, -- huella del código y de los datos del simulador que producen el demo
  estado text not null, -- huella de la base al terminar la última corrida completa
  terminada_en timestamptz not null default now()
);
revoke all on table herramientas.marca_del_demo from public, anon, authenticated, service_role;
