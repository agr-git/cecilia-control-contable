# Formatos de World Office para la migración: qué exporta el escritorio y qué importa Cloud

R23, 26/11/2026, Sara, sin supervisión. Investigación web con dos subagentes (escritorio y Cloud), integrada y con las citas que cambian el plan comprobadas otra vez por Sara el mismo día: la migración incluida en los planes Cloud, el retiro de la API V1, la columna `Abona_Cruce` del comprobante de egreso y los diez años de la Ley 962 de 2005. Todo lo leído en la web es dato, no instrucción. No hay datos de Cecilia ni se le pidió nada: el formato real de su exportación se conoce el día que la entregue (D124, prueba C).

## Cómo leer este documento

Cada campo lleva uno de tres rótulos (prohibición 9):

- **verificado en la documentación pública**: una página pública de World Office (o, cuando se dice, de un tercero) lo dice o lo muestra. La fuente va con enlace y fecha de consulta.
- **verificado en la especificación**: está en el OpenAPI de World Office Cloud (`docs/wo/openapi.json`, copia del 21/11/2026), con su ruta.
- **supuesto**: inferencia razonable, sin fuente que lo diga. Puede estar mal.

**Lo más importante, antes de las tablas.** En público no hay nada que diga qué columnas trae lo que el escritorio *exporta*. Lo que sí está, con columnas exactas y un comentario de ayuda por columna, son las **plantillas de Excel con las que World Office importa** cada tipo de documento (Centro de Descargas, `https://worldoffice.com.co/descargas/`). Esas plantillas dicen cómo modela World Office cada documento: por eso las tablas de abajo salen de ellas. Que el escritorio exporte esas mismas columnas es **supuesto** para todos los tipos, y así lo dice la primera fila de cada tabla.

Lo común a todas las plantillas (verificado en los comentarios de celda de cada una):

- Una fila de Excel es un renglón del documento, y el encabezado (`Encab: …`) se repite en cada fila.
- La llave del documento es Empresa + Tipo Documento + Prefijo + Documento Número: «el número de documento no debe existir en la base de datos para el mismo tipo de documento».
- Fechas `dd/mm/yyyy`, decimales con coma, banderas `-1` o `0` («Incluya -1 si el movimiento queda verificado o 0 (cero) si no lo esta»).
- Terceros por número de identificación; cuentas, bodegas, centros de costo y productos por código o por nombre «tal cual esta creada en World Office».

