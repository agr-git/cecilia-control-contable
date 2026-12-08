# Concurso Cecilia · Base del PRD

Nov 17, 2026 · @Alejo

## Resumen y posición

Construimos una capa de control sobre World Office para una cadena de restaurantes, no un sistema contable nuevo. Cada hecho contable de cada sede se convierte en un documento propuesto que explica su razón, pasa por la bandeja del contador y sale a World Office por una sola cola auditable. El dueño ve el cierre del mes por sede y decide quién puede hacer qué.

Tres decisiones ordenan todo lo demás:

- **World Office sigue siendo el libro oficial.** La plataforma guarda propuestas, soportes, reglas, aprobaciones y un espejo de los catálogos; nunca un libro contable propio.
- **Se trabaja sin acceso a la API.** El conector es un cliente HTTP real que apunta a un servidor doble construido desde la documentación pública, y cada formato queda rotulado como supuesto.
- **El video es el producto que ve el jurado.** Todo criterio de aceptación debe poder mostrarse en pantalla en pocos segundos.

Quedan fuera del concurso las cotizaciones y la facturación de venta, un chat para conversar con la contabilidad y cualquier libro contable propio. La razón de cada exclusión está en la sección de alcance.

Esta es la versión 2. La primera pasó por cuatro rondas de revisión, y lo que cada una encontró y cambió está en la bitácora del final.

## Versión 1 de un día

**Decisión del 17 de noviembre, 10:13 p. m.: el alcance se mantiene.** Alejo revisó este recorte y lo descartó. Se construye el alcance completo de la tabla de Alcance y rigen las treinta y cuatro preguntas de aceptación; ningún módulo se muestra como plan si este documento lo muestra funcionando. Esta sección queda como registro del análisis. De ella siguen vigentes dos cosas: el orden de construcción, que pone primero lo que más pesa en la rúbrica, y la tabla de lo que puede salir mal mañana.

El 17 de noviembre cambiaron dos condiciones: Alejo va solo y la primera versión se entrega el 18 de noviembre. Un día alcanza para una versión que se puede grabar, no para la plataforma que describe el resto de este documento. Mientras dure ese plazo, esta sección manda sobre el alcance y sobre el guion; lo demás queda como destino de la implementación.

La apuesta es ancho sobre una sola columna vertebral. Compras recorre el camino completo, de la factura a la respuesta de World Office. Egresos, conciliación, inventarios, planeación, nómina e impuestos entran como motores sencillos que alimentan la misma bandeja y comparten una sola pantalla. Así el jurado ve el panel, los roles y los ocho módulos sobre el mismo mes sembrado, y el video dice sin rodeos cuál módulo es profundo y cuáles son delgados.

| Criterio del brief | Entra en la versión 1 | Se aplaza y se muestra como plan |
| --- | --- | --- |
| Panel y roles | Ingreso con usuarios sembrados de los tres roles; grilla de cierre por sede y módulo, con el estado en palabras y los días de atraso; matriz de permisos por módulo, sede y acción; alta de usuario; bitácora de quién aprobó qué | Vista como otro rol dentro de la misma sesión, política de aprobación automática y resumen semanal |
| Cobertura y profundidad | Compras de punta a punta. Egresos, conciliación, inventarios, planeación, nómina e ICA como motores sencillos sobre datos sembrados. Migración como plan en una página | Nota crédito, anticipos, más de un tipo de contrato en nómina, retenciones e impuesto al consumo en el módulo 7, archivo histórico |
| Integración con World Office | Cola de salida con el cuerpo exacto, servidor doble dentro de la misma aplicación, un rechazo que se corrige, un reenvío que no duplica y el contrato con cada campo rotulado | Verificación tras un error de red y vigilancia de cambios hechos directo en World Office |
| Experiencia de uso | Una pantalla de inicio por rol, las palabras de pantalla de este documento, vista de teléfono para dueño y colaborador, y una página de ayuda por rol | Primer uso guiado, auditoría de diseño y la corrección que se vuelve regla |
| Escalabilidad y documentación | Alta de la cuarta sede en un formulario, parámetros con fecha de vigencia, límites declarados y README | Tres entornos e integración continua completa |

Dos renuncias merecen nombre propio. El modelo de lenguaje sale de la versión 1: las cuentas se asignan con reglas por proveedor y por ítem, y el video explica dónde entraría el modelo. Y la nómina y el ICA salen con un aviso visible en pantalla: ningún contador validó esos cálculos.

### Preguntas de aceptación que cubre

Veintiocho de las treinta y cuatro preguntas quedan dentro de la versión 1 y seis se aplazan. Una pregunta cuenta solo si el bloque de construcción que la sostiene cierra con su prueba o su recorrido.

| Grupo | Entran | Se aplazan |
| --- | --- | --- |
| Panel y accesos | Siete: cierre en diez segundos, colaborador de una sede y un módulo, aislamiento por sede, nómina, bitácora, retiro de acceso y estado en palabras | Cuánto se aprobó solo y bajo qué política |
| Bandeja y confianza | Tres: por qué cada cuenta, aprobación en lote y excepción con motivo y siguiente acción | La corrección que se vuelve regla; la marca de sugerencia del modelo, que no aplica sin modelo |
| Colaborador de sede | Las dos | Ninguna |
| Integridad contable | Seis: descuadre, doble envío, documento enviado que no se edita, periodo cerrado, hora de Bogotá y un caso resuelto a mano por motor | El modelo no fija montos, que no aplica sin modelo |
| Integración con World Office | Cuatro: cuerpo exacto, rechazo corregible, formatos rotulados y cambio a la API real solo por configuración | Verificar el estado tras un error de red |
| Sedes y mantenimiento | Tres: cuarta sede, tarifa con fecha de inicio y página de ayuda | La prueba de que un cambio de tarifa no altera periodos anteriores |
| Video | Las tres, si el video hace parte de la entrega de mañana | Ninguna |

### Qué puede salir mal mañana

| Falla | Por qué es probable | Qué se hace |
| --- | --- | --- |
| No hay historia que grabar | Sin el mes de octubre sembrado, cada pantalla sale vacía | Los datos sembrados se construyen antes que las pantallas, y sembrar dos veces deja el demo idéntico |
| Un cálculo equivocado en cámara | No hay contador y la nómina es donde un error se nota más | Un solo tipo de contrato, parámetros con su norma a la vista, aviso de cálculo sin validar y límites declarados. Si el tiempo no da, la nómina pasa a pantalla de plan antes que cualquier otro módulo |
| Siete módulos delgados se leen como maqueta | El jurado pesa cobertura y profundidad juntas | Compras va a fondo sobre la columna común, y el video nombra qué es profundo y qué es delgado antes de que el jurado lo descubra |
| Grabar se come la construcción | Un video de veinte minutos no se graba en media hora | Si el video entra en la entrega, la funcionalidad se congela tres horas antes de la hora límite; es una estimación, sin medición previa |
| Una credencial aparece en pantalla | El brief pide un video sin credenciales ni accesos | El ingreso del demo va por botones de usuario sembrado, y no se graban la terminal, el archivo de llaves ni el tablero de Supabase |

El guion conserva sus bloques y su reparto de minutos. Si un módulo quedó en plan, su tiempo se usa para mostrar esa pantalla y decirlo.

### Decisiones respondidas y la que falta

Dos de las siete decisiones pendientes quedaron respondidas: Alejo va solo, y la primera versión se entrega el 18 de noviembre. Falta una que cambia el plan del día: a qué hora se entrega y si el video hace parte de esa entrega. Siguen abiertas el contrato que se aceptaría, las dos horas de un contador y las preguntas para Aztec; ninguna bloquea la versión 1.

## Reglas del concurso y ruta sin acceso

El jurado califica un video de máximo 20 minutos, entregado una sola vez al cierre de las tres semanas y sin credenciales ni accesos. El panel y los roles son obligatorios; los módulos 1 a 7 se demuestran con datos de prueba y el módulo 8 se entrega como plan explicado en el video. Todo esto sale del brief de Aztec, versión 2 de noviembre de 2026.

| Criterio de evaluación | Qué mira el jurado | Cómo respondemos |
| --- | --- | --- |
| Panel de control y roles (el de mayor peso) | Control y visibilidad del dueño; manejo de accesos del contador y los colaboradores | Cierre mensual por sede, matriz de permisos y bitácora |
| Cobertura y profundidad de módulos | Cuántos de los ocho resuelve y qué tan a fondo | Una sola columna vertebral que los ocho comparten |
| Plan de integración con World Office | Claridad y viabilidad de la conexión por API | Cliente real contra servidor doble, con la cola de salida visible |
| Experiencia de uso | Facilidad para alguien no técnico | Cada documento explica su razón; maquetas aprobadas antes de construir |
| Escalabilidad y documentación | Sumar sedes y mantener sin desarrollador | Asistente de nueva sede y tarifas editables con vigencia |

El brief descarta el acceso al sistema real: los participantes simulan una cadena, con tres sedes como referencia, y explican cómo conectarían. Alejo confirmó el 17 de noviembre que tampoco habrá cuenta de pruebas ni sandbox, así que toda la integración se diseña desde la documentación pública.

El premio es de USD 1.500 y se paga cuando la plataforma queda implementada y aceptada por el cliente. El ganador cubre lo que la migración de World Office deje por fuera, con el alcance que defina el contrato. Esa cláusula es el mayor riesgo comercial del concurso y está en decisiones pendientes.

## Usuarios y trabajos por hacer

