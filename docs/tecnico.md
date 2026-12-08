# Concurso Cecilia · Documento técnico para ejecución agéntica

Nov 17, 2026 · @Alejo

## Propósito

Este documento le dice a un agente de código qué construir, en qué orden y cómo demostrar que quedó bien. Es la contraparte técnica de Concurso Cecilia · Base del PRD: el PRD fija para quién y qué; este fija con qué, dónde y bajo qué puertas.

Tres reglas de lectura:

- **Manda el método builder.** El trabajo sigue DOE lite. Si algo de aquí choca con el método, el agente cita la regla y pregunta.
- **Lo no verificado se rotula.** Todo lo que dependa de la API de World Office es supuesto hasta leer su referencia completa, porque el concurso no da acceso.
- **Hecho dice dónde.** Cada hito cierra declarando su estado de verificación y lo que falta.

## Perfil de un día

**Decisión del 17 de noviembre, 10:13 p. m.: el alcance se mantiene.** El recorte de producto de este perfil quedó revocado. Vuelven el modelo de lenguaje, la política de aprobación automática, el estado incierto, el reverso, la vigilancia de divergencia y todo lo demás que esta sección da por aplazado; tampoco rige el orden de corte. Del perfil sigue vigente la forma de trabajar: un entorno, una rama, puertas mínimas en la base y el orden que pone primero lo que más pesa en la rúbrica. Los bloques vigentes, B0 a B10, están en `docs/handoff.md` del repositorio, y la decisión en `docs/decisions/0002-el-alcance-se-mantiene.md`.

Desde el 17 de noviembre el plazo es de un día y Alejo va solo. Mientras dure ese plazo, este perfil reemplaza a los hitos H0 a H8, a los tres entornos y al conjunto completo de puertas. El resto del documento sigue siendo el destino: lo que aquí se aplaza se construye después con las reglas originales. La decisión queda en `docs/decisions/0001-perfil-de-un-dia.md` y el arranque para el agente en `docs/handoff.md`.

### Qué cambia

| Tema | Plan original | Perfil de un día |
| --- | --- | --- |
| Entornos | Local, pruebas y demo | Un solo proyecto de Supabase, llamado pruebas, y la aplicación corriendo donde corre el agente. `ENTORNO=pruebas` sigue siendo obligatorio en todo script que escribe en la base |
| Servidor doble | Rutas aisladas y desplegadas | Rutas de la misma aplicación bajo `/api/doble-wo/`. El conector les habla por HTTP con la URL base que da el entorno, así que cambiar a la API real sigue siendo configuración |
| Módulos | Pantallas propias | Un registro de módulos y una sola pantalla genérica: fuentes, propuestas y excepciones |
| Modelo de lenguaje | Sugiere identificadores del catálogo | Fuera. Las cuentas salen de reglas por proveedor y por ítem |
| Datos | Quince grupos de tablas | El subconjunto que usa la columna vertebral. Sin políticas de aprobación, y los pendientes de sede se calculan por consulta |
| Pruebas | Cuatro capas | Casos dorados por motor en Vitest, una prueba de permisos por rol y un recorrido de humo |
| Ramas | Un PR por tarea, aprobado por Alejo | Una rama `v1`, commits por bloque y un solo PR hacia `main` que Alejo fusiona en los dos puntos de control |
| Interfaz | Guías de diseño y auditoría | shadcn/ui sin personalizar. El pulido va en el último bloque |
| Contrato de World Office | Leído antes de construir | Lectura en paralelo con tope de treinta minutos. Si no se logra, el doble sigue el contrato inferido y cada campo queda rotulado como supuesto |

### Puertas que se quedan

- Un documento descuadrado no se guarda: restricción en la base y prueba.
- Los montos son centavos enteros: `bigint` en la base y un tipo propio en el código.
- La llave de origen es única. El mismo documento de origen no se propone ni se envía dos veces, y el doble responde `DUPLICATE_KEY` a un reenvío.
- Nada entra a la cola de salida sin una aprobación registrada en la bitácora.
- Un periodo cerrado rechaza documentos, con la fecha calculada en hora de Bogotá.
- Los permisos por sede y por nómina se hacen cumplir en la base. Si las políticas se atascan más de cuarenta y cinco minutos, pasan a una sola capa de acceso a datos en el servidor y eso se declara.
- Ningún secreto entra al repositorio: `.gitignore` para `.env*` y una regla que le niega al agente leer esos archivos.

Se aplazan el escáner de secretos y el detector de datos personales en integración continua, las pruebas de propiedades, la verificación de estado tras un error de red, la vigilancia de divergencia, las migraciones probadas en base local y las auditorías de diseño.

### Bloques

| Bloque | Qué deja | Hecho cuando | Horas |
| --- | --- | --- | --- |
| B0. Arranque | Proyecto con Next.js, TypeScript, shadcn/ui, Vitest, cliente de Supabase y el comando `pnpm verificar` | `pnpm verificar` pasa, la aplicación abre una página vacía y una consulta de prueba llega a la base | 0,75 |
| B1. Esquema y mes sembrado | Tablas del núcleo, catálogo simulado de World Office, parámetros con vigencia y el generador de octubre de 2026 para tres sedes, con anomalías sembradas | `ENTORNO=pruebas pnpm sembrar` dos veces seguidas deja la base idéntica | 1,25 |
| B2. Accesos y panel | Ingreso, tres roles, matriz de permisos, alta de usuario, bitácora y grilla de cierre por sede | La prueba de permisos pasa por cada rol y cada rol llega a su pantalla de inicio | 2 |
| B3. Columna vertebral con compras | Factura XML, propuesta, bandeja con aprobación en lote, cola de salida, doble y respuesta; un rechazo corregido y un reenvío que no duplica | Un lote sembrado recorre el ciclo completo y las preguntas de integridad pasan como pruebas | 2,5 |
| B4. Egresos y conciliación | Motor de cruce para pagos contra facturas, extracto bancario y liquidación de datáfono | Los casos dorados pasan y las anomalías sembradas salen como excepción | 1,5 |
| B5. Inventarios y planeación | Recetas, consumo teórico, conteo, ajuste propuesto y sugerencia de compra | El faltante sembrado aparece y la sugerencia coincide con su caso dorado | 1,5 |
| B6. Nómina e ICA | Liquidación de un periodo para un tipo de contrato, ICA por sede con tarifa editable y aviso de cálculo sin validar | Un caso dorado por motor pasa, con la norma citada dentro del caso | 1,5 |
| B7. Sede nueva, ayuda y migración | Formulario de sede nueva, página de ayuda por rol, página del plan de migración y comentarios por documento | La cuarta sede aparece en la grilla sin tocar código | 1 |
| B8. Pulido y recorrido | Vista de teléfono para dueño y colaborador, textos de pantalla, límites declarados y README | El recorrido por los tres roles pasa completo sobre una base recién sembrada | 1 |

Son trece horas de agente si nada se atasca. La cifra es una estimación sin medición previa, y lo razonable es suponer que algo se atasca; por eso el orden pone primero lo que más pesa en la rúbrica.

### Puntos de control y orden de corte

A la mitad de las horas disponibles, B3 debe estar cerrado. Si no lo está, el corte se aplica en ese momento y en este orden:

1. La nómina pasa a una pantalla de plan con sus parámetros y límites; el ICA se queda.
2. La liquidación de datáfonos sale de B4.
3. La planeación de compras queda en un reporte.
4. Los comentarios por documento salen de B7.

B0 a B3, la sede nueva y la ayuda por rol no se recortan. Esa versión mínima ronda las ocho horas y media, y los módulos que no alcancen se muestran en el video como plan.

Si el video también se entrega mañana, la funcionalidad se congela tres horas antes de la hora límite: una para sembrar de nuevo y ensayar, una y media para grabar por bloques y media para subir. No hay edición más allá de cortar.

Después de B3, los bloques B4, B5 y B6 no dependen entre sí: cada motor vive en su carpeta y se registra con un archivo propio. Pueden correr en sesiones paralelas con árboles de trabajo separados si Alejo quiere supervisar más de una; en serie es más lento y más seguro.

### Pasos que solo da Alejo

