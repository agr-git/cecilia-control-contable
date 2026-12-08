-- R25 · El histórico migrado es de toda la empresa: lo lee solo quien ve Migración en toda la empresa (revisión de R25).
-- Con tiene_permiso('migracion', null, 'ver') bastaba ver Migración en una sede para leer el histórico de todas. Es el
-- mismo hueco que la 127 cierra para la tarjeta y el crédito. Hoy nadie tiene Migración por sede; la regla queda igual.

drop policy historico_documentos_leer on historico_documentos;
drop policy historico_renglones_leer on historico_renglones;
drop policy saldos_iniciales_nube_leer on saldos_iniciales_nube;
create policy historico_documentos_leer on historico_documentos for select to authenticated
  using (empresa_id = (select mi_empresa()) and ve_toda_la_empresa('migracion'));
create policy historico_renglones_leer on historico_renglones for select to authenticated
  using (empresa_id = (select mi_empresa()) and ve_toda_la_empresa('migracion'));
create policy saldos_iniciales_nube_leer on saldos_iniciales_nube for select to authenticated
  using (empresa_id = (select mi_empresa()) and ve_toda_la_empresa('migracion'));
