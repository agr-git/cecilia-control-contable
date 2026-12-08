-- R41 · El auxiliar por cuenta que exporta World Office se carga en Impuestos (fuente de respaldo, D121 [S]): es de toda
-- la empresa (sin sede) y lo carga quien revisa Impuestos de todas las sedes. El contador no tiene «cargar» en
-- impuestos (su plantilla es ver, aprobar y cerrar): lo carga con «aprobar», como la planilla PILA en nómina
-- (migración 144). Un colaborador nunca, ni con permisos marcados. Las demás fuentes no cambian.
-- tests/impuestos-cruces.test.ts lo comprueba.

drop policy fuentes_cargar on fuentes;
create policy fuentes_cargar on fuentes for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and cargada_por = (select auth.uid())
              and (
                (tipo not in ('planilla_pila', 'auxiliar_cuenta') and tiene_permiso(modulo, sede_id, 'cargar'))
                or (tipo = 'planilla_pila' and modulo = 'nomina' and sede_id is not null
                    and (select mi_rol()) in ('dueno', 'contador')
                    and (tiene_permiso('nomina', sede_id, 'cargar') or tiene_permiso('nomina', sede_id, 'aprobar')))
                or (tipo = 'auxiliar_cuenta' and modulo = 'impuestos' and sede_id is null
                    and (select mi_rol()) <> 'colaborador'
                    and (tiene_permiso('impuestos', null, 'cargar') or tiene_permiso('impuestos', null, 'aprobar')))
              ));
