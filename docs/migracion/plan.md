# Plan de migración: del World Office de escritorio a World Office Cloud

R23, 26/11/2026, Sara, sin supervisión. Brief: módulo 8 y sección 4, «Migración a la nube». Las fuentes y el rótulo de cada dato están en `docs/migracion/formatos-world-office.md`; aquí solo se citan las que mueven una decisión. Lo que no tiene fuente va con [S]. Nada de este plan se ha probado con datos de Cecilia ni con World Office: es un plan, y `/migracion` lo dice igual.

**En una línea:** World Office lleva a la nube los productos, los terceros y los saldos a una fecha de corte; la historia de documentos se queda en el escritorio, así que la exportamos, la guardamos en la plataforma para consultarla (no se edita) y dejamos las facturas abiertas listas para que los pagos las crucen. Antes de darla por buena, tres cuadres; el contador de Cecilia los firma y Aztec da el visto bueno por el contrato. Sin plazo por ahora: los pasos van en orden (sección 5).

## 1. Qué migra World Office

- **Terceros, productos y saldos iniciales.** Los planes Cloud dicen: «Importas tus datos desde Excel —terceros, productos, saldos iniciales— con plantillas guiadas y asesoría experta incluida en tu plan», y «Configuramos tu empresa y migramos tu información con acompañamiento experto» (https://worldoffice.com.co/planes-cloud.html, consultado el 26/11/2026). Coincide con el brief.
- **Quién y cuánto cuesta.** Lo hace World Office, incluido en el plan Enterprise («Implementación y soporte personalizados»: incluido). La licencia y la migración las paga Cecilia (brief, sección 8).
- **Con qué fecha de corte.** Los saldos entran como un documento de saldos iniciales («SI») con la fecha y la nota del corte; la plantilla oficial trae de ejemplo «SALDOS INICIALES A 31/12/2018» (`formatos-world-office.md`, «Lo que importa World Office Cloud»). La fecha la elige quien migra. Recomendamos **el cierre de un mes ya conciliado** [S], para que el escritorio y la nube partan del mismo balance.
- **Con qué detalle.** El saldo inicial va por cuenta, tercero, centro de costo y vencimiento, pero **sin número de factura**: la plantilla no tiene documento cruce. La cartera y las cuentas por pagar llegan a la nube como saldo por tercero, no factura por factura [S hasta que World Office lo confirme; D134].
- **Una duda que no se puede esconder.** La página de facturación electrónica de World Office dice que su equipo guía «la migración de terceros, productos e histórico de facturación», y una nota de Microsoft de 2023 dice que «el equipo carga toda la información» (fuentes en `formatos-world-office.md`). Ninguna dice si eso vale para quien viene del escritorio ni si trae los asientos. El brief dice que el histórico no pasa, y este plan se queda con el brief; la primera tarea del paso 1 es preguntárselo a World Office (D134).

## 2. Qué no migra, y qué pide la operación de eso

**No migra el histórico de documentos digitados en el escritorio** (brief, módulo 8): compras, notas crédito de compra, ventas, egresos, recibos, notas de contabilidad, nómina y salidas de almacén.

Lo que la operación sigue necesitando de esa historia:

- **Consultas** por tercero, documento, fecha, cuenta y sede: «¿cuánto le compramos a este proveedor en 2024?», «¿con qué egreso se pagó esta factura?».
- **Partidas abiertas**: las facturas por pagar (y por cobrar) que quedaron pendientes al corte. Sin el número de cada una, el primer pago después del corte no tiene con qué cruzar.
- **Soporte ante la DIAN y conservación de libros**: los libros y papeles del comerciante se conservan **diez años** desde el último asiento (Ley 962 de 2005, art. 28: https://normograma.dian.gov.co/dian/compilacion/docs/ley_0962_2005.htm, consultado el 26/11/2026). La DIAN puede pedir soportes mientras la declaración no esté en firme: tres años, o cinco con pérdidas fiscales (https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_9219_2026.htm, consultado el 26/11/2026). La tarea pedía «cinco años [S]»; con las fuentes, la regla práctica es diez años para todo, y la firmeza no autoriza a destruir antes (Oficio DIAN 20796 de 2006, en `formatos-world-office.md`).
- **Comparar** meses del año anterior con los de la nube (ventas, costos por sede).

## 3. Cómo lo cubrimos

- **Archivo histórico de solo lectura en la plataforma** (D124 [S], respondida por Rodolfo). No se sube a World Office Cloud: cada documento gastaría el cupo de 100 al mes por API (prohibición 11) y duplicaría lo que ya está en los saldos iniciales. Además, la API no tiene ruta de saldos iniciales ni de importación, y no se sabe si acepta fechas de periodos pasados (`formatos-world-office.md`).
- **Qué se carga**: tres archivos, con las columnas de «El contrato del archivo de carga» en `formatos-world-office.md`:
  1. el **movimiento**: el libro auxiliar de todos los años, renglón por renglón, con su asiento, su centro de costo y su documento cruce;
  2. los **saldos** al corte: el balance de prueba por tercero, el mismo que World Office lleva como documento SI;
  3. las **partidas abiertas** al corte, factura por factura, del estado de cuenta 30-60-90 de proveedores y de clientes.
- **Por qué el libro auxiliar y no siete formatos.** Las plantillas de compras, ventas, salidas de almacén y nómina no traen el asiento: World Office lo arma de su configuración. Solo el auxiliar trae el asiento de todos los tipos (`formatos-world-office.md`, «Compras (FC y NCC)»). Con él salen los tres cuadres.
- **Qué hace la plataforma con eso**:
  - busca por tercero (NIT o nombre), documento (tipo, prefijo y número), fecha, cuenta y sede (centro de costo), y muestra el documento entero con sus renglones (R42);
  - las partidas abiertas pasan a Egresos y a Conciliación bancaria, que cruzan los pagos que lleguen después, como hoy en el prototipo (`partidasParaMotor`);
  - los soportes en PDF (el escritorio exporta documentos en PDF por bloque) quedan enlazados al documento [S: dónde se guardan y quién responde por ellos diez años está sin decidir; D135].
- **Lo que no hacemos**: editar la historia, reabrir un periodo del escritorio, ni escribir nada en World Office desde el archivo.

## 4. Los cuadres

Tres cuadres, en este orden. Ninguna diferencia se esconde: se muestra con su cuenta, su tercero o su mes, y el contador de Cecilia decide.

1. **Débitos y créditos por periodo.** En cada documento y en cada mes del movimiento cargado, la suma de los débitos es igual a la de los créditos. Un documento descuadrado se rechaza al cargar, con su renglón (prohibición 3).
2. **Saldo final del escritorio contra saldo inicial de la nube, por cuenta y tercero.** El movimiento acumulado de cada cuenta y tercero hasta la fecha de corte debe dar el saldo del balance de prueba exportado, y ese saldo debe ser el saldo inicial que quedó en la nube (el documento SI). Además, la suma de las partidas abiertas de cada tercero debe dar su saldo en la cuenta por pagar o por cobrar. El control de R42 lo hace por cuenta contra el balance del escritorio (la siembra trae a propósito una cuenta con 250.000 pesos de diferencia); desde R43, «Cuadre» lo hace por cuenta y tercero contra los saldos iniciales de la nube, con la razón probable de cada diferencia. La suma de las partidas por tercero no está construida.
3. **Conteo de documentos por tipo y mes.** Cuántos documentos de cada tipo hay en cada mes en lo cargado, contra el informe de auditoría de documentos del escritorio [S: las columnas de ese informe no son públicas]. Sirve para saber que no faltó un mes ni un tipo. Desde R43 se cuentan y se buscan los huecos de la numeración de cada tipo; la comparación con el informe del escritorio espera la exportación real.

Lo que se probó con una exportación ficticia, con tres diferencias sembradas, y lo que esa prueba respalda y no: `docs/migracion/prueba.md` (R43).

## 5. El orden y el cronograma

**Sin plazos, por ahora.** Alejo, 05/12/2026: «no podemos comprometernos en semanas en la migración, simplemente decir que la migración se llevará a cabo en tales pasos sin un estimado de tiempo por ahora». Los plazos no se muestran ni se prometen: ni aquí, ni en `/migracion`, ni en el video. Desde R23 hasta ese día, este plan decía «unas cinco semanas», con semanas por paso; era un supuesto [S] (World Office no publica cuánto tarda su parte; una nota de 2023 habla de «cerca de un día» para cargar) y se retiró. El plazo lo fija el contrato con Aztec (sección 6).

Los seis pasos son los de `nucleo/plan-migracion.ts`, que `/migracion` muestra, en este orden, y al final el visto bueno.

| Orden | Paso | Qué sale | Quién |
| --- | --- | --- | --- |
| 1 | Inventario de lo que pasa y lo que no | La lista firmada de lo que lleva World Office y lo que no; respuesta a D134 | La empresa y su contador, con World Office |
| 2 | Exportaciones del escritorio | Los tres archivos de prueba de un año, para ajustar el traductor a las columnas reales; después, todos los años | El contador de la empresa, desde su World Office de escritorio |
| 3 | Corte | Fecha de corte al cierre de un mes; World Office migra; los dos sistemas en paralelo un tiempo, para comparar | World Office migra; la empresa y su contador fijan la fecha |
| 4 | Archivo histórico | La historia cargada y consultable; la exportación final se toma el día del corte | Quien implemente la plataforma |
| 5 | Control de saldos | Los tres cuadres, con sus diferencias explicadas o anotadas | La plataforma calcula; el contador de la empresa revisa |
| 6 | Partidas abiertas | Las facturas abiertas al corte, cruzando con los primeros pagos en la nube | La plataforma, con la cartera y las cuentas por pagar exportadas |
| 7 | Visto bueno | El acta: cuadres firmados y el escritorio en solo consulta | El contador de Cecilia y Aztec |

Dos reglas del orden:

- **Después del corte no se digita nada en el escritorio con fecha anterior al corte.** Si hace falta un ajuste, se hace en la nube; si no, la exportación final deja de coincidir con los saldos que migraron.
- **El escritorio no se apaga hasta el visto bueno**, y se conserva en solo consulta mientras la ley lo pida [S: no se sabe si la licencia de escritorio lo permite; D135].

## 6. Quién da el visto bueno y los riesgos

**Visto bueno** (D124, respondida):

- **El contador de Cecilia** firma los tres cuadres de la parte 4. Las diferencias sin explicar se anotan en el acta con su cuenta y su valor; el contador decide si se ajustan en la nube con una nota de contabilidad.
- **Aztec**, por el contrato (brief, sección 8): define el alcance, los criterios de aceptación y el plazo de este módulo.

**Riesgos**:

| Riesgo | Qué haríamos |
| --- | --- |
| La exportación real no trae las columnas del contrato (por ejemplo, el auxiliar sale con subtotales y sin documento cruce) | El traductor de R42 lo dice columna por columna; si falta el documento cruce, las partidas abiertas salen del 30-60-90 y no del auxiliar |
| World Office sí lleva parte del histórico («histórico de facturación») | Se carga solo lo que no llevó, y el conteo por tipo y mes evita duplicar |
| Una diferencia de saldos que nadie explica | Queda en el acta, a la vista; no se ajusta sola (D135) |
| La API V1 se apaga: «la API V1 dejará de estar disponible», sin fecha (https://developer.worldoffice.cloud/, consultado el 26/11/2026 y el 28/11/2026) | No toca el archivo histórico, que no usa la API; sí al conector entero (D133). Ver la parte 7 |
| Alguien digita en el escritorio después del corte | La regla de la parte 5, y el conteo por tipo y mes lo detecta |
| Volumen: años de movimiento de varias sedes | La carga va por lotes, con un máximo de unos 20 000 renglones por archivo de ejemplo y medida con `pnpm medir` (Martina, D124) |

## 7. La conexión con World Office: V1 y V2

Encargo del 29/11/2026, con la consulta del 28/11/2026 a las 11:16 (hora de Colombia). Solo lo verificado textualmente en la documentación pública abierta (https://developer.worldoffice.cloud/); nada sale de la especificación que el servidor de la V2 entrega sin clave (Alejo, 28/11/2026).

> Esta conexión está planteada sobre la API V1 de World Office Cloud, que es la que tiene documentación pública abierta (https://developer.worldoffice.cloud/). El portal de World Office muestra en todas sus páginas este aviso: «Importante: la API V1 dejará de estar disponible» y «todas las integraciones nuevas deben construirse sobre la API V2». Al 28/11/2026 el portal no publica fecha de retiro, y la documentación de la V2 a la que enlaza (https://apiplus.worldoffice.cloud/scalar/v2) pide autenticación. Por eso el paso a la V2 se hace con la cuenta real, antes de salir a producción.

Lo que no se pudo verificar:

- La fecha en que se apaga la V1, y si seguirá sirviendo a integraciones ya hechas.
- Qué cambia oficialmente en la V2.
- Si el tope de 100 documentos aplica igual en la V2, y sus límites de peticiones.
- Si la V2 exige otro plan o tiene costo.
- Desde cuándo está el aviso en el portal.

El detalle de lo que el contrato rotula con esa consulta está en `docs/contrato-wo.md`, «Lo que dijo la documentación pública el 28/11/2026».

## Lo que todavía es supuesto

- Que el escritorio exporte las columnas de las plantillas de importación: es la mejor pista pública, no una fuente [S].
- Las columnas del libro auxiliar, del balance de prueba por tercero y del 30-60-90 exportados [S].
- El formato del archivo: CSV con `;`, coma decimal y `dd/mm/yyyy`, como las plantillas [S].
- Los códigos de la nota crédito de compra, la venta POS y el traslado en el escritorio [S].
- Que la cartera llegue a la nube como saldo por tercero, sin factura (D134) [S].
- Que el histórico no pase, si World Office sí lleva el «histórico de facturación» (D134) [S].
- La fecha de corte recomendada [S]. Cuánto tarda la migración no se estima por ahora (Alejo, 05/12/2026).
- Dónde viven los soportes y quién responde por ellos diez años, y si la licencia de escritorio sirve para consultar (D135) [S].
- Ningún dato de este plan está verificado con una cuenta real de World Office ni con la exportación de Cecilia; los datos del prototipo son ficticios.
