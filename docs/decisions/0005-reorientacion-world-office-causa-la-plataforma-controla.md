# 0005 · Reorientación: World Office causa, la plataforma controla

Fecha: 21 de noviembre de 2026, sesión de día sin supervisión (bloque R0). Estado: vigente. Revisable por Alejo.

## Contexto

Alejo pidió el 21 de noviembre de 2026, tal cual: **«reorganiza y ajusta»**. Su feedback, que motiva el cambio:

- Si World Office ya trae algo, no duplicarlo. Las ventas deberían venir del punto de venta, no de un archivo que sube cada sede.
- Validar que el flujo del contador corresponde a cómo trabaja un contador colombiano.
- Las facturas que World Office no reconoce, y lo que no llega como factura electrónica, deben tener una entrada sencilla (por ejemplo un correo).
- La lógica son scripts deterministas; ningún paso del sistema depende de un modelo de lenguaje. Donde hoy se usa el modelo, la empresa puede activarlo con su propia llave de API, y viene apagado.

Dos fuentes nuevas sostienen esta decisión:

- **La especificación real de la API**, OpenAPI 3.0.1 con 101 rutas, descargada el 21/11/2026 de `https://api.worldoffice.cloud/swagger`. Copia en `docs/wo/openapi.json` y lectura en `docs/contrato-wo.md`. Hasta hoy el proyecto la daba por no leída, y todas las rutas del doble eran inventadas.
- **La investigación del 21/11/2026**, con sus fuentes, en `docs/investigacion-world-office-y-contador.md`.

Lo que cambia el diseño, separado por de dónde sale:

| Hecho | Fuente | Qué rompe del diseño de la versión 1 |
| --- | --- | --- |
| World Office Cloud Enterprise descarga las compras de la DIAN, crea el proveedor y las deja contabilizadas, sin revisión previa. Lo que no pasa sus validaciones queda en «Error al crear». Cada sincronización pide un token que llega al correo del representante legal | Documentación pública (investigación, §1) | La plataforma creaba la factura de compra por API (`FC`) desde un XML que subía cada sede: habría dos escritores del mismo documento |
| Emite los eventos RADIAN 030, 032 y 033 por empresa o sucursal | Documentación pública | La plataforma no sabía nada del recibo del bien |
| World Office POS contabiliza ventas e inventario solo | Documentación pública | Ventas, inventarios y planeación leían un archivo de ventas que subía la sede |
| La conciliación bancaria con IA importa el extracto y causa 4x1000 y comisiones | Documentación pública | Conciliación proponía los gastos bancarios del extracto (`NB`): otra vez dos escritores |
| La API es solo Enterprise y tiene un tope de 100 documentos procesados al mes. No tiene webhooks ni ambiente de pruebas | Documentación pública | La plataforma enviaba un documento por hecho (157 en el demo, solo en Centro y Cable) |
| Hay un comprobante contable genérico: `POST /api/v1/contabilidad/crearDocContable`, con los tipos RC, NC, CE, CV, NO y DP y una lista de `asientos` | Verificado en la especificación | Resuelve el «desconocido» que más pesaba: nómina, ICA y datáfonos sí tienen por dónde salir. Los tipos `CC` y `NB` eran inventados |
| `crearDocContable` no lleva `numero`: el número lo pone World Office | Verificado en la especificación (`CrearDocumentoRecaudosAPI`) | La defensa de B9 contra duplicados (prefijo y número propios con `DUPLICATE_KEY`) no sirve para los comprobantes contables |
| Una compra se lista (`listarDocumentoCompra`), se consulta por id (`getComprasId`) y se edita (`PUT editarCompra`). Cada renglón lleva `idInventario`, `idBodega` e `idCentroCosto`, pero no la cuenta | Verificado en la especificación | Sede y centro de costo se pueden corregir de vuelta. La cuenta sale de la contabilización del producto, no del renglón |
| El listado trae `modoGeneracionDocumento` (MANUAL, AUTOMATICO, API, IMPORTACION…), `prefijoExterno`, `numeroExterno`, `senContabilizado`, `senAnulado`, `fechaModificacion` y `valorTotal` | Verificado en la especificación (`ListaDocumentoEncabezadoPojo`) | La plataforma puede distinguir lo que causó World Office y detectar duplicados y cambios |
| No hay ninguna ruta para listar los documentos recibidos de la DIAN ni los que quedan en «Error al crear». Las dos rutas `documentos/dian/{documentId}/…/reprocess` reprocesan un documento ya existente, por id | Verificado en la especificación (por ausencia) | «Error al crear» no se puede leer por API |
| La factura llega al correo de recepción de la empresa registrado ante la DIAN, no a la sede. La bandeja diaria es del auxiliar contable; el contador revisa excepciones, concilia, cierra y declara. Las compras a crédito necesitan acuse y recibo del bien. Las ventas salen del POS, con cierre de caja diario por sede. Los impuestos nacionales son de la empresa, salvo el ICA. «Planeación de compras» es operación, no cierre | Investigación, §2, con fuentes (DIAN, Actualícese, Gerencie, INCP, Alegra) | Que cada sede suba el XML, que el contador apruebe cada documento, que planeación cierre el mes y que los impuestos se cierren por sede no corresponden a la práctica |
| Entrar con la suscripción de Claude (OAuth) no está permitido en aplicaciones de terceros; con una llave de API propia, sí | Documentación de Anthropic: `https://code.claude.com/docs/en/legal-and-compliance` (investigación, §3) | El modelo de lenguaje no puede depender de la cuenta personal del cliente |

