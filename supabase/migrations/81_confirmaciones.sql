-- B8 · Corrige la función que cuenta las confirmaciones de una regla (80_confianza.sql).
-- La condición «el documento no trae correcciones» daba nulo, y no verdadero, cuando la explicación no tenía la
-- clave `correcciones` (que es lo corriente): ninguna aprobación a mano sumaba confirmación. La vio fallar
-- tests/confianza.test.ts. Una migración aplicada no se edita: la función se reemplaza aquí.

create or replace function documentos_tras_aprobar() returns trigger
  language plpgsql security definer
  set search_path = ''
  as $$
declare
  v_correcciones integer := coalesce(jsonb_array_length(case when jsonb_typeof(new.explicacion -> 'correcciones') = 'array' then new.explicacion -> 'correcciones' end), 0);
begin
  if old.estado = 'en_revision' and new.estado = 'aprobado' then
    if not new.aprobacion_automatica and new.version = 1 and v_correcciones = 0 then
      update public.reglas set confirmaciones = confirmaciones + 1
        where empresa_id = new.empresa_id and id = any (public.reglas_del_documento(new));
    end if;
    update public.sugerencias set aceptada = true where documento_id = new.id and aceptada is null;
  end if;
  return null;
end $$;
