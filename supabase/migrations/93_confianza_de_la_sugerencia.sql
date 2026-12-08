-- Diseño, fase 3 · La confianza de una sugerencia del modelo.
-- No la dice el modelo: la calcula el servidor con lo que personas ya aprobaron (nucleo/sugerencias.ts,
-- confianzaDe) y queda guardada con la sugerencia, con su porqué en una línea. Una sugerencia anterior a esta
-- migración queda sin confianza, y la pantalla no muestra la fila.

alter table sugerencias
  add column confianza text check (confianza in ('alta', 'media', 'baja')),
  add column confianza_porque text;

-- La de 80_confianza.sql, con las dos columnas nuevas.
create or replace function ciclo_guardar_sugerencias(p_modulo text, p_sugerencias jsonb) returns integer
  language plpgsql
  set search_path = ''
  as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_item jsonb;
  v_fuente uuid;
  v_doc uuid;
  v_linea uuid;
  v_guardadas integer := 0;
begin
  if v_empresa is null then
    raise exception 'Sin sesión.' using errcode = '42501';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_sugerencias, '[]'::jsonb)) loop
    v_fuente := nullif(v_item ->> 'fuente_id', '')::uuid;
    v_doc := null;
    v_linea := null;
    if coalesce((v_item ->> 'valida')::boolean, false) then
      select d.id into v_doc from public.documentos d
        where d.fuente_id = v_fuente and d.estado <> 'descartado' and d.sugerido order by d.creado_en desc limit 1;
      select l.id into v_linea from public.lineas l
        where l.documento_id = v_doc and l.descripcion = v_item ->> 'item' and l.explicacion ->> 'origen' = 'sugerencia' order by l.orden limit 1;
    end if;
    insert into public.sugerencias (empresa_id, modulo, sede_id, fuente_id, documento_id, linea_id, proveedor, item, modelo, version_prompt, candidatos, respuesta, valida, razon, pedida_por,
                                    confianza, confianza_porque)
    values (v_empresa, p_modulo, nullif(v_item ->> 'sede_id', '')::uuid, v_fuente, v_doc, v_linea, v_item ->> 'proveedor', v_item ->> 'item',
            v_item ->> 'modelo', v_item ->> 'version_prompt', coalesce(v_item -> 'candidatos', '{}'::jsonb), coalesce(v_item -> 'respuesta', 'null'::jsonb),
            coalesce((v_item ->> 'valida')::boolean, false), v_item ->> 'razon', (select auth.uid()),
            case when coalesce((v_item ->> 'valida')::boolean, false) then nullif(v_item ->> 'confianza', '') end,
            case when coalesce((v_item ->> 'valida')::boolean, false) then nullif(v_item ->> 'confianza_porque', '') end);
    v_guardadas := v_guardadas + 1;
  end loop;
  return v_guardadas;
end $$;