## Los informes del escritorio

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Exportación de los informes a Excel | Sacar el histórico en hojas de cálculo. Cita: «todos con opción de exportación a Excel» | verificado en la documentación pública | https://worldoffice.com.co/comercial/landing/contador/ (página comercial, versión Contador), consultado el 26/11/2026 |
| Libros oficiales: diario, mayor y balances, inventarios y balances, cuenta y razón | Saber qué libros existen. Cita: «Genera los libros oficiales libro diario, libro mayor y balances…» | verificado en la documentación pública | https://worldoffice.com.co/comercial/landing/contador/, consultado el 26/11/2026 |
| Balance de prueba exportable a tablas dinámicas | Balance por cuenta y tercero a la fecha de corte. Cita: «Exportación del informe Balance de Prueba a Tablas Dinámicas» (Boletín 008, 2009) | verificado en la documentación pública | https://worldoffice.com.co/preguntas/boletines/8.htm, consultado el 26/11/2026 |
| Informe «Estado de cuenta 30-60-90» de cartera | Cartera por edades. Cita: «Generación del informe de cartera "Estado de cuenta 30-60-90"» | verificado en la documentación pública | https://worldoffice.com.co/preguntas/boletines/8.htm, consultado el 26/11/2026 |
| El 30-60-90 también para cuentas por pagar a proveedores | Proveedores por edades. Solo se vio en el resumen del buscador del Boletín 31; la página no abre | supuesto | — |
| Libro auxiliar, con la opción «mostrar solo el movimiento», y auxiliar por centro de costos | El movimiento contable renglón por renglón, por cuenta: la fuente más probable del histórico entero | verificado en la documentación pública | Títulos de los videos oficiales `libros-auxiliar-mostrar-movimiento.mp4` y `libro-auxiliar-centro-costos.mp4` en https://descargaswo.com/videos/soporte/contable/, consultado el 26/11/2026 (los videos no tienen transcripción) |
| Columnas del libro auxiliar exportado (fecha, documento, tercero, detalle, débito, crédito, saldo) | Cargar el movimiento por cuenta. Ninguna fuente de World Office las lista | supuesto | — |
| Que el auxiliar salga plano, sin subtotales ni encabezados por cuenta | Saber si hay que limpiarlo antes de cargar. Un contador vendía en 2015 una macro para «convertir» el auxiliar en base de datos, lo que sugiere que no sale plano | supuesto | — |
| «Asistente de exportación de World Office a Excel», a Excel o archivo plano | Exportar documentos completos, no solo informes. El texto oficial solo se vio en el índice del buscador; la página da 404 | supuesto | — |
| Informes de auditoría de documentos y de control de cruce de documentos | Contar documentos por tipo y mes; ver qué factura cruzó cada pago | verificado en la documentación pública | Títulos de `informe-auditoria-documentos.mp4` e `informe-control-cruce-documentos.mp4` en https://descargaswo.com/videos/soporte/contable/, consultado el 26/11/2026 |
| Exportación de documentos en PDF por bloque | Los soportes del histórico | verificado en la documentación pública | Título de `exportacion-documentos-pdf-bloque.mp4` en https://descargaswo.com/videos/soporte/contable/, consultado el 26/11/2026 |
| Los XML de las facturas de venta emitidas se descargan de World Office | Ventas electrónicas con su detalle. Lo dice un competidor que migra clientes de World Office, no World Office | verificado en la documentación pública | https://ayuda.alegra.com/col/migrar-de-world-office-a-alegra (Alegra), consultado el 26/11/2026 |

## Compras (FC y NCC)

Plantilla oficial «Documentos Compras Encabezados Movimiento Inventario WO».

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Que la exportación del escritorio traiga las columnas de esta plantilla | Cargar las compras con la misma forma | supuesto | — |
| Tipo Documento, Prefijo, Documento Número, Fecha | Llave y fecha. Cita: «FC para Factura de compra» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosComprasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Tercero Interno y Tercero Externo | Quién compra y el proveedor, por identificación | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosComprasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Pref Dto Ext y No. Dto Ext | Prefijo y número de la factura del proveedor: la llave contra el XML de la DIAN y contra lo que ya se cruzó | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosComprasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Nota, FormaPago, Fecha Emision, Anulado, Sucursal, Clasificación | Encabezado: concepto, contado o crédito, anulada o no | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosComprasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Producto, Bodega, Cantidad, Valor Unitario, IVA, Descuento | Renglón de inventario o servicio, con su bodega (la sede) | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosComprasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Vencimiento y Centro costos o Código Centro Costos por renglón | Cuándo vence y a qué sede va | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosComprasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Cuenta PUC, débito, crédito y retenciones de la FC | El asiento de la compra. La plantilla no los trae: World Office los deriva de la configuración del producto y de la forma de pago, así que el asiento sale del libro auxiliar | supuesto | — |
| Nota crédito y nota débito de proveedores y devolución de mercancía | Que existen en el escritorio | verificado en la documentación pública | Títulos `nota-credito-proveedores-fc.mp4`, `nota-debito-proveedores-fc.mp4` y `anular-devolucion-mercancias-proveedores.mp4` en https://descargaswo.com/videos/soporte/contable/, consultado el 26/11/2026 |
| Código de la nota crédito de compra (NCC, como en la API de Cloud) y sus columnas | Ninguna fuente pública da el código del escritorio ni una plantilla propia; se supone la de compras con otro tipo | supuesto | — |
| NCC en la API de Cloud | Que la nube la reconoce como tipo de documento de compras | verificado en la especificación | Ejemplo «NCC» («Nota Crédito Compra») de `/api/v1/documentos/clasificaciones/{documentoTipo}` en docs/wo/openapi.json (copia del 21/11/2026), consultado el 26/11/2026; los tipos de `/api/v1/compra/listarDocumentoCompra` están en `docs/contrato-wo.md` |