## Decisión

**World Office causa; la plataforma controla.** Cada tipo de documento tiene un solo escritor. Lo que World Office ya causa, la plataforma lo lee, lo asigna, lo revisa y corrige lo necesario. Lo que World Office no recibe por sí mismo, la plataforma lo propone y lo envía por API, cuidando el tope.

### a) Un solo escritor por tipo de documento

| Documento | Quién lo escribe en World Office | Qué hace la plataforma |
| --- | --- | --- |
| Compra con factura electrónica (FC, NCC, NDC) | World Office, desde la DIAN | La lee, le asigna sede y centro de costo, detecta excepciones y escribe solo las correcciones (`PUT editarCompra`) |
| Compra sin factura electrónica: documento soporte, recibos, cuentas de cobro, servicios públicos, caja menor | La plataforma, por API | La propone desde el buzón o desde Mi sede y la envía (`crearCompra` o `crearDocContable`) |
| Venta del POS | World Office POS o el POS de otra marca | Solo lee: cierre de caja diario por sede, medios de pago y cruce con datáfonos |
| Gastos bancarios del extracto (4x1000, comisiones) | World Office, con su conciliación | Nada. La plataforma deja de proponer `NB` |
| Liquidación de datáfono (comisión y retenciones del adquirente) | La plataforma | `crearDocContable`, tipo NC |
| Nómina | La plataforma, validada y autorizada (B6) | `crearDocContable`, tipo NO (verificado en la especificación) |
| ICA de cada sede | La plataforma | `crearDocContable`, tipo NC |
| Egreso (pago a proveedor) | La plataforma, si World Office no lo tiene ya | Antes de proponer, lee los CE de World Office. Ver g) por el tope |
| Ajuste de inventario | La plataforma | Faltante por `crearSalidaAlmacen` (SA, verificado). Para el sobrante no hay ruta de entrada: queda como supuesto |

La plataforma no vuelve a crear por API una compra con factura electrónica. Con esto se borra el camino «XML que sube la sede → `FC` por API».

### b) Compras ya causadas: leer, asignar, excepciones, recibo y correcciones

1. **Leer.** Un script lee `POST /api/v1/compra/listarDocumentoCompra` con el filtro obligatorio `documentoTipo.codigoDocumento` = `FC` (luego `NCC`), por rango de fecha, y trae cada compra con `GET /api/v1/compra/getComprasId/{id}`. Qué es «causada desde la DIAN» se reconoce por `modoGeneracionDocumento` = `AUTOMATICO` (**supuesto**: la especificación da el valor, no qué lo produce). Que los renglones de una compra se lean con `documentos/getRenglonesByDocumentoEncabezado/{id}`, que está en Ventas, también es **supuesto**.
2. **Asignar sede y centro de costo.** World Office no sabe en qué sede se consumió una compra hecha con un solo NIT (investigación: «no confirmado»). La plataforma lo decide con un script, en este orden: regla por proveedor, ítem y sede (las de hoy); si no hay, el historial de lo que personas aprobaron para ese proveedor e ítem (la misma confianza calculada de la fase 3); si tampoco, excepción «sin sede». La sede se traduce en `idCentroCosto` e `idBodega` de cada renglón.
3. **Excepciones**, con la lista cerrada de hoy más tres motivos nuevos:
   - sin sede;
   - cuenta distinta a la regla, que se compara por el producto (`idInventario`) y su contabilización, porque el renglón no trae la cuenta;
   - proveedor nuevo, que World Office creó solo;
   - duplicada, con el mismo proveedor, `prefijoExterno` y `numeroExterno` en dos compras;
   - cantidad o precio fuera de tolerancia contra el historial del proveedor, que es nuevo;
   - sin recibo del bien, que es nuevo;
   - no llegó a World Office, que es nuevo y se explica en c).
