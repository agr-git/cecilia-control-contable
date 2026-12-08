# Contrato de World Office · lo verificado y lo supuesto

Este archivo es la única fuente para el conector y para el servidor doble. Desde el 21 de noviembre de 2026 se escribe desde la especificación real de la API, no desde ejemplos sueltos.

**Fuente principal.** OpenAPI 3.0.1, «World Office API», versión 1.0, 101 operaciones, descargada el 21/11/2026 de `https://api.worldoffice.cloud/swagger`. La copia está en `docs/wo/openapi.json`, con 367.463 bytes y SHA-256 `5e15f253850ad61f96dd15f599e4c72b6f64560404a29ddc7ff425b521b88078`. Servidor declarado: `https://api.worldoffice.cloud`. Las rutas empiezan por `/api/v1/`.

**Fuentes secundarias.** Leídas el 17/11/2026: [portal de desarrolladores](https://developer.worldoffice.cloud/), [guía de uso](https://developer.worldoffice.cloud/guiaInterfaz.html), [ejemplos de implementación](https://developer.worldoffice.cloud/implementaciones.html) y página de planes (la dirección de entonces, `worldoffice.com.co/planesCloud.html`, da 404 desde el 28/11/2026; la vigente es [https://www.worldoffice.com.co/planes-cloud.html](https://www.worldoffice.com.co/planes-cloud.html)). La investigación del 21/11/2026 está en `docs/investigacion-world-office-y-contador.md`. La consulta del 28/11/2026 de la documentación pública, y lo que cambió con ella, está en «Lo que dijo la documentación pública el 28/11/2026», abajo.

Cada dato lleva uno de tres rótulos:

- **Verificado en la especificación:** está en `docs/wo/openapi.json` (ruta, método, esquema, campo o enumeración).
- **Verificado en la documentación pública:** lo dicen el portal, la guía o las páginas de World Office, pero no está en la especificación.
- **Supuesto:** comportamiento que ni la especificación ni la documentación dicen. Por ejemplo, qué cuenta contra el tope, si un filtro funciona sobre un campo, en qué campo llega un código de error, o qué hace World Office ante un duplicado. Puede estar mal.

Nada está verificado contra la API real: no hay cuenta, token ni ambiente de pruebas. La decisión que se apoya en este contrato es `docs/decisions/0005-reorientacion-world-office-causa-la-plataforma-controla.md`.

## Lo que dijo la documentación pública el 28/11/2026

Consulta del 28/11/2026, entre las 10:50 y las 11:30 (hora de Colombia), solo lectura, sin cuenta (notas fuera del repositorio). Por decisión de Alejo (28/11/2026), el archivo de especificación que el servidor de la V2 entrega sin clave no se usa ni se cita: aquí solo va lo que está en la documentación pública abierta. Lo que pide un cambio en el producto dice qué se hizo; lo demás queda como límite o como configuración que se le pide al cliente.

| # | Tema | Lo publicado | Qué hace la plataforma | Rótulo |
| --- | --- | --- | --- | --- |
| 1 | El código del tope | `MAXIMO_ALCANZADO` es «Para el proceso de eliminar varios registros, el límite es de 5 registros por petición» ([guía](https://developer.worldoffice.cloud/guiaInterfaz.html)). El tope de 100 solo lo nombra la [página de planes](https://www.worldoffice.com.co/planes-cloud.html): «hasta 100 documentos procesados al mes». Nadie dice qué responde la API al pasarlo, y la especificación no tiene 429 en ninguna ruta | El código de «sin cupo» es la variable de la conexión `WO_CODIGO_SIN_CUPO`; sin ella, `MAXIMO_ALCANZADO`, el de antes. La frase «Se acabó el cupo de documentos de World Office de este mes» es de la plataforma (`FRASE_SIN_CUPO`) y ya no va bajo el código de World Office; `MAXIMO_ALCANZADO` tiene la frase de la guía. La plataforma no deja salir el documento 101 por su propio contador (CC012), sin depender del código | Sentido de `MAXIMO_ALCANZADO` y el tope de 100: verificados en la documentación pública, consultado el 28/11/2026. El código real del tope: supuesto |
| 2 | Cómo se reconoce una compra de la DIAN | «Cada documento sincronizado se identifica por su prefijo y es consultable, editable y auditable como cualquier otro» ([causación automática](https://worldoffice.com.co/inteligencia-artificial/causacion-automatica-dian/)); el video oficial «Trae tus compras desde la DIAN» muestra «Configurar prefijos», un prefijo por tipo de documento electrónico. Ningún texto dice qué `modoGeneracionDocumento` trae | Parámetro opcional `wo.prefijo.causacion_dian` (texto, uno o varios prefijos separados por coma), que se abre desde Parámetros. Con él, la lectura se queda con las filas de ese prefijo; sin él, con `AUTOMATICO` (respaldo). No se siembra: el prefijo lo configura cada empresa en World Office y se le pide al cliente (D160) | Que se identifica por el prefijo: verificado en la documentación pública, consultado el 28/11/2026. Que `AUTOMATICO` sea la causación automática: supuesto |
| 3 | Notas crédito de compra | «Hoy aplica a facturas de compra electrónicas. Notas crédito, notas débito y otros documentos electrónicos no están incluidos en el alcance actual» ([causación automática](https://worldoffice.com.co/inteligencia-artificial/causacion-automatica-dian/)) | La lectura sigue trayendo las NCC del mes, y avisa al leer que World Office no las causa desde la DIAN y que llegan digitadas (`AVISO_NOTAS_CREDITO`). `/limites` lo dice en Compras. El doble sigue con sus NCC `AUTOMATICO` de la siembra (supuesto del doble, para no cambiar la historia del demo) | Verificado en la documentación pública, consultado el 28/11/2026. Con qué modo y prefijo llega una NCC digitada: supuesto |
| 4 | «Documento creado» sin contabilizar | La pantalla «Facturas DIAN» tiene tres estados de sincronización: «Documento creado», «Contabilizado» y «Error al crear»; «los que no las cumplen quedan sin contabilizar, a la espera de que los revises y ajustes» ([causación automática](https://worldoffice.com.co/inteligencia-artificial/causacion-automatica-dian/)) | **No se construye.** La lectura ya trae la compra creada sin contabilizar (no filtra por `senContabilizado`), pero el doble no siembra ninguna y el motor no la distingue. Queda como límite (D161) | Los tres estados: verificados en la documentación pública, consultado el 28/11/2026. Que la API liste la creada sin contabilizar con `senContabilizado` = false: supuesto |
| 5 | El producto «genérico» | Con «Ítem Generalizado», «Agregue un inventario por cada IVA que maneje el proveedor (máximo 3: 0%, 5% y 19%)»; con «Ítem Detallado», el código del producto de la factura se asocia a un producto de Cloud. «cuentas, impuestos y retenciones salen de la plantilla de contabilización de cada ítem» (página y video «Configura tus proveedores y productos») | El caso «sin regla» empieza por «Ítem general: falta clasificar el gasto.» (solo texto; el motivo y su trato no cambian). Qué hace World Office con un código sin mapear en «Ítem Detallado» sigue en D42 | Verificado en la documentación pública, consultado el 28/11/2026. Lo de «Ítem Detallado»: supuesto |
| 6 | Facturas que faltan por causar (D08) | Existe el informe «Comparación Documentos DIAN vs Contabilidad» (menú Compras, Documentos Electrónicos), con «Exportar Excel» y «Exportar PDF»; se adjunta el listado que se descarga de la DIAN. No tiene ruta en la API | **No se construye.** La plataforma sigue con el cruce del buzón. Aceptar ese Excel como fuente queda como límite y como pregunta para Rodolfo (D161) | Verificado en la documentación pública (boletín y video del informe), consultado el 28/11/2026 |
| 7 | RADIAN (D44) | «Activa Automatizar eventos RADIAN y elige hasta qué evento llegar»: «Acuse de Recibo», «Recibo del Bien» o «Aceptación Expresa»; «Se define por empresa o sucursal» ([acuse automático](https://worldoffice.com.co/inteligencia-artificial/acuse-automatico-dian/)) | **No se construye.** Es configuración que se le pide al cliente: evento máximo «Acuse de Recibo», para que el recibo del bien lo confirme la sede (D160). La API no expone los eventos | Verificado en la documentación pública, consultado el 28/11/2026 |
| 8 | Nota de gastos bancarios | «Los gastos bancarios se causan automáticamente en una nota de contabilidad»; cada cuenta bancaria se configura «con su propia cuenta contable, prefijo y centro de costos» ([conciliación bancaria](https://worldoffice.com.co/inteligencia-artificial/conciliacion-bancaria-ia/) y su video) | Parámetro opcional `wo.prefijo.gastos_bancarios`. La nota se reconoce también por ese prefijo, además de `AUTOMATICO` con `creadoPor` = `CONCILIACION`. No se siembra: se le pide al cliente (D160) | Que la nota lleva el prefijo de la cuenta: verificado en la documentación pública, consultado el 28/11/2026. `creadoPor` = `CONCILIACION`: supuesto |
| 9 | El paso a la V2 | En las cinco páginas del portal: «Importante: la API V1 dejará de estar disponible» y «todas las integraciones nuevas deben construirse sobre la API V2, que cuenta con documentación actualizada, ejemplos para cada caso y el detalle de los códigos de error». Sin fecha. La documentación enlazada de la V2 pide autenticación (401) | **No se construye.** El conector sigue sobre la V1. Qué cambia en la V2 (encabezado, rutas, tipos de documento, tope) no está en la documentación pública abierta: se sabrá con la cuenta real, antes de salir a producción (`docs/migracion/plan.md`, parte 7) | El aviso: verificado en la documentación pública ([portal](https://developer.worldoffice.cloud/)), consultado el 28/11/2026. Lo que cambia: supuesto |
| 10 | El enlace a los planes | `https://worldoffice.com.co/planesCloud.html` da 404; la vigente es `https://www.worldoffice.com.co/planes-cloud.html` | Corregido arriba, en las fuentes secundarias | Verificado en la documentación pública, consultado el 28/11/2026 |

Lo que solo se sabría con una cuenta real: qué cuenta contra los 100 y qué responde la API al pasarlos; el límite real de peticiones; con qué centro de costo, bodega y sucursal queda una compra causada desde la DIAN; qué modo traen la compra de la DIAN y la nota de la conciliación; si `editarCompra` deja editar una compra contabilizada y si gasta cupo; si `getRenglonesByDocumentoEncabezado` sirve para compras; y la fecha de retiro de la V1.

## Lo general

| Tema | Qué dice | Rótulo |
| --- | --- | --- |
| Base | `https://api.worldoffice.cloud` y rutas con `/api/v1/…` | Verificado en la especificación |
| Retiro de la versión 1 (R23, 26/11/2026) | El portal dice que «la API V1 dejará de estar disponible» y que «todas las integraciones nuevas deben construirse sobre la API V2», sin fecha. La v2 se documenta en `https://apiplus.worldoffice.cloud/scalar/v2`, que pide autenticación (401 el 28/11/2026): no se ha leído. El aviso es el mismo en las cinco páginas del portal y no tiene fecha. Todo este contrato es de la v1. Qué cambia en la v2 y cuándo se apaga la v1 es D133 | Verificado en la documentación pública ([portal](https://developer.worldoffice.cloud/), consultado el 26/11/2026 y otra vez el 28/11/2026). Lo que cambia en la v2, supuesto (punto 9, abajo) |
| Autenticación | Token JWT en el encabezado `Authorization`, con el prefijo `WO`. Se genera en Configuración general, API, o con `gestionarTokenAPILicencia`. Un token activo por cuenta de servicio, con rol Api y permisos por servicio. La especificación **no declara** ningún esquema de seguridad (`securitySchemes` vacío) | Verificado en la documentación pública. La forma exacta del encabezado (`WO <token>`, con un espacio) es supuesto |
| Plan | La API es solo del plan Enterprise y tiene tope de **100 documentos procesados al mes** | Verificado en la documentación pública (investigación, §1) |
| Qué cuenta contra el tope | No lo dice nadie. La plataforma cuenta toda escritura (crear, editar, anular, contabilizar) aceptada o sin confirmar; las lecturas no | Supuesto |
| Al pasar el tope | No lo dice nadie. La guía documenta `MAXIMO_ALCANZADO` para otra cosa: «Para el proceso de eliminar varios registros, el límite es de 5 registros por petición». El código que el conector toma por «sin cupo» es la variable `WO_CODIGO_SIN_CUPO`; sin ella, `MAXIMO_ALCANZADO`, que es también lo que responde el doble (punto 1, abajo) | Supuesto. El sentido documentado de `MAXIMO_ALCANZADO`, verificado en la documentación pública ([guía](https://developer.worldoffice.cloud/guiaInterfaz.html), consultado el 28/11/2026) |
| Webhooks, ambiente de pruebas, OAuth | No existen en lo publicado | Verificado en la documentación pública (por ausencia) |
| Límite de peticiones | La especificación no lo menciona. El 28/11/2026 la guía no habla de eso; la portada del portal dice dos cosas: «hemos establecido un límite estándar de request por minuto» (sin cifra) e «imponemos una tasa límite de 500 peticiones por segundo» | Contradictorio en la documentación pública ([portal](https://developer.worldoffice.cloud/), consultado el 28/11/2026) |
| Conector MCP de World Office | De solo lectura, con 12 informes | Verificado en la documentación pública |

### Respuestas

| Caso | Forma | Rótulo |
| --- | --- | --- |
| Respuesta de negocio | `ResponseAPI`: `{ status, userMessage, developerMessage, errorCode, moreInfo, data }`. `status` es un estado HTTP de Spring | Verificado en la especificación. Que `status` llegue como `"CREATED"` u `"OK"` (el nombre de la constante) y no como `"201 CREATED"` es supuesto |
| Crear | `201`, con `data` = el documento creado (`DocumentoEncabezadoPOJO`, con `id`, `numero`, `prefijo`, `documentoTipo`…). En compras, `data` es `ListaDocumentoEncabezadoPojo` | Verificado en la especificación |
| Consultar por id | `202` en compras, ventas, salida de almacén y tercero por identificación; `200` en documento contable | Verificado en la especificación (el `202` es raro, pero está así) |
| Listado | `200` con `ResponsePagAPI`, cuyo `data` es una página de Spring: `{ content: [...], totalElements, totalPages, number, size, first, last, numberOfElements, empty }` | Verificado en la especificación |
| Error | `400`, `403`, `404` o `500` con `ResponseAPI`, y `400` o `409` con `ProblemDetail` (`{ type, title, status, detail, instance }`), según la ruta | Verificado en la especificación |
| Borrado en lote | `207` con una lista de `ResponseAPI`; `413` «Supera el límite máximo … por petición» | Verificado en la especificación. Cinco registros por petición, verificado en la documentación pública |
| Códigos de negocio: `DUPLICATE_KEY`, `TERCERO_ERRADO`, `CENTRO_COSTO_NO_EXISTE`, `BODEGA_NO_EXISTE`, `CUENTA_CONTABLE_NO_ENCONTRADA`, `TIPO_DOCUMENTO_NO_ADMITO_API`, `FECHA_ERRADA`, `DOCUMENTO_NO_CONTABILIZADO`, `MAXIMO_ALCANZADO` | Existen en la guía de uso. **Ninguno aparece en la especificación** | Verificado en la documentación pública. Que lleguen en `errorCode` y con qué código HTTP es supuesto |

### Listados: `PaginacionWo`

Todos los listados son `POST` con este cuerpo (verificado en la especificación):

```json
{
  "columnaOrdenar": "id",
  "pagina": 0,
  "registrosPorPagina": 50,
  "orden": "ASC",
  "registroInicial": 0,
  "canal": "API",
  "filtros": [
    { "atributo": "documentoTipo.codigoDocumento", "valor": "FC", "tipoFiltro": "IGUAL", "tipoDato": "STRING", "operador": "AND", "subGrupo": "filtro" }
  ]
}
```

- **`FiltroWo`**: `atributo`, `valor`, `valor2`, `valores`, `tipoFiltro`, `tipoDato`, `operador`, `clase`, `subGrupo` y `valorEnum`. Verificado en la especificación.
  - `tipoFiltro`: IGUAL, CONTIENE, MENOR_QUE, MAYOR_QUE, EMPIEZA_CON, MAYOR_O_IGUAL, MENOR_O_IGUAL, TERMINA_CON, ENTRE, IS_NULL, LENGTH, DIFERENTE, IS_NOT_NULL, LENGTH_IGUAL y NO_EMPIEZA_CON.
  - `tipoDato`: STRING, BOOLEAN, NUMERIC, FECHA, LONG, LISTA, IN, NOT_IN, ENUM, ENTIDAD y ARRAY_INT.
  - `operador`: AND y OR.
  - `canal`: WEB, MOBILE, POS, API y MCP.
- **Los ejemplos de la especificación escriben los enumerados como números** (`"tipoFiltro": 0`). Si el servidor acepta el nombre, el número o los dos es **supuesto**. El conector manda el nombre.
- En los listados de compras, ventas y documentos contables, el filtro `documentoTipo.codigoDocumento` es **obligatorio**. Verificado en la especificación (descripción de cada ruta).
- Que funcionen los filtros sobre `fecha` (ENTRE), `prefijoExterno`, `numeroExterno`, `concepto` (CONTIENE), `idTerceroExterno` y `modoGeneracionDocumento` es **supuesto**. La especificación solo muestra ejemplos con `documentoTipo.codigoDocumento` y `moneda.id`.

### Fila de un listado de documentos: `ListaDocumentoEncabezadoPojo`

Verificado en la especificación:

- `id`, `prefijo`, `idPrefijo`, `numero`, `fecha`, `empresa`, `idEmpresa`, `terceroExterno`, `idTerceroExterno`, `terceroInterno`, `idTerceroInterno`, `formaPago`, `idFormaPago`, `concepto`, `responsable`;
- `creadoPor`, `modificadoPor`, `fechaCreacion`, `fechaModificacion`;
- `senContabilizado`, `senCuadrado`, `senPresentadoElectronicamente`, `senAnulado`, `senContabilizacionDuplicada`;
- `modoGeneracionDocumento`: MANUAL, AUTOMATICO, GENERADO_SISTEMA, ANTICIPO, ESTADO_CUENTA, DIFERENCIA_CAMBIO, API, IMPORTACION, AMORTIZACION_DIFERIDO, NE_PAGO_SUELDO, NE_PAGO_APORTES, NE_PAGO_PRESTACIONES_SOCIALES o PILA;
- `prefijoExterno`, `numeroExterno`, `codigoMoneda`, `moneda`, `cantidad`, `valorTotal`, `valorCredito`, `valorDebito`, `diferencia`, `terminal`.

Montos en número decimal, no en centavos: la plataforma convierte solo al leer y al armar el cuerpo. Supuesto:

- una compra causada desde la DIAN llega con `modoGeneracionDocumento` = `AUTOMATICO`;
- `fechaModificacion` cambia cuando alguien la edita a mano;
- `terminal` identifica la caja de una venta del POS.

## Lo que usa la plataforma

### Compras: leer lo que causó World Office y corregir

| Operación | Ruta | Cuerpo y respuesta | Rótulo |
| --- | --- | --- | --- |
| Listar compras | `POST /api/v1/compra/listarDocumentoCompra` | `PaginacionWo` con `documentoTipo.codigoDocumento` obligatorio. Tipos: FC (factura de compra), NCC (nota crédito), NDC (nota débito), REMC, DREMC, OC. Respuesta: página de `ListaDocumentoEncabezadoPojo` | Verificado en la especificación |
| Consultar una compra | `GET /api/v1/compra/getComprasId/{id}` | `202` con `DocumentoEncabezadoPOJO`. Trae `numeroExterno`, `prefijoExterno`, `senContabilizado`, `documentoEncabezadosEstados` (BLOQUEADO, ANULADO, VERIFICADO, EXPORTADO, PRESENTADO_ELECTRONICAMENTE, …), `docAsociado` (con su `cufe`), `terceroExterno`, `formaPago` y `tieneRenglones`. **No trae los renglones** | Verificado en la especificación |
| Renglones de una compra | `POST /api/v1/documentos/getRenglonesByDocumentoEncabezado/{id}` | Por renglón: `inventario`, `inventarioBodega`, `unidadMedida`, `cantidad`, `valorUnitario`, `valorTotalRenglon`, `centroCosto`, `tercero` y `concepto`. Está en Ventas; ninguna ruta de compras devuelve renglones | La ruta y su respuesta, verificadas en la especificación. **Que sirva para una compra es supuesto** |
| «Para llevar» en un renglón de venta del POS (R24) | El doble agrega `paraLlevar` (cuántos de ese renglón fueron para llevar) a los renglones de las ventas de World Office POS; la lectura lo guarda como `para_llevar`. La especificación no trae ese campo ni otro que diga si un plato salió para llevar. En el archivo de otro POS es la columna opcional `para_llevar`. Cómo lo marca el POS de Cecilia es D136 | **Supuesto** (no está en la especificación) |
| Cuenta contable de una compra | Ninguna. Los renglones de compra llevan `idInventario`, no la cuenta. La cuenta sale de la contabilización del producto. `contabilidad/asientos/{documentoId}` solo sirve para RC, CE y NC | — | Verificado en la especificación (por ausencia). Cómo resuelve World Office la cuenta es supuesto |
| Corregir una compra | `PUT /api/v1/compra/editarCompra` | `CrearDocumentoEncabezadoPojo` con `id`. Los renglones van en `reglones` (así, sin la primera n), cada uno con su `id`, `idInventario`, `unidadMedida`, `cantidad`, `valorUnitario`, `idBodega` e `idCentroCosto`. `201` con `ListaDocumentoEncabezadoPojo` | Verificado en la especificación. **Supuestos:** que deje editar una compra ya contabilizada desde la DIAN, que haya que reenviar todos los renglones y no solo los cambiados, y que una edición cuente contra el tope |
| Anular una compra | `POST /api/v1/compra/anularCompra/{id}` | `200` con `data: { error, mensaje, entero, codError, codigoError }` | Verificado en la especificación. La plataforma no la usa en compras causadas |
| Contabilizar | `POST /api/v1/compra/contabilizarCompra/{id}` | `202` | Verificado en la especificación |
| Compras recibidas de la DIAN, eventos RADIAN y «Error al crear» | **No hay ruta.** `POST /api/v1/documentos/dian/{documentId}/reprocess` y `…/eventos-electronicos/reprocess` reprocesan un documento que ya existe, por su id (responden `RespuestaEnvioDto`: `flagProcessOk`, `msg`, `codigoError`). No listan pendientes | — | Verificado en la especificación (por ausencia). Que esas dos rutas sean para documentos emitidos, y no para los recibidos, es supuesto |

### Lo que la plataforma crea

| Operación | Ruta | Cuerpo | Rótulo |
| --- | --- | --- | --- |
| Documento contable: nómina, ICA, datáfonos, caja menor, egreso y reverso | `POST /api/v1/contabilidad/crearDocContable` | `CrearDocumentoRecaudosAPI`. Obligatorios: `documentoTipo`, `fecha` (AAAA-MM-DD), `empresaId` y `terceroId`. Opcionales: `prefijoId`, `concepto`, `asientos[]` y `cuentasId[]`. Tipos: RC (recibo de caja), NC (nota de contabilidad), CE (comprobante de egreso), CV (costos de ventas), NO (nómina) y DP (depreciación). **No tiene `numero`**. Respuesta `201` con `DocumentoEncabezadoPOJO`; el número lo asigna World Office | Verificado en la especificación |
| Asiento (`CrearMovimientoContableAPI`) | dentro de `asientos[]` | Obligatorios: `cuentaContableId`, `valorDebito`, `valorCredito`, `fechaVencimiento` y `formaPago` (`{ formaPagoId, numeroDocumento, fechaVencimiento, terceroId }`). Opcionales: `terceroId`, `centroCostosId`, `concepto`, `retencionBase` y `retencionPorcentaje` | Verificado en la especificación. Qué poner en `formaPago` de un asiento de nómina o de ICA es supuesto |
| Agregar asientos a un documento contable | `POST /api/v1/contabilidad/{documentoId}/asiento` | `CrearAsientoApiPojo` (`asientos[]`); solo RC, CE y NC | Verificado en la especificación. La plataforma manda los asientos al crear, no después |
| Editar un documento contable | `PUT /api/v1/contabilidad/editarDocContable` | `CrearDocumentoRecaudosAPI` con `documentoId`. Si el documento ya tiene asientos, el encabezado no se edita, solo los asientos | Verificado en la especificación |
| Anular un documento contable | `POST /api/v1/contabilidad/anularDocumento/{documentoId}` | `200` con `data: { error, mensaje, entero, codError, codigoError }` | Verificado en la especificación. B9 reversa con otro documento; usar la anulación queda como alternativa |
| Documento soporte y compra sin factura electrónica | `POST /api/v1/compra/crearCompra` | `CrearDocumentoEncabezadoPojo`. Obligatorios: `documentoTipo`, `fecha`, `idEmpresa`, `idFormaPago`, `idMoneda`, `idTerceroExterno`, `idTerceroInterno`, `prefijo` (id) y `reglones`. Opcionales: `numero`, `concepto`, `prefijoExterno`, `numeroExterno` y `trm`. Renglón: `idInventario`, `unidadMedida`, `cantidad`, `valorUnitario`, `idBodega` e `idCentroCosto`, obligatorios; `valorTotal`, `concepto` y `porDescuento`. `201` con `ListaDocumentoEncabezadoPojo` | La ruta y el cuerpo, verificados en la especificación. **Supuestos:** el código del documento soporte (no está entre FC, REMC, OC, DREMC, NDC y NCC), que World Office lo transmita a la DIAN al crearlo, y que `numero` se pueda fijar |
| Salida de almacén (faltante de inventario) | `POST /api/v1/inventarios/crearSalidaAlmacen` | `CrearDocumentoEncabezadoPojo` con `documentoTipo` = `SA`. También existen `contabilizarDocumentoSalidaAlmacen/{id}`, `anularDocumentoSalidaAlmacen/{id}` y `listarDocumentoSalidaAlmacen` | Verificado en la especificación. Que un faltante de conteo se registre como salida de almacén es supuesto. Para un sobrante no hay ruta de entrada |

### Ventas: solo lectura

| Operación | Ruta | Rótulo |
| --- | --- | --- |
| Listar ventas | `POST /api/v1/documentos/listarDocumentoVenta`, con `documentoTipo.codigoDocumento` obligatorio. Tipos de ejemplo: FV, NDV, NCV, CZ, REM y PD | Verificado en la especificación. **Supuesto:** el código del documento equivalente POS de World Office POS y que filtre por fecha |
| Consultar una venta | `GET /api/v1/documentos/getDocumentoId/{id}`, con `202` y `DocumentoEncabezadoPOJO` | Verificado en la especificación |
| Renglones de una venta | `POST /api/v1/documentos/getRenglonesByDocumentoEncabezado/{id}` | Verificado en la especificación |
| Turnos, apertura y cierre de caja del POS, medios de pago por venta | Ninguna ruta. El listado trae `formaPago`, `idFormaPago` y `terminal` | Verificado en la especificación (por ausencia). Que alcance para el cierre diario por sede es supuesto |

La plataforma no usa `crearDocumentoVenta`, `editarDocumentoVenta`, `contabilizarDocumento`, `anularDocumento`, `facturaElectronica` ni las rutas de PDF y correo.

### Catálogos

| Operación | Ruta | Rótulo |
| --- | --- | --- |
| Terceros | `POST /api/v1/terceros/listarTerceros` (filas: `id`, `tipoIdentificacion`, `identificacion`, `nombreCompleto`, `senActivo`, `terceroTipos`, …); `GET /api/v1/terceros/identificacion/{identificacion}` (`202` con `TerceroPojo`); `GET /api/v1/terceros/consultar/{id}` | Verificado en la especificación |
| Crear tercero | `POST /api/v1/terceros/crearTercero`, con `CrearTerceroAPIPojo`. Obligatorios: `identificacion`, `idTerceroTipoIdentificacion`, `primerNombre`, `idCiudad`, `idClasificacionImpuestos`, `idTerceroTipoContribuyente`, `idTerceroTipos`, `responsabilidadFiscal`, `direccion`, `telefono`, `email` y `plazoDias` | Verificado en la especificación. Con la causación automática, World Office crea el proveedor solo, y la plataforma casi no lo usa |
| Centros de costo | `POST /api/v1/centrosDeCosto/listarCentroCosto` (`id`, `nombre`, `codigo`, `senActivo`, …); crear con `POST /api/v1/centrosDeCosto/crearCentroCosto?codigo=…&nombre=…` (parámetros de consulta, sin cuerpo) | Verificado en la especificación |
| Bodegas | `POST /api/v1/bodegas/listarBodega` | Verificado en la especificación |
| Plan de cuentas | `POST /api/v1/cuentasContables/listarCuentaContable`; `GET /api/v1/cuentasContables/consultaCodigo/{codigo}` (`202` con `CuentaContablePojo`: `id`, `codigo`, `nombre`, `senActivo`, `senDetalleTercero`, `getsenManejaCentroCosto`, …) | Verificado en la especificación |
| Tipos de documento y prefijos | `POST /api/v1/documentosTipos/listarTipoDocumento`; `POST /api/v1/documentosTipos/listarPrefijoDocumento` (filtro por `codigoDocumento` con `valores` y `clase: "documentoTipoes"`) | Verificado en la especificación |
| Empresas | `POST /api/v1/empresas/listarEmpresas` (de aquí sale `idEmpresa`) | Verificado en la especificación |
| Productos y existencias | `POST /api/v1/inventarios/listarInventarios`; `GET /api/v1/inventarios/consultaCodigo/{codigo}`; `GET /api/v1/inventarios/{id}/existencias/bodega` y `…/empresa-bodega` | Verificado en la especificación |
| Formas de pago | `POST /api/v1/formasDePago/listarFormaPagoDocumento` y `POST /api/v1/contabilidad/listarFormasPagoContable` | Verificado en la especificación |
| Documentos contables existentes | `POST /api/v1/contabilidad/listarDocContable` (tipo obligatorio: RC, NC, CE, NO o DP); `GET /api/v1/contabilidad/consultar/{id}`; `POST /api/v1/contabilidad/asientos/{documentoId}` (solo RC, CE y NC) | Verificado en la especificación |

Consecuencia: **todo cuerpo real pide id numéricos**: tercero, centro de costo, bodega, cuenta, prefijo, forma de pago, moneda y empresa. No pide códigos ni la identificación. El espejo `catalogo_wo` guarda el id de World Office de cada cosa (R1).

## Cómo se evita el doble envío con el contrato real

- **`crearCompra`** acepta `numero`, `prefijoExterno` y `numeroExterno`. La plataforma manda su prefijo propio (`PLT`) y su número determinista en `prefijoExterno` y `numeroExterno`. Antes de reenviar un documento sin confirmar, lo busca en `listarDocumentoCompra` por esos dos campos. Que World Office rechace con `DUPLICATE_KEY` un segundo documento con el mismo número, prefijo, `idEmpresa` y `documentoTipo` está verificado en la documentación pública; sobre qué campos aplica es supuesto.
- **`crearDocContable`** no acepta número. La plataforma escribe al inicio de `concepto` una marca corta con la llave de origen, `[PLT-<tipo>-<número>]`. Antes de reenviar, la busca con `listarDocContable` y el filtro `concepto` CONTIENE la marca. La marca es decisión propia; que el filtro funcione sobre `concepto` es supuesto.
- **`editarCompra`** es idempotente en lo que importa: enviar dos veces la misma corrección deja el mismo resultado (supuesto). Aun así, cada corrección tiene su llave de origen (id de World Office y versión de la corrección) y no sale dos veces.

## Lo que quedó implementado en R1 (21/11/2026)

**Rutas.** El conector y el doble usan solo rutas del OpenAPI, con `/api/v1/` y su método, más dos del doble que empiezan por `/demo/`. Lo comprueba `tests/contrato-wo.test.ts`, que lee `docs/wo/openapi.json`.

- **Conector** (`conector-wo/rutas.ts`): `crearDocContable`, `listarDocContable`, `contabilidad/consultar/{id}`, `crearCompra` (hasta R2; desde R2 ya no está), `editarCompra` (PUT), `listarDocumentoCompra`, `getComprasId/{id}`, `crearSalidaAlmacen`, `listarDocumentoSalidaAlmacen`, `getDocumentoSalidaAlmacenId/{id}`, `listarDocumentoVenta`, `getDocumentoId/{id}`, `getRenglonesByDocumentoEncabezado/{id}`, `listarTerceros`, `terceros/identificacion/{identificacion}`, `crearTercero`, `listarCentroCosto`, `listarBodega`, `listarCuentaContable` y `listarPrefijoDocumento`.
- **Doble** (`RUTAS_DEL_DOBLE` en `app/api/doble-wo/_doble/servidor.ts`): las mismas, más `/demo/editarDocumento` y `/demo/reprocesarDian` (y desde R25 `/demo/conciliacionBancaria`). `getRenglonesByDocumentoEncabezado` la responde desde R2.

**Traducción de los tipos internos** (`traducir`, en `rutas.ts`). Los códigos de la base no cambian.

| Tipo interno | Sale como | Rótulo |
| --- | --- | --- |
| CE | `crearDocContable` con CE | Ruta y tipo verificados en la especificación |
| CC | `crearDocContable` con NO si es de nómina; con NC si es datáfono, ICA o reverso | Ruta y tipos verificados en la especificación. Que un reverso vaya como NC es decisión propia |
| AI faltante | `crearSalidaAlmacen` con SA: un renglón con el producto, la cantidad en su unidad, el valor unitario, la bodega y el centro de costo de la sede | Ruta verificada en la especificación. Que un faltante se registre así es supuesto |
| AI agrupado (R35) | Un `crearSalidaAlmacen` con SA por sede y conteo, un renglón por producto que falta (de las tres clases). El sobrante no sale: queda «Por digitar en World Office», con un archivo de entrada de almacén, sin cupo | Ruta verificada en la especificación; que no hay entrada de almacén, también. El formato del archivo y que la existencia leída muestre lo digitado son supuestos (D131, D150) |
| AI sobrante | No sale: no hay ruta de entrada. Queda aprobado, con «No sale por la API» en `/salida` | Verificado en la especificación (por ausencia) |
| NB | No sale: el gasto bancario lo causa la conciliación de World Office (decisión 0005, f). Queda aprobado, con su motivo | Decisión 0005 |
| FC y NC de compra | Desde R2, solo la corrección de una compra que World Office ya causó: `editarCompra` con FC o NCC. Sin cambios frente a lo que trae World Office, no sale nada | Ruta verificada en la especificación. Que deje editar una compra causada es supuesto |

**Cuerpos** (`conector-wo/cuerpos.ts`).

- **Envoltura.** La cola guarda la salida: `{ operacion, codigoDocumento, marca | prefijoExterno y numeroExterno, cuerpo }`. El cuerpo es el de la especificación, tal cual sale.
- **Por id.** Todo va por id de World Office, leído del espejo `catalogo_wo.id_wo` (migración 95). El espejo suma los tipos `prefijo` y `forma_pago`.
- **Productos de concepto.** Hay un producto de concepto por cuenta de inventario, gasto o costo (`CTA-<cuenta>`), porque el renglón de una compra no lleva cuenta. Supuesto.
- **Código sin id.** Un código que no tiene id en el espejo sale con 0, y World Office lo rechaza con su código. Supuesto.
- **Montos.** Pasan de centavos a decimal solo en `aDecimal`.
- **Id fijos.** El id de la empresa (1), el de la moneda (1) y el del tercero interno (el NIT de la empresa) son supuestos.
- **Proveedor nuevo.** `terceroParaCrear` arma `CrearTerceroAPIPojo` con id de tipo de identificación, ciudad, clasificación, contribuyente y tipo de tercero. Esos id son supuestos: la plataforma todavía no lee esos listados.

**Respuestas** (`conector-wo/esquemas.ts` y `cliente.ts`).

- `ResponseAPI` con `errorCode` es rechazo; el código de `WO_CODIGO_SIN_CUPO` (sin la variable, `MAXIMO_ALCANZADO`) es «sin cupo». Supuesto: World Office no publica qué responde al pasar el tope (punto 1).
- `ProblemDetail` (400 o 409) es rechazo con el código `PETICION_INVALIDA` y su `detail` como texto.
- `ResponsePagAPI` es página: `data.content`, `totalElements` y `totalPages`.
- El `status` del doble es el nombre de la constante (`CREATED`, `OK`). Supuesto.

**Doble** (`app/api/doble-wo/_doble/`).

- **Compras causadas.** `doble_wo.compras_dian` guarda las 36 compras de octubre causadas desde la DIAN (`AUTOMATICO`, contabilizadas, con proveedores del doble) y 2 en «Error al crear». Esas dos no salen por ninguna ruta real; `/demo/reprocesarDian` las pasa a causadas. No tiene el estado intermedio «Documento creado» sin contabilizar (punto 4, abajo).
- **Listados.** Exigen el filtro de tipo y paginan como Spring.
- **`editarCompra`.** Cambia la compra y su `fechaModificacion`.
- **`crearDocContable`.** Valida el cuadre y los id, y asigna el número.
- **`crearCompra`.** Rechaza el duplicado por tercero, `prefijoExterno` y `numeroExterno` antes de contar contra el tope.
- **Tope propio.** `doble_wo.escrituras`, 100 por mes en hora de Bogotá; la escritura 101 responde `MAXIMO_ALCANZADO` con 409. Supuesto: es el código de respaldo del conector, no el que World Office usa de verdad (punto 1).
- **Fallas inyectadas.** Las de B9 siguen.

**Duplicados.**

- **Contable.** Marca `[PLT-<tipo>-<número>]` al inicio del concepto. Antes de reintentar, `listarDocContable` con el tipo y `concepto` CONTIENE la marca; el conector vuelve a comprobar la marca en la fila, por si el filtro no funciona.
- **Compra y salida de almacén.** `prefijoExterno` = `PLT-<tipo>` y `numeroExterno` = el número de la plataforma.
- **Divergencia.** Consulta por id de cada familia y compara la fecha, el concepto y el tercero, porque la consulta por id no trae asientos ni renglones.

**Tope de la plataforma** (migración 95).

- **Tabla.** `tope_wo` lleva empresa, mes en hora de Bogotá, usados y límite. El límite es el parámetro `wo.tope_documentos_mes`, con vigencia; se siembra en 100.
- **Descuento.** Un disparador junto a la puerta 5 descuenta al entrar a la cola y, sin cupo, rechaza con CC012. Vale por cualquier camino.
- **Devolución.** Lo devuelto por World Office devuelve su cupo, y también el intento sin confirmar que World Office no tenía.
- **Supuesto.** Qué cuenta: lo que espera en la cola, lo confirmado y lo incierto. Crear un tercero no cuenta.

**Códigos propios del doble, nuevos en R1 (supuestos).** `DOCUMENTO_DESCUADRADO`, `DOCUMENTO_SIN_ASIENTOS`, `EMPRESA_NO_EXISTE`, `PREFIJO_NO_EXISTE`, `FORMA_PAGO_NO_EXISTE` e `INVENTARIO_NO_EXISTE`.

**Lo que sigue supuesto.** En el conector y el doble:

- **`errorCode`:** que el código llegue ahí;
- **filtros:** que funcionen sobre `concepto`, `prefijoExterno` y `numeroExterno`;
- **enumerados:** que acepten el nombre y no el número;
- **compras causadas:** que lleguen con `AUTOMATICO`, si la empresa no configuró `wo.prefijo.causacion_dian` (punto 2);
- **edición:** que `editarCompra` deje editar una compra causada;
- **tope:** qué cuenta contra él y qué responde World Office al pasarlo (`WO_CODIGO_SIN_CUPO`, punto 1);
- **ids:** los de empresa, moneda, tercero interno y catálogos de tercero;
- **inventario:** que un faltante vaya por salida de almacén.

## Lo que quedó implementado en R2 (21/11/2026)

**Un solo escritor (prohibición 10).** El conector ya no tiene `crearCompra`: ninguna operación crea una factura de compra ni una venta, y la cola no acepta una salida que la cree (`esquemaSalida`). Lo comprueba `tests/contrato-wo.test.ts`, «prohibición 10». El doble sí atiende `crearCompra`, porque World Office la tiene; R5 la usará para el documento soporte, con su propio tipo.

**Lectura** (`lib/compras-wo.ts`, traducción pura en `nucleo/compras-wo.ts`).

| Paso | Ruta | Rótulo |
| --- | --- | --- |
| Listar las compras del mes | `listarDocumentoCompra` con `documentoTipo.codigoDocumento` = FC y luego NCC, y `fecha` ENTRE el primero y el último día del mes, por páginas de 50 | Ruta y filtro de tipo verificados en la especificación. Que filtre por fecha es supuesto: la lectura igual descarta lo que no es del mes |
| Notas crédito (NCC) | Se siguen leyendo, pero World Office **no las causa desde la DIAN**: «Hoy aplica a facturas de compra electrónicas. Notas crédito, notas débito y otros documentos electrónicos no están incluidos en el alcance actual». Las que lleguen las digitó alguien en World Office; la lectura lo avisa (`AVISO_NOTAS_CREDITO`, punto 3) | Verificado en la documentación pública ([causación automática](https://worldoffice.com.co/inteligencia-artificial/causacion-automatica-dian/), consultado el 28/11/2026). Con qué modo y prefijo llegan las digitadas, supuesto |
| Quedarse con lo causado desde la DIAN | Por el **prefijo** de la fila, si la empresa escribió en Parámetros `wo.prefijo.causacion_dian` (uno o varios, separados por coma); sin ese parámetro, `modoGeneracionDocumento` = AUTOMATICO (respaldo) | Que se reconoce por el prefijo, verificado en la documentación pública: «Cada documento sincronizado se identifica por su prefijo» ([causación automática](https://worldoffice.com.co/inteligencia-artificial/causacion-automatica-dian/), consultado el 28/11/2026). El campo `prefijo` y el valor AUTOMATICO, verificados en la especificación. Que AUTOMATICO sea la causación automática, supuesto |
| Encabezado | `getComprasId/{id}`: el proveedor con su identificación y `docAsociado` (CUFE y, en una NCC, la factura que corrige) | Ruta verificada. Que `docAsociado` traiga la factura que corrige es supuesto |
| Renglones | `getRenglonesByDocumentoEncabezado/{id}`: producto, bodega, centro de costo, cantidad, valor unitario y valor del renglón, con su id | Ruta verificada; que sirva para compras es supuesto. El doble la responde desde R2 |
| IVA y cuenta de cada renglón | No vienen en la respuesta: salen del producto en el espejo (`iva_por_ciento` y `cuenta`) | Supuesto |
| Guardar | `compras_wo_guardar_lectura` (migración 96): la compra nueva deja su fila y una fuente «compra_wo» por procesar; la que ya estaba se actualiza por su id y no deja otra | Decisión propia |

Leer no gasta cupo: no escribe en World Office.

**Corrección de vuelta** (`salidaDeCorreccion` en `conector-wo/cuerpos.ts`).

- **Cuándo.** Solo si el centro de costo o la bodega que asignó la plataforma (por regla de sede, por el que trae World Office o por el historial) difieren de lo que trae World Office en algún renglón. Si no difieren, `SinCambiosEnWo`: la compra queda «En World Office» sin cola ni cupo (`ciclo_revisar_en_wo`).
- **Cuerpo.** `PUT editarCompra` con `CrearDocumentoEncabezadoPojo`: el `id` de la compra, su tipo, su proveedor y su prefijo por id, el mismo concepto de World Office (sin marca, para no cambiar nada más) y todos los renglones con su `id`, el mismo producto, cantidad y valores, y el centro de costo y la bodega nuevos.
- **Sin duplicar.** La salida lleva `idCompra`. Antes de reintentar una corrección sin confirmar se leen los renglones de la compra: si ya tienen el centro de costo y la bodega enviados, quedó aplicada y no se envía otra vez.
- **Supuestos.** Que World Office deje editar una compra ya contabilizada desde la DIAN; que haya que mandar todos los renglones; que una edición cuente contra el tope; que la consulta de renglones muestre la edición.

**Lo que causó el doble** (`doble_wo.compras_dian.cuerpo`): tipo, `prefijoExterno` y `numeroExterno` del proveedor, la factura que corrige y los renglones (`CrearDocumentoMovimientoInventarioPojo` con id). Lo que World Office no sabe de qué sede es llega con el centro de costo `CC-00` y la bodega `BOD-00` por omisión, y lo que no sabe clasificar, con el producto `GENERICO` sin cuenta: los tres son supuestos.

## Lo que quedó implementado en R3 (22/11/2026)

**Recibo del bien.** Es un dato de la plataforma (tabla `recibos_bien`, migración 97): la sede confirma lo que llegó. La API no expone los eventos RADIAN (030, 032, 033) ni su configuración: **verificado en la especificación, por ausencia**. Ninguna pantalla dice que un evento salió.

| Qué | Dónde | Rótulo |
| --- | --- | --- |
| Forma de pago de una compra | `getComprasId/{id}` trae `formaPago` (`FormaPagoPojo`: `id`, `codigo`, `nombre`, `senManejaCupoCredito`); el listado trae `formaPago` (texto) e `idFormaPago` | Verificado en la especificación |
| Qué forma de pago es de contado | Los códigos del parámetro `compras.formas_pago_contado` (en el demo, `CONTADO`); lo demás es a crédito y pide recibo | Supuesto (D44). `senManejaCupoCredito` podría servir mejor; no se sabe qué trae la cuenta real |
| Días antes de «Sin recibo del bien» | Parámetro `compras.recibo_dias` = 3, días calendario | Supuesto (D17) |
| El doble | Sus compras causadas guardan `idFormaPago` en `cuerpo` y lo responden en la fila y en el encabezado. Las arepas son de contado; lo demás, a crédito | Supuesto del demo |
| Lo que escribe la plataforma | Sigue con la forma de pago `CREDITO` del espejo, si existe (antes, la primera que hubiera) | Supuesto |

## Lo que quedó implementado en R5 (22/11/2026)

Soportes que no son factura electrónica (decisión 0006).

| Qué | Cómo | Rótulo |
| --- | --- | --- |
| Documento soporte | Operación `crearDocumentoSoporte` del conector: `POST /api/v1/compra/crearCompra` con `CrearDocumentoEncabezadoPojo`. Un renglón por soporte, con el producto de concepto de su cuenta (`CTA-<cuenta>`), cantidad 1, su valor, la bodega y el centro de costo de la sede; `prefijoExterno` `PLT-DS` y `numeroExterno` el número de la plataforma | Ruta y cuerpo verificados en la especificación. **Supuestos:** el código del tipo (parámetro `soportes.codigo_documento_soporte`, «DS» en el demo, D51), que World Office lo transmita a la DIAN y que el crédito al proveedor lo ponga World Office |
| Prohibición 10 | Es la única operación que usa `crearCompra`. La cola rechaza esa salida con un tipo de compra con factura (FC, NCC, NDC, REMC, DREMC, OC) o con otro tipo en el cuerpo (`esquemaSalida`) | Decisión 0005 |
| Sin duplicar | Antes de reenviar, `listarDocumentoCompra` con el tipo, `prefijoExterno` y `numeroExterno`; el doble responde `DUPLICATE_KEY` al segundo | Como en R1: el filtro es supuesto |
| Nota de contabilidad de caja menor | `crearDocContable` con NC (tipo interno CC de Compras), un asiento por soporte, la marca en el concepto | Verificado en la especificación |
| Marca «no obligado a facturar» | En el catálogo de terceros de la plataforma; la API no la expone | Verificado en la especificación (por ausencia). D52 |
| El doble | Admite «DS» en `crearCompra` y en el listado de compras | Supuesto |

## Lo que quedó implementado en R6 (22/11/2026)

Ventas del punto de venta, cierre de caja y datáfonos (decisión 0005, e y f). La plataforma no escribe ninguna venta: el conector no tiene operación para crearla (prohibición 10).

| Qué | Cómo | Rótulo |
| --- | --- | --- |
| Listar las ventas del mes | `POST /api/v1/documentos/listarDocumentoVenta` con `documentoTipo.codigoDocumento` = el parámetro `ventas.codigo_documento_pos` («FV» en el demo) y `fecha` ENTRE el primero y el último del mes, por páginas de 50. Se descarta lo anulado (`senAnulado`) y lo que no es del mes | Ruta y filtro de tipo verificados en la especificación. **Supuestos:** el código del documento equivalente POS (D53) y que filtre por fecha |
| Renglones de cada venta | `POST /api/v1/documentos/getRenglonesByDocumentoEncabezado/{id}`, ocho a la vez | Verificado en la especificación |
| Encabezado | No se pide: el listado ya trae `formaPago`, `idFormaPago`, `terminal` y `valorTotal`. El doble responde `getDocumentoId/{id}` con `202` por si hace falta | Verificado en la especificación |
| Sede de la venta | El centro de costo de sus renglones, traducido con `sedes.centro_costo_wo`. Una venta sin sede conocida no se guarda | Supuesto (D57) |
| Medio de pago | El código de `formaPago` contra el parámetro `ventas.medios_de_pago` (efectivo, tarjeta débito, tarjeta crédito, transferencia). Lo que no está es «forma de pago desconocida» | Supuesto (D54) |
| Propina e impuesto al consumo | La propina es un renglón con el producto `PROPINA`; el impuesto al consumo es lo que `valorTotal` trae por encima de los renglones | Supuesto (D55): la respuesta de renglones no trae impuestos |
| Guardar | `ventas_guardar_lectura` (migración 100): una fila por venta en `ventas_pos`, por su llave (`wo:<id>`), sin duplicar. Las nuevas dejan una fuente de inventarios con las ventas por plato, las mismas columnas que antes cargaba la sede | Decisión propia |
| Otro POS | La sede sube la exportación de su caja (fecha, tiquete, terminal, forma de pago, plato, cantidad, precio, total, impuesto al consumo, propina). A esas sedes no se les pregunta nada a World Office | Decisión 0005, e |
| Turnos y cierres de caja de World Office POS | No hay ruta: el cierre diario lo arma la plataforma con las ventas y el efectivo que cuenta la sede. No se envía a World Office | Verificado en la especificación (por ausencia) |
| Liquidación de datáfono | `crearDocContable` con NC (tipo interno CC de Conciliación), una por sede y semana, con la marca en el concepto | Ruta y tipo verificados en la especificación |
| Gastos bancarios del extracto | Ya no se proponen: los causa la conciliación de World Office | Decisión 0005, f |

**El doble.** `doble_wo.ventas_pos` guarda 206 ventas de octubre de Centro y Cable (una por forma de pago y día), con sus renglones por id de producto (un producto por plato, `PLATO-01` a `PLATO-11`), bodega y centro de costo, y la propina como renglón. `listarDocumentoVenta` las lista con su forma de pago y su `terminal`; antes de R6 respondía una página vacía. Los renglones y `getDocumentoId` buscan una sola venta por id (`doble_wo_venta`, migración 101): con la lista entera en cada petición, la lectura por la aplicación se demoraba más que el tiempo del conector.

## Lo que quedó implementado en R8 (22/11/2026)

El conteo de inventario de una sede con World Office POS se compara contra la existencia que World Office lleva de su bodega (tasks/r8-cierre-ajustado.md, «Inventario»). Leer no escribe nada: no cuenta contra el tope.

| Qué | Cómo | Rótulo |
| --- | --- | --- |
| Existencia de un producto | `GET /api/v1/inventarios/{id}/existencias/bodega`, con el id de World Office del producto (`catalogo_wo.id_wo`), ocho a la vez, solo para los productos de inventario (los que tienen unidad de compra) | Ruta y parámetro verificados en la especificación (`consultarExistenciasBodega`) |
| Forma de la respuesta | `data`: una lista `{bodega: {id, codigo, nombre}, existencia, unidadMedida}`, la existencia en la unidad del producto. Lo que no se pueda leer así es «respuesta ilegible» y el proceso se detiene | **Supuesto** (D60): la especificación da un `ResponseAPI` genérico |
| Qué existencia es | La de hoy, no la del día del conteo; se compara contra el conteo del mes | **Supuesto** (D60) |
| De qué sede es | La bodega de la respuesta, traducida con `sedes.bodega_wo`. Solo sedes con `origen_ventas = wo_pos` | Decisión propia |
| Sin World Office POS | El conteo se sigue comparando contra el consumo teórico (inicial + entradas − consumo por recetas) | Decisión 0005, e |

**El doble.** Cada producto de inventario del catálogo del doble trae en `datos.existencias` su existencia en `BOD-01` (Centro) y `BOD-02` (Cable): la existencia teórica del simulador al día del conteo (supuesto: World Office POS descuenta lo vendido por receta). La ruta la atiende `servidor.ts` con `200`; un producto que no existe responde `INVENTARIO_NO_EXISTE` con `404`.

## Lo que quedó en R25 (26/11/2026): bancos, impuestos y el histórico

R25 no crea ninguna ruta real ni cambia lo que la plataforma manda. Agrega al doble lo que World Office causa solo en la conciliación bancaria, y fuentes que no pasan por la API. Ningún documento nuevo sale a World Office.

| Qué | Cómo | Rótulo |
| --- | --- | --- |
| Gastos bancarios que causa la conciliación de World Office (cuota de manejo, comisiones, 4×1000) | Un documento contable por sede y mes, listado por `POST /api/v1/contabilidad/listarDocContable` con el tipo NC y consultado por `GET /api/v1/contabilidad/consultar/{id}`. En la fila, `modoGeneracionDocumento` = `AUTOMATICO` y `creadoPor` = `CONCILIACION`, o el prefijo de la cuenta bancaria (punto 8). Los asientos van en el cuerpo, como en un documento de `crearDocContable`. El doble los guarda en `doble_wo.contables_causados` (migración 126); no cuentan contra el tope | Las rutas, verificadas en la especificación. **Supuestos:** que la conciliación de World Office cause un documento por sede y mes, que sea una NC, que llegue a la cuenta 530505 y que se liste por la API como generado por World Office |
| Qué líneas del extracto concilió World Office | `POST /demo/conciliacionBancaria`: devuelve `{ soloDelDoble: true, lineas: [{ documentoId, fecha, descripcion, valor }] }`. Pide el mismo token | **Solo del doble.** La especificación no tiene ninguna ruta de la conciliación bancaria. R33 debe rotular en pantalla lo que salga de aquí |
| La diferencia sembrada (6e) | En Cable, World Office causó una sola de las dos «COMISION TRANSFERENCIA» del extracto de octubre: le faltan 4.200 pesos. En Centro cuadra | Dato ficticio a propósito |
| Asientos de un documento contable | `POST /api/v1/contabilidad/asientos/{documentoId}` (solo RC, CE y NC), con `PaginacionWo` en el cuerpo y `ResponsePagAPI` en la respuesta. Desde R33 el doble la atiende con la forma de la especificación (`listarAsientos`): da los asientos de lo creado por `crearDocContable` y de lo que World Office causó solo (`doble_wo.contables_causados`), con `cuentaContable`, `centroCosto` y `terceroExterno` traducidos del catálogo; otro id, o el de una compra, da 404 `DOCUMENTO_NO_EXISTE`. El conector la lee con `consultarAsientos` (`asientos(id)`, una página de 200, sin gastar cupo), y `lib/gastos-wo.ts` la usa para leer lo que causó la conciliación de World Office: las NC del mes con `modoGeneracionDocumento` = `AUTOMATICO` (y `creadoPor` = `CONCILIACION` si viene), un gasto por cada asiento con débito | La ruta, el cuerpo y los campos de la respuesta, verificados en la especificación. **Supuestos del doble:** el `id` del asiento (lo arma con el del documento y la posición), `monedaPojo` en COP con `trm` 1, las retenciones en 0, el nombre de la cuenta y del centro de costo igual a su código, `cuentaContableTipo`, `terceroInterno`, `direccion` y los nombres por partes en null, `senGenerado` verdadero en lo que causó World Office y las demás banderas en false. **Supuestos de la lectura:** que la conciliación de World Office cause NC con ese modo, y que un documento no pase de 200 asientos |
| Retenciones de una compra causada | Ninguna ruta las trae: ni el listado, ni `getComprasId`, ni los renglones (`CrearMovimientoContableAPI` sí lleva `retencionBase` y `retencionPorcentaje`, pero solo al crear un documento contable). Lo contabilizado llega en el **auxiliar por cuenta** que exporta World Office (fuente `auxiliar_cuenta`, D121) | Verificado en la especificación (por ausencia). El formato del auxiliar es supuesto (el del archivo de movimiento de R23) |
| Impuesto al consumo contabilizado | El mismo auxiliar, cuenta 246005, un renglón por día y sede. Con World Office POS se podría sumar lo que trae `valorTotal` por encima de los renglones (D55); el auxiliar es el respaldo | Supuesto (D121) |
| Extracto de la tarjeta y tabla del crédito | Fuentes que carga el contador (`extracto_tarjeta`, `tabla_credito`), sin ruta en World Office | No aplica: no pasan por la API. El formato es supuesto (D117; `docs/v3.md`, «Supuestos de datos») |
| Editar o borrar a mano un gasto causado | `/demo/editarDocumento` lo hace en el almacén en memoria, pero en la base (`doble_wo_editar`, `doble_wo_borrar`) solo toca lo que llegó por la API y las compras: sobre un gasto causado responde 404 | Límite del doble, encontrado en la revisión de R25. Si R33 necesita simular que alguien corrigió un gasto en World Office, lo agrega |
| Histórico migrado | Tablas `historico_documentos`, `historico_renglones` y `saldos_iniciales_nube` (migración 125), vacías hasta R42 y R43. No se sube a World Office (D124) | No aplica |

## Lo que quedó en R30 (27/11/2026): el anticipo cruzado y los CE que World Office ya tiene

| Qué | Cómo | Rótulo |
| --- | --- | --- |
| Cruce del anticipo con su factura | Una nota de contabilidad (tipo interno `CC`) por `POST /api/v1/contabilidad/crearDocContable` con `documentoTipo` = `NC`: débito a proveedores (220505) y crédito a anticipos a proveedores (133005), con el tercero, el centro de costo de la sede y la marca `[PLT-CC-<número>]` al inicio del concepto. Pasa por la aprobación, la llave de origen (`anticipo:<llave del CE>:<llave de la FC>`) y el tope | Ruta, tipo y asiento verificados en la especificación. Las cuentas son supuestos sin validar por un contador (D78) |
| Documento cruce | El renglón de `crearDocContable` (`CrearMovimientoContableAPI`) solo trae cuenta, tercero, débito, crédito, centro de costo, vencimiento, base y porcentaje de retención y forma de pago: **no tiene documento cruce**. La NC deja bien el saldo de la cuenta y del tercero; la cartera por documento de World Office puede seguir mostrando la FC por pagar y el anticipo abierto. La nota propuesta muestra al lado la FC y el CE del anticipo, para que el contador los cruce allá si hace falta | El límite, verificado en la especificación (Martina, 26/11). Lo que hace la cartera por documento con la NC es **supuesto**, a probar con una cuenta real (D130) |
| CE que World Office ya tiene | Antes de proponer un pago, `POST /api/v1/contabilidad/listarDocContable` con `documentoTipo.codigoDocumento` = `CE` y `fecha` ENTRE cinco días antes del primer mes de los pagos y cinco después del último. Se descarta lo anulado, lo que trae la marca de la plataforma al inicio del concepto y lo que llega con `modoGeneracionDocumento` = `API`. El tercero se traduce del id de World Office con el espejo `catalogo_wo`. Un CE del mismo tercero, por el mismo valor y a tres días o menos (`cruce.ventana_dias`) tapa un solo pago: el egreso queda «Ya está en World Office (CE-…)» y, al aprobarlo, pasa a «En World Office» sin cola ni cupo (`ciclo_revisar_en_wo`, migración 134) | Ruta y tipo verificados en la especificación. **Supuestos:** que filtre por fecha (igual se descarta lo de fuera), que lo hecho a mano llegue con el modo `MANUAL` y que lo enviado por la plataforma se reconozca por la marca o por el modo `API`. Si World Office no responde, el pago se propone como antes y la pantalla lo dice |

**El doble.** `doble_wo.contables_causados` guarda también el CE que el contador registró a mano en World Office: el primer pago del archivo de Cable que nombra su factura, al día siguiente, con `cuerpo.modo` = `MANUAL` (simulador/bancos.ts, `EGRESO_YA_EN_WO`). `listarDocContable` lo lista con `modoGeneracionDocumento` = `MANUAL` y `creadoPor` = `USUARIO` (supuesto). Los tres anticipos de la historia no están en el doble: la historia no pasó por él.

**Cupo.** Cada cruce gasta un documento del mes en que sale. En el demo, dos si se aprueban: el de Cable y el de Centro (Egresos no es parte del cierre de Centro, así que su octubre sigue abierto). Si el mes del cruce está cerrado para la sede, la nota no se guarda (prohibición 7) y Egresos lo dice. El egreso que World Office ya tenía deja de gastar uno: el demo queda en 53 de 100.

## Lo que quedó en R31 (27/11/2026): la tarjeta de crédito de la empresa

| Qué | Cómo | Rótulo |
| --- | --- | --- |
| Nota del mes de la tarjeta | Una nota de contabilidad (tipo interno `CC`) por `POST /api/v1/contabilidad/crearDocContable` con `documentoTipo` = `NC`: por cada compra cruzada, débito a proveedores (220505, con el proveedor) y crédito a la tarjeta (210520, con el banco), en el centro de costo de la sede de la factura; intereses (530520) y cuota de manejo (530505) contra la tarjeta, en el centro de costo de `tarjeta.centro_costo`. Lleva la marca `[PLT-CC-n]` y el concepto «Liquidación Tarjeta de crédito, corte del …» | La ruta y los campos del asiento, verificados en la especificación; las cuentas, supuesto (D78) |
| El extracto de la tarjeta | World Office no lo recibe por la API: la plataforma lo lee en un CSV propio (D117) y solo manda la nota | Supuesto |
| Las facturas que pagó | La plataforma no las causa (prohibición 10): las lee de lo que World Office ya causó (`compras_wo`) | Verificado en la especificación (la lectura de compras, R2) |

**Cupo.** Cada nota gasta un documento del mes en que sale. En el demo, una (54 de 100). Una segunda nota del mismo corte (una factura que estaba en «Necesita atención») gasta otra; si el mes de la sede de la tarjeta está cerrado, no se guarda (prohibición 7).

## Lo que quedó en R32 (28/11/2026): el crédito bancario

| Qué | Cómo | Rótulo |
| --- | --- | --- |
| Nota del desembolso | Una nota de contabilidad (tipo interno `CC`) por `POST /api/v1/contabilidad/crearDocContable` con `documentoTipo` = `NC`: débito a bancos (111005) y crédito a la obligación financiera (210505, `cuenta.credito_bancario`), con el banco como tercero y el centro de costo de la sede del crédito. Una sola vez: llave `credito:<número>:desembolso`. Concepto «Liquidación Crédito <número>, desembolso» | La ruta y los campos del asiento, verificados en la especificación; las cuentas, supuesto (D78) |
| Nota de cada cuota | La misma ruta: débito a la obligación (capital) y a intereses financieros (530520), crédito a bancos por lo que debitó el banco. Llave `credito:<número>:cuota:<n>`. Concepto «Liquidación Crédito <número>, cuota <n> de <plazo>». Va con lo que cobró el banco; la diferencia con la cuota recalculada va en su alerta y en «Por revisar» | Igual |
| La tabla de amortización | World Office no la recibe por la API: la plataforma la lee en un CSV propio (D117) y la recalcula con cuota fija y la tasa del alta | Supuesto |
| El cruce con el extracto | Cada nota se propone solo con la línea del extracto de la sede del crédito que la abona o la debita (referencia igual al número del crédito y, si no, el valor, a `cruce.ventana_dias` días). World Office sigue conciliando su extracto (decisión 0005, f) | Supuesto: que World Office concilie esa línea con la NC |

**Cupo.** Cada nota gasta un documento del mes en que sale. En el demo, la cuota de octubre (el desembolso y las cuotas 1 a 6 están en la historia, ya en World Office). Si el mes de la sede del crédito está cerrado, no se propone (prohibición 7).

## Lo que quedó en R33 (28/11/2026): lo que concilia World Office y los gastos bancarios del mes

| Qué | Cómo | Rótulo |
| --- | --- | --- |
| Lo que causó la conciliación de World Office | `lib/gastos-wo.ts`: `POST /api/v1/contabilidad/listarDocContable` con el tipo NC y la fecha en los meses de los extractos por procesar (con 5 días de margen), solo las filas no anuladas con el prefijo de `wo.prefijo.gastos_bancarios`, si la empresa lo escribió en Parámetros, o con `modoGeneracionDocumento` = `AUTOMATICO` (y, si viene, `creadoPor` = `CONCILIACION`); de cada una, `POST /api/v1/contabilidad/asientos/{documentoId}`: cada asiento con débito es un gasto, con su centro de costo, cuenta y concepto. Leer no gasta cupo | Las rutas, verificadas en la especificación. Que la nota se reconozca por el prefijo de la cuenta bancaria, verificado en la documentación pública (punto 8). **Supuestos:** que la conciliación de World Office cause así sus gastos (una NC generada por World Office, en el centro de costo de la sede), que `creadoPor` diga `CONCILIACION` y que el concepto del asiento diga qué gasto es |
| Los CE hechos a mano | Los mismos de R30 (`egresosDeWo`), en los meses de los extractos: un débito del extracto por el mismo valor a `cruce.ventana_dias` días queda «La concilia World Office» | Supuesto: el CE no trae la sede; se cruza por valor y fecha |
| Qué líneas concilió World Office por dentro | La API no lo expone. `/demo/conciliacionBancaria` sigue siendo solo del doble y la plataforma no lo lee: lo que no explica lo leído queda «Sin cruzar» | Supuesto |
| La vista | Dos reportes por sede y mes en Conciliación bancaria › Por revisar: «Extracto del banco» (cada línea con su estado y los totales) y «Gastos bancarios» (extracto contra lo causado, con la diferencia y qué hacer). Ningún documento sale a World Office por ella (prohibición 10) | — |

## Rutas del doble de la versión 1 frente a las reales (historia)

Todas las rutas de la versión 1 eran inventadas. R1 las reemplazó; la tabla queda como registro.

| Operación del doble | Ruta en el doble | ¿Existe? | Equivalente real |
| --- | --- | --- | --- |
| `crearDocumentoCompra` (FC, NC) | `POST /compras/crearDocumentoCompra` | Inventada | `POST /api/v1/compra/crearCompra` (con `compra` en singular). Desde R2 la plataforma ya no crea FC: World Office las causa. La nota crédito de compra es NCC, no NC: NC es nota de contabilidad |
| `crearComprobanteEgreso` (CE) | `POST /contabilidad/crearComprobanteEgreso` | Inventada | `POST /api/v1/contabilidad/crearDocContable` con `documentoTipo` = `CE` |
| `crearComprobanteContable` (CC, NB) | `POST /contabilidad/crearComprobanteContable` | Inventada. Los tipos `CC` y `NB` no existen | `crearDocContable` con `NC` (ICA, datáfonos, caja menor y reverso) o `NO` (nómina). El gasto bancario `NB` desaparece: lo causa la conciliación de World Office (decisión 0005, f) |
| `crearAjusteInventario` (AI) | `POST /inventarios/crearAjusteInventario` | Inventada. El tipo `AI` no existe | Faltante: `POST /api/v1/inventarios/crearSalidaAlmacen` con `SA`. Sobrante: sin ruta (supuesto: NC contable o a mano) |
| `listarTerceros` | `POST /terceros/listarTerceros` | Existe, con otra base y otra respuesta | `POST /api/v1/terceros/listarTerceros`, con respuesta en `data.content` |
| `crearTercero` | `POST /terceros/crearTercero` | Existe, con otro cuerpo | `POST /api/v1/terceros/crearTercero`, con los doce campos obligatorios de `CrearTerceroAPIPojo` |
| `consultarDocumento` | `POST /documentos/listarDocumentos` | Inventada. No hay un listado de todos los tipos | Un listado por familia, con el tipo obligatorio: `listarDocumentoCompra`, `listarDocContable`, `listarDocumentoVenta` y `listarDocumentoSalidaAlmacen`. Por id: `getComprasId`, `contabilidad/consultar/{id}` y `getDocumentoId` |
| Simular una edición a mano | `POST /demo/editarDocumento` | Solo del doble, a propósito | No existe en World Office. Se queda, con su nombre, para mostrar la divergencia. Pide el mismo token. Cuerpo: `{ "idEmpresa", "prefijo", "numero", "codigoDocumento", "accion": "editar" \| "borrar" }` |

Cuerpo inventado de la versión 1, que R1 deja de usar: `{ idEmpresa, prefijo: "PLT", numero, documentoTipo: { codigoDocumento }, fecha, tercero: { identificacion }, centroCosto: { codigo }, bodega: { codigo }, concepto, renglones: [{ cuenta, tercero, centroCosto, debito, credito, detalle }] }`. Las respuestas inventadas eran `{ status: "OK", data: { id } }`, `{ status: "ERROR", codigo, mensaje }` y `{ data: { registros, total } }`. Los códigos propios del doble (`NO_AUTORIZADO`, `PETICION_INVALIDA`, `RUTA_NO_EXISTE`, `METODO_NO_ADMITIDO`, `ERROR_INTERNO`, `TIEMPO_AGOTADO` y `DOCUMENTO_NO_EXISTE`) no están en la guía ni en la especificación. Siguen siendo **supuestos**, y desde R1 viajan en `errorCode`.

## Lo que debe simular el doble desde R1

- Las rutas, los cuerpos y las respuestas de este archivo, con `/api/v1/` y el token `WO`. Sin token, `401` con `errorCode` `NO_AUTORIZADO` (supuesto).
- **Compras causadas desde la DIAN**, ya contabilizadas (`modoGeneracionDocumento` = `AUTOMATICO`, `senContabilizado` = true), con proveedores que el doble creó solo. Se listan y se editan por las rutas reales.
- **Compras en «Error al crear»**: guardadas en una tabla del doble que ninguna ruta real lista. Solo `POST /demo/reprocesarDian` (del doble, rotulada) las pasa a causadas, como haría una persona en World Office.
- **Ventas del POS** por sede y día, con forma de pago y terminal (R6).
- **El tope**: un contador por empresa y mes en el doble. La escritura 101 del mes responde `MAXIMO_ALCANZADO` (supuesto: es el código de respaldo del conector; World Office no publica el suyo). El doble cuenta crear, editar, anular y contabilizar; las lecturas no.
- Las validaciones de hoy (tercero, centro de costo, bodega, cuenta, fecha, tipo) contra su catálogo por id. Cuadre de los asientos en `crearDocContable`. `DUPLICATE_KEY` en `crearCompra` con el mismo `prefijoExterno`, `numeroExterno` y tercero.
- Las fallas inyectadas de B9, solo desde las pruebas.
- El doble no comparte código con `conector-wo/`, y al revés tampoco.

## Cómo trata el conector cada respuesta

| Lo que pasa | Cómo queda el documento | Rótulo |
| --- | --- | --- |
| `201` con `data.id` | En World Office, con ese id y el número que devolvió | Forma verificada en la especificación |
| Error con `errorCode` conocido | Devuelto por World Office, con la frase y la acción de abajo | Códigos verificados en la documentación pública; el campo es supuesto |
| `ProblemDetail` (`400` o `409`) | Devuelto, con `detail` como texto, o «Necesita atención» si no se entiende | Forma verificada en la especificación; el trato es decisión propia |
| `DUPLICATE_KEY` en un reenvío de `crearCompra` | En World Office: ya lo tenía. Se busca por `prefijoExterno` y `numeroExterno` para traer su id | Supuesto |
| El código de `WO_CODIGO_SIN_CUPO` (sin la variable, `MAXIMO_ALCANZADO`) | No sale. Sigue «Por enviar a World Office» con «Se acabó el cupo de documentos de World Office de este mes» y el archivo para hacerlo a mano. Guarda el código que respondió World Office. No cuenta como falla de red. La pantalla no dice que esa frase sea de World Office: es de la plataforma | Supuesto (punto 1) |
| `MAXIMO_ALCANZADO`, si `WO_CODIGO_SIN_CUPO` dice otro código | Devuelto, con la frase de la guía (borrar más de 5 registros). La plataforma no borra en lote, así que no debería llegar | Sentido verificado en la documentación pública ([guía](https://developer.worldoffice.cloud/guiaInterfaz.html), consultado el 28/11/2026) |
| `401` o `403` | No sale. La pantalla dice que la llave de conexión no sirve | Supuesto |
| Tiempo agotado, corte de red o respuesta que no es JSON | Sin confirmar. Antes de reintentar, se busca por la marca (contable) o por el número externo (compra), como en B9 | Decisión propia |
| Un documento confirmado cambió en World Office | `fechaModificacion` distinta, o el cuerpo distinto al consultarlo: «Cambiado en World Office» | Decisión propia; que `fechaModificacion` cambie con una edición es supuesto |

## Frases para la bandeja

Cada código tiene una frase en lenguaje llano y una acción sugerida. Las frases son redacción propia, no de World Office.

| Código | Frase | Acción sugerida |
| --- | --- | --- |
| `DUPLICATE_KEY` | World Office ya tiene este documento | No hacer nada; queda como recibido |
| `TERCERO_ERRADO` | World Office no reconoce a este proveedor | Crearlo en World Office o corregir la identificación, y reenviar |
| `CENTRO_COSTO_NO_EXISTE` | El centro de costo de esta sede no existe en World Office | Revisar la equivalencia de la sede |
| `BODEGA_NO_EXISTE` | La bodega de esta sede no existe en World Office | Revisar la equivalencia de la sede |
| `CUENTA_CONTABLE_NO_ENCONTRADA` | La cuenta no existe en el plan de cuentas de World Office | Corregir la regla |
| `TIPO_DOCUMENTO_NO_ADMITO_API` | World Office no deja crear este tipo de documento por la API | Exportar para importar a mano |
| `FECHA_ERRADA` | La fecha no es válida para World Office | Corregir la fecha o revisar el periodo |
| `MAXIMO_ALCANZADO` | World Office no deja eliminar más de 5 registros en una petición | Hacerlo en tandas de 5 o menos |
| Sin cupo (el código de `WO_CODIGO_SIN_CUPO`; `FRASE_SIN_CUPO`) | Se acabó el cupo de documentos de World Office de este mes | Esperar al mes siguiente o hacerlo a mano con el archivo |

## Dónde vive cada cosa

- Rutas en `conector-wo/rutas.ts`.
- Esquemas en `conector-wo/esquemas.ts`.
- Armado del cuerpo en `conector-wo/cuerpos.ts`.
- Frases en `conector-wo/frases.ts`.
- El doble en `app/api/doble-wo/`, con sus tablas en el esquema `doble_wo`.

Pasar a la API real es cambiar `WO_API_BASE_URL` y `WO_API_TOKEN`. Si algún supuesto de este archivo resulta falso, cambian `rutas.ts`, `esquemas.ts` y `cuerpos.ts`, y este archivo en el mismo commit.