El usuario de todos los días es el contador, no el dueño. El dueño mira el panel de vez en cuando; el contador vive en la bandeja aprobando documentos, y si la bandeja es lenta el producto fracasa aunque el panel se vea bien. La frecuencia de uso de cada rol es un supuesto nuestro: el brief no la da.

| Usuario | Qué necesita lograr | Dónde vive | Si fallamos |
| --- | --- | --- | --- |
| Dueño (administrador) | Saber si cada sede está al día sin entender contabilidad; dar y quitar accesos; abrir una sede | Panel de cierre por sede, en el teléfono | No delega y vuelve a preguntar por WhatsApp |
| Auxiliar contable (desde la decisión 0005) | Revisar cada día lo que World Office causó y lo que llegó por el buzón o por la sede: asignar sede y centro de costo, corregir y aprobar rápido | Bandeja de revisión, en escritorio | La bandeja se atrasa y el cierre no llega |
| Contador | Revisar excepciones, conciliar, cerrar el mes por sede, validar la nómina y ver los impuestos de la empresa; confiar en lo que no revisó | «Necesita atención» y el cierre, en escritorio | Aprueba sin leer o deja de usarla |
| Colaborador de sede | Confirmar que recibió lo comprado, subir los soportes que no son factura electrónica, contar inventario, reportar novedades de nómina de su sede | Formularios cortos, en el teléfono | Los datos llegan tarde o incompletos |
| Jurado de Aztec | Calificar cinco criterios viendo un video una sola vez, sin tocar nada | El video de 20 minutos | Lo que no se ve en pantalla no puntúa |
| Quien implemente después | Conectar la API real y mantener tarifas y reglas | Repositorio y documento técnico | La implementación se vuelve otro proyecto |

Dos consecuencias de diseño salen de esta tabla. El panel del dueño y los formularios del colaborador se diseñan primero para teléfono, y la bandeja del contador primero para teclado. Y cada criterio de aceptación se redacta de forma que pueda mostrarse en el video.

## Alcance

Entran el panel, los roles y los ocho módulos, con profundidad desigual a propósito. Vamos a fondo donde un restaurante gana más y World Office no llega, y a profundidad media donde World Office ya anuncia la función o donde un error contable se notaría más.

Con el plazo de un día rige la sección «Versión 1 de un día». La tabla que sigue describe el destino de la implementación completa.

| Pieza | Qué se ve en el video | Profundidad | Por qué |
| --- | --- | --- | --- |
| Panel, roles y bitácora | Cierre por sede, matriz de permisos, vista como otro rol, quién aprobó qué | Obligatoria, a fondo | Es el criterio de mayor peso |
| Columna vertebral | Documento propuesto, bandeja, cola de salida y respuesta de World Office | Obligatoria | Los siete módulos la comparten |
| 1. Compras | Desde la decisión 0005: la factura que World Office ya causó desde la DIAN, leída por API, con su sede y su centro de costo asignados por regla o por historial, sus excepciones y la corrección que vuelve a World Office; el recibo del bien confirmado por la sede; lo que no llegó a World Office; y lo que no es factura electrónica, por el buzón o por la sede, como documento soporte o nota de contabilidad | A fondo | Primer camino de punta a punta, sin causar dos veces |
| Ventas y caja (desde la decisión 0005) | Cierre de caja diario por sede con medios de pago y cruce con datáfonos, leído de World Office POS por API o del archivo de otro POS | Media | Las ventas salen del POS, no de un archivo de la sede |
| 2. Egresos | Pago cruzado contra sus facturas; anticipo que queda pendiente | Media | Reutiliza el motor de cruce |
| 3. Nómina | Liquidación de un periodo con horas extras, recargos, prestaciones y seguridad social; comprobante contable | Media, parametrizada | Es donde un error se nota más y no hay contador que valide |
| 4. Planeación de compras | Sugerencia por sede a partir de ventas, recetas e inventario. Desde la decisión 0005 es herramienta de operación y no entra al cierre | Media | No genera asientos y se entiende de un vistazo |
| 5. Inventarios | Consumo teórico por recetas contra conteo físico; ajuste propuesto | A fondo | Dolor central de un restaurante |
| 6. Conciliación | Datáfonos y tarjetas: ventas con tarjeta del POS, liquidación del adquirente y depósito, con comisión y retenciones propuestas. Desde la decisión 0005 el extracto y sus gastos bancarios los concilia y causa World Office | Media | World Office concilia el extracto; aportamos datáfonos |
| 7. Impuestos | ICA por sede y municipio con tarifa editable, dentro del cierre de la sede; diferencias de retenciones e impuesto al consumo a nivel empresa, aparte del cierre por sede (decisión 0005) | Media | Las tarifas son parámetros, no código; solo el ICA es territorial |
| 8. Migración | Plan explicado y un archivo histórico de solo lectura con control de saldos | Plan más prototipo | El brief lo pide como plan |
| Comunicación dueño y contador | Hilo de comentarios por documento y un resumen semanal de cinco líneas: sedes al día, enviado, aprobado solo, excepciones más viejas y lo que espera su decisión | Ligera | Reemplaza el ir y venir por WhatsApp |
| Onboarding | Primer uso guiado por rol y una guía de una página para cada rol | Obligatoria | El brief lo exige como criterio de éxito |

Lo que no entra, y por qué:

- **Cotizaciones y facturación de venta.** El brief no las pide y un restaurante vende por punto de venta. Quedan como visión posterior del producto; Xero y Siigo ya resuelven ese flujo y sirven de referencia.
- **Chat para conversar con la contabilidad.** La licencia Enterprise de World Office ya anuncia un conector con IA. En su lugar va el resumen semanal, donde el modelo redacta y las cifras salen de consultas.
- **Libro contable propio, estados financieros y transmisión a la DIAN.** World Office es el libro oficial y la nómina electrónica se sigue transmitiendo desde allá, como dice el brief.
- **Punto de venta propio y conexión bancaria en línea.** La plataforma no vende ni se conecta al banco. Desde la decisión 0005 lee las ventas de World Office POS por API (en el concurso, del doble) o importa la exportación de otro POS; el extracto lo concilia World Office.
- **Calendario tributario.** Los vencimientos dependen del NIT y del municipio. La grilla muestra atrasos internos, no obligaciones ante la DIAN.

Si el tiempo no alcanza, se recorta en este orden: planeación de compras a un reporte, nómina a un solo tipo de contrato, impuestos a solo ICA. Nunca se recortan el panel, los roles, compras de punta a punta ni la cola de salida.

### Cómo complementamos lo que World Office ya trae

El brief pide usar o complementar las funciones nativas del plan Enterprise, no duplicarlas. Desde la decisión 0005 (21/11/2026) la regla es **World Office causa; la plataforma controla**, con un solo escritor por tipo de documento. Lo que hace cada función sale de la documentación pública de World Office y de su especificación de API (`docs/contrato-wo.md`, `docs/investigacion-world-office-y-contador.md`); no pudimos probar ninguna.

| Función nativa | Qué agregamos | Qué no hacemos |
| --- | --- | --- |
| Causación automática de compras desde la DIAN (crea el proveedor y deja la compra contabilizada, sin revisión previa) | La leemos por API y hacemos lo que World Office no hace: sede y centro de costo por reglas y por el historial de lo aprobado; excepciones (sin sede, cuenta distinta a la regla, proveedor nuevo, duplicada, cantidad o precio fuera de tolerancia, sin recibo del bien); y solo las correcciones vuelven a World Office | Volver a crear por API una compra con factura electrónica |
| «Error al crear» de la causación | La factura que llegó al buzón de la empresa y no aparece en World Office a los N días queda «No llegó a World Office», con qué hacer y quién | Leerlo por API: no hay ruta (supuesto, por ausencia) |
| Eventos RADIAN automáticos (acuse, recibo del bien, aceptación) | La sede confirma en Mi sede que recibió lo comprado; es el dato que pide el recibo del bien de una compra a crédito | Emitir eventos ante la DIAN |
| Documento soporte electrónico | Lo que no es factura electrónica entra por el buzón o por una foto desde Mi sede, y la plataforma propone el documento soporte (por proveedor y semana) o la nota de contabilidad (caja menor, por sede y semana) | Reemplazar su transmisión a la DIAN |
| World Office POS, con Gastrobar | Cierre de caja diario por sede, medios de pago y cruce con datáfonos, leídos por API; con otro POS, su archivo | Escribir ventas |
| Conciliación bancaria con IA (importa el extracto y causa 4x1000 y comisiones) | Datáfonos y tarjetas: ventas con tarjeta, liquidación del adquirente y depósito | Repetir el cruce del extracto o proponer sus gastos bancarios |
| API con tope de 100 documentos procesados al mes | Contador del tope, agrupación y «Quedan N de 100 documentos este mes» | Pasarse del tope: lo que no cabe queda por enviar, con un archivo para hacerlo a mano |
| Conector con IA (MCP de solo lectura) | Resumen semanal para el dueño, sin modelo por omisión; un MCP propio queda como plan | Un chat sobre la contabilidad |

### Límites declarados

Lo que cada módulo no hace se dice en el video antes de que el jurado lo descubra.