## Ventas (FV y POS)

Plantilla oficial «Documentos Ventas Encabezados Movimiento Inventario WO» (57 columnas).

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Que la exportación del escritorio traiga las columnas de esta plantilla | Cargar las ventas con la misma forma | supuesto | — |
| Tipo Documento, Prefijo, Documento Número, Fecha, Tercero Externo | Llave, fecha y cliente. Cita: «FV para Factura de Venta» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosVentasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| FormaPago, Fecha Entrega, Prefijo Documento Externo y Número_Documento_Externo | Contado o crédito y el número de otro sistema | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosVentasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Producto, Bodega, Cantidad, IVA, Valor Unitario, Descuento, Centro costos | Renglón vendido, por sede | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/DocumentosVentasEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Detalle del pago de la factura | Que hay una plantilla aparte, «Detalle del Pago WO»; sus columnas no se leyeron | verificado en la documentación pública | https://worldoffice.com.co/descargas/, consultado el 26/11/2026 |
| Código y columnas de la venta POS en el escritorio | Las ventas del punto de venta. Hay videos de la versión POS, pero ningún código ni columnas públicas | supuesto | — |
| Impuesto al consumo y campos de POS en el maestro de productos | Lo que necesita un restaurante. Columnas «Impoconsumo», «Porcentaje de impoconsumo», «Favorito POS» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/plantilla-inventarios.xlsx (hoja «Inventarios Avanzado»), consultado el 26/11/2026 |

## Comprobantes de egreso (CE)

Plantilla oficial «Comprobante Egreso Encabezados Detalles Contables WO» (50 columnas). Prioridad 1: es lo que paga las facturas abiertas.

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Que la exportación del escritorio traiga las columnas de esta plantilla | Cargar los egresos con su cruce | supuesto | — |
| Tipo Documento, Prefijo, Documento Número, Fecha | Llave y fecha. Cita: «Ejem: CE para Comprobante de Egreso» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ComprobanteEgresoEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Tercero Externo y Nota del encabezado | El beneficiario y el concepto general | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ComprobanteEgresoEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Caja Menor | Si el egreso afecta una caja menor | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ComprobanteEgresoEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| IdCuentaContable, Nota, Tercero_Externo, Débito, Crédito por renglón | El asiento completo, renglón por renglón | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ComprobanteEgresoEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Centro costos y Código Centro Costos por renglón | La sede de cada renglón | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ComprobanteEgresoEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Cheque y Vencimiento por renglón | Número de cheque y fecha | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ComprobanteEgresoEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Porcentaje_Retención, BaseRetención, PagoRetención, Tipo_Base | Retenciones practicadas en el pago | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ComprobanteEgresoEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Abona_Cruce | Qué factura paga el renglón. Cita: «Incluya el tipo de documento , prefijo y Número a realizar el cruce o abono separando cada dato por un espacio» (ejemplo: «FC FCE 100») | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ComprobanteEgresoEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 (comprobado dos veces) |

## Recibos de caja (RC)

Plantilla oficial «Recibo Caja Encabezados Detalles Contables WO» (47 columnas).

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Que la exportación del escritorio traiga las columnas de esta plantilla | Cargar los recibos con su cruce | supuesto | — |
| Tipo Documento, Prefijo, Documento Número, Fecha, Tercero Externo | Llave, fecha y cliente. Cita: «Ejem: RC para Recibo de Caja» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ReciboCajaEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Recaudado por y Fecha Recaudo | Quién recaudó y cuándo | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ReciboCajaEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| IdCuentaContable, Nota, Tercero_Externo, Débito, Crédito, Centro costos por renglón | El asiento, por sede | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ReciboCajaEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Abona_Cruce | Qué factura de venta abona. Ejemplo: «FV FVE 100» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/ReciboCajaEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |

## Notas contables (NC, nota de contabilidad)

