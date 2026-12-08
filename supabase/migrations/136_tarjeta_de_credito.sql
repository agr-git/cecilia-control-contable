-- R31 · La tarjeta de crédito de la empresa (D117 [S]).
--   Dos motivos nuevos de la lista cerrada, de toda la empresa (sede nula) y de conciliación:
--   · «tarjeta_sin_factura»: una compra del extracto de la tarjeta sin factura de compra en World Office (pedirla al
--     comercio o hacer un documento soporte);
--   · «tarjeta_por_revisar»: dos cargos iguales el mismo día, dos facturas posibles, un valor distinto a lo que se le
--     debe al proveedor o una factura que sigue en «Necesita atención» de Compras.
--   La nota del mes (tipo interno CC, sale como NC) no necesita nada nuevo en la base: entra a la cola solo aprobada
--   (puerta 5), con su llave de origen (puerta 6) y gasta cupo (puerta 11), como las demás.

-- La lista entera de la 134, más dos.
alter table excepciones drop constraint excepciones_motivo_check;
alter table excepciones add constraint excepciones_motivo_check check (motivo in (
  'proveedor_nuevo', 'sin_regla', 'factura_duplicada', 'total_distinto_a_renglones',
  'pago_sin_factura', 'factura_ya_pagada', 'diferencia_fuera_de_tolerancia',
  'novedad_incompleta', 'empleado_sin_parametros', 'parametro_sin_vigencia',
  'receta_sin_ingrediente', 'sede_sin_historia_de_ventas', 'conteo_incompleto',
  'linea_sin_cruce', 'deposito_datafono_con_diferencia',
  'municipio_sin_tarifa', 'ingreso_distinto_al_libro', 'diferencia_de_retenciones',
  'world_office_no_responde', 'cambiado_en_world_office', 'saldo_migrado_no_cuadra',
  'fuente_ilegible',
  'sin_sede', 'cuenta_distinta_a_la_regla', 'compra_fuera_de_tolerancia',
  'sin_recibo_del_bien', 'recibido_distinto',
  'no_llego_a_world_office',
  'soporte_sin_datos', 'proveedor_sin_identificacion', 'valor_ilegible', 'soporte_repetido', 'soporte_periodo_cerrado',
  'caja_sin_cuadrar', 'diferencia_de_efectivo', 'dia_sin_ventas', 'forma_de_pago_desconocida', 'datafono_distinto_a_ventas',
  'caja_contada_otra_vez',
  -- R30
  'anticipo_con_dos_facturas',
  -- R31
  'tarjeta_sin_factura', 'tarjeta_por_revisar'
));