| Módulo | Sí hace | No hace |
| --- | --- | --- |
| Compras | Desde la decisión 0005: lee lo que World Office causó, asigna sede y centro de costo, detecta excepciones, pide el recibo del bien a la sede y corrige de vuelta; propone documento soporte y nota de contabilidad para lo que no es factura electrónica | Causar facturas electrónicas, emitir eventos RADIAN, leer «Error al crear» por API, transmitir el documento soporte a la DIAN |
| Ventas y caja | Cierre de caja diario por sede, medios de pago y cruce con datáfonos, desde World Office POS por API o desde el archivo de otro POS | Vender, facturar, manejar turnos del POS |
| Nómina | Salario, auxilio de transporte, horas extras, recargos, aportes y provisiones de prestaciones | Incapacidades, licencias, liquidación definitiva, salario integral, aprendices, PILA y transmisión a la DIAN |
| Conciliación | Datáfonos y tarjetas desde archivos y ventas del POS | Conciliar el extracto (lo hace World Office), conexión en línea con los bancos |
| Impuestos | Causación mensual de ICA por sede; diferencias de retenciones e impuesto al consumo a nivel empresa | Declaraciones, calendario de vencimientos, exógena, renta y medios magnéticos |
| Cierre | Lista por sede: compras causadas y recibidas, soportes, ventas y caja, datáfonos, nómina, inventario e ICA | Ajustes de cierre (provisiones, depreciación, diferidos), balance de prueba y bloqueo del periodo en World Office |
| World Office | Hasta 100 documentos escritos al mes por API, con su cuenta a la vista | Más de 100; lo que no cabe se hace a mano con el archivo que da la plataforma |
| Modelo de lenguaje | Apagado por omisión; la empresa lo activa con su propia llave de API | Entrar con la suscripción del cliente (OAuth): no permitido por Anthropic |

### Módulo 8: plan de migración

World Office migra productos, terceros y saldos; el histórico de documentos del escritorio no pasa. El plan cubre ese vacío con las exportaciones que entregue Cecilia.

1. **Inventario de lo que pasa y lo que no,** validado con World Office antes del corte.
2. **Exportaciones del escritorio:** movimiento contable por periodo, documentos por tipo y, sobre todo, cartera y cuentas por pagar abiertas, documento por documento.
3. **Archivo histórico** de solo lectura en la plataforma, con búsqueda por tercero, documento, fecha y cuenta, y con los soportes enlazados.
4. **Control de saldos.** La suma del movimiento histórico por cuenta debe igualar el saldo inicial que migró World Office. Si hay diferencia, se muestra.
5. **Partidas abiertas.** Las facturas pendientes antes del corte entran como partidas abiertas, para que egresos y conciliación crucen los pagos que lleguen después.
6. **Corte.** Una fecha acordada y un periodo corto en paralelo.

En el concurso se muestra el plan y un prototipo del archivo con datos sembrados. Como referencia, Nubicta importa el libro auxiliar de otro sistema y declara que los saldos cuadran con el origen.

## Flujos clave

Nueve flujos sostienen el producto. El primero es el ciclo de vida de un documento y los demás son variaciones sobre él.

&#91;embedded content: ciclo de un documento · 8 estados\]

La ruta superior se salta la revisión solo cuando la propuesta cumple la política. Un rechazo vuelve siempre a revisión como versión nueva.

1. **Ciclo de un documento.** Entra una fuente: factura, extracto, conteo o novedad. El motor del módulo produce un documento propuesto con su razón, que dice campo por campo de dónde salió cada valor: de la fuente, de una regla o de una sugerencia del modelo. Quien corresponda lo aprueba o lo corrige, entra a la cola, el conector lo envía y World Office lo confirma o lo rechaza. Nada se edita después de enviado: se corrige con un documento de reverso.
2. **Aprobación automática por política.** El brief pide que los procesos ocurran solos y también que el contador apruebe. La salida es una política por módulo que propone el contador y que el dueño ve y activa. Se aprueba sola la propuesta que nace de una regla ya confirmada varias veces, de un proveedor conocido y bajo un monto. Lo demás espera revisión. El panel muestra cuánto se aprobó solo cada mes, y esas aprobaciones se muestrean en el cierre.
3. **Bandeja.** Agrupa los documentos por regla y pone primero los que traen algo distinto. Lo que coincide con su regla se aprueba en lote; lo distinto se abre uno por uno.
4. **Excepción.** Cuando un motor no sabe qué hacer, lo dice con un motivo de una lista cerrada y propone la siguiente acción. Ejemplos: proveedor nuevo, factura sin regla de sede, pago sin factura, diferencia de inventario fuera de tolerancia. Una excepción nunca frena al resto del lote.
5. **Corrección que enseña.** Si el contador cambia la cuenta o el centro de costo, la plataforma ofrece guardar el cambio como regla y muestra a cuántos documentos pendientes aplicaría.
6. **Rechazo de World Office.** El documento vuelve a la bandeja con el código de error traducido a una frase y la acción sugerida. Se corrige en una versión nueva con la misma llave de origen, así que no puede duplicarse.
7. **Cierre mensual por sede.** El contador cierra cada módulo de la sede cuando no quedan pendientes ni excepciones. La grilla del dueño tiene tres estados, escritos con palabras y no solo con color: al día, con pendientes en plazo, y atrasado o con excepciones. El atraso se muestra en días. Un periodo cerrado no acepta documentos. Reabrirlo exige motivo y queda en la bitácora.
8. **Pendientes de la sede.** La pantalla de inicio del colaborador es una lista corta: soportes que faltan, conteo de inventario por hacer y novedades de nómina por reportar. Cada pendiente nace de una excepción o de una fecha de corte, y el colaborador ve en qué estado quedó lo que cargó.
9. **Nueva sede y nuevo usuario.** Un asistente pide nombre, municipio, centro de costo, bodega, cuentas bancarias y datáfonos, y hereda las reglas de otra sede. El dueño invita a un usuario eligiendo rol, sedes y módulos.

### Quién aprueba qué

Desde la decisión 0005:

| Documento | Quién aprueba | Nota |
| --- | --- | --- |
| Asignación de sede y centro de costo de una compra que causó World Office, y su corrección de vuelta | Auxiliar contable | Con aprobación automática si hay política; solo las correcciones salen a World Office |
| Recibo del bien | Colaborador de la sede | Es un dato, no un documento contable |
| Documento soporte, nota de contabilidad de caja menor y liquidación de datáfonos | Auxiliar contable | Cuentan contra el tope de 100 al mes |
| Egreso e ICA | Auxiliar contable; el ICA lo revisa el contador en el cierre | Con aprobación automática si hay política |
| Excepciones que el auxiliar no resuelve | Contador | Las ve en «Necesita atención» |
| Nómina | El contador valida y el dueño autoriza el total | Es dinero que sale; pide dos pasos |
| Ajuste de inventario | Contador | El conteo lo carga el colaborador |
| Sugerencia de compra | Dueño o administrador de sede | Herramienta de operación; no entra al cierre |
| Política de aprobación automática | El contador la propone y el dueño la activa | |
| Cierre y reapertura de periodo | Contador; la reapertura avisa al dueño | Queda en la bitácora |
| Usuarios, permisos y llave del modelo de lenguaje | Dueño | Nadie más da accesos; la llave nunca se ve en pantalla |

### El ciclo por rol (decisión 0005)

- **Cada día, el auxiliar contable.** Abre la bandeja. Encuentra:
  - las compras que World Office causó desde la DIAN, ya con la sede y el centro de costo que asignó el script;
  - lo que llegó por el buzón de la empresa o por la foto de una sede;
  - el cierre de caja de ayer de cada sede.

  Aprueba en lote lo que coincide con su regla y abre uno por uno lo distinto. Solo las correcciones y lo que World Office no tiene salen hacia World Office, y ve cuánto queda del cupo del mes.
- **Cada día, la sede.** Confirma lo que recibió, sube la foto de lo que no es factura electrónica y cuadra su caja. Mira en Mi sede qué le falta.
- **Cada semana y al cierre, el contador.** Revisa lo que necesita atención:
  - lo que no llegó a World Office;
  - lo que está sin sede;
  - los proveedores nuevos;
  - los precios fuera de tolerancia;
  - los datáfonos con diferencia.

  Valida la nómina, cuenta el inventario contra lo esperado, causa el ICA de cada sede y mira los impuestos de la empresa. Cierra cada sede cuando su lista está completa.
- **Cuando quiere, la dueña.** Mira el cierre por sede, autoriza la nómina y lo que se aprueba solo, y da accesos.

### Palabras en pantalla

Los términos internos de este documento no llegan a la interfaz.