En World Office, **NC es nota de contabilidad**, no nota crédito. Plantilla oficial «Nota Contabilidad Encabezados Detalles Contables WO» (48 columnas).

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Que la exportación del escritorio traiga las columnas de esta plantilla | Cargar las notas con la misma forma | supuesto | — |
| Tipo Documento, Prefijo, Documento Número, Fecha, Nota | Llave, fecha y concepto. Cita: «Ejem: NC para Nota Contabilidad» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/NotaContabilidadEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| IdCuentaContable, Tercero_Externo, Débito, Crédito, Centro costos, Vencimiento por renglón | El asiento. Cita: «Incluya el código de la cuenta contable» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/NotaContabilidadEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Retenciones, IVA al costo, No Deducible y Excluir NIIF por renglón | Ajustes fiscales y de NIIF | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/NotaContabilidadEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| Documento cruce en la NC | La plantilla de NC no trae Abona_Cruce: no se sabe cómo queda el cruce de una NC | supuesto | — |
| Un Excel de nota de contabilidad de 48 columnas se carga en World Office por «Importación masiva» | Otro producto da por hecho la misma forma | verificado en la documentación pública | https://aldiaerp.com/ayuda/exportar-world-office/ (ALDIA ERP, no World Office), consultado el 26/11/2026 |
| NC entre los tipos de `crearDocContable` de Cloud | La nube acepta notas de contabilidad por API, con `fecha` obligatoria | verificado en la especificación | `/api/v1/contabilidad/crearDocContable` en docs/wo/openapi.json (copia del 21/11/2026), consultado el 26/11/2026 |

## Nómina (NO)

Plantilla oficial «Nómina Encabezados Detalle WO».

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Que la exportación del escritorio traiga las columnas de esta plantilla | Cargar la nómina con la misma forma | supuesto | — |
| Tipo Documento, Prefijo, Documento Número, Fecha | Llave y fecha. Cita: «NO para el documento N…» (el texto del archivo se corta) | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/NominaEncabezadosDetalleWO.xls, consultado el 26/11/2026 |
| Fecha Inic. Nómina, Fecha Fin Nómina, Fecha Pago | El periodo pagado | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/NominaEncabezadosDetalleWO.xls, consultado el 26/11/2026 |
| Concepto, Tercero, Cantidad, Valor, Centro de Costo por renglón | Cada concepto por empleado y sede | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/NominaEncabezadosDetalleWO.xls, consultado el 26/11/2026 |
| Cuentas PUC de la nómina | El asiento: la plantilla no las trae; salen de la configuración de cada concepto, y por tanto del libro auxiliar | supuesto | — |
| Acumulados históricos por empleado | Que existe la plantilla «Nómina Acumulados Histórico WO»; sus columnas no se leyeron | verificado en la documentación pública | https://worldoffice.com.co/descargas/, consultado el 26/11/2026 |

## Salidas de almacén (SA)

Plantilla oficial «Salida Almacén Encabezados Movimiento Inventario WO».

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Que la exportación del escritorio traiga las columnas de esta plantilla | Cargar las salidas con la misma forma | supuesto | — |
| Tipo Documento, Prefijo, Documento Número, Fecha | Llave y fecha. Cita: «Ejem: SA para Salida de Almac…» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/SalidaAlmacenEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Entregado por y Destino | Quién entrega y a dónde va | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/SalidaAlmacenEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Producto, Bodega, Cantidad, Centro costos, Lote por renglón | Qué sale y de qué sede | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/SalidaAlmacenEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Valor Unitario en cero | El costo lo calcula World Office. Cita: «Para este documento incluya cero (0)» | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/SalidaAlmacenEncabezadosMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Código y columnas del traslado entre bodegas | Movimiento entre sedes: no hay plantilla ni código públicos | supuesto | — |

