-- R32 · Lo que le faltó a la 139: la tabla de reportes tenía también un único por módulo, sede y mes (migración 50).
-- Con dos reportes de toda la empresa en el mismo mes en conciliación («Tarjeta de crédito» y «Créditos»), el segundo
-- chocaba con el primero (23505). El único pasa a ser por módulo, sede, mes y título, como el reemplazo de la 139.
alter table reportes drop constraint reportes_empresa_id_modulo_sede_id_periodo_key;
alter table reportes add constraint reportes_por_titulo unique nulls not distinct (empresa_id, modulo, sede_id, periodo, titulo);