| Término interno | En pantalla |
| --- | --- |
| Documento propuesto | Por revisar |
| Excepción | Necesita atención |
| Cola de salida | Por enviar a World Office |
| Confirmado | En World Office |
| Rechazado | Devuelto por World Office |
| Política de aprobación automática | Se aprueba solo cuando… |
| Llave de origen | No aparece |
| Compra causada por World Office desde la DIAN (decisión 0005) | Causada por World Office |
| Recibo del bien | Recibido en la sede |
| Factura del buzón que World Office no causó | No llegó a World Office |
| Tope de documentos de la API | Quedan N de 100 documentos este mes |
| Documento soporte | Documento soporte |
| Panel administrativo de usuarios (R15) | Personas y accesos |
| Usuario invitado sin aceptar (R15) | Invitación pendiente · Invitación vencida |
| Usuario sin acceso (R15) | Sin acceso |
| Desactivar usuario (R15) | Quitar el acceso · Devolver el acceso |
| Invitar por enlace (R15) | Invitar a una persona · Crear la invitación · Copiar el enlace · Copiar un enlace nuevo · Copiar un enlace nuevo para entrar · Eliminar la invitación |
| Matriz de permisos por sede (R15) | Cambiar por sede |
| Eliminar usuario: sale de la lista, borra su cuenta y conserva la bitácora (R27, D106 A) | Eliminar · Eliminar a … · No eliminar · Eliminaste a … · Deshacer: eliminar a … |
| Editar el perfil de una persona (R27) | Editar nombre y correo |
| Lista y ficha de sedes (R27) | Sedes · Datos de la sede · Editar · Editar la sede |
| Cerrar una sede, `sedes.cerrada_desde` (R27, D116; nunca «cerrar»: choca con el cierre del mes) | Dejar de operar la sede · No opera desde el … · Deja de operar el … · Volver a operar · Antes de confirmar, lo que queda pendiente de … · Ver lo que queda pendiente · No cambiar nada |
| Cifras del mes por sede, `cifras_por_sede` (R28, D140) | Toda la empresa · Ventas · Compras · Nómina · ICA · En World Office · N documentos · Sin cifras de octubre de 2026 todavía. · Nómina e ICA: cálculo sin validar por un contador. |
| Módulo filtrado por sede, `?sede=` (R28) | Solo Cable. · Ventas de octubre de 2026: $ … · Ver todas las sedes |
| Lo que todavía no existe en `/limites`, `LIMITES.pendientes` (R28) | Por módulo · N en camino · Todavía no, en camino · Llega en una próxima versión (R31). |
| Permiso de nómina (R15) | Puede ver la nómina y los salarios |
| Impersonación de lectura (R15) | Ver como esta persona · Volver a ser tú |
| Último inicio de sesión (R15; solo la dueña, sin hora) | Último ingreso |
| Configuración del modelo de lenguaje (R15) | Modelo de lenguaje |
| Panel global de la dueña (R16) | Inicio · Hola, … |
| Decisiones pendientes de la dueña (R16) | Te toca a ti · N decisiones · No te toca nada hoy |
| Información del mes sin acción (R16) | Lo que debes saber |
| Estado de la sede en el inicio (R16) | Atrasada N días · Con pendientes, sin atraso · Lista para cerrar · Cerró el mes · En curso, sin atraso |
| Autorizar nóminas en lote (R16) | Autorizar la nómina · Autorizar las nóminas · Verla · Verlas · Autorizaste N nóminas · Deshacer la autorización |
| Responsable de una parte del cierre (R16) | Le toca a … (sede) · Le toca a … (auxiliar contable) · Le toca a … (contador) · Te toca a ti |
| Detalle del cierre de una sede (R16) | Lo que falta para cerrar · Listas |
| Bitácora por día (R16) | Hoy, … · Ayer, … · Persona · Tipo · Ver 50 más · Nada con ese filtro. |
| Inicio del colaborador (R17) | Hola, … · Sede … · Subir un recibo o una factura en papel |
| Tareas del colaborador (R17) | Te falta hoy · No te falta nada hoy · Te lo devolvieron · Atrasado N días · Con error · Por confirmar · Por responder · Hoy · Plazo 25 nov. |
| Lo que el colaborador mandó y quién lo tiene (R17) | Lo que mandaste hace poco · Lo tiene … · Te lo devolvió … · Llegó distinto · Enviada · Contada · Ver todo · Lo que cargaste |
| Subir un soporte en tres preguntas (R17) | Tómale una foto al recibo · ¿Qué es? · No sé · ¿A quién le pagaste y cuánto? · Enviar el soporte · Listo. Lo recibió … |
| Devolución a la sede (R17) | Te devolvieron un recibo · Completarlo · Mandárselo otra vez a … |
| Caja de varios días (R17) | Cuadrar · Cuadrar la caja de ayer · Cuadrar la caja de N días · Guardar los N días |
| Novedades de nómina de la sede (R17) | Novedades de nómina de … · Aquí no ves salarios. · ¿Quién? · ¿Qué pasó? · ¿Qué día? · ¿Cuántas horas o días? · Mandársela al contador · Reportar |
| Inicio de la auxiliar contable (R18) | Tu día · Hola, … · Tu día, en orden · Leer lo nuevo · Aprobar lo que coincide · Revisar lo distinto · Lo que mandan las sedes · Enviar a World Office · Hecho a las … · Aprobaste a las … · N en la bandeja · quedan N de 100 · Terminaste tu día |
| Lo que espera de la auxiliar (R18) | Esperando a otros · Espera a la sede · Lo tiene … · Devuelto por World Office · Qué sigue |
| Bandeja y documento (R18) | Coinciden con su regla · Aprobar las N · Por qué tiene estos valores · Cuenta · Sede y centro de costo · Total · Lo que dijo la sede |
| De las sedes (R18) | De las sedes · Nuevo · Devuelto, espera a la sede · Lo que dijeron las sedes · Te lo devolvió el contador · Cajas · Atrasada N días · Falta ayer · Sin conteos · Al día · Completar · Revisar |
| Inicio del contador (R19) | Hola, … · Te toca a ti · Te lo pasó … · Resolverlo · te devolvió la nómina de … · Revisarla · N novedades de nómina · Verlas · Revisar el ICA de … · No te toca nada hoy · Necesita atención · N · Motivo · Sede · Casos · Quién actúa · Abrir la bandeja · Cierre de … · N de 7 partes listas · Ver por sede · Esperando a otros · Espera a la dueña · Espera a la sede · Lo tiene … · Espera respuesta |
| Caso del contador (R19) | Cómo llegó hasta ti · Sede · Auxiliar · Tú · Decides. · Usa 1 de los N documentos que quedan este mes · Decide cómo queda · Pedirle la nota crédito al proveedor · Dejarlo como llegó |
| Nómina del contador (R19) | Por sede · Por validar · Te la devolvió la dueña · Espera a la dueña · Validar y pasar a la dueña · Primero decide sus N novedades · Incluir · Preguntarle a la sede · Descartar · Mandarle la pregunta |
| Sede y cierre del contador (R19) | Fuera de la plataforma · Cerrar el mes · Reabrir … · Motivo · Ciérrala abajo |
| Traspasos (R20) | Devolver a la sede… · Motivo · Devolvérselo · Pasar al contador… · Nota para el contador · Pasárselo al contador · Devolvérselo a Natalia… · Preguntarle a Luz Dary… · Mandar la pregunta · Devolverla al contador… · Devolvérsela al contador · Se lo devolviste a … · Se lo pasaste a … · Deshacer · Deshecho: no le llegó a nadie y sigue contigo. · Te lo devolvió Hernán · Ya lo atendí · Lo tiene Hernán · Confirmarlo otra vez |
| Ayuda (R20) | Quién hace qué · El camino de un documento, con sus vueltas · Lo que le llega a cada uno · Sí · No · (tú) |
| Sign-in (R14; anotada en R21) | Ingresar · ¿Olvidaste tu contraseña? |
| Olvidé la contraseña, en el entorno de pruebas (R22, D90) | ¿Olvidaste tu contraseña? · Pídele a la dueña un enlace nuevo para entrar · En la versión de prueba no se envía ningún correo (el soporte genera el enlace con `pnpm enlace <correo>`; la pantalla nunca promete un correo) |
| Aviso de privacidad, Ley 1581 (R14; anotada en R21) | Cómo usamos tus datos |
| Secciones de la barra (R12; anotada en R21) | Para revisar · Tu trabajo · En … (la sede) |
| Menú de administración del rol (R12; anotada en R21) | Ajustes · Lo que decides tú · Lo que mantienes tú · Para mirar (los mantiene el contador) |
| Periodo contable seleccionado (R12; anotada en R21) | Octubre · en cierre · Noviembre · en curso · T3 2026 · 2025 |
| Pantalla de inicio del colaborador (R17; anotada en R21) | Mi sede |
| Escalar a otro rol (R20; anotada en R21) | Pasar al contador… · Te lo pasó … |
| Selector de empresa (más adelante; no está construido) | ¿A qué empresa quieres entrar? |
| Sin permiso para una pantalla (R26) | No tienes acceso a esta parte. Pídeselo a <nombre de la dueña>. |
| Página no encontrada, `notFound()` o una dirección que no existe (#39; la seguridad por fila no distingue «no existe» de «no tienes acceso», así que el texto cubre los dos; nunca «404» ni «error») | No encontramos esta página · No encontramos esta página, o no tienes acceso a ella. · Si la necesitas, pídesela a … (la dueña; a ella no se le dice) · Lo que puedes abrir está en el menú. · Volver a Inicio · Entrar (sin haber entrado) |
| Clase del correo del operador de PILA, `planilla_pila` (R41.5) | Planilla de seguridad social |
| Aviso del pago de la planilla que llegó al buzón (R41.5) | Llegó el pago de la planilla N.º … el … (solo en el mes del correo y el anterior; #62) · El correo no dice de qué mes es: míralo en el operador antes de cargarla. Falta cargar su archivo para cruzarla: bájalo del operador y carga en cada sede las filas de su gente. · En la Nómina de la dueña: «Llegó el pago… El correo no dice de qué mes es.» · Llegó la confirmación de una planilla el …; el número viene en el PDF del operador, que la plataforma todavía no abre. |
| Cómo se lee el buzón, según lo anotado (R41.5; nunca «IMAP», «cron», «conector», «programada» ni «adaptador») | Se lee sola cada día a las 6:00 a. m. · Se lee cuando alguien oprime «Leer el buzón». · Última lectura: …, sola · Última lectura: …, por … · No se pudo leer: … |
| Tu día, paso 1, con el buzón leído solo (R41.5) | Buzón: hecho a las … (sola) · Hecho a las … · buzón a las … (sola) |

## Puntos ciegos

Treinta y dos puntos que el plan inicial no cubría y que cambian el diseño. Los dieciocho primeros venían de la primera versión: diez de producto y diseño, ocho de datos y técnica. Del 19 en adelante salieron de las rondas de revisión.

| # | Punto ciego | Por qué importa | Decisión propuesta |
| --- | --- | --- | --- |
| 1 | Automático contra aprobado | El brief promete las dos cosas y chocan si todo espera al contador | Política de aprobación automática por módulo, con muestreo en el cierre |
| 2 | El contador es el usuario diario | Aprobar uno por uno no escala; usuarios de Xero piden desde hace años [aprobar en lote](https://productideas.xero.com/forums/967136-banking-chart-of-accounts/suggestions/44988634-reconciliation-bulk-ok-for-reconciling-bank-tr) | Bandeja con teclado, filtros y aprobación en lote de lo que tiene regla |
| 3 | Excepciones antes que el camino feliz | El tiempo se va en lo que no cruza | Cada motor declara sus motivos de excepción y la siguiente acción |
| 4 | Cierre de mes como ritual | Sin bloqueo de periodo no hay cierre real | Cierre por sede y módulo; reapertura con motivo |
| 5 | Confianza | Un botón de aceptar invita a aprobar sin leer, y un error aprobado llega al libro oficial | Cada propuesta muestra su razón: regla, política o sugerencia del modelo |
| 6 | Sede nueva | Es criterio de evaluación | Asistente que hereda reglas y se muestra en vivo |
| 7 | Rechazo de World Office | Sin camino de vuelta, el error muere en un registro | Vuelta a la bandeja con el error traducido y versión nueva |
| 8 | El jurado es un usuario | Califica un video, no el producto | El guion del video es la primera especificación |
| 9 | Teléfono | Dueño y colaborador no están frente a un escritorio | Panel y formularios pensados primero para móvil |
| 10 | Privacidad de la nómina | Los salarios no son para todo el que ve la sede | Permiso separado para datos de nómina |
| 11 | Quién escribe las compras en World Office | Enterprise anuncia causación automática desde la DIAN; si los dos causan, se duplica | Un solo escritor por tipo de documento, decidido antes de conectar |
| 12 | Catálogos espejo | Un proveedor nuevo debe existir en World Office antes de contabilizar | Sincronización de lectura y excepción de tercero inexistente |
| 13 | Duplicados | World Office rechaza con `DUPLICATE_KEY` un documento con el mismo número, prefijo, empresa y tipo | Numeración determinista por documento de origen |
| 14 | Redondeo | Los impuestos generan decimales y cada sistema redondea distinto | Montos en enteros y una sola regla de redondeo escrita |
| 15 | Hora de Colombia | Un documento del 31 a las 11 p. m. cae en el mes siguiente en UTC | Periodos calculados en hora de Bogotá |
| 16 | Datos de prueba coherentes | Ventas, recetas, compras, inventario y bancos deben contar la misma historia | Un simulador del mes que genera todas las fuentes desde una semilla |
| 17 | Parámetros con vigencia | Recargos, salario mínimo, UVT y tarifas cambian por fecha | Tablas con vigencia que edita el contador |
| 18 | Una sola razón social | Si las sedes tienen NIT distintos cambian la licencia y el modelo | Supuesto: un NIT con varias sedes; se confirma con Aztec |
| 19 | Quién aprueba cada tipo de documento | No todo lo aprueba el contador: la nómina y las compras sugeridas piden otra firma | Tabla de aprobadores por tipo |
| 20 | El colaborador no sabía qué le faltaba | Sin lista de pendientes, los soportes llegan tarde | Pantalla de inicio con los pendientes de la sede |
| 21 | Palabras de la interfaz | Los términos internos confunden a un dueño no técnico | Vocabulario de pantalla definido |
| 22 | Onboarding fuera del alcance | El brief lo exige y no figuraba como pieza | Fila propia en el alcance |
| 23 | De dónde sale el ingreso | El ICA y los datáfonos usan ventas, y el punto de venta puede no coincidir con el libro | En el demo manda el punto de venta; en producción manda el libro, con conciliación entre ambos |
| 24 | IVA de las compras | Un restaurante vende un servicio excluido de IVA y gravado con impuesto al consumo, salvo que opere bajo franquicia (Oficio DIAN 8004 de 2019). Inferimos que eso cambia cómo se causa el IVA de cada compra | Parámetro de régimen por empresa y pregunta para un contador |
| 25 | El pago no es igual a la factura | Se paga el neto después de retenciones, por lotes y por abonos | Cruce contra el neto, de muchos a muchos y con tolerancia |
| 26 | Datáfonos y retenciones | La liquidación del datáfono trae comisión y retenciones que alimentan la conciliación de impuestos | Los módulos 6 y 7 comparten esa fuente |
| 27 | Unidades y rendimientos | Se compra por caja o por kilo y la receta usa gramos | Tabla de conversión y rendimiento por ingrediente |
| 28 | Cambios hechos directo en World Office | Alguien edita o borra allá lo que ya confirmamos | Verificación periódica y excepción de divergencia |
| 29 | Compras sin factura electrónica | Un restaurante compra en plaza y a proveedores pequeños | El colaborador carga el soporte y sale una excepción para el contador; el documento soporte se hace en World Office |
| 30 | Funciones nativas de World Office | El brief pide complementarlas y no duplicarlas | Tabla de qué agregamos a cada una |
| 31 | El jurado puede esperar un orquestador visual | El brief nombra n8n como opción | Explicar la decisión en el video y mostrar dónde encajaría uno |
| 32 | Datos que ve el modelo | Un dueño preguntará si su nómina va a una IA | El modelo solo recibe renglones de factura, catálogo y cifras agregadas |

## Criterios de aceptación

Cada criterio es una pregunta con una sola respuesta correcta y una forma de comprobarla. Prueba significa prueba automática; recorrido significa recorrer la pantalla con el rol indicado. Todos deben poder mostrarse en el video.

### Panel y accesos

| Pregunta | Respuesta esperada | Cómo se comprueba |
| --- | --- | --- |
| ¿Puede el dueño saber en menos de diez segundos si una sede cerró el mes? | Sí, desde la primera pantalla | Recorrido como dueño, en teléfono |
| ¿Puede el dueño crear un colaborador con acceso a una sola sede y un solo módulo, sin ayuda? | Sí, en un formulario | Recorrido |
| ¿Puede un colaborador leer datos de otra sede, por la interfaz o por la API? | No | Prueba de permisos en la base por cada rol |
| ¿Puede alguien sin permiso de nómina ver un salario? | No | Prueba |
| ¿Queda registrado quién aprobó, corrigió o reabrió, y cuándo? | Sí, en una bitácora que nadie puede editar | Prueba y recorrido |
| ¿Quitar un acceso tiene efecto inmediato? | Sí | Prueba |
| ¿Dice la grilla con palabras, y no solo con color, el estado de cada sede y sus días de atraso? | Sí | Recorrido |
| ¿Ve el dueño cuánto se aprobó solo en el mes y bajo qué política? | Sí | Recorrido |

### Bandeja y confianza

| Pregunta | Respuesta esperada | Cómo se comprueba |
| --- | --- | --- |
| ¿Muestra cada documento por qué tiene esa cuenta, ese centro de costo y esa sede? | Sí: regla, política o sugerencia del modelo | Recorrido |
| ¿Puede el contador aprobar cincuenta facturas con regla en menos de cinco minutos? | Sí, en lote y con teclado | Recorrido cronometrado |
| ¿Una corrección del contador se vuelve regla en el mismo gesto? | Sí, y dice a cuántos pendientes aplica | Recorrido |
| ¿Dice cada excepción su motivo y la siguiente acción? | Sí, con motivos de una lista cerrada | Prueba por motor |
| ¿Puede aprobarse una sugerencia del modelo sin que quede marcada como tal? | No | Prueba |

### Colaborador de sede

| Pregunta | Respuesta esperada | Cómo se comprueba |
| --- | --- | --- |
| ¿Sabe el colaborador qué le falta hoy sin preguntarle a nadie? | Sí, en su lista de pendientes | Recorrido como colaborador, en teléfono |
| ¿Puede cargar un soporte desde el teléfono en menos de un minuto y ver en qué estado quedó? | Sí | Recorrido cronometrado |

### Integridad contable

| Pregunta | Respuesta esperada | Cómo se comprueba |
| --- | --- | --- |
| ¿Es posible registrar un documento descuadrado? | No | Restricción en la base y prueba |
| ¿Es posible enviar dos veces el mismo documento de origen? | No | Restricción de unicidad y prueba de reintento |
| ¿Es posible editar o borrar un documento ya enviado? | No; solo reversarlo | Prueba |
| ¿Acepta documentos un periodo cerrado? | No | Prueba |
| ¿Un documento del 31 a las 11 p. m. cae en su mes? | Sí, en hora de Bogotá | Prueba |
| ¿Puede el modelo de lenguaje fijar un monto? | No; solo elige identificadores del catálogo | Prueba de esquema |
| ¿Cuadra cada liquidación con un caso resuelto a mano y con fuente citada? | Sí, al peso | Casos dorados por módulo |

### Integración con World Office

| Pregunta | Respuesta esperada | Cómo se comprueba |
| --- | --- | --- |
| ¿Se ve en pantalla el cuerpo exacto que saldría hacia World Office? | Sí, en la cola de salida | Recorrido |
| ¿Un rechazo deja el documento corregible, trazable y sin duplicar? | Sí | Prueba contra el servidor doble con cada código de error documentado |
| ¿Tras un error de red se verifica el estado antes de reintentar? | Sí | Prueba con corte simulado |
| ¿Está rotulado cada formato como supuesto o verificado? | Sí, en el contrato del conector | Revisión del documento técnico |
| ¿Pasar del servidor doble a la API real exige tocar código? | No; solo la configuración del entorno | Prueba |

### Sedes y mantenimiento

| Pregunta | Respuesta esperada | Cómo se comprueba |
| --- | --- | --- |
| ¿Se abre una cuarta sede en menos de quince minutos sin desarrollador? | Sí | Recorrido en vivo en el video |
| ¿Puede el contador cambiar una tarifa con fecha de inicio sin tocar código? | Sí | Recorrido y prueba de vigencia |
| ¿Un cambio de tarifa altera documentos de periodos anteriores? | No | Prueba |
| ¿Puede una persona no técnica operar con el manual de onboarding? | Sí | Recorrido con alguien que no conozca el producto |

### Video

| Pregunta | Respuesta esperada | Cómo se comprueba |
| --- | --- | --- |
| ¿Aparece cada criterio de evaluación del brief con evidencia en pantalla? | Sí | Lista de chequeo contra el guion |
| ¿Dice el video qué está verificado y qué es supuesto? | Sí | Revisión del guion |
| ¿Dura veinte minutos o menos y no muestra credenciales? | Sí | Verificación del archivo final |

## Guion del video

Veinte minutos repartidos según el peso de cada criterio. El guion se escribe y se aprueba antes de construir, y cada bloque nombra el criterio que puntúa.

| Minutos | Qué se muestra | Criterio que puntúa |
| --- | --- | --- |
| 0 a 2 | El problema de Cecilia, la posición del producto («World Office causa; la plataforma controla») y la arquitectura en una pantalla | Contexto |
| 2 a 6 | Se entra con correo y contraseña, como en la vida real (R22): la contraseña de prueba va oculta y no se dice. El inicio de la dueña en teléfono: «Te toca a ti» y sus sedes en palabras; el cierre por sede en sus siete partes, pendientes y atrasos. Matriz de permisos con los cuatro roles, vista como otra persona, alta de un usuario y apertura de la cuarta sede en vivo. El modelo de lenguaje viene apagado: lo enciende con una llave, muestra una cuenta que eligió y lo apaga | Panel y roles; escalabilidad |
| 6 a 10 | La historia de octubre, por el auxiliar contable (R7), que entra a «Tu día»: la bandeja de cada día sobre lo que World Office ya causó. El lote se aprueba en un gesto con «Deshacer» y sin gastar cupo; de dónde salió cada valor; la cuenta sugerida por el historial; la corrección que se vuelve regla y vuelve a World Office | Cobertura y profundidad; experiencia de uso |
| 10 a 14 | El contador supervisa: entra a su inicio, con lo que le toca, «Necesita atención» por motivo y el cierre por sede a la vista. Un traspaso de ida y vuelta: la auxiliar le pasa una compra con su nota y él se la devuelve; cada uno lo ve en su pantalla, con el nombre del otro. El recibo del bien, lo que no llegó a World Office, los soportes sin factura electrónica con su foto, la caja y los datáfonos, el inventario contra la existencia de World Office, la nómina, el ICA y los impuestos de la empresa. En paralelo, el colaborador entra a «Mi sede»: cuadra la caja, confirma lo que llegó y sube un recibo desde el teléfono | Cobertura y profundidad; experiencia de uso |
| 14 a 17 | La cola de salida con el cuerpo exacto y el cupo de 100 documentos del mes (la envía el auxiliar), la consulta antes de reintentar, el reverso, y qué está verificado en la especificación, qué en la documentación pública y qué es supuesto | Plan de integración |
| 17 a 18,5 | Plan de migración y prototipo del archivo histórico | Módulo 8 |
| 18,5 a 20 | Manual de onboarding, documentación y límites declarados | Experiencia de uso; documentación |

Minutos repartidos otra vez en R10 (23/11/2026) para la historia de la decisión 0005; la forma del guion no cambió. Repasado en R21 (25/11/2026) con el rediseño construido: los mismos minutos, con el ingreso de entonces, el inicio de cada rol y un traspaso de ida y vuelta. En R22 (26/11/2026) el ingreso pasa a ser con correo y contraseña: se fueron los botones por persona.

Cuatro reglas de grabación:

- Se graba sobre el demo sembrado, y la funcionalidad se congela antes de grabar.
- No aparece ningún token, ni siquiera el del servidor doble.
- Una frase explica por qué los números contables salen de código con pruebas y no de un orquestador visual, y dónde encajaría uno.
- El video dice lo que falta antes de que el jurado lo descubra.

## Arquitectura en una pantalla

Cada módulo es un motor que convierte una fuente en un documento propuesto con el mismo formato y el mismo ciclo. Por eso los siete comparten una bandeja, una cola de salida y un conector. El detalle técnico vive en Concurso Cecilia · Documento técnico para ejecución agéntica.

&#91;embedded content: arquitectura · fuentes, motores, documento y salida\]

Todo pasa por el documento propuesto. La línea punteada es de lectura: el panel muestra el estado y no cambia documentos.

- **Fuentes.** Archivos que carga un colaborador o genera el simulador: facturas XML, extractos, reportes de datáfonos, ventas por plato, recetas, conteos y novedades.
- **Motores.** Funciones deterministas, una por módulo. Desde la decisión 0005 la sugerencia de cuenta o centro de costo sale de un script (reglas e historial de lo aprobado). El modelo de lenguaje viene apagado: una empresa lo activa con su propia llave, y aun así solo sugiere identificadores y nunca calcula.
- **Núcleo.** Postgres con permisos por fila: documentos propuestos, reglas, parámetros con vigencia, espejo de catálogos y bitácora.
- **Salida.** Una cola que nunca repite un envío y un cliente HTTP real, que hoy apunta a un servidor doble.
- **Interfaz.** Panel del dueño, bandeja del contador y formularios del colaborador.

El stack es Next.js con TypeScript, Supabase y Vercel, el mismo que ya registran los aprendizajes del método de Alejo. El servidor propio queda fuera: es pequeño, compartido y el método pide no compilar allí.

## Qué sabemos de World Office

**Actualización del 21/11/2026.** La especificación completa de la API (OpenAPI 3.0.1, 101 operaciones) sí se pudo leer: copia en `docs/wo/openapi.json`, lectura rotulada en `docs/contrato-wo.md`. Hay comprobante contable genérico (`crearDocContable`, tipos RC, NC, CE, CV, NO y DP), la API es solo Enterprise con tope de 100 documentos al mes, y no hay ruta para los documentos recibidos de la DIAN. Lo que eso cambia está en la decisión 0005. La tabla de abajo es la lectura del 17 de noviembre y se deja como historia.

La API existe y está documentada a medias: sabemos cómo autenticarnos, cómo listar y qué errores devuelve, pero no pudimos leer la referencia de operaciones. La tabla separa lo verificado en la documentación pública de lo contradictorio y lo desconocido. Fuentes: [portal de desarrolladores](https://developer.worldoffice.cloud/), [guía de uso](https://developer.worldoffice.cloud/guiaInterfaz.html), [ejemplos de implementación](https://developer.worldoffice.cloud/implementaciones.html) y [página de planes](https://worldoffice.com.co/planesCloud.html), leídas el 17 de noviembre de 2026.

| Tema | Qué dice la fuente | Estado |
| --- | --- | --- |
| Base y formato | Los ejemplos apuntan a `https://api.worldoffice.cloud/api/v1/`; JSON con GET, POST, PUT y DELETE | Verificado |
| Autenticación | Token JWT en el header con prefijo `WO`; se genera en Configuración general, API, o con el servicio `gestionarTokenAPILicencia`; un token activo por cuenta de servicio | Verificado |
| Cuenta de servicio | Rol Api, con permisos que se restringen servicio por servicio | Verificado |
| Recursos visibles | Terceros, ventas, compras, inventarios, contabilidad (`listarRecibosContables`), cuentas por pagar y globales | Verificado en el índice |
| Listados | POST con `pagina`, `registrosPorPagina` y una lista de `filtros` | Verificado en ejemplos |
| Duplicados | `DUPLICATE_KEY` si ya existe un documento con el mismo número, prefijo, `idEmpresa` y `documentoTipo` | Verificado |
| Centro de costo y bodega | Existen los errores `CENTRO_COSTO_NO_EXISTE` y `BODEGA_NO_EXISTE` | Inferimos que los documentos llevan ambos campos |
| Tipos no admitidos | `TIPO_DOCUMENTO_NO_ADMITO_API`: hay tipos de documento que la API no acepta | Verificado el error; no sabemos cuáles tipos |
| Contabilizar | `DOCUMENTO_NO_CONTABILIZADO`: una venta se contabiliza antes de facturarse electrónicamente | Verificado para ventas |
| Borrado | Máximo cinco registros por petición | Verificado |
| Límite de peticiones | La guía dice que no hay límite; el portal habla de 500 por segundo en una parte y de un límite por minuto, sin cifra, en otra | Contradictorio |
| Plan requerido | API gratuita con Enterprise; la página de planes la marca incluida en la tabla y «muy pronto» en otra sección | Contradictorio |
| Licencia Enterprise | Diez usuarios ampliables y cinco sucursales; con varios NIT un asesor define las licencias | Verificado |
| Funciones nativas | Causación automática desde la DIAN: incluida. Conciliación bancaria y acuse automáticos: incluidos en una parte y «muy pronto» en otra | Contradictorio |
| Ambiente de pruebas | No se menciona | Desconocido |
| Comprobante contable genérico, nómina y bancos | No aparecen en lo que pudimos leer | Desconocido |

La última fila es la que más pesa. Nómina, gastos bancarios e ICA necesitan crear un comprobante contable genérico, y no sabemos si la API lo admite. La referencia completa está en una página que se arma con JavaScript y hay que leerla con un navegador; es la primera tarea técnica.

Dos hechos de esta tabla ya cambian el diseño. `DUPLICATE_KEY` nos da una defensa contra duplicados sin depender de una llave de idempotencia: basta numerar de forma determinista. Y el tope de cinco sucursales obliga a tratar la sede como dato de nuestra plataforma, con su equivalencia en World Office como configuración.

## Referencias auditadas

Ningún repositorio sirve como base para copiar. Uno sirve como referencia de reglas colombianas, otro como herramienta para los datos de prueba y otro como patrón de validación. Los cinco se clonaron y se leyeron el 17 de noviembre de 2026.

| Repositorio | Qué es | Licencia y actividad | Qué tomamos | Qué no copiamos |
| --- | --- | --- | --- | --- |
| [bvr218/nubicta](https://github.com/bvr218/nubicta) | ERP contable colombiano en Laravel y Vue: compras, bandeja DIAN por correo, bancos, nómina e inventario | MIT. Nació el 14 de octubre de 2026; 65 commits; el último, del 16 de noviembre | La lista de parámetros de nómina, el lector de factura UBL con `AttachedDocument`, la huella que evita duplicar líneas de extracto, el cruce por valor exacto y fecha con tres días de margen, y la importación del libro auxiliar | Montos en coma flotante, ajuste silencioso de descuadres de hasta un peso, y líneas del libro que se borran y se reescriben. Tiene seis archivos de prueba, ninguno sobre libro, nómina o bancos |
| [OCA/l10n-colombia](https://github.com/OCA/l10n-colombia) | Tres módulos de Odoo 19: preconfiguración y emisión de factura electrónica, y autorretención en ventas | AGPL-3. 13 commits; el último, del 3 de abril de 2026 | Nada directo para compras ni para retenciones a proveedores | No es la localización completa que esperábamos |
| [puccol-agent-toolkit](https://github.com/ValmiroGranados/puccol-agent-toolkit) | Cliente (SDK, CLI y MCP) de la API alojada de puccol.com | MIT el cliente; contenido CC BY 4.0. Un solo commit, de septiembre de 2026 | Consulta puntual de la dinámica de una cuenta | No sirve para sembrar el PUC: el plan gratuito da tres solicitudes al día |
| [sergioarojasm98/dian-kit](https://github.com/sergioarojasm98/dian-kit) | SDK en TypeScript para emitir factura electrónica: UBL 2.1, firma y CUFE | MIT. Ocho commits; el último, del 25 de mayo de 2026. Declara 215 pruebas | Generar facturas XML realistas para los datos de prueba, en nuestro lenguaje | No lee facturas recibidas; ese lector lo escribimos |
| [darwin-elegiga/puc-colombia](https://github.com/darwin-elegiga/puc-colombia) | Catálogo del PUC en Next.js con búsqueda en lenguaje natural | Sin archivo de licencia. 31 commits; el último, del 23 de octubre de 2026 | El patrón: el modelo propone un asiento y el servidor comprueba que los códigos existan y que cuadre | El archivo de datos, porque no tiene licencia |

Dos correcciones a la ronda por voz. Se dijo que OCA traía retenciones con posición fiscal y que puccol traía el PUC listo para sembrar; la lectura del código no confirma ninguna de las dos. El plan de cuentas del demo se arma como un subconjunto propio, y en la implementación real se toma del catálogo que Cecilia ya tiene en World Office.

### Siigo como modelo de API

La [API de Siigo](https://developers.siigo.com/docs/siigoapi/) es la mejor referencia para imaginar lo que World Office no documenta. Expone facturas de compra, recibos de pago o egreso, comprobantes contables, cotizaciones y documento soporte como recursos separados. Su [catálogo de tipos de comprobante](https://developers.siigo.com/docs/siigoapi/catalog/6-ge-types-of-receipt/) devuelve, por cada tipo, si usa centro de costo, si es obligatorio, si numera solo y si admite reteica, reteiva y autorretención. El servidor doble de World Office se modela con ese nivel de detalle, rotulado como supuesto.

### Referencias de experiencia de uso

| Producto | Patrón | Cómo lo aplicamos |
| --- | --- | --- |
| [MarginEdge](https://marginedge.com/), back office para restaurantes | La IA codifica cada factura y un equipo humano la revisa; uso real contra vendido; sedes comparadas lado a lado; un asistente explica por qué subió un costo | La revisión humana es parte del producto; inventario teórico contra real; grilla por sede |
| [Xero, conciliación](https://productideas.xero.com/forums/967136-banking-chart-of-accounts/suggestions/44988634-reconciliation-bulk-ok-for-reconciling-bank-tr) | Sugiere el cruce y se acepta con un botón. La idea de aceptar en lote suma 249 votos desde abril de 2022; Xero la pasó a desarrollo en noviembre de 2025 | Cruce sugerido y aprobación en lote desde el primer día |
| [Xero, cotizaciones](https://www.xero.com/us/accounting-software/send-quotes) | La cotización aceptada se convierte en factura sin volver a digitar | Referencia para la visión posterior; fuera del concurso |

## Guardrails y mantenimiento

Siete reglas no admiten excepción, y cada una vive en la base de datos o en una prueba, no en una instrucción escrita. Coinciden con lo que hacen los motores contables bien diseñados: asientos inmutables, cuadre exacto en enteros, idempotencia y periodos cerrados, como resume este [motor de referencia](https://github.com/MotherTheresa64/Ledger).

1. Todo documento cuadra: débitos iguales a créditos, en centavos enteros.
2. Nada se envía sin aprobación, humana o por política, de alguien con permiso.
3. Nadie ve una sede ni una nómina que no tiene habilitada.
4. El mismo documento de origen no produce dos envíos.
5. Lo enviado no se edita ni se borra: se reversa.
6. El modelo de lenguaje no fija montos ni usa cuentas fuera del catálogo.
7. Un periodo cerrado no acepta documentos, y el periodo se calcula en hora de Bogotá.

La prueba de cada regla está en el documento técnico. Sin contador que valide, la exactitud de los cálculos se sostiene con casos dorados: ejemplos resueltos a mano, cada uno con su fuente, que la plataforma debe reproducir al peso.

Sobre los datos que ve el modelo de lenguaje: recibe renglones de factura y el catálogo de cuentas, y para el resumen semanal recibe cifras ya agregadas. Nunca recibe nómina ni extractos.

### Qué mantenimiento pide un sistema así

Una plataforma contable envejece por lo que cambia afuera, no por su código. Por eso lo que cambia por norma vive en tablas con vigencia que edita el contador, y solo lo que cambia de formato pide un desarrollador.

| Qué cambia | Cuándo | Quién lo actualiza | Dónde vive |
| --- | --- | --- | --- |
| Salario mínimo y auxilio de transporte | Cada año, por decreto; para 2026, los [Decretos 1469 y 1470 de 2025](https://consultorsalud.com/aumento-del-salario-minimo-en-colombia-2026/) | Contador | Parámetros con vigencia |
| UVT, y con ella bases y topes de retención | Cada año, por resolución de la DIAN | Contador | Parámetros con vigencia |
| Recargos | Por ley y por tramos: el dominical es 90 % desde julio de 2026 y pasa a 100 % en julio de 2027, según la [Ley 2466 de 2025](https://www.buk.co/blog/reforma-laboral-ley-2466-de-2025-impacto-en-nomina) | Contador | Parámetros con vigencia |
| Tarifas de ICA y de avisos y tableros | Por acuerdo de cada municipio | Contador | Parámetros por municipio |
| Formato de la factura electrónica | Cuando la DIAN cambia su anexo técnico | Desarrollador | Lector de facturas y sus casos de prueba |
| API de World Office | Sin calendario conocido | Desarrollador | Contrato del conector y servidor doble |
| Catálogos de World Office | Todo el tiempo | Sincronización automática | Espejo de catálogos |

Dos ayudas hacen ese mantenimiento visible. Cada parámetro muestra la norma que lo respalda y su fecha. Y el panel avisa cuando falta el valor de un periodo que está por empezar, por ejemplo el salario mínimo del año siguiente.

Las dos fuentes de esta tabla son secundarias, un blog de software de nómina y un portal sectorial. Antes de usarlas en un cálculo real se contrastan con el texto de la norma.

## Riesgos y supuestos

El mayor riesgo no es técnico: es entregar cálculos contables que nadie con criterio contable revisó. Le siguen dos supuestos sobre World Office que no se pueden comprobar sin acceso.

| Riesgo o supuesto | Tipo | Qué pasa si falla | Cómo se reduce |
| --- | --- | --- | --- |
| Nadie con criterio contable valida nómina, retenciones e ICA | Riesgo | Un jurado contador encuentra un error a simple vista | Casos dorados con fuente citada; dos horas de un contador con casos en formato PASA / FALLA; decirlo en el video |
| La API admite crear comprobantes contables | Supuesto | Nómina, bancos e ICA no llegan por API | Leer la referencia completa; plan B por archivo |
| La API deja fijar prefijo y número | Supuesto | Se pierde la defensa contra duplicados | Consultar si existe antes de reintentar |
| World Office causa compras desde la DIAN por su cuenta | Riesgo | Compras duplicadas | Un solo escritor por tipo de documento |
| Cecilia opera con un solo NIT | Supuesto | Cambian licencias, modelo y permisos | Preguntar a Aztec; `empresa_id` en todas las tablas desde el inicio |
| Cinco sucursales alcanzan | Supuesto | La sede no puede ser sucursal en World Office | Sede como centro de costo y bodega |
| La frecuencia de uso de cada rol es la que supusimos | Supuesto | Se optimiza la pantalla equivocada | Conversación corta con un contador y con un administrador de restaurante |
| Tres semanas alcanzan para ocho módulos | Riesgo | Video con módulos a medias | Orden de corte ya definido; primero compras de punta a punta |
| El premio se paga al implementar y el ganador cubre los vacíos de la migración | Riesgo comercial | Trabajo abierto por USD 1.500 | Decidir antes de entregar qué contrato se aceptaría |
| Los datos de prueba se ven de juguete | Riesgo | Resta credibilidad en el video | Simulador coherente del mes, con volúmenes creíbles |
| El modelo sugiere mal una cuenta | Riesgo | Un error se aprueba en lote | Marca visible, exclusión de la aprobación automática y medición con facturas de control |
| La API de Enterprise ya está disponible | Supuesto | Sin API no hay conexión; la página de planes se contradice | Plan B por archivo; preguntar la fecha a World Office |
| Cecilia es responsable de impuesto al consumo y no de IVA | Supuesto contable | Cambia la causación de cada compra | Parámetro por empresa; pregunta para Aztec y para un contador |
| El jurado espera un orquestador visual | Riesgo | La solución parece menos accesible | Una frase en el video que explique la decisión |

## Decisiones pendientes

Siete decisiones son de Alejo y ninguna se puede inferir. Las tres primeras definen el plan de ejecución.

- [ ] **Fecha de cierre y horas.** Cuándo cierra la entrega y cuántas horas semanales hay de verdad. Sin eso no se puede fijar el orden de corte.

  Respondida en parte el 17 de noviembre: la primera versión se entrega el 18 de noviembre. Falta la hora, y saber si el video entra en esa entrega.
- [x] **Solo o con socios.** Si alguien más programa o entiende contabilidad, cambian el reparto y quizá el alcance.

  Respondida el 17 de noviembre: Alejo va solo.
- [ ] **Qué contrato se aceptaría.** Si se gana: implementar por USD 1.500 con los vacíos de la migración a cargo del ganador, o solo con un alcance acotado por escrito.
- [ ] **Dos horas de un contador.** No hay contador en el equipo. Basta un contador conocido que revise de diez a quince casos en formato PASA / FALLA, y que responda las preguntas contables de este documento.
- [x] **Profundidad por módulo.** Confirmar o cambiar la apuesta: a fondo en compras e inventarios, media en el resto.

  Respondida el 17 de noviembre: la apuesta se confirma y el alcance completo se mantiene, también con el plazo de un día.
- [ ] **Preguntas para Aztec.** Si Cecilia opera con un solo NIT; cuántas sedes tiene; si sus restaurantes responden por impuesto al consumo o por IVA; qué parte de las compras llega sin factura electrónica; y si World Office seguirá causando las compras desde la DIAN.
- [ ] **Visión posterior.** Si la plataforma se diseña desde ya para varias empresas, pensando en ofrecerla después a otros clientes de World Office.

## Bitácora de revisión

Seis rondas, cada una con un lente distinto: cuatro sobre la versión 1 del documento y dos más cuando el plazo pasó a un día. Las hizo el mismo autor del documento, sin revisor independiente; es una limitación, y por eso cada ronda cambió de punto de vista.

| Ronda | Lente | Qué encontró | Qué cambió |
| --- | --- | --- | --- |
| 1 | Producto y experiencia: los tres usuarios frente a la pantalla | No estaba definido quién aprueba cada tipo de documento; el colaborador no tenía pantalla de inicio; el onboarding no figuraba en el alcance; los términos internos iban a llegar a la interfaz; el estado de la grilla no tenía definición | Tabla de aprobadores, flujo de pendientes de la sede, fila de onboarding, vocabulario de pantalla, tres estados de la grilla con días de atraso, política visible para el dueño, criterios del colaborador y puntos ciegos 19 a 23 |
| 2 | Técnica, integración e integridad contable: qué se rompe con datos reales | El pago no iguala la factura; la liquidación del datáfono conecta los módulos 6 y 7; unidades y rendimientos en las recetas; el régimen de impuesto al consumo cambia la causación de compras; el ingreso tiene dos fuentes; alguien puede cambiar documentos directo en World Office | Puntos ciegos 24 a 28, preguntas nuevas para Aztec y para un contador, y el riesgo del régimen tributario |
| 3 | Viabilidad del concurso: tres semanas, un video y la rúbrica | No había guion; el jurado puede esperar un orquestador visual; no se decía cómo se complementa cada función nativa de World Office | Sección de guion con minutos por criterio, reglas de grabación, tabla de complemento a lo nativo y punto ciego 31, sobre el orquestador |
| 4 | Adversarial: un jurado contador, un jurado técnico y el dueño de Cecilia | La nómina no declaraba sus límites; el plan del módulo 8 era una frase; compras sin factura electrónica; qué datos ve el modelo; la API de Enterprise puede no estar disponible; una afirmación sobre Xero no tenía respaldo en la página abierta | Límites declarados por módulo, plan de migración en seis pasos con partidas abiertas, puntos ciegos 29, 30 y 32, riesgo de disponibilidad de la API, y se retiró la afirmación sin respaldo |
| 5 | Re-alcance: qué se construye en un día yendo solo | El alcance suponía tres semanas: profundidad media en seis módulos, guion y maquetas aprobados antes de construir, y un modelo de lenguaje en el camino crítico. Nada de eso cabe en un día, y no estaba dicho qué preguntas de aceptación sobreviven | Sección «Versión 1 de un día»: alcance por criterio del brief, veintiocho preguntas dentro y seis aplazadas, el modelo de lenguaje fuera, y dos decisiones marcadas como respondidas |
| 6 | Pre-mortem: mañana a esta hora no hay entrega, por qué | Sin el mes sembrado no hay historia que grabar; un cálculo de nómina equivocado en cámara cuesta más que un módulo ausente; siete módulos delgados pueden leerse como maqueta; si el video también es para mañana, grabar se come la construcción; una credencial en pantalla incumple una regla del brief | Tabla «Qué puede salir mal mañana», aviso visible en nómina e ICA, regla de decir en el video qué es profundo y qué es delgado, y congelamiento antes de grabar si el video entra en la entrega |

Lo que estas rondas no resuelven:

- Ninguna afirmación contable fue validada por un contador.
- La referencia de operaciones de World Office sigue sin leerse.
- La frecuencia de uso de cada rol y el volumen de documentos son supuestos.
- Un revisor independiente, o una conversación con un contador y con un administrador de restaurante, encontraría cosas que estas rondas no vieron.

## Fuentes

Páginas abiertas y repositorios clonados el 17 de noviembre de 2026. El brief de Aztec y el repositorio del método son de Alejo y no se enlazan.

- World Office: [portal de desarrolladores](https://developer.worldoffice.cloud/), [guía de uso](https://developer.worldoffice.cloud/guiaInterfaz.html), [ejemplos de implementación](https://developer.worldoffice.cloud/implementaciones.html) y [planes de World Office Cloud](https://worldoffice.com.co/planesCloud.html). La [referencia de operaciones](https://developer.worldoffice.cloud/documentacion.html) no se pudo leer.
- Siigo: [introducción de Siigo API](https://developers.siigo.com/docs/siigoapi/) y [tipos de comprobante](https://developers.siigo.com/docs/siigoapi/catalog/6-ge-types-of-receipt/).
- Repositorios: [nubicta](https://github.com/bvr218/nubicta), [OCA l10n-colombia](https://github.com/OCA/l10n-colombia), [puccol-agent-toolkit](https://github.com/ValmiroGranados/puccol-agent-toolkit), [dian-kit](https://github.com/sergioarojasm98/dian-kit), [puc-colombia](https://github.com/darwin-elegiga/puc-colombia) y [Ledger](https://github.com/MotherTheresa64/Ledger).
- Experiencia de uso: [MarginEdge](https://marginedge.com/), [idea de aprobación en lote en Xero](https://productideas.xero.com/forums/967136-banking-chart-of-accounts/suggestions/44988634-reconciliation-bulk-ok-for-reconciling-bank-tr) y [cotizaciones en Xero](https://www.xero.com/us/accounting-software/send-quotes).
- Normas, por fuentes secundarias: [Ley 2466 de 2025 en el blog de Buk](https://www.buk.co/blog/reforma-laboral-ley-2466-de-2025-impacto-en-nomina) y [Decretos 1469 y 1470 de 2025 en Consultorsalud](https://consultorsalud.com/aumento-del-salario-minimo-en-colombia-2026/).

* Norma, por fuente primaria: [Oficio DIAN 8004 de 2019](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_8004_2019.htm), sobre impuesto al consumo en restaurantes.