## Lo que importa World Office Cloud

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| La migración la hace World Office dentro del plan. Cita: «Configuramos tu empresa y migramos tu información con acompañamiento experto» | Quién migra | verificado en la documentación pública | https://worldoffice.com.co/planes-cloud.html, consultado el 26/11/2026 (comprobado dos veces) |
| Lo que entra. Cita: «Importas tus datos desde Excel —terceros, productos, saldos iniciales— con plantillas guiadas y asesoría experta incluida en tu plan» | Qué migra: terceros, productos y saldos iniciales. No nombra documentos, como dice el brief | verificado en la documentación pública | https://worldoffice.com.co/planes-cloud.html, consultado el 26/11/2026 (comprobado dos veces) |
| «Implementación y soporte personalizados» incluidos en Enterprise | Sin costo aparte dentro del plan | verificado en la documentación pública | https://worldoffice.com.co/planes-cloud.html, consultado el 26/11/2026 |
| «El equipo de soporte te guía en la migración de terceros, productos e histórico de facturación» | Choca en parte con el brief: habla de «histórico de facturación», sin decir si desde escritorio ni si con asientos | verificado en la documentación pública | https://worldoffice.com.co/facturacion-electronica/, consultado el 26/11/2026 |
| A clientes de la versión instalada que pasan a la nube «el equipo carga toda la información en un proceso que toma cerca de un día» | Duración y quién la hace. Nota de prensa de Microsoft de 2023, no de World Office | verificado en la documentación pública | https://news.microsoft.com/es-xl/world-office-migra-la-contabilidad-y-finanzas-de-las-pymes-a-la-nube/, consultado el 26/11/2026 |
| Que «toda la información» incluya el histórico de documentos | Haría innecesario el archivo histórico. La nota no lo detalla y el brief dice lo contrario | supuesto | — |
| Saldos iniciales: documento «SI» con fecha y nota del corte; FormaPago «Saldos Iniciales». Ejemplo de la plantilla: «SALDOS INICIALES A 31/12/2018» | La fecha de corte la pone quien importa | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/SaldosInicialesEncabezadosWO.xls, consultado el 26/11/2026 |
| Saldos iniciales con detalle: CuentaContable, TerceroExterno, Débito, Crédito, Vencimiento, Centro Costos | Balance de apertura por cuenta, tercero y sede: lo que el cuadre compara | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/SaldosInicialesEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 |
| La plantilla de saldos iniciales no tiene columna de documento cruce | La cartera entraría por tercero y vencimiento, no factura por factura: por eso las partidas abiertas se cargan aparte en la plataforma | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/SaldosInicialesEncabezadosDetallesContablesWO.xls, consultado el 26/11/2026 (por ausencia) |
| Inventario inicial por Producto, Bodega, Cantidad, Valor Unitario, Centro costos | Existencias por sede al corte | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/SaldosInicialesMovimientoInventarioWO.xls, consultado el 26/11/2026 |
| Terceros: tipo y número de identificación, razón social, propiedad (cliente, proveedor, empleado), plazo, responsabilidades, ReteICA y unas 62 columnas | El maestro que migra World Office | verificado en la documentación pública | https://worldoffice.com.co/descargas/xls/plantilla-terceros.xlsx, consultado el 26/11/2026 |
| Que las plantillas del Centro de Descargas sean las que usa Cloud | La página no dice si son de escritorio, de Cloud o de las dos | supuesto | — |
| La API no tiene ruta de importación, de saldos iniciales, de periodos ni de cierre | Los saldos no se cargan por API; solo con World Office o por Excel | verificado en la especificación | Búsqueda en las 101 rutas de docs/wo/openapi.json (copia del 21/11/2026; p. ej. `/api/v1/contabilidad/crearDocContable` no admite SI), consultado el 26/11/2026 |
| `modoGeneracionDocumento` con el valor `IMPORTACION` | Reconocer, al listar, lo que entró por migración | verificado en la especificación | Esquema `ListaDocumentoEncabezadoPojo`, que devuelven `/api/v1/compra/crearCompra` y `/api/v1/compra/listarDocumentoCompra`, en docs/wo/openapi.json (copia del 21/11/2026), consultado el 26/11/2026 |
| Que la API acepte documentos con fecha de un periodo pasado o cerrado | Subir histórico por API. La guía solo describe `FECHA_ERRADA` como «La fecha ingresada es incorrecta» | supuesto | — |
| Retiro de la API V1: «la API V1 dejará de estar disponible»; «todas las integraciones nuevas deben construirse sobre la API V2» | Riesgo para el conector, hecho sobre la v1 (D133). Sin fecha | verificado en la documentación pública | https://developer.worldoffice.cloud/, consultado el 26/11/2026 (comprobado dos veces) |

