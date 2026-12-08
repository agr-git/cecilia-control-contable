-- R24 · Personas eliminadas (D114), segunda parte: la prueba de permisos encontró que la eliminada aún leía su fila.
-- La eliminada no lee ni su propia fila: con la sesión que le quede, la aplicación la manda a «sin acceso». La dueña y el
-- contador la siguen leyendo, para el nombre de la bitácora.
drop policy perfiles_leer on perfiles;
create policy perfiles_leer on perfiles for select to authenticated
  using ((id = (select quien_mira()) and eliminada_en is null) or (empresa_id = (select mi_empresa()) and (select mi_rol()) in ('dueno', 'contador')));
