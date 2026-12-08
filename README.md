# Concurso Cecilia

Capa de control contable sobre World Office Cloud para una cadena de restaurantes con tres sedes. Propuesta de Alejo Gil para el Concurso Restaurantes Cecilia, de Aztec.

**World Office causa; la plataforma controla.** World Office ya causa las facturas. La plataforma revisa lo que World Office causó, le dice a cada persona qué le toca y le muestra a la dueña cómo va cada sede.

Repositorio público para el jurado del concurso: una copia limpia del código que está publicado. No contiene datos de clientes, nombres de personas de clientes ni credenciales. Todos los datos son ficticios y sembrados.

## Verla en vivo

La plataforma está en https://concurso-cecilia.vercel.app, con datos de prueba.

| Rol | Persona de prueba | Correo |
| --- | --- | --- |
| Dueña | Cecilia Marulanda | `cecilia@cecilia.test` |
| Contador | Hernán Ospina | `contador@cecilia.test` |
| Auxiliar contable | Natalia Restrepo | `auxiliar@cecilia.test` |
| Colaboradora de la sede Centro | Yuliana Cardona | `centro@cecilia.test` |
| Colaborador de la sede Cable | Brayan Giraldo | `cable@cecilia.test` |
| Colaboradora de la sede Circunvalar | Luz Dary Henao | `circunvalar@cecilia.test` |

La contraseña de prueba va con la entrega del concurso; no está en este repositorio. La dueña y los colaboradores se ven mejor en un teléfono; el contador y la auxiliar, en un computador. Dentro de la plataforma, «Ayuda» trae el manual de cada rol y lo que la plataforma no hace.

## Estado

Versión 1 con el alcance completo del PRD, reorientada por la decisión 0005: **World Office causa; la plataforma controla**. Lo que World Office ya causa solo (las compras con factura electrónica desde la DIAN, las ventas de su POS, los gastos bancarios de su conciliación) la plataforma lo lee, le asigna sede, detecta excepciones y devuelve solo las correcciones; lo que World Office no recibe por sí mismo (soportes sin factura electrónica, caja menor, datáfonos, nómina, ICA) lo propone y lo envía por la API, dentro del cupo de 100 documentos al mes. Cuatro roles: dueña, auxiliar contable (la bandeja de cada día), contador (supervisa y cierra) y colaborador de sede. El modelo de lenguaje viene apagado: la lógica son scripts con pruebas, y una empresa puede encenderlo con su propia llave. Verificada en el entorno de pruebas; nadie la ha confirmado todavía en un navegador. El avance y lo que falta viven en [docs/estado.md](docs/estado.md).

## Lo que es real y lo que es simulado

No hay acceso a la API de World Office ni a un ambiente de pruebas. El conector es un cliente HTTP real que le habla a un servidor doble construido desde la especificación OpenAPI de World Office (copia del 21/11/2026 en `docs/wo/openapi.json`); lo que la especificación no dice va rotulado como supuesto en [docs/contrato-wo.md](docs/contrato-wo.md). Ningún formato está verificado contra la API real, y ningún cálculo contable fue validado por un contador.

| Pieza | Real o simulado |
| --- | --- |
| Base de datos, permisos por fila, bitácora y puertas contables | Real: Postgres en Supabase, con restricciones y disparadores probados |
| Motores de los siete módulos | Reales: funciones puras con casos dorados; las tarifas y cuentas son supuestos sembrados |
| Conector de World Office | Cliente HTTP real; apunta a un servidor doble dentro de la misma aplicación (`/api/doble-wo`), con las rutas, cuerpos y respuestas del OpenAPI |
| Respuestas de World Office | Simuladas por el doble: las compras que causó desde la DIAN (y las que dejó en «Error al crear», que no se ven por la API), las ventas de World Office POS, la existencia por bodega, el cupo de 100 documentos y los códigos de error públicos; las fallas de red solo se arman desde las pruebas |
| Datos | Ficticios: una empresa con tres sedes y octubre de 2026 sembrado con semilla fija; correos `.test` |
| Modelo de lenguaje | Apagado por omisión. Una empresa lo enciende con su propia llave (Anthropic o un proveedor compatible con OpenAI), guardada cifrada; con `pnpm dev:doble` responde con respuestas grabadas. Las fotos de los soportes las lee un lector local (Pillow y Tesseract), sin llave |
| Punto de venta, buzón, bancos y DIAN | Simulados: las ventas de World Office POS en el doble y el archivo de otro punto de venta, el buzón de recepción en un servidor IMAP local, las liquidaciones de datáfonos y los conteos como archivos sembrados. La DIAN no se toca: las facturas las causa World Office (el doble) |

## Qué hay en el repositorio

| Carpeta | Qué tiene |
| --- | --- |
| `app/` y `components/` | La interfaz: Next.js con App Router |
| `motores/` | Los motores de cada módulo: funciones puras con sus casos de prueba |
| `nucleo/` y `lib/` | La lógica compartida: accesos, cierre, ayuda, límites y lecturas de la base |
| `conector-wo/` | El cliente HTTP de World Office |
| `simulador/` | Los datos ficticios y el doble de World Office |
| `supabase/migrations/` | El esquema, los permisos por fila y los disparadores |
| `tests/` | Las pruebas y los recorridos por rol |
| `docs/` | El PRD, el documento técnico, el contrato con World Office y las decisiones |
| `maquetas/` | Las maquetas que se aprobaron antes de construir |
| `videos/` | Los guiones y el montaje del video de la entrega |

## Documentos para empezar

| Documento | Para qué |
| --- | --- |
| [docs/prd.md](docs/prd.md) | Para quién, qué y por qué |
| [docs/tecnico.md](docs/tecnico.md) | Con qué está hecho, dónde corre y bajo qué puertas |
| [docs/contrato-wo.md](docs/contrato-wo.md) | Lo verificado y lo supuesto sobre la API de World Office |
| [docs/aceptacion.md](docs/aceptacion.md) | Las preguntas de aceptación |
| [docs/decisions/](docs/decisions/) | Las decisiones registradas |
| [docs/recorrido.md](docs/recorrido.md) | El recorrido de la plataforma, rol por rol |

## Levantarla en local

Necesita Node 20 o superior, pnpm y un `.env.local` con las variables de `.env.example` (un proyecto de Supabase de pruebas).

```bash
pnpm install
ENTORNO=pruebas pnpm migrar     # una vez, o cuando haya migraciones nuevas
ENTORNO=pruebas pnpm demo       # siembra octubre de 2026 y deja la historia a medio camino
pnpm dev:doble 3001             # la aplicación, con World Office simulado por su propio servidor doble
```

Se entra por `http://localhost:3001/ingreso`, con el correo de cada persona de prueba y la contraseña de prueba de `.env.local`. Los comandos están en `package.json`.

## Método

El trabajo sigue DOE lite, el método de trabajo de Alejo, con las decisiones de [docs/decisions/](docs/decisions/): la 0002 mantiene el alcance completo.

Lo construyó Alejo Gil con un equipo de agentes de Claude Code. Las notas de trabajo de ese equipo y la historia de cambios (más de 390 commits) no se publican aquí; están disponibles si el jurado las pide.