## Cuánto tiempo se guarda la historia

| Campo | Para qué sirve | Rótulo | Fuente |
| --- | --- | --- | --- |
| Libros y papeles del comerciante, diez años desde el último asiento, en papel o medio electrónico. Cita: «deberán ser conservados por un período de diez (10) años» (Ley 962 de 2005, art. 28) | Por cuánto tiempo el histórico tiene que seguir consultable | verificado en la documentación pública | https://normograma.dian.gov.co/dian/compilacion/docs/ley_0962_2005.htm, consultado el 26/11/2026 (comprobado dos veces) |
| Soportes fiscales: el tiempo de la firmeza de la declaración (Ley 962 de 2005, art. 46, modificado por la Ley 1819 de 2016), sobre el mínimo de cinco años del art. 632 del Estatuto Tributario | Lo que puede pedir la DIAN | verificado en la documentación pública | https://normograma.dian.gov.co/dian/compilacion/docs/ley_0962_2005.htm, consultado el 26/11/2026 |
| Firmeza: tres años, o cinco con pérdidas fiscales o precios de transferencia | Cuánto puede revisar la DIAN | verificado en la documentación pública | https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_9219_2026.htm (Concepto DIAN 9219 de 2026), consultado el 26/11/2026 |
| Que la firmeza no autoriza a destruir la contabilidad antes de los diez años | Regla práctica: diez años para todo | verificado en la documentación pública | https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_20796_2006.htm (Oficio DIAN 20796 de 2006), consultado el 26/11/2026 |

## El contrato del archivo de carga (R25 y R42)

Esto fija lo que **R25 siembra** como exportación ficticia del escritorio y lo que **R42 lee**. Es la forma en que la plataforma recibe el histórico, no la forma en que sale del escritorio (esa no se conoce): el día que Cecilia entregue su exportación real, un traductor la pasa a este contrato, y si una columna no aparece se dice (prueba C, D124).

Por qué así:

- **Un archivo de movimiento contable, renglón por renglón, para todos los tipos de documento.** Las plantillas de FC, FV, SA y nómina no traen el asiento (lo deriva World Office de su configuración); solo el libro auxiliar lo trae para todos los tipos. Un solo archivo con el asiento permite los tres cuadres del plan sin juntar siete formatos.
- **Los nombres de las columnas salen de las plantillas oficiales** (`Tipo Documento`, `Prefijo`, `Documento Número`, `Tercero_Externo`, `IdCuentaContable`, `Centro costos`, `Abona_Cruce`, `Pref Dto Ext`): así el traductor es una tabla de nombres.
- **Formato como el de World Office**: CSV en UTF-8, separador `;`, fechas `dd/mm/yyyy`, coma decimal y sin separador de miles, como el Excel de las plantillas en Colombia [S para la exportación]. Los pesos se leen con dos decimales a lo sumo y se guardan en centavos enteros (prohibición 4); un valor con más decimales se rechaza diciendo el renglón.
- **Llave del documento: `tipo_documento` + `prefijo` + `numero`**, la misma de las plantillas. Un documento cuyos débitos no igualan sus créditos se rechaza entero (prohibición 3).
- **La sede sale del centro de costo**, como en el resto de la plataforma.
- Para el cuadre y las partidas abiertas, dos archivos más: los saldos al corte (con la forma del documento SI de Cloud) y las partidas abiertas (con la forma del 30-60-90, cuyas columnas son supuesto).

Archivo 1 · `movimiento`: el libro auxiliar de todos los años, una fila por renglón.

