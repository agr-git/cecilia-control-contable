-- B8 · Corrige `politica_motivo` (80_confianza.sql).
-- Tomaba por «volvió de World Office» a todo documento con número. Pero el número se asigna en la misma
-- actualización que lo aprueba, y la puerta del disparador evalúa la fila ya numerada: ninguna aprobación
-- automática pasaba. Un documento que volvió de World Office se reconoce por su versión, que es mayor que uno.
-- La vio fallar tests/confianza.test.ts. Una migración aplicada no se edita: la función se reemplaza aquí.

create or replace function politica_motivo(p_doc public.documentos) returns text
  language plpgsql stable security definer
  set search_path = ''
  as $$
declare
  v_politica public.politicas_aprobacion;
  v_reglas uuid[];
  v_menos integer;
begin
  if p_doc.modulo = 'nomina' then return 'La nómina no se aprueba sola: pide dos pasos y dos personas.'; end if;
  select p.* into v_politica from public.politicas_aprobacion p where p.empresa_id = p_doc.empresa_id and p.modulo = p_doc.modulo and p.activa;
  if not found then return 'Este módulo no tiene activa la aprobación automática.'; end if;
  if p_doc.clase <> 'contable' then return 'No es un documento contable.'; end if;
  -- Una sugerencia del modelo nunca cumple la política.
  if p_doc.sugerido
     or (jsonb_typeof(p_doc.explicacion -> 'sugerencias') = 'array' and jsonb_array_length(p_doc.explicacion -> 'sugerencias') > 0)
     or exists (select 1 from public.lineas l where l.documento_id = p_doc.id and l.explicacion ->> 'origen' = 'sugerencia') then
    return 'Trae una cuenta sugerida por el modelo: la revisa una persona.';
  end if;
  if p_doc.version > 1 then return 'Volvió de World Office: lo revisa una persona.'; end if;
  if p_doc.tipo_documento = 'NC' then return 'Es una nota crédito: la revisa una persona.'; end if;
  if jsonb_typeof(p_doc.explicacion -> 'alertas') = 'array' and jsonb_array_length(p_doc.explicacion -> 'alertas') > 0 then
    return 'Trae algo distinto: lo revisa una persona.';
  end if;
  if jsonb_typeof(p_doc.explicacion -> 'correcciones') = 'array' and jsonb_array_length(p_doc.explicacion -> 'correcciones') > 0 then
    return 'Tiene correcciones hechas a mano.';
  end if;
  if p_doc.total_centavos > v_politica.tope_centavos then return 'Su total pasa del tope.'; end if;

  v_reglas := public.reglas_del_documento(p_doc);
  if coalesce(array_length(v_reglas, 1), 0) = 0 then return 'No salió de una regla.'; end if;
  select count(*) into v_menos from unnest(v_reglas) as u(id)
    where not exists (select 1 from public.reglas r where r.id = u.id and r.empresa_id = p_doc.empresa_id and r.activa and r.confirmaciones >= v_politica.confirmaciones_minimas);
  if v_menos > 0 then return format('Su regla todavía no se ha confirmado %s veces a mano.', v_politica.confirmaciones_minimas); end if;

  -- Proveedor conocido: está en el catálogo y una persona ya le aprobó al menos un documento.
  if p_doc.tercero is null
     or not exists (select 1 from public.catalogo_wo c where c.empresa_id = p_doc.empresa_id and c.tipo = 'tercero' and c.codigo = p_doc.tercero)
     or not exists (select 1 from public.documentos d where d.empresa_id = p_doc.empresa_id and d.tercero = p_doc.tercero and d.id <> p_doc.id
                      and d.aprobado_por is not null and not d.aprobacion_automatica and d.estado not in ('en_revision', 'descartado')) then
    return 'El proveedor no es conocido: nadie le ha aprobado todavía un documento.';
  end if;
  return null;
end $$;