4. **Recibo del bien.** La sede confirma en Mi sede que recibió: quién, cuándo y, si hace falta, cantidades. Es el dato que el contador necesita para el evento 032 en una compra a crédito. El evento ante la DIAN lo sigue emitiendo World Office. La API no expone el estado de los eventos RADIAN (**supuesto**, por ausencia): la plataforma no lo afirma, solo dice «la sede confirmó el recibo» o «falta». Recomendación, que va a «Lo que espera a Alejo»: en World Office, acuse automático sí y recibo del bien automático no, para que el 032 no salga antes de que la sede reciba.
5. **Correcciones de vuelta.** Solo lo que cambió (centro de costo, bodega, concepto) sale por `PUT /api/v1/compra/editarCompra`, con aprobación registrada y por la misma cola (prohibición 5). Una compra sin excepción y bien asignada no se escribe: World Office ya la tiene. Que World Office deje editar una compra ya contabilizada desde la DIAN es **supuesto**.

### c) Lo que World Office no pudo crear («Error al crear»)

La API no lo expone (ver Contexto). Rótulo: **supuesto**. La plataforma lo detecta por cruce, sin depender de esa ruta. El buzón de la empresa (d) recibe las mismas facturas electrónicas que la DIAN. Toda factura del buzón (proveedor, prefijo y número) que a los N días no aparece en `listarDocumentoCompra` queda como excepción **«No llegó a World Office»**. Qué hacer: en World Office, reprocesar los documentos DIAN pendientes, o corregir el dato que falló (por lo común, el proveedor o el producto). Quién: el auxiliar contable. N es un parámetro con vigencia; empieza en 3 días, como **supuesto**.

### d) Lo que no es factura electrónica

Recibos, cuentas de cobro, servicios públicos sin factura electrónica, caja menor y compras a no obligados a facturar entran por dos puertas:

- **Buzón de correo de la empresa**, leído por un script con IMAP. En pruebas, un servidor IMAP simulado. En el servidor de desarrollo no hay cliente IMAP permitido, así que se escribe en node puro (ver «Consecuencias»).
- **Foto o archivo desde Mi sede**, como la carga de hoy, con su «Deshacer».

La plataforma propone el documento con un script, nunca con el modelo:

- **documento soporte** para una compra a un no obligado a facturar, acumulado por proveedor y semana, como permite la norma (investigación, §2). Va por `crearCompra`; el tipo de documento soporte no aparece entre los de compras (FC, REMC, OC, DREMC, NDC, NCC), así que su código es **supuesto**;
- **nota de contabilidad** (NC) para caja menor y gastos con recibo, agrupada por sede y semana. Va por `crearDocContable`.

Las dos cuentan contra el tope. La factura electrónica que llega al buzón no se causa: solo sirve para el cruce de c).

### e) Ventas

- **Si la sede usa World Office POS**, las ventas se leen con `listarDocumentoVenta`, `getDocumentoId` y `getRenglonesByDocumentoEncabezado` (verificado en la especificación). La plataforma muestra el cierre de caja diario por sede, los medios de pago y el cruce con los datáfonos, y no escribe ninguna venta. Son **supuestos**: el código del documento equivalente POS en el filtro, que la sede se reconozca por bodega, centro de costo o `terminal` (el campo existe en el listado), y que la forma de pago del listado alcance para separar efectivo y tarjeta. La API no expone turnos ni cierres de caja de World Office POS (por ausencia): el cierre diario lo arma la plataforma.
- **Si usa un POS de otra marca**, se importa su exportación como hoy, y lo dice en pantalla.

### f) Bancos

World Office concilia el extracto. La plataforma no repite ese cruce ni propone sus gastos bancarios. Solo hace lo que World Office no cubre, como ya decía el PRD: liquidación de datáfonos y tarjetas, depósitos del adquirente contra las ventas con tarjeta del POS, y comisión y retenciones del datáfono.

### g) Tope de 100 documentos al mes

