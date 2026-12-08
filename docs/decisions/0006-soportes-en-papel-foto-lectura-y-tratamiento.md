# 0006 · Soportes en papel: foto, lectura opcional y tratamiento que decide el contador

Fecha: 22 de noviembre de 2026, sesión de día sin supervisión (bloque R5). Estado: vigente. Revisable por Alejo y por un contador.

## Contexto

La decisión 0005 (d) dejó dos puertas para lo que no es factura electrónica: el buzón de correo (R4) y la carga desde Mi sede. El 22 de noviembre de 2026 Alejo amplió el pedido (resumen fiel, en `tasks/r5-soportes-no-electronicos.md`):

- hay proveedores que no facturan electrónicamente, aunque la ley lo exija, y debe poder entrar un recibo o una factura manual;
- alguien captura los datos con un botón que abre la cámara del teléfono, con la plataforma instalada como aplicación (PWA), y un modelo que lee imágenes extrae y estructura los datos;
- la dueña y el contador ven esa información;
- cómo se trata contablemente no lo resuelve la plataforma: le da al contador la información correcta para decidir, y desde el portal se le puede dar a World Office la instrucción de cómo procesarlo.

## Decisión

### a) Dónde viven

Los soportes en papel son de Compras: no hay un módulo de permisos nuevo. Así no cambian los periodos, la matriz de permisos ni la grilla del cierre (decisión 0003). Viven en su propia tabla (`soportes`, migración 99) con hasta tres fotos (`soportes_imagenes`), porque un soporte se completa y se decide después de cargado, y una fuente no cambia. Los del buzón (fuentes `soporte_buzon` de R4) pasan a esa lista al procesar Compras, por completar y sin sede. La colaboradora ve los de su sede; los del buzón sin sede, solo quien revisa compras de todas las sedes.

### b) Qué hace el modelo y qué no

- **Hace:** si está encendido, lee la foto y prellena los campos que la persona dejó vacíos (proveedor, NIT o cédula, número, fecha, renglones, subtotal, IVA, total, forma de pago y si trae CUFE o QR), con salida estructurada. Lo que no pudo leer queda vacío.
- **No hace:** no decide el tratamiento, la cuenta ni el documento. No corre dentro de un motor. No fija un monto que nadie revise.
- **Cómo se controla:** su respuesta es texto sin confianza. La valida un esquema Zod (`lib/soportes/lectura.ts`) y después un script puro (`nucleo/soportes/validar.ts`): dígito de verificación del NIT (módulo 11), que los renglones sumen el subtotal y subtotal más IVA dé el total, tarifas de IVA vigentes, fecha no futura y en un mes abierto, y repetidos. La confianza de cada campo la da esa validación, no el modelo. Cada campo leído queda «Sugerido» y no se decide el tratamiento sin que una persona lo confirme (la decisión guarda primero los datos, ya con origen «persona»).
- **Sin modelo:** apagado, caído o sin llave, el formulario queda vacío y el camino es el mismo. La foto queda siempre como soporte.
- **Si trae CUFE o QR:** es factura electrónica, no un soporte; queda «Es factura electrónica» para buscarla en el buzón y en las compras de World Office.

### c) La lista cerrada de tratamientos

1. **Documento soporte**: proveedor no obligado a facturar. Sale por `crearCompra` con el código del parámetro `soportes.codigo_documento_soporte` (supuesto), agrupado por proveedor, sede y semana.
2. **Nota de contabilidad**: caja menor o gasto con recibo, con la cuenta de la regla o del historial; «no deducible» va en el concepto. Sale por `crearDocContable`, agrupada por sede y semana.
3. **Pedir la factura electrónica al proveedor**: no sale nada; queda en espera con la fecha y un recordatorio a los N días (`compras.soporte_recordar_dias`). Si la factura del proveedor llega al buzón, se cierra sola.
4. **Lo registro yo en World Office**: no sale nada por la API; queda la ficha con la foto y los datos para digitar, y el contador la marca hecha.

La elección queda como regla del proveedor (`reglas.condicion.proveedor_soporte`, no `proveedor`, para que el motor de compras no la confunda con sus reglas de cuenta), con vigencia desde ese día; la anterior queda inactiva. Desde el segundo soporte del mismo proveedor la regla lo propone; «Procesar» la aplica a lo que no tiene campos «Sugerido» sin revisar, y el documento que resulta igual pasa por la bandeja. Sin regla ni historial, el soporte espera al contador.

### d) Agrupación y tope

Un motor puro (`motores/soportes/motor.ts`) agrupa lo que sale por la API. La semana va de lunes a domingo; si el mes termina antes, la parte del mes cierra el último día. El documento de una semana se propone cuando su cierre ya pasó. Un soporte que llega después de propuesta su semana va a la siguiente, con «llegó tarde». Cada documento dice que gasta un documento del cupo; si el cupo no alcanza, queda «Por enviar» como cualquier otro (R1). El documento soporte no sale dos veces (`prefijoExterno` y `numeroExterno`, `DUPLICATE_KEY`) y la nota tampoco (la marca en el concepto).

### e) Instalable y con cámara

`app/manifest.ts`, íconos propios y un service worker que no guarda nada: la plataforma se instala, sin modo sin conexión. «Tomar foto» es un `<input type="file" accept="image/*" capture="environment">`; la foto se reduce en el navegador (canvas, lado mayor 2000 px, JPEG) antes de subir. Sin dependencias nuevas.

## Alternativas descartadas

- **Un módulo «Soportes» con permisos propios:** pedía periodos, una fila en la matriz y una columna en el cierre, con maqueta. No aporta: quien revisa compras revisa también sus soportes.
- **Que el modelo proponga el tratamiento:** contradice el pedido (el tratamiento lo decide el contador) y la regla de la decisión 0005 (j).
- **Un documento soporte por proveedor y semana para todas las sedes:** World Office lo permitiría (cada renglón lleva su centro de costo), pero en la plataforma cada documento es de una sede, por el cierre. Se parte por sede: cuesta un documento más solo si el mismo no obligado atiende a dos sedes la misma semana.

## Consecuencias

- Prohibición 10: el conector suma una sola operación sobre `crearCompra`, `crearDocumentoSoporte`, y la cola la rechaza con cualquier tipo de compra con factura (FC, NCC, NDC, REMC, DREMC, OC). Lo comprueba `tests/contrato-wo.test.ts`.
- Quedan en `docs/preguntas.md`: el modo sin conexión (D47), la lista de tratamientos para un contador (D48), a qué proveedor de modelo se mandan las fotos (D49), el aviso de privacidad (D50), el código del documento soporte (D51) y dónde se marca el no obligado (D52).
- Supuestos: el código «DS», las contrapartidas, que el documento soporte no lleve retenciones y la marca «no obligado a facturar» en el catálogo propio.