1. Crear el proyecto de Supabase y dejar cuatro valores en `.env.local`: URL, llave pública, llave de servicio y cadena de conexión a la base. El agente no crea recursos en cuentas externas ni lee ese archivo.
2. Fusionar el PR en los dos puntos de control.
3. Decir a qué hora se entrega y si el video entra en esa entrega.
4. Grabar.

### Qué puede salir mal mañana

| Falla | Señal temprana | Respuesta |
| --- | --- | --- |
| El arranque se come la mañana | B0 pasa de cuarenta y cinco minutos | Las llaves quedan listas antes de abrir la sesión. Si la base alojada no responde desde donde corre el agente, se usa Supabase local |
| Las políticas de permisos se atascan | B2 lleva cuarenta y cinco minutos sin que pase la prueba por rol | Permisos en la capa de acceso a datos del servidor, declarado en los límites |
| El agente da por hecho algo que no corrió | Un bloque cierra sin la salida de `pnpm verificar` | Cada cierre pega esa salida en `docs/estado.md` con su estado de verificación |
| Se pierde el contexto entre sesiones | El agente pregunta lo que ya está decidido | Una tarea por bloque, `docs/estado.md` al cierre y sesión nueva por bloque |
| El agente profundiza en compras y no llega al panel | B3 empieza antes de cerrar B2 | El orden pone accesos y panel antes de la columna vertebral |
| Aparece una pantalla distinta por módulo | Carpetas de interfaz por módulo | Una pantalla genérica y un registro; ninguna dependencia nueva sin permiso |
| El demo no se puede repetir | Sembrar dos veces da resultados distintos | Generador con semilla fija y fechas fijas |
| La sesión en la nube no alcanza la base | La consulta de prueba de B0 falla | Es un supuesto por verificar. Si falla, la sesión corre en el computador de Alejo |
| El plan de Claude llega a su límite de uso a mitad del día | Avisos de límite | El orden garantiza que lo construido primero es lo que más puntúa |

## Stack y entornos

Next.js con TypeScript, Supabase y Vercel: un solo lenguaje y un solo despliegue. El servidor propio no participa, porque es pequeño y compartido y el método pide no compilar allí.

| Capa | Elección | Por qué |
| --- | --- | --- |
| Interfaz y servidor | Next.js (App Router) con TypeScript y shadcn/ui | Tipos compartidos entre motores e interfaz |
| Datos y permisos | Supabase: Postgres, Auth, RLS y Storage | RLS hace cumplir sede y rol en la base, no en la pantalla |
| Motores | Funciones puras en TypeScript, sin red ni reloj | Se prueban con casos dorados |
| Validación | Zod en cada frontera: archivo, formulario, modelo y API | Un esquema por formato |
| Modelo de lenguaje | API de Claude, solo para sugerir identificadores del catálogo y redactar el resumen semanal | Nunca calcula ni escribe montos |
| Pruebas | Vitest, base local para migraciones y permisos, Playwright para recorridos | Es lo que funcionó en proyectos anteriores |
| Integración continua | GitHub Actions: pruebas, tipos, escáner de secretos y detector de datos personales | Puertas del método |

Los tres entornos existen desde el primer hito. Producción es aquí el demo que se graba.

| Entorno | Base | El conector apunta a | Quién despliega |
| --- | --- | --- | --- |
| local | Base local | Servidor doble en la misma máquina | El agente, solo |
| pruebas | Proyecto de Supabase de pruebas | Servidor doble desplegado | El agente, por script |
| producción (demo) | Proyecto de Supabase del demo | Servidor doble desplegado | Solo desde `main` y con aprobación de Alejo |

Reglas de entorno:

- Todo script falla si no recibe `ENTORNO`.
- Migración y código salen por un solo script: copia, migración, verificación, código, verificación.
- Alejo crea los proyectos de Supabase y Vercel. El agente no crea recursos en cuentas externas; en un proyecto anterior el clasificador de permisos lo bloqueó.
- La aplicación usa sus propias llaves en `.env`; ningún integrador queda en el camino de lo que ven las personas.

Supuesto por verificar: las políticas de permisos que usan la identidad de Supabase pueden no correr igual en PGlite. Si no corren, las pruebas de permisos usan Supabase local.

## Repositorio, CLAUDE.md y día 0

El repositorio nace privado, con un `CLAUDE.md` corto copiado de la plantilla del método y con las puertas del día 0 puestas antes de la primera línea de producto.

```text
app/           interfaz y rutas
motores/       una carpeta por módulo: funciones puras y sus casos dorados
nucleo/        documento propuesto, ciclo, cola de salida y permisos
conector-wo/   cliente HTTP y contrato de World Office
doble-wo/      servidor doble construido desde el contrato
simulador/     genera las fuentes del mes desde una semilla
supabase/      migraciones y políticas
tests/         permisos, invariantes y recorridos
tasks/         tareas con la plantilla del método
docs/          estado.md, decisions/ y contrato-wo.md
.claude/       settings.json, rules/, agents/ y skills/
```