- **Contador.** Toda escritura (crear, editar o anular) pasa por un contador por empresa y mes calendario en hora de Bogotá, que vive en la base. Cuenta lo que World Office aceptó y también lo que quedó sin confirmar, para no pasarse por optimismo.
- **Supuestos rotulados.** Qué cuenta como «documento procesado» (si una edición o una anulación cuenta, si una lectura cuenta) y qué responde World Office al pasarse. El doble usa `MAXIMO_ALCANZADO`: el código existe en la guía pública (leída el 17/11/2026), y que signifique el tope es **supuesto**.
- **Presupuesto en pantalla.** «Quedan N de 100 documentos este mes». Aviso al 80 %. Al llegar a 100 no sale nada más: el documento aprobado queda por enviar, con un archivo para digitarlo o importarlo a mano.
- **Agrupar donde se pueda.** Estimación para Cecilia con tres sedes, **supuesto** que hay que medir:

| Qué se escribe | Cómo se agrupa | Al mes |
| --- | --- | --- |
| Correcciones de compras causadas | Solo las excepciones corregidas | 10 a 20 |
| Documento soporte | Uno por proveedor no obligado y semana | unos 12 |
| Caja menor y gastos con recibo | Una NC por sede y semana | 12 |
| Liquidación de datáfonos | Una NC por sede y semana | 12 |
| Nómina | Una NO por sede y mes | 3 |
| ICA | Una NC al mes, con un asiento por sede | 1 |
| Ajustes de inventario | Uno por sede y conteo | 3 |
| **Subtotal sin egresos** | | **53 a 63** |
| Egresos | Uno por pago | 30 a 60 |

Con los egresos, el tope no alcanza. Queda para Alejo decidir quién registra los pagos: la tesorería en World Office o la plataforma. Mientras tanto, los egresos se proponen solo para pagos que World Office no tiene (la plataforma lee los CE antes) y se envían después de lo demás.

### h) Roles

- **Auxiliar contable** (`auxiliar`, rol nuevo): dueño de la bandeja diaria. Asigna, corrige y aprueba compras, soportes, ventas y caja, y registra pagos y conciliaciones de datáfono. No cierra el mes ni reabre, no valida la nómina y no activa ni propone qué se aprueba solo. Sin permiso de nómina por omisión.
- **Contador**: supervisa. Excepciones, conciliaciones, cierre y reapertura, validación de la nómina, propuesta de qué se aprueba solo e impuestos de la empresa. Su pantalla de inicio deja de ser la bandeja y pasa a «Necesita atención» con el cierre.
- **Dueña**: autoriza (nómina, qué se aprueba solo y accesos) y mira el cierre.

Para el rol nuevo hacen falta permisos y políticas por fila, con su prueba por rol.

### i) Cierre por sede ajustado a la práctica

El cierre de una sede pide:

1. compras causadas y recibidas;
2. soportes no electrónicos;
3. ventas y caja;
4. datáfonos;
5. nómina validada y autorizada;
6. inventario con conteo;
7. ICA de la sede.

Planeación de compras sale del cierre y queda como herramienta de operación. Los impuestos nacionales (retención en la fuente, impuesto al consumo o IVA) se ven a nivel empresa, aparte del cierre por sede. Lo que no entra va a «Límites declarados»: PILA, ajustes de cierre (provisiones, depreciación, diferidos), exógena, renta y declaraciones.

### j) Modelo de lenguaje: apagado por omisión

- **La sugerencia de cuenta y centro de costo sale de un script.** Usa las reglas y el historial de lo aprobado por personas, con la confianza calculada de la fase 3. Ningún paso del sistema llama al modelo si la empresa no lo activó.
- **Si una empresa quiere el modelo**, pone su propia llave de API de Anthropic, guardada cifrada en la base, nunca en pantalla ni en la bitácora. Se usa solo donde hoy se usa: sugerir identificadores del catálogo cuando el script no tiene candidato, y redactar el resumen semanal. La marca «Sugerido» y el esquema Zod se quedan.
- **La suscripción con OAuth queda descartada**: Anthropic no la permite en aplicaciones de terceros (`https://code.claude.com/docs/en/legal-and-compliance`).
- **Un servidor MCP de solo lectura de la plataforma** queda como plan; no se construye. World Office ya tiene el suyo, de solo lectura, con 12 informes.

### k) Lo que se conserva

Se conserva lo que ya funciona y no choca:

- «Deshacer» de 5 s (decisión 0004);
- la confianza calculada y la marca «Sugerido»;
- el envío sin duplicar, el estado incierto, la consulta antes de reintentar y el reverso (B9);
- la bitácora;
- el diseño C · Foco (DESIGN.md);
- la pantalla genérica de módulo, la cola con el cuerpo exacto, los parámetros con vigencia, la apertura de sedes, la migración y las ayudas por rol.

Cambia por el contrato real: la consulta antes de reintentar. Con `crearDocContable` no se puede fijar el número, así que la llave de origen va al inicio del `concepto` y el conector la busca con un filtro `CONTIENE` sobre `listarDocContable` antes de reenviar. El filtro `CONTIENE` existe en `FiltroWo` (verificado); que filtre por `concepto` es **supuesto**. En `crearCompra` el cuerpo sí tiene `numero`, `prefijoExterno` y `numeroExterno`. Que World Office rechace un duplicado con `DUPLICATE_KEY` es lo verificado en la guía pública el 17/11/2026; para qué campos aplica es **supuesto**.

## Alternativas descartadas

- **Seguir creando las compras por API desde el XML que sube la sede.** Duplica lo que World Office Enterprise ya causa desde la DIAN. Obliga a cada sede a hacer un trabajo que la empresa ya recibe en su correo de recepción, y gasta el tope en documentos que World Office ya tiene.
- **Apagar la causación automática de World Office para que la plataforma sea el único escritor de compras.** Renuncia a una función nativa del plan que paga Cecilia, contra el brief («usar o complementar, no duplicar»), y gasta el tope en lo más numeroso.
- **Leer «Error al crear» por API.** No hay ruta. Inventarla en el doble repetiría el error que esta decisión corrige.
- **Leer las facturas de la DIAN directamente** (servicio web de la DIAN). Pide el token del representante legal en cada sincronización, igual que World Office, y no da nada que el buzón no dé.
- **Dejar el modelo como camino por omisión con la llave del proveedor del producto.** Contra el pedido de Alejo: la lógica no depende de un modelo, y la llave es de la empresa.
- **Entrar con la suscripción del cliente (OAuth).** No permitido por Anthropic para terceros.
- **Construir ya el servidor MCP.** World Office ya expone uno de solo lectura; el nuestro queda como plan.
- **Un cierre que incluya impuestos nacionales por sede.** No corresponde: son de la empresa. Solo el ICA es territorial.

## Consecuencias

- **El alcance no se recorta.** Rigen las 34 preguntas (decisión 0002). Algunas cambian de sentido y se demuestran con la historia nueva: la 9, la 10, la 12, la 15, la 17 y la 22 en compras, la 24 y la 25 en el conector, y la 1 y la 7 en el cierre. El detalle está en `docs/aceptacion.md`, «Reorientación (R0)».
- **El doble se rehace con las rutas, cuerpos y respuestas del OpenAPI** (R1). Las rutas inventadas desaparecen, salvo `/demo/editarDocumento`, que es del doble y lo dice. Las tablas del doble cambian: compras causadas desde la DIAN, las que quedaron en «Error al crear» (no visibles por las rutas reales), ventas del POS y el contador del tope.
- **El catálogo espejo guarda los id de World Office** (`idTerceroExterno`, `idCentroCosto`, `idBodega`, `cuentaContableId`, id del prefijo), porque el cuerpo real los pide por id y no por código.
- **La siembra y el demo cuentan otra historia** (R2 y R10). La huella cambia y cualquier base sembrada antes se siembra otra vez.
- **Dependencias.** No hay cliente IMAP en la lista de `docs/handoff.md`. R4 usa node puro (`tls`, `net`) y su propio lector MIME, con un servidor IMAP simulado en las pruebas. Si Alejo prefiere `imapflow` y `mailparser`, se aprueban aparte: está en «Lo que espera a Alejo».
- **Lo que queda abierto para Aztec y Alejo:**
  - si Cecilia usa World Office POS u otro POS, y si tiene el plan Enterprise;
  - si el tope de 100 documentos aplica tal cual y qué cuenta;
  - quién registra los pagos;
  - si la nómina se liquida en World Office (si es así, la plataforma deja de liquidarla y solo pide la autorización);
  - cómo se configuran los eventos RADIAN.
- **Plan.** Bloques R1 a R10, uno por sesión, en `tasks/r1-…` a `tasks/r10-…`, con la tabla en `docs/estado.md`, «Reorientación».
