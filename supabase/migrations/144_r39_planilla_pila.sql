-- R39 · La planilla PILA trae cédulas, salarios e IBC. La leen y la cargan solo quienes ven la nómina por su rol: la
-- dueña y el contador. La auxiliar no (su rol no trae nómina) y un colaborador nunca, ni con permisos marcados (D115):
-- además del permiso de nómina, la fila pide el rol. El contador no tiene «cargar» en nómina (su plantilla es ver,
-- aprobar y cerrar): la planilla la carga con «aprobar» en la nómina de la sede, que es lo que la revisa.
-- Las demás fuentes no cambian. tests/permisos.test.ts («R39: la planilla PILA…») lo comprueba.

drop policy fuentes_leer on fuentes;
create policy fuentes_leer on fuentes for select to authenticated
  using (empresa_id = (select mi_empresa()) and tiene_permiso(modulo, sede_id, 'ver')
         and (sede_id is not null or modulo <> 'conciliacion' or ve_toda_la_empresa('conciliacion'))
         and (tipo <> 'planilla_pila' or (select mi_rol()) in ('dueno', 'contador')));

drop policy fuentes_cargar on fuentes;
create policy fuentes_cargar on fuentes for insert to authenticated
  with check (empresa_id = (select mi_empresa()) and cargada_por = (select auth.uid())
              and (
                (tipo <> 'planilla_pila' and tiene_permiso(modulo, sede_id, 'cargar'))
                or (tipo = 'planilla_pila' and modulo = 'nomina' and sede_id is not null
                    and (select mi_rol()) in ('dueno', 'contador')
                    and (tiene_permiso('nomina', sede_id, 'cargar') or tiene_permiso('nomina', sede_id, 'aprobar')))
              ));