Qué va en el `CLAUDE.md` del proyecto, siguiendo la [guía oficial de Claude Code](https://code.claude.com/docs/en/best-practices): solo lo que el agente no puede deducir leyendo el código.

- Idioma y método, con la línea de la plantilla.
- Comandos exactos: instalar, correr una prueba, correr todas, tipos, lint, levantar la base local y sembrar datos.
- Entornos y la regla de `ENTORNO`.
- Estados de verificación y matriz de autonomía, tal como vienen en la plantilla.
- Prohibiciones del dominio, cada una con su puerta.
- Trampas: montos en centavos enteros, periodos en hora de Bogotá, y todo formato de World Office es supuesto hasta `docs/contrato-wo.md`.

Comandos que el `CLAUDE.md` debe traer. Los nombres se fijan en H0 y no cambian después.

| Acción | Comando |
| --- | --- |
| Instalar | `pnpm install` |
| Correr una prueba | `pnpm vitest run <archivo>` |
| Correr todas | `pnpm test` |
| Tipos | `pnpm tsc --noEmit` |
| Lint | `pnpm lint` |
| Base local | `pnpm db:local` |
| Sembrar el mes | `ENTORNO=local pnpm sembrar` |
| Recorridos | `ENTORNO=pruebas pnpm recorridos` |

Qué no va: la descripción de la arquitectura o de las carpetas, porque el agente lee el repositorio; los procedimientos largos, que van como skills; y las reglas de una sola carpeta, que van en `.claude/rules/` con filtro de ruta. La plantilla del método trae un mapa de carpetas; aquí se deja en una línea.

Día 0, adaptado de `checklists/dia-0.md`:

- [ ] Repositorio privado con `.gitignore` para `.env*`, exportaciones y grabaciones.
- [ ] Este documento y la base del PRD exportados a Markdown en `docs/tecnico.md` y `docs/prd.md`, porque el agente lee el repositorio y no estos documentos.
- [ ] `CLAUDE.md`, `docs/estado.md` y `docs/decisions/`.
- [ ] Integración continua con pruebas, tipos, escáner de secretos y detector de datos personales.
- [ ] Proyectos de Supabase (pruebas y demo) y de Vercel creados por Alejo, con sus llaves en `.env` y en las variables de Vercel.
- [ ] Script único de despliegue que exige `ENTORNO`.
- [ ] `.claude/settings.json` con reglas de permiso y hooks.
- [ ] Guías de diseño instaladas con alcance de proyecto, según `metodo/diseno-ux.md`.
- [ ] Referencia de World Office leída con navegador y guardada en `docs/contrato-wo.md`, con cada campo rotulado.
- [ ] Rama `main` protegida: nada se fusiona sin PR aprobado por Alejo.

## Modelo de datos del núcleo

Quince grupos de tablas sostienen todo. Cada módulo agrega sus tablas de fuente, pero ninguno escribe un asiento por fuera del documento propuesto.

| Tabla | Qué guarda | Regla que la protege |
| --- | --- | --- |
| `empresas`, `sedes` | Una empresa con varias sedes; cada sede con su municipio y su equivalencia en World Office | Toda fila de negocio lleva `empresa_id` y `sede_id` |
| `usuarios`, `permisos` | Rol y permisos por módulo, sede y acción: ver, cargar, aprobar, cerrar; permiso aparte para nómina | RLS en cada tabla y una prueba por rol |
| `catalogo_wo_*` | Espejo de terceros, cuentas, centros de costo, bodegas y tipos de documento, con fecha de sincronización | Solo lo escribe el conector |
| `fuentes` | Cada archivo o registro de entrada, con su huella y su soporte | Huella única con contador de ocurrencia: la misma fuente no entra dos veces, pero dos líneas idénticas legítimas sí |
| `documentos_propuestos` | Tipo, sede, periodo, tercero, estado, versión, llave de origen, razón, autor y fecha | Llave de origen única por versión vigente; el estado solo cambia por transiciones válidas |
| `lineas` | Cuenta, tercero, centro de costo, débito y crédito en centavos enteros | Débitos iguales a créditos, comprobado en la base |
| `reglas` | Condición (proveedor, ítem, sede, texto) y resultado (cuenta, centro de costo, sede), con autor | Toda propuesta guarda la regla que la produjo |
| `parametros` | Tarifas y valores legales con `vigente_desde`, `vigente_hasta` y la norma que los respalda | No se editan: se agrega una vigencia nueva |
| `excepciones` | Motivo de una lista cerrada, siguiente acción y estado | Una excepción abierta impide cerrar el módulo |
| `cola_salida` | Cuerpo exacto a enviar, intento, respuesta, código de error y estado | Una fila por documento y versión; solo el conector la mueve |
| `periodos` | Estado por sede, módulo y mes; quién cerró y quién reabrió | Un periodo cerrado rechaza documentos |
| `bitacora` | Quién hizo qué sobre qué, con el antes y el después | Solo inserción; ningún rol edita ni borra |
| politicas\_aprobacion | Condiciones por módulo para aprobar solo: regla confirmada, proveedor conocido y tope de monto; quién la propuso y quién la activó | Una sugerencia del modelo nunca cumple la política |
| pendientes\_sede | Tareas del colaborador: soporte faltante, conteo o novedad por reportar, con su origen y su fecha de corte | Cada pendiente nace de una excepción o de una fecha de corte |
| comentarios | Hilo por documento entre dueño, contador y colaborador | Hereda los permisos del documento |

Tres convenciones valen para todas las tablas:

- **Dinero.** `bigint` en centavos. Se redondea en una sola función y al final de cada cálculo. La regla de redondeo es un parámetro por concepto, y su valor es supuesto hasta conocer la de World Office.
- **Tiempo.** Las marcas de tiempo se guardan en UTC; el periodo contable se calcula en hora de Bogotá.
- **Nombres.** Tablas y columnas en español, sin tildes, igual que el vocabulario del contador.

## Motores por módulo

Cada motor es una función pura: recibe una fuente y los parámetros vigentes, y devuelve documentos propuestos o excepciones. La última columna reúne las trampas que aparecen con datos reales; varias son supuestos contables que un contador debe confirmar.

| Módulo | Fuente | Salida | Motivos de excepción | Trampa conocida |
| --- | --- | --- | --- | --- |
| 1. Compras | XML UBL suelto, en `AttachedDocument` o en ZIP | Causación de compra o nota crédito | Proveedor nuevo; sin regla de sede; factura duplicada; total distinto a la suma de renglones | La factura real viene embebida en el sobre. El IVA de la compra es descontable o mayor valor del costo según el régimen de Cecilia |
| 2. Egresos | Archivo de pagos o líneas del extracto | Comprobante de egreso | Pago sin factura; factura ya pagada; diferencia fuera de tolerancia | El pago es el neto de la factura menos retenciones. Un pago cubre varias facturas y una factura recibe varios abonos |
| 3. Nómina | Empleados, turnos y novedades | Comprobante contable de nómina | Novedad incompleta; empleado sin parámetros; parámetro sin vigencia | Recargos, jornada y salario mínimo cambian por fecha. La cuenta depende del tipo de cargo y de la sede |
| 4. Planeación | Ventas, recetas y existencias | Sugerencia de compra, documento operativo | Receta sin ingrediente; sede sin historia de ventas | La unidad de compra no es la de la receta |
| 5. Inventarios | Ventas por plato, recetas y conteos | Ajuste de inventario | Diferencia fuera de tolerancia; conteo incompleto | Conversión de unidades y rendimiento. El costo sale de World Office; en el demo, del promedio ponderado del simulador |
| 6. Conciliación | Extracto y liquidaciones de datáfono | Gasto bancario y partidas conciliadas | Línea sin cruce; depósito de datáfono con diferencia | El depósito es la venta menos comisión y retenciones. Dos líneas idénticas pueden ser legítimas |
| 7. Impuestos | Ingresos por sede, parámetros por municipio y retenciones de compras y datáfonos | Causación de ICA y reporte de diferencias | Municipio sin tarifa; ingreso del punto de venta distinto al del libro | Las retenciones que practica el datáfono alimentan esta conciliación |
| 8. Migración | Exportaciones de World Office escritorio | Archivo histórico y partidas abiertas | Totales que no cuadran con el saldo migrado | Las facturas abiertas antes del corte deben existir para cruzar los pagos posteriores |

## Ciclo del documento y cola de salida

Un documento propuesto solo cambia de estado por las transiciones de esta tabla. Cada transición es una función en la base que valida el permiso y deja bitácora; ninguna pantalla cambia el estado directamente.

| De | A | Quién | Condición |
| --- | --- | --- | --- |
| fuente | propuesto | Motor | La fuente pasó su esquema y su huella no existe |
| propuesto | excepción | Motor | Falta un dato; se registra el motivo |
| excepción | propuesto | Quien tenga permiso de cargar o aprobar | El dato se completó y el motor corre de nuevo |
| propuesto | en revisión | Sistema | No cumple la política de aprobación automática |
| propuesto | aprobado | Sistema | Cumple la política; queda marcado como aprobación automática |
| en revisión | aprobado | Contador con permiso sobre la sede y el módulo | El documento cuadra y el periodo está abierto |
| en revisión | descartado | Contador | Con motivo |
| aprobado | en cola | Sistema | Se arma el cuerpo y se guarda tal como saldrá |
| en cola | confirmado | Conector | World Office devolvió el identificador |
| en cola | rechazado | Conector | World Office devolvió un código de error |
| en cola | incierto | Conector | Tiempo agotado o respuesta ilegible |
| incierto | confirmado o en cola | Conector | Consultó si el documento existe antes de decidir |
| rechazado | en revisión | Contador | Versión nueva; la anterior queda cerrada y enlazada |
| confirmado | reversado | Contador | Se crea un documento de reverso que recorre el mismo ciclo |

**Desde la decisión 0005: documentos que causa World Office.** Una compra con factura electrónica no nace en la plataforma. World Office la causa desde la DIAN y la plataforma la lee por API.

- **Dónde vive.** Se guarda como `compra_wo`, una tabla de lectura nueva que crea R2. Guarda el id de World Office, el proveedor, `prefijoExterno` y `numeroExterno`, los renglones, el modo de generación y `fechaModificacion`. No es un documento propuesto y no tiene llave de origen propia: su identidad es el id de World Office.
- **Qué se propone sobre ella.** Lo que sí recorre el ciclo de la tabla es la corrección. Es un documento operativo de tipo `correccion_compra`, con llave de origen igual al id de World Office más la versión de la corrección. Va por revisión, aprobación, ventana de «Deshacer», cola y `editarCompra`, y cuenta contra el tope.
- **Sin corrección no hay escritura.** Una compra bien asignada no produce corrección: aprobar su asignación la deja «Causada por World Office», revisada, sin salir de nuevo.
- **El recibo del bien es un dato aparte.** Se registra por renglón o por compra, con quién y cuándo, y no cambia el estado de la compra.

**Desde la decisión 0005: el tope.**

- **La puerta.** Toda fila que entra a la cola descuenta de un contador por empresa y mes en hora de Bogotá, en la base. La crea R1, junto a la puerta 5. Con el contador lleno, la base no deja encolar y responde con un código propio, para que la pantalla diga «Se acabó el cupo de documentos de este mes».
- **Qué se cuenta.** Lo confirmado y lo incierto. Lo devuelto por World Office no se cuenta (supuesto: el documento no se procesó). Qué cuenta en World Office es supuesto (`docs/contrato-wo.md`).

Dos precisiones sobre la tabla. Los documentos son de dos clases: contables, que deben cuadrar, y operativos, como la sugerencia de compra, que no llevan líneas de débito y crédito. Y algunos tipos piden una segunda aprobación antes de entrar a la cola: en nómina el contador valida y el dueño autoriza el total.

Cómo se evita el doble envío:

- **Llave de origen.** Se deriva de la fuente y no del intento. Factura: CUFE. Pago: banco, fecha, referencia y valor. Nómina: sede, periodo y tipo de liquidación. Ajuste de inventario: sede, conteo y producto. Desde la decisión 0005: corrección de compra, id de World Office y versión; documento soporte, proveedor y semana; caja menor, sede y semana.
- **Numeración determinista.** Cada documento sale con prefijo y número propios. Con el contrato real (decisión 0005) hay dos casos:
  - **`crearCompra`**: van en `prefijoExterno` y `numeroExterno`, y un reenvío choca con `DUPLICATE_KEY` (verificado en la guía; sobre qué campos aplica es supuesto).
  - **`crearDocContable`**: no acepta número; World Office lo asigna. La marca `[PLT-<tipo>-<número>]` va al inicio del `concepto`, y antes de reenviar se busca con `listarDocContable`, filtro CONTIENE (supuesto).
- **Estado incierto.** Un tiempo agotado no prueba que no se escribió. Antes de reintentar, el conector consulta por prefijo y número.
- **Una sola transacción.** El cambio de estado y la fila de la cola se confirman juntos o no se confirman.
- **Reintentos con tope.** Espera creciente y un máximo de intentos; al superarlo, el documento pasa a excepción con el motivo de que World Office no responde.

Tres casos de borde que la tabla no muestra:

- **Prefijo reservado.** La numeración determinista usa un prefijo que solo usa la plataforma, para no chocar con documentos digitados a mano.
- **Reverso.** Se fecha en el periodo abierto, salvo que el contador reabra el periodo original.
- **Divergencia.** Un trabajo periódico consulta lo confirmado. Si alguien lo cambió o lo borró en World Office, se abre una excepción.

## Conector de World Office y servidor doble

El conector es un solo cliente HTTP, el mismo en los tres entornos; lo único que cambia es la URL base. Así se cumple la regla del método de probar el código que corre: el simulador queda del lado del servidor, no dentro del cliente.

**Actualización del 21/11/2026 (decisión 0005).** El paso 1 está hecho de otra forma: la especificación OpenAPI completa se descargó de `https://api.worldoffice.cloud/swagger` y está en `docs/wo/openapi.json`, con su lectura rotulada en `docs/contrato-wo.md`. Lo que cambia para el conector:

- **Base y rutas.** Las rutas llevan `/api/v1/` y son las de la especificación. Todas las de la versión 1 eran inventadas, y la tabla de equivalencias está en el contrato.
- **Respuestas.** Llegan como `ResponseAPI` (`status`, `userMessage`, `errorCode`, `data`). Los listados traen `data.content`, en una página de Spring. Los errores pueden llegar como `ProblemDetail`.
- **Ids.** Los cuerpos piden id numéricos de tercero, centro de costo, bodega, cuenta, prefijo, forma de pago y moneda. El espejo de catálogos guarda esos id.
- **Comprobante contable genérico.** Existe: `crearDocContable`, con `asientos[]` y los tipos RC, NC, CE, CV, NO y DP. Nómina va como NO; ICA, datáfonos, caja menor y reverso, como NC; egreso, como CE. Los tipos `CC`, `NB` y `AI` eran inventados.
- **Compras.** Se leen (`listarDocumentoCompra`, `getComprasId`) y se corrigen (`editarCompra`). No se crean por API, salvo el documento soporte (`crearCompra`).
- **Ventas.** Se leen (`listarDocumentoVenta`, `getDocumentoId`, `getRenglonesByDocumentoEncabezado`).
- **Lo que la API no tiene.** No hay ruta para los documentos recibidos de la DIAN, «Error al crear», los eventos RADIAN, los turnos del POS ni la nómina como módulo.
- **El tope.** El conector pasa por el contador de la base antes de cada escritura (R1).
- **Errores.** Los de la guía (`DUPLICATE_KEY`, `TERCERO_ERRADO`, …) no aparecen en la especificación. Siguen rotulados como verificados en la documentación pública, y el campo en que llegan es supuesto.

Los pasos de abajo son el plan original; los pasos 2 a 4 los rehace R1 sobre el contrato real.

1. **Leer la referencia completa.** La página `documentacion.html` se arma con JavaScript. Una sesión con navegador la abre, extrae cada operación con su método, ruta, cuerpo y respuesta, y la guarda en `docs/contrato-wo.md` y como esquemas Zod. Cada campo lleva una marca: verificado en documentación, inferido o supuesto.
2. **Construir el doble desde el contrato.** Un servidor pequeño valida cada petición contra los esquemas y responde como dice la documentación: token con prefijo `WO`, 401 sin token, listados con filtros y paginación, y los códigos de error de la guía.
3. **Probar el cliente contra el doble.** Una prueba por cada error documentado y por cada falla de red inyectada: tiempo agotado, corte a mitad de respuesta, respuesta ilegible.
4. **Sincronizar catálogos.** Terceros, cuentas, centros de costo, bodegas y tipos de documento se leen por los servicios de listado y se guardan en el espejo. En el demo, el doble sirve catálogos sembrados.

El doble se despliega como rutas aisladas de la misma aplicación, con tablas propias. No comparte código con el cliente: si lo compartiera, un error de interpretación pasaría las pruebas en los dos lados. Cada llamada del conector queda registrada sin el token.

Errores que el doble debe saber devolver, todos tomados de la [guía de uso](https://developer.worldoffice.cloud/guiaInterfaz.html): `DUPLICATE_KEY`, `TERCERO_ERRADO`, `CENTRO_COSTO_NO_EXISTE`, `BODEGA_NO_EXISTE`, `CUENTA_CONTABLE_NO_ENCONTRADA`, `TIPO_DOCUMENTO_NO_ADMITO_API` y `FECHA_ERRADA`. Cada uno tiene una frase en lenguaje llano y una acción sugerida para la bandeja.

Qué documento de World Office usa cada módulo, desde la decisión 0005 y el contrato real (`docs/contrato-wo.md`):

| Módulo | Documento en World Office | Quién lo escribe | Qué sabemos |
| --- | --- | --- | --- |
| Compras con factura electrónica | FC, NCC y NDC | World Office, desde la DIAN; la plataforma solo corrige (`editarCompra`) | Rutas verificadas en la especificación; editar una compra causada es supuesto |
| Documento soporte y compras sin factura electrónica | Compra (`crearCompra`) | La plataforma | Ruta verificada; el código del tipo de documento soporte es supuesto |
| Caja menor y gastos con recibo | NC (`crearDocContable`) | La plataforma | Verificado en la especificación |
| Ventas | Las del POS | World Office POS u otro POS; la plataforma solo lee | Listado verificado; el código del documento equivalente POS es supuesto |
| Egresos | CE (`crearDocContable`) | La plataforma, si World Office no lo tiene ya | Verificado en la especificación; quién registra los pagos lo decide Alejo |
| Nómina | NO (`crearDocContable`) | La plataforma | Verificado en la especificación; si Cecilia liquida en World Office, cambia |
| Gastos bancarios del extracto | Los de la conciliación de World Office | World Office | La plataforma deja de proponer `NB` |
| Liquidación de datáfono e ICA | NC (`crearDocContable`) | La plataforma | Verificado en la especificación |
| Inventarios | Salida de almacén SA (`crearSalidaAlmacen`) para el faltante | La plataforma | Ruta verificada; que sea el documento correcto, y el sobrante sin ruta, son supuestos |
| Planeación de compras | Ninguno | — | Herramienta de operación, fuera del cierre |

Lo que no quepa en el tope de 100 al mes queda por enviar, con un archivo para hacerlo a mano. Que World Office Cloud importe documentos por archivo es supuesto.

En el video se muestra el cuerpo que saldría y se dice con estas palabras: probado en local contra un doble construido desde la documentación; ningún formato está verificado contra la API real.

## Buzón de recepción y su lectura diaria (R4, R41.5)

El buzón de recepción se lee por IMAP sobre TLS (`lib/buzon/imap.ts`, con `imapflow`), desde el último UID guardado. Cada correo se guarda una vez por su huella (Message-ID más sus adjuntos) y se clasifica por script (`nucleo/buzon/clasificar.ts`): factura electrónica, soporte sin factura electrónica, planilla de seguridad social u otro.

**El correo del operador de PILA (R41.5).** Se reconoce por datos: un parámetro por operador, `buzon.operador_pila.<clave>`, cuyo valor es un JSON con `nombre`, `remitente`, `asunto_confirmacion`, `asunto_pago` y `numero` (la expresión cuyo primer grupo es el número de planilla). Se compara el remitente (la dirección, sin el nombre) y el asunto (que lo contenga); no el `Return-Path`. Si el cuerpo es solo HTML se lee el texto del HTML (`textoDelHtml`), y un carácter mal codificado no lo rompe. De ese correo se guarda la clase `planilla_pila`, si es confirmación o pago, el número si el cuerpo lo trae y la fecha del correo en Bogotá (tabla `buzon_planillas`, que solo leen la dueña y el contador). De los adjuntos, solo nombre, tamaño y huella; el cuerpo tampoco se guarda. La base lo impide (`buzon_mensajes_planilla_sin_contenido`) y `buzon_reclasificar` no lo pasa a soporte. No se abre ningún PDF ni se guarda ninguna clave (D159). En la siembra va el operador ficticio «Operador de Aportes» (`aportes@operador-pila.test`); el de Cecilia lo agrega Alejo como parámetro (D158).

**Cada lectura queda anotada** en `buzon_registro`: hora, origen (`a_mano` o `sola`), quién (si fue a mano), cuántos correos nuevos de cada clase y, si falló, por qué, sin la clave ni el usuario del buzón. El origen lo pone la base: con la llave de servicio es `sola`; con la sesión de una persona, `a_mano`. La tarjeta «Buzón de recepción» dice «Se lee sola cada día a las 6:00 a. m.» solo si hay una lectura sola que funcionó en las últimas 48 horas [S]; si no, «Se lee cuando alguien oprime «Leer el buzón».». Nunca lo decide una variable de configuración.

**La lectura sola** tiene dos entradas, que hacen lo mismo (`leerElBuzonSolo`, en `lib/buzon/leer.ts`) y se pueden repetir sin efecto (la huella de cada correo):

- `ENTORNO=pruebas pnpm buzon --diaria` (y `--doble --diaria` contra el buzón simulado).
- `GET` o `POST` a `/api/buzon/diaria`, con `Authorization: Bearer <CRON_SECRET>`. Sin `CRON_SECRET` en el entorno, o con otro valor, responde 401 «No autorizado.» y no lee. `proxy.ts` la deja pasar sin sesión.

Las dos leen con la llave de servicio («los trabajos programados», en «Puertas») y la empresa explícita: la única que hay, o la de `BUZON_EMPRESA_NIT` si hay varias. Sin `BUZON_IMAP_HOST`, `BUZON_IMAP_USUARIO` o `BUZON_IMAP_CLAVE`, anotan «Sin buzón configurado.» y salen sin error.

**Cómo la activa Alejo (D157; no se hizo en R41.5).** [S] Un cron de Vercel a las 6:00 a. m. de Bogotá (11:00 UTC), con `vercel.json`: `{"crons": [{"path": "/api/buzon/diaria", "schedule": "0 11 * * *"}]}`, y en el proyecto de Vercel las variables `CRON_SECRET` (16 caracteres o más; Vercel la manda sola en el encabezado), `SUPABASE_SERVICE_ROLE_KEY` y las `BUZON_IMAP_*` del buzón real (D45). No corre en el servidor de desarrollo: el servidor propio no participa (arriba, «Stack y entornos»). Hasta entonces, la pantalla dice que se lee a mano y `/limites`, «El buzón se lee a mano hasta que se active la lectura diaria (D157).».

**Otro origen de correo (Composio o n8n; no se construye).** `leerElBuzon` recibe los datos del buzón y una función de lectura; otro origen tendría que entregar lo que hoy entrega IMAP (`MensajeTraido`): por cada correo, un identificador creciente (el UID) y el correo completo en RFC 5322 (con su Message-ID, remitente, asunto, fecha, cuerpo y adjuntos), su hora de llegada, y un marcador desde dónde seguir (el último UID y su UIDVALIDITY), para no traer dos veces lo mismo; y confirmar qué quedó guardado antes de marcarlo como leído. Ojo: así el correo de la empresa lo leería un tercero; hace falta el aviso de tratamiento de datos (Ley 1581 de 2012) y saber dónde guarda lo que lee.

## Puertas

Cada regla sin excepción tiene un mecanismo que la hace cumplir y una prueba de que el mecanismo funciona. El método y la guía oficial de Claude Code dicen lo mismo con palabras distintas: lo que debe pasar siempre no se escribe en `CLAUDE.md`; se configura como restricción, hook, regla de permiso o prueba.

### Del dominio

| Regla | Mecanismo | Prueba |
| --- | --- | --- |
| Todo documento cuadra | Disparador que rechaza aprobar si débitos y créditos difieren | Aprobar un documento descuadrado falla; prueba de propiedades con documentos al azar |
| Nada sale sin aprobación | Solo la función de aprobación crea la fila de la cola; RLS niega la inserción directa | Insertar en la cola falla para todos los roles |
| Aislamiento por sede y por nómina | Políticas RLS en cada tabla | Matriz: cada rol contra cada tabla, en lectura y en escritura |
| Sin doble envío | Índice único sobre llave de origen y versión vigente; numeración determinista | Reintentar el mismo origen devuelve el mismo documento; el doble responde `DUPLICATE_KEY` |
| Lo enviado no se edita | Disparador que rechaza cambios sobre documentos confirmados | Actualizar y borrar fallan; reversar pasa |
| El modelo no fija montos | Esquema de salida que solo admite identificadores del catálogo y una confianza | Una respuesta con monto o con código inexistente se rechaza |
| Periodo cerrado, en hora de Bogotá | Una sola función de periodo; disparador que consulta `periodos` | Un documento del 31 a las 23:30 cae en su mes; en periodo cerrado falla |
| Parámetros con vigencia | Los motores reciben los parámetros como argumento y no importan constantes | La misma liquidación en dos fechas da dos resultados; un cambio de tarifa no altera periodos anteriores |
| El texto de una fuente no da órdenes al modelo | El modelo no tiene herramientas, recibe solo renglones de factura y catálogo, y su salida se valida contra el esquema | Una factura con instrucciones en la descripción no cambia el resultado |
| El servidor actúa con la identidad del usuario | Las rutas usan el token del usuario; la llave de servicio solo la usan el conector y los trabajos programados | Las pruebas de permisos entran por el mismo camino que la interfaz |
| Una regla nueva no aprueba sola | La política exige un mínimo de confirmaciones manuales por regla | Una regla recién creada deja el documento en revisión |
| El resumen semanal no inventa cifras | El modelo recibe las cifras ya calculadas y el texto se valida: todo número que aparezca debe venir de la consulta | Un resumen con un número ajeno a la consulta se descarta |

### Del método

| Regla | Mecanismo | Prueba |
| --- | --- | --- |
| Secretos fuera de `.env` y nunca impresos | Regla `deny` de lectura sobre `.env*` en `.claude/settings.json`; escáner en integración continua | El agente no logra leer `.env`; un secreto de prueba tumba la integración |
| Datos reales fuera del repositorio | Detector de datos personales en integración continua | Un correo o teléfono de prueba la tumba |
| Producción solo desde `main` | Script de despliegue y rama protegida | Desplegar desde otra rama falla |
| Nada se cierra sin comprobar | Hook `Stop` que corre tipos y casos dorados, no los recorridos | Un cambio que rompe tipos no deja terminar el turno |

El conjunto se mantiene pequeño a propósito. La guía oficial advierte que cada hook y cada regla se dispara alguna vez cuando no debe y que alguien tiene que mantenerlos.

Si el tiempo aprieta, las pruebas de propiedades, la verificación de divergencia contra World Office y las corridas desatendidas se dejan para la implementación. Cuadre, permisos, duplicados y periodo no se negocian, porque protegen lo que el video muestra.

## Estrategia de pruebas y datos sembrados

Cuatro capas de prueba, de la más rápida a la más lenta, y un simulador que genera un mes coherente desde una semilla.

| Capa | Qué prueba | Con qué | Cuándo corre |
| --- | --- | --- | --- |
| Casos dorados | Cada motor contra ejemplos resueltos a mano, con la fuente citada en el propio caso | Vitest; archivos de entrada y de salida esperada | En cada cambio |
| Invariantes | Las puertas del dominio: cuadre, aislamiento, unicidad, inmutabilidad y periodo | Base local; pruebas de propiedades | En cada cambio |
| Contrato | El cliente de World Office contra el doble: cada operación y cada error | Servidor doble y esquemas | En cada cambio del conector |
| Recorridos | Un camino completo por rol, en teléfono y en escritorio | Playwright sobre el entorno de pruebas | Antes de cerrar un hito |

### Casos dorados

Cada caso tiene tres archivos: la entrada, la salida esperada y la fuente, que es la norma o el ejemplo publicado del que sale el número. Un caso sin fuente no entra. El conjunto mínimo:

- **Nómina.** Un trabajador con salario mínimo y auxilio de transporte; uno con recargos nocturnos y dominicales; uno con horas extras.
- **Compras.** Una factura con retención y otra sin ella; una nota crédito.
- **ICA.** Dos sedes en municipios con tarifas distintas.
- **Inventario.** Una receta con merma.
- **Conciliación.** Un pago parcial y una liquidación de datáfono con comisión.

### Medir al modelo antes de mostrarlo

La sugerencia de cuenta y centro de costo se mide contra un conjunto de control de unas cincuenta facturas con su respuesta esperada. El acierto se reporta en el video. En un proyecto anterior, medir antes de opinar fue lo que más rindió.

Se llama al modelo solo cuando no hay regla, y la sugerencia se guarda para no repetir la llamada. Cada sugerencia registra la versión del prompt y del modelo, para poder explicar un error después.

### Simulador del mes

De una semilla salen tres sedes en municipios distintos y un mes completo, en este orden: ventas por plato, consumo por recetas, compras necesarias, facturas XML, pagos, extracto bancario, liquidaciones de datáfono, turnos y novedades, y conteos físicos. Las facturas XML se generan con `dian-kit`, sin firma.

El simulador siembra anomalías a propósito: una factura duplicada, un proveedor nuevo, un pago sin factura, un faltante de inventario y un datáfono con diferencia. Cada una debe aparecer como excepción; esa es la prueba de que el producto las atrapa, y es la historia que cuenta el video.

Todos los datos son ficticios: nombres, NIT y correos inventados, con dominios `.test`.

### Revisión independiente

Antes de cerrar un hito, un revisor que no vio cómo se escribió el código compara el cambio contra la tarea. Se le pide reportar solo lo que afecte la corrección y saltarse el estilo, como recomienda la guía oficial.

### Trazabilidad

El archivo `docs/aceptacion.md` lista cada pregunta de aceptación del PRD con la prueba que la responde y su estado. Es también la lista de chequeo del video: lo que no tenga prueba en verde no se muestra como hecho.

## Flujo de trabajo con Claude Code

Una tarea por sesión, con un criterio de hecho comprobable, una verificación que el agente pueda correr y Alejo como última palabra sobre lo que entra a `main`. La sección combina el método builder con la [guía oficial de Claude Code](https://code.claude.com/docs/en/best-practices), leída el 17 de noviembre de 2026.

### El ciclo de una tarea

1. **Escribir la tarea** con `plantillas/tarea.md`: objetivo, contexto, restricciones, hecho cuando y autonomía. Vive en `tasks/`.
2. **Abrir una sesión nueva.** El agente lee `docs/estado.md` y la tarea, y declara el entorno. Un mensaje, una tarea.
3. **Planear antes de escribir** cuando la tarea toca más de un módulo o el esquema. La pregunta de si tiene sentido y la orden de ejecutar van en mensajes separados.
4. **Construir con la verificación a la vista.** La prueba que define el hecho se escribe primero y debe fallar.
5. **Cerrar el bloque con evidencia:** el comando que corrió y su salida, el estado de verificación alcanzado, lo que falta, la rama y el PR. Se actualiza `docs/estado.md`.
6. **Revisar con ojos frescos** antes de pedir la fusión.
7. **Alejo aprueba la fusión.** Al cambiar de tema, sesión nueva.

La primera tarea, como ejemplo del formato:

```text
Objetivo: dejar el repositorio del concurso con las puertas del día 0 y un despliegue vacío en pruebas.
Contexto: docs/tecnico.md, secciones de stack, repositorio y puertas. Método: metodo/doe-lite.md.
Restricciones: no crear recursos en cuentas externas; las llaves las pone Alejo. Nada de código de producto.
Hecho cuando: la integración continua pasa con pruebas, tipos, escáner de secretos y detector de datos personales;
  ENTORNO=pruebas pnpm desplegar publica una página vacía; leer .env desde el agente falla.
Autonomía: ejecutar hasta pruebas.
```

### Configuración del repositorio

| Pieza | Qué contiene | Por qué |
| --- | --- | --- |
| `CLAUDE.md` | Comandos, entornos, estados de verificación, autonomía y trampas | Es guía: el agente puede decidir que una línea no aplica |
| Permisos en `.claude/settings.json` | `deny` de lectura sobre `.env*`; `ask` para `git push`; ningún permiso de despliegue a producción | Las reglas `deny` valen en cualquier modo de permisos |
| Hooks en `.claude/settings.json` | `Stop`: tipos y pruebas rápidas. `PreToolUse`: bloquea editar migraciones ya aplicadas | Lo que debe pasar siempre no depende de que el modelo lo recuerde |
| `.claude/rules/` | Reglas con filtro de ruta. Motores: puros, sin red, parámetros por argumento. Base: toda tabla con RLS y su prueba. Conector: todo campo rotulado | Cargan solo cuando se trabaja en esa carpeta |
| `.claude/agents/revisor.md` | Subagente de solo lectura que compara el cambio contra la tarea | Revisa quien no vio cómo se escribió el código |
| `.claude/skills/` | `desplegar`, que solo inicia Alejo; `caso-dorado`, para agregar un caso con su fuente; `contrato-wo`, para releer y actualizar el contrato | Procedimientos fuera de `CLAUDE.md` |

### Permisos y autonomía

- Las sesiones interactivas corren en modo automático. Nunca `bypassPermissions`: la guía oficial lo reserva para contenedores desechables y el método lo descarta.
- Manda la matriz de autonomía del método. Solo: leer, probar, rama, commit, push de su rama y desplegar a pruebas. Con aprobación: producción, fusionar a `main`, credenciales y borrar. Nunca: imprimir secretos, datos reales en el repositorio o desactivar una puerta.
- Una corrida desatendida solo se lanza si la tarea responde las cinco preguntas de la guía oficial: qué es hecho, cómo lo comprueba, qué puede tocar, qué la detiene y quién firma el resultado. Se corre con `claude -p`, lista de herramientas permitidas, `--permission-mode dontAsk` y `--max-turns`.

Antes de actuar, el agente confirma dónde corre la sesión: en la Mac, en la nube o en el servidor. Es un aprendizaje de un proyecto anterior, donde un informe estuvo a punto de describir la máquina equivocada.

### Subagentes y paralelismo

- Los subagentes sirven para búsqueda amplia, trabajo independiente en paralelo y revisión con ojos frescos. La guía oficial aclara que delegar no mejora la respuesta.
- Se trabaja en paralelo solo entre módulos que no comparten archivos, cada uno en su worktree. El núcleo y las migraciones se tocan en una sesión a la vez.
- El método no adopta flujos de varios agentes para un proyecto de un solo usuario. Aquí se usa el revisor y nada más, salvo que Alejo decida otra cosa.

### Interfaz

- Toda tarea de interfaz sigue `metodo/diseno-ux.md`: plan de dirección antes del código, auditoría antes de mostrar maquetas y la fuente de cada decisión citada.
- El cierre por sede, la matriz de permisos y la bandeja se aprueban como maquetas antes de construir.

### Memoria del proyecto

- `docs/estado.md` cabe en una pantalla y se actualiza al cerrar cada bloque.
- Los aprendizajes tienen tope de 25. Lo que cambie el método va al repositorio del método por rama y PR.

## Hitos y orden de construcción

Nueve hitos, cada uno con un criterio comprobable. Primero lo que el jurado pesa más y lo que todos los módulos comparten; después los motores, de menor a mayor riesgo contable. Las fechas se fijan cuando Alejo confirme el cierre y las horas; el orden no cambia.

Con el plazo de un día rigen los bloques B0 a B8 del perfil de un día. Los hitos que siguen describen la implementación completa.

| Hito | Qué entrega | Hecho cuando | Estado objetivo |
| --- | --- | --- | --- |
| H0. Día 0 y contrato | Repositorio con puertas, entornos y `docs/contrato-wo.md` | La integración continua corre, un despliegue vacío llega a pruebas por script y la referencia de World Office está leída y rotulada | Verificado en pruebas |
| H1. Guion y maquetas | Guion del video en cuadros; maquetas del cierre por sede, la matriz de permisos y la bandeja | Alejo aprueba guion y maquetas | Confirmado por el usuario |
| H2. Núcleo y accesos | Esquema del núcleo, RLS, roles, invitación de usuarios, bitácora y vista como otro rol | La matriz de permisos pasa y hay un recorrido por los tres roles | Verificado en pruebas |
| H3. Compras de punta a punta | Factura XML, propuesta, bandeja, cola, doble, confirmación y rechazo; simulador con compras | Un lote sembrado recorre el ciclo completo, con una excepción y un rechazo resueltos | Verificado en pruebas |
| H4. Cruces | Motor de cruce para egresos, extracto y datáfonos | Casos dorados de conciliación pasan y las anomalías sembradas salen como excepción | Verificado en pruebas |
| H5. Inventarios y planeación | Recetas, consumo teórico, conteo, ajuste y sugerencia de compra | El faltante sembrado aparece y la sugerencia coincide con su caso dorado | Verificado en pruebas |
| H6. Nómina e impuestos | Liquidación parametrizada, ICA por sede y diferencias de retenciones | Casos dorados con fuente pasan | Verificado en pruebas |
| H7. Cierre, panel y sede nueva | Cierre por sede, grilla del dueño, asistente de sede, primer uso guiado por rol, resumen semanal y archivo histórico | Abrir una cuarta sede toma menos de quince minutos y un periodo cerrado rechaza documentos | Verificado en pruebas |
| H8. Video y onboarding | Manual de onboarding, grabación y edición | El guion cubre cada criterio del brief; duración y ausencia de credenciales verificadas | Verificado en el demo y confirmado por el usuario |

Si el tiempo aprieta se aplica el orden de corte del PRD: planeación a un reporte, nómina a un tipo de contrato, impuestos a solo ICA. H0 a H3 y H7 no se recortan.

Cada hito se parte en tareas de menos de un día. La primera tarea de cada hito escribe sus pruebas de aceptación, que deben fallar antes de construir.

Dos controles de tiempo. Al terminar el primer tercio del plazo, H3 debe estar verificado en pruebas; si no lo está, se aplica el orden de corte ese mismo día. Y la funcionalidad se congela antes de H8: el último quinto del plazo es para el manual, el guion final, la grabación y la edición.

H1 y H8 usan la skill `video-explicativo` del método: cuadros en HTML antes de grabar, voz propia para los bloques explicativos y grabación de pantalla para la demostración.

## R9 · Modelo de lenguaje apagado, llave por empresa y lector local

Decisión 0005, j), y las respuestas de Alejo a D25, D26 y D49 (`tasks/r9-modelo-con-llave-propia.md`).

**Sin modelo en el camino.** La cuenta de un renglón sin regla sale de un script (`nucleo/sugerencias.ts`, `sugerirPorHistorial`): el mismo proveedor con el mismo renglón entre lo aprobado por personas, o un renglón parecido por palabras normalizadas, con la confianza calculada de la fase 3 y su porqué («Así se aprobó 4 veces para este proveedor y este renglón»). Queda guardada con `modelo = 'historial de lo aprobado'` y `version_prompt = 'historial-v1'`, y pasa por la misma validación que lo del modelo. El resumen semanal sale sin redactar. Solo si el script no tiene candidato y la empresa activó el modelo, se le pregunta (`lib/sugerir.ts`).

**Configuración por empresa** (migración 103, `modelo_empresa`): activo (falso por omisión), proveedor, dirección, nombre del modelo, la llave en **Supabase Vault** (`vault.create_secret`; en la fila solo su identificador y sus últimos cuatro caracteres), quién la puso y cuándo, «usar la llave de demostración de la plataforma» (falso por omisión) y cómo se leen las fotos (apagado, lector local o modelo). La tabla no tiene permisos para `anon` ni `authenticated`: todo pasa por funciones. La dueña pone, activa, apaga y quita la llave (`modelo_guardar_llave`, `modelo_activar`, `modelo_usar_llave_demo`, `modelo_lectura_fotos`, `modelo_quitar_llave`); cualquiera de la empresa ve la configuración sin la llave (`modelo_configuracion`). Solo `modelo_para_llamar`, con la llave de servicio, la descifra (`lib/modelo-empresa.ts`, solo para armar el cliente de esa llamada). Se eligió Vault y no `node:crypto` con una clave maestra porque ya está en el proyecto (extensión `supabase_vault` 0.3.2) y no pide a Alejo una variable nueva. La bitácora dice «modelo.llave_puesta», «modelo.activado», «modelo.apagado», «modelo.llave_quitada», sin la llave ni su final. La llave se prueba con una llamada mínima (un token) al guardarla; si falla, no se guarda ni se activa. `pnpm sembrar` borra de Vault la llave de la empresa sembrada antes de la cascada.

**Qué decide qué** (`nucleo/modelo-config.ts`, `elegirModelo`, puro): apagado o sin llave, ninguno; con la marca de demostración, Anthropic con `ANTHROPIC_API_KEY`; `MODELO_DE_LENGUAJE=grabado` cambia la llamada por respuestas grabadas solo si la empresa lo activó (los recorridos no gastan); `apagado` lo apaga todo. `ANTHROPIC_API_KEY` dejó de ser la llave de la empresa: queda como llave de demostración y para `pnpm modelo-real`.

**Los dos formatos** (`lib/modelo.ts`):

| Formato | Qué se usa | Estado |
| --- | --- | --- |
| Anthropic, Messages | `@anthropic-ai/sdk`, `messages.create` con `system`, la imagen como bloque `image` en base64 antes del texto, y `output_config.format` de tipo `json_schema` | Verificado en la documentación de Claude en B8 y R5; sin cambios en R9 |
| Compatible con OpenAI, chat completions | `POST <dirección>/chat/completions`, `Authorization: Bearer`, `messages` con `system` y `user`, la imagen como `{type: "image_url", image_url: {url: "data:<mime>;base64,…"}}`, y `response_format: {type: "json_schema", json_schema: {name, schema, strict: true}}`; la respuesta en `choices[0].message.content` | **Supuesto**: según la documentación pública de OpenAI conocida hasta mediados de 2026; en esta sesión no se pudo leer la página vigente (el dominio no está en la lista de permisos de `.claude/settings.json`). Probado solo contra un servidor falso en 127.0.0.1 |
| Si el proveedor no acepta el esquema | Ante un 400 se pide `response_format: {type: "json_object"}` con el esquema escrito en el sistema, y se valida igual con Zod | **Supuesto**: que Gemini, DeepSeek, Groq, OpenRouter u Ollama respondan 400 y no otra cosa; que acepten imágenes depende del modelo |

**Lector local de fotos, sin llave.** `scripts/ocr/leer.py` (Python 3.12, Pillow, la línea de comandos de Tesseract 5 con español; sin `cv2` ni `numpy` ni `pip`): orientación EXIF, gris, contraste, escala a 1.400 px de ancho, filtro de mediana y umbral de Otsu; lee con `--psm 6` y `--psm 4` y se queda con la de más confianza; devuelve las líneas con su confianza. `nucleo/soportes/texto.ts` (puro) saca NIT con su dígito o cédula, número, fecha, renglones, subtotal, IVA, total, forma de pago y CUFE con reglas fijas (tolera la O por cero, «N*» por «N°» y los miles con espacio), y entrega la misma forma que el modelo, que valida `validarLectura` de R5. `lib/soportes/lector-local.ts` lo presenta como un `Modelo` llamado «lector local (Tesseract)»; la pantalla dice «Leído en la plataforma, sin llave». Si falta Python o Tesseract, la opción dice «no disponible» y nada se rompe. `scripts/ocr/generar.py` hace los recibos ficticios con sus valores esperados (casos dorados de `tests/lector-local.test.ts`) y la foto legible del demo. Lo que aprende de las correcciones (la etiqueta del total por proveedor) quedó en el análisis (`pistas.etiquetaDelTotal`) pero no se guarda todavía: falta guardar la etiqueta cuando una persona corrige el total.

## Plan del servidor MCP de la plataforma (no se construye)

Un servidor MCP **de solo lectura**, para que la dueña o el contador pregunten desde su propio asistente («¿qué le falta a Cable para cerrar?», «¿cuánto cupo de World Office queda?»).

- **Qué expondría.** Tres herramientas, cada una con la sesión de la persona (su token de Supabase, nunca la llave de servicio) y por lo tanto con sus permisos de RLS: `cierre_por_sede(mes)` (la grilla de las siete partes, la misma de `nucleo/cierre.ts`); `excepciones_abiertas(modulo?, sede?)` (motivo, qué sigue y quién, en palabras de pantalla); `cupo_del_mes()` (usados y quedan de los 100 de World Office). Sin herramientas que escriban: aprobar, enviar o cerrar sigue siendo de la pantalla, con su «Deshacer» y su bitácora.
- **Cómo.** Un punto `/api/mcp` en la misma aplicación (transporte HTTP del MCP), que llama a las mismas funciones de `lib/`; nada de modelos en el servidor: el asistente es del cliente.
- **Por qué no se construye en el concurso.** World Office ya tiene su propio servidor MCP, de solo lectura, con 12 informes contables (decisión 0005): lo que la empresa quiera preguntar sobre su contabilidad se pregunta allá. Lo propio de la plataforma (cierre por sede, excepciones y cupo) ya está en pantalla en un clic, el alcance del concurso no lo pide, y abrir otro punto de entrada exige autenticación de MCP (OAuth del lado de la plataforma), pruebas de permisos propias y revisión de seguridad, que no caben en el plazo.

## Supuestos y riesgos técnicos

Ocho supuestos sostienen el plan. Los cuatro primeros se resuelven en H0 con una prueba de humo cada uno.

| Supuesto o riesgo | Qué lo confirma | Plan si falla |
| --- | --- | --- |
| La referencia de World Office se puede leer con navegador y sin iniciar sesión | Abrir la página en H0 | Pedir la especificación a World Office o a Aztec; modelar desde Siigo y rotular todo como supuesto |
| La API crea comprobantes contables y deja fijar prefijo y número | La referencia | Plan B por archivo; consulta de existencia antes de reintentar |
| Las políticas RLS se prueban en una base local rápida | Prueba de humo en H0 | Supabase local |
| `dian-kit` genera XML válido sin firmar | Prueba de humo en H0 | Plantillas XML propias |
| Dos proyectos de Supabase caben en el plan que tenga Alejo | Revisar el plan vigente | Un proyecto con dos esquemas |
| Un desarrollador con agentes alcanza los nueve hitos en tres semanas | El ritmo real entre H0 y H3 | Orden de corte |
| El modelo acierta lo suficiente para mostrar su sugerencia | El conjunto de control | La sugerencia se oculta y todo pasa por reglas |
| En el concurso no hay datos personales reales | El detector de datos personales en integración continua | En la implementación, acuerdo escrito con el dueño de los datos antes de cargar nómina o extractos reales |

## Bitácora de revisión

Seis rondas, cada una con un lente distinto: cuatro sobre la versión 1 del documento y dos más cuando el plazo pasó a un día. Las hizo el mismo autor del documento, sin revisor independiente.

| Ronda | Lente | Qué encontró | Qué cambió |
| --- | --- | --- | --- |
| 1 | Un agente que ejecuta sin haber visto la conversación | Los documentos viven fuera del repositorio; no había comandos fijos; faltaban tablas para pendientes, comentarios y políticas; no había trazabilidad entre preguntas de aceptación y pruebas | Exportación a `docs/` en el día 0, tabla de comandos, tres tablas nuevas, `docs/aceptacion.md` y la regla de partir hitos en tareas |
| 2 | Integración e integridad contable con datos reales | No había especificación por motor; la llave de servicio de Supabase salta los permisos; dos líneas idénticas pueden ser legítimas; el prefijo podía chocar con documentos manuales; reverso en periodo cerrado; cambios directos en World Office; el texto de una factura como instrucción al modelo | Sección de motores por módulo, tres puertas nuevas, tres casos de borde del ciclo, huella con contador y redondeo como parámetro |
| 3 | Viabilidad: tres semanas, una persona y el método | No había control de tiempo; eran demasiadas pruebas para un demo; el video no tenía producción; no se decía dónde corre la sesión | Punto de control al primer tercio, congelamiento antes del video, mínimo de puertas si el tiempo aprieta, uso de la skill de video y verificación de dónde corre la sesión |
| 4 | Adversarial: un ingeniero escéptico que lee en frío | No se decía dónde vive el servidor doble; las sugerencias del modelo no guardaban versión; faltaba un ejemplo de tarea | El doble como rutas aisladas, versión de prompt y de modelo en cada sugerencia, y la primera tarea de ejemplo |
| 5 | Re-alcance: un día y una persona | Nueve hitos, tres entornos, cuatro capas de pruebas y un PR aprobado por tarea no caben en un día. El modelo de lenguaje y el servidor doble desplegado agregan piezas que el video no necesita, y una pantalla por módulo multiplica la interfaz por siete | Sección «Perfil de un día»: un entorno, el doble dentro de la aplicación, registro de módulos con una pantalla genérica, siete puertas mínimas y nueve bloques con criterio de hecho y horas estimadas |
| 6 | Pre-mortem: por qué mañana no habría entrega | El arranque y las políticas de permisos son los dos sumideros de tiempo más probables; el agente puede cerrar bloques sin haber corrido nada; el demo puede no ser repetible; y no se sabe si una sesión en la nube alcanza la base | Topes de tiempo con salida alterna en B0 y B2, cierre de bloque con la salida de pnpm verificar, generador con semilla fija, punto de control a la mitad, orden de corte y lista de pasos que solo da Alejo |

Lo que estas rondas no resuelven:

- El contrato de World Office sigue sin leerse; todo lo que depende de él es supuesto.
- Qué base local usar para las pruebas de permisos se decide con una prueba de humo en H0.
- Los nombres de comandos, tablas y carpetas son propuesta; H0 los fija.

## Fuentes

- [Buenas prácticas de Claude Code](https://code.claude.com/docs/en/best-practices), documentación oficial leída el 17 de noviembre de 2026.
- El repositorio del método de Alejo: `metodo/doe-lite.md`, `plantillas/CLAUDE.md`, `plantillas/tarea.md`, `checklists/dia-0.md`, `metodo/diseno-ux.md` y los aprendizajes de proyectos anteriores.
- World Office: [portal de desarrolladores](https://developer.worldoffice.cloud/), [guía de uso](https://developer.worldoffice.cloud/guiaInterfaz.html) y [ejemplos de implementación](https://developer.worldoffice.cloud/implementaciones.html).
- Repositorios leídos: [dian-kit](https://github.com/sergioarojasm98/dian-kit), [nubicta](https://github.com/bvr218/nubicta) y [Ledger](https://github.com/MotherTheresa64/Ledger).
- El resto de las fuentes de producto está en la base del PRD.
