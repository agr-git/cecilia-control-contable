-- R41.5 · El buzón de recepción es de la empresa: lo lee quien ve Compras de toda la empresa (la dueña, el contador y la
-- auxiliar), no quien la ve en una sede. La migración 98 lo quería así («quien ve compras de todas las sedes»), pero
-- tiene_permiso con sede nula y «ver» deja pasar a quien vea el módulo en alguna sede (como en la 127 con las fuentes
-- de conciliación). Con los correos del operador de PILA (148) eso dejaba ver a un colaborador que llegó el pago de la
-- planilla y cuándo se leyó el buzón. tests/permisos.test.ts («R41.5: el correo del operador de PILA…») lo comprueba.

drop policy buzon_lecturas_leer on buzon_lecturas;
create policy buzon_lecturas_leer on buzon_lecturas for select to authenticated
  using (empresa_id = (select mi_empresa()) and ve_toda_la_empresa('compras'));

drop policy buzon_mensajes_leer on buzon_mensajes;
create policy buzon_mensajes_leer on buzon_mensajes for select to authenticated
  using (empresa_id = (select mi_empresa()) and ve_toda_la_empresa('compras'));

drop policy buzon_registro_leer on buzon_registro;
create policy buzon_registro_leer on buzon_registro for select to authenticated
  using (empresa_id = (select mi_empresa()) and ve_toda_la_empresa('compras'));