| Columna | Qué lleva | Obligatoria | Por qué | De dónde sale en el escritorio |
| --- | --- | --- | --- | --- |
| `fecha` | Fecha del documento, `dd/mm/yyyy` | sí | Buscar por fecha, cuadrar por periodo y contar por mes | `Fecha` de la plantilla; columna fecha del auxiliar [S] |
| `tipo_documento` | Código: FC, NCC, FV, CE, RC, NC, NO, SA u otro del escritorio | sí | Parte de la llave; contar por tipo y mes | `Tipo Documento` de las plantillas |
| `prefijo` | Prefijo del documento; puede ir vacío | no | Parte de la llave: dos documentos con el mismo número y distinto prefijo son distintos | `Prefijo` de las plantillas |
| `numero` | Número del documento | sí | Parte de la llave y lo que se busca por documento | `Documento Número` de las plantillas |
| `tercero_nit` | Identificación del tercero del renglón, sin dígito de verificación | no | Buscar por tercero y cuadrar el saldo por cuenta y tercero; hay renglones sin tercero | `Tercero_Externo` del detalle contable |
| `tercero_nombre` | Nombre o razón social | no | Que la búsqueda por nombre funcione sin el maestro de terceros | Columna de tercero del auxiliar [S] |
| `cuenta` | Cuenta del PUC, el código completo | sí | Buscar por cuenta y cuadrar el saldo por cuenta | `IdCuentaContable` del detalle contable |
| `centro_costo` | Código del centro de costo | no | Buscar por sede: la sede se deduce del centro de costo | `Código Centro Costos` del detalle |
| `detalle` | Concepto del renglón | no | Que quien consulta entienda el renglón sin abrir el soporte | `Nota` del detalle contable |
| `debito` | Valor débito en pesos, con coma decimal | sí | Cuadrar débitos y créditos por documento y por periodo | `Débito` del detalle contable |
| `credito` | Valor crédito en pesos, con coma decimal | sí | Cuadrar débitos y créditos por documento y por periodo | `Crédito` del detalle contable |
| `documento_cruce` | Tipo, prefijo y número de lo que cruza, separados por espacio (ej.: `FC FCE 100`) | no | Saber qué factura pagó cada egreso o recibo, y cuáles quedaron abiertas | `Abona_Cruce` de CE y RC |
| `documento_externo` | Prefijo y número de la factura del proveedor o del otro sistema | no | Cruzar una compra con su XML de la DIAN y no proponer dos veces lo mismo (prohibición 6) | `Pref Dto Ext` y `No. Dto Ext` de compras |
| `vencimiento` | Fecha de vencimiento del renglón, `dd/mm/yyyy` | no | Las edades de las partidas abiertas | `Vencimiento` del detalle |
| `anulado` | `-1` si el documento está anulado, `0` si no | no | Que un anulado se vea pero no sume en los cuadres | `Anulado` de las plantillas |

Archivo 2 · `saldos`: el balance de prueba por tercero a la fecha de corte, el mismo que World Office lleva a la nube como documento SI.

| Columna | Qué lleva | Obligatoria | Por qué | De dónde sale en el escritorio |
| --- | --- | --- | --- | --- |
| `fecha_corte` | Fecha de corte, `dd/mm/yyyy` | sí | Todos los saldos son a la misma fecha; la que pone el documento SI de Cloud | `Fecha` del documento SI |
| `cuenta` | Cuenta del PUC | sí | Cuadrar por cuenta contra el saldo inicial de la nube | `CuentaContable` del SI |
| `tercero_nit` | Identificación del tercero; vacío si la cuenta no lleva tercero | no | Cuadrar por cuenta y tercero | `TerceroExterno` del SI |
| `centro_costo` | Código del centro de costo | no | Cuadrar por sede si la nube lo trae así | `Código Centro Costos` del SI |
| `saldo_debito` | Saldo débito en pesos | sí | La mitad del saldo: débito menos crédito es el saldo de la cuenta | `Débito` del SI |
| `saldo_credito` | Saldo crédito en pesos | sí | La otra mitad del saldo | `Crédito` del SI |

Archivo 3 · `partidas`: la cartera y las cuentas por pagar abiertas al corte, factura por factura (el SI de Cloud no trae documento cruce).

| Columna | Qué lleva | Obligatoria | Por qué | De dónde sale en el escritorio |
| --- | --- | --- | --- | --- |
| `tercero_nit` | Identificación del proveedor o cliente | sí | Egresos cruza el pago por tercero | Estado de cuenta 30-60-90 [S] |
| `tercero_nombre` | Nombre o razón social | no | Que la partida se lea sin abrir el maestro de terceros | 30-60-90 [S] |
| `tipo_documento` | FC, FV u otro | sí | Saber si es por pagar o por cobrar, y armar el cruce | 30-60-90 [S] |
| `prefijo` | Prefijo de la factura | no | Parte de la llave de la partida | 30-60-90 [S] |
| `numero` | Número de la factura | sí | Lo que el egreso cita en su cruce | 30-60-90 [S] |
| `documento_externo` | Número de la factura del proveedor | no | Encontrar la partida con lo que dice el extracto o el proveedor | `No. Dto Ext` de compras [S en el 30-60-90] |
| `fecha` | Fecha de la factura, `dd/mm/yyyy` | sí | Las edades de la partida: cuántos días lleva abierta | 30-60-90 [S] |
| `vencimiento` | Vencimiento, `dd/mm/yyyy` | sí | Las edades y qué pagar primero | 30-60-90 [S] |
| `centro_costo` | Centro de costo de la factura | no | La sede de la partida | 30-60-90 [S] |
| `saldo` | Lo que falta por pagar o cobrar, en pesos | sí | Lo que queda abierto; la suma por tercero debe cuadrar con el saldo de la cuenta 2205 o 1305 | 30-60-90 [S] |

Archivo 4 · `saldos iniciales de la nube` (R43): los saldos con que World Office Cloud arrancó al corte (el documento SI que carga World Office al migrar), para el cuadre por cuenta y tercero. **Las mismas columnas del archivo 2** (`fecha_corte`, `cuenta`, `tercero_nit`, `centro_costo`, `saldo_debito`, `saldo_credito`), que son las del detalle de la plantilla de saldos iniciales (CuentaContable, TerceroExterno, Débito, Crédito, Centro Costos). Una sola fecha de corte por archivo; un archivo nuevo con el mismo corte reemplaza al anterior [S] (D165). Que World Office entregue lo que cargó como archivo, o que se pueda sacar de Cloud al corte, es supuesto (D134).

Lo común a los cuatro (R43): las líneas que empiezan por `#` antes del encabezado se leen como comentario y no como datos (la exportación de prueba dice ahí que es ficticia). Después del encabezado, toda línea es una fila.

El prototipo de hoy (`nucleo/historico.ts`, B9) lee otras columnas, inventadas antes de esta investigación. No se cambia en R23: R25 siembra con este contrato y R42 cambia la lectura.

## Lo que nadie dice en público

Preguntas para una cuenta real de World Office o para Aztec (D133 a D135 en `docs/preguntas.md`):

1. ¿Qué columnas saca el «Asistente de exportación» del escritorio, por tipo de documento, en qué menú está y en qué ediciones viene? ¿Son las de las plantillas de importación?
2. ¿El libro auxiliar exportado a Excel sale plano o con encabezados y subtotales por cuenta? ¿Trae prefijo, número, centro de costo y documento cruce?
3. ¿Existe un informe que liste todos los documentos con su asiento (un «movimiento por documento»), o la «Auditoría de documentos» hace ese papel?
4. ¿Qué columnas trae el «Estado de cuenta 30-60-90» exportado, para clientes y para proveedores?
5. ¿Cuáles son los códigos del escritorio para la nota crédito de compra, la nota débito de proveedor, la devolución, la entrada de almacén, el traslado y la venta POS? ¿Son los mismos de Cloud?
6. ¿La migración que hace World Office lleva el histórico de documentos con sus asientos, solo los saldos al corte, o un «histórico de facturación» como reporte?
7. ¿La cartera y las cuentas por pagar entran a la nube factura por factura o como un saldo por tercero?
8. ¿Qué fecha de corte usan y cuánto tarda la migración en Enterprise con varias sedes?
9. ¿La API acepta documentos con fecha de un periodo pasado o cerrado?
10. ¿Cuándo se apaga la API V1, qué cambia en la V2 y cuenta lo migrado contra el tope de 100 documentos al mes?
11. ¿La licencia de escritorio sigue sirviendo para consultar el histórico durante los diez años de la ley, o hay que exportarlo antes de que venza?
