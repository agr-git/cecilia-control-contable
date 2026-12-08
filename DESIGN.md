---
version: alpha
name: Concurso Cecilia · dirección C, Foco, con letra y color de la opción B
description: >-
  Sistema de diseño de la capa de control contable sobre World Office. Dirección C · Foco, elegida por Alejo el
  21/11/2026 (docs/decisions/0003-rediseno-de-la-interfaz.md, «Fase 2»): una cosa a la vez, en una tarjeta con
  foco y radio de 12 px. Desde la decisión 0008 (23/11/2026), un matiz de marca colorea solo la estructura. Desde la
  decisión 0009 (01/12/2026, opción B «Mora y mango»): mora como único acento de acción, la marca en mora oscuro con
  una raya mango, Bricolage Grotesque en los títulos y Figtree en el texto, y tarjetas con sombra suave. Los tokens
  viven en app/globals.css como tokens de shadcn/ui.
colors:
  primary: "#8E2A6E"
  primary-claro: "#9D317A"
  primary-oscuro: "#7D2361"
  on-primary: "#FFFFFF"
  surface: "#FFFFFF"
  surface-sutil: "#FCFCFC"
  marca: "#48234D"
  marca-fin: "#2C1430"
  on-marca: "#FFFFFF"
  marca-texto: "#F8EDF7"
  marca-seccion: "#D5B6D5"
  marca-activa: "#624266"
  marca-chispa: "#F5A524"
  marca-tinte: "#F7F1F6"
  marca-tinte-2: "#EFE3EC"
  marca-borde: "#E5BDD7"
  surface-control: "#F0F0F0"
  on-surface: "#251627"
  on-surface-tenue: "#6A5A6C"
  borde: "#E8DCE6"
  borde-campo: "#8D8D8D"
  acento-fondo: "#FCF0F8"
  acento-fondo-fin: "#F5DFEE"
  acento-borde: "#E5BDD7"
  acento-texto: "#7A215E"
  error: "#C62A2F"
  estado-revisar-fondo: "#F0F1FE"
  estado-revisar-borde: "#C6C8F7"
  estado-revisar-texto: "#5753C6"
  estado-atencion-fondo: "#FFF7C2"
  estado-atencion-borde: "#F3D673"
  estado-atencion-texto: "#9A5800"
  estado-sugerido-fondo: "#E9F7FB"
  estado-sugerido-borde: "#AAD3DD"
  estado-sugerido-texto: "#0D5361"
  estado-bien-fondo: "#E6F6EB"
  estado-bien-borde: "#ADDDC0"
  estado-bien-texto: "#1D7450"
  estado-problema-fondo: "#FEEBEC"
  estado-problema-borde: "#FDBDBE"
  estado-problema-texto: "#C62A2F"
  estado-transito-fondo: "#F0F0F0"
  estado-transito-borde: "#E0E0E0"
  estado-transito-texto: "#646464"
typography:
  saludo:
    fontFamily: Bricolage Grotesque
    fontSize: 30px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.02em
  titulo:
    fontFamily: Bricolage Grotesque
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: -0.02em
  seccion:
    fontFamily: Bricolage Grotesque
    fontSize: 16px
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: -0.02em
  texto:
    fontFamily: Figtree
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  detalle:
    fontFamily: Figtree
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
  cifra:
    fontFamily: Figtree
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.5
    fontFeature: '"tnum" 1'
  cifra-grande:
    fontFamily: Bricolage Grotesque
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: -0.01em
rounded:
  base: 12px
  tecla: 6px
  distintivo: 9999px
spacing:
  base: 4px
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "6": 24px
  "8": 32px
  "12": 48px
  toque-telefono: 44px
  toque-escritorio: 40px
  campo-telefono: 16px
  ancho-maximo: 1200px
  barra-lateral: 248px
  barra: 56px
components:
  boton-principal:
    backgroundColor: "{colors.primary-claro}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.base}"
    height: 44px
  boton-principal-fin-del-degradado:
    backgroundColor: "{colors.primary-oscuro}"
    textColor: "{colors.on-primary}"
  boton-principal-escritorio:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.base}"
    height: 40px
  campo:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.base}"
    height: 44px
  contorno-de-campo:
    backgroundColor: "{colors.borde-campo}"
    height: 1px
  separador:
    backgroundColor: "{colors.borde}"
    height: 1px
  fondo-de-la-aplicacion:
    backgroundColor: "{colors.marca-tinte}"
    textColor: "{colors.on-surface}"
  barra-lateral:
    backgroundColor: "{colors.marca}"
    textColor: "{colors.marca-texto}"
    width: 248px
  barra-lateral-fin-del-degradado:
    backgroundColor: "{colors.marca-fin}"
    textColor: "{colors.marca-texto}"
  barra-lateral-raya-activa:
    backgroundColor: "{colors.marca-chispa}"
    width: 3px
  barra-lateral-seccion:
    backgroundColor: "{colors.marca}"
    textColor: "{colors.marca-seccion}"
  barra-lateral-activa:
    backgroundColor: "{colors.marca-activa}"
    textColor: "{colors.on-marca}"
  identidad-del-ingreso:
    backgroundColor: "{colors.marca}"
    textColor: "{colors.on-marca}"
  bloque:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.base}"
  franja-de-bloque:
    backgroundColor: "{colors.marca-tinte-2}"
    textColor: "{colors.marca}"
  contorno-de-bloque:
    backgroundColor: "{colors.marca-borde}"
    height: 1px
  plegable:
    backgroundColor: "{colors.surface-sutil}"
    textColor: "{colors.on-surface}"
  mes-elegido:
    backgroundColor: "{colors.surface-control}"
    textColor: "{colors.on-surface}"
  fila-abierta:
    backgroundColor: "{colors.acento-fondo}"
    textColor: "{colors.acento-texto}"
  te-toca-a-ti:
    backgroundColor: "{colors.acento-fondo}"
    textColor: "{colors.acento-texto}"
    rounded: "{rounded.base}"
  te-toca-a-ti-fin-del-degradado:
    backgroundColor: "{colors.acento-fondo-fin}"
    textColor: "{colors.acento-texto}"
  contorno-de-te-toca-a-ti:
    backgroundColor: "{colors.acento-borde}"
    height: 1px
  tarjeta-en-foco:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.base}"
    padding: 20px
  tecla:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface-tenue}"
    rounded: "{rounded.tecla}"
    height: 20px
  aviso-de-error:
    backgroundColor: "{colors.estado-problema-fondo}"
    textColor: "{colors.error}"
    rounded: "{rounded.base}"
  distintivo-revisar:
    backgroundColor: "{colors.estado-revisar-fondo}"
    textColor: "{colors.estado-revisar-texto}"
    rounded: "{rounded.distintivo}"
  distintivo-atencion:
    backgroundColor: "{colors.estado-atencion-fondo}"
    textColor: "{colors.estado-atencion-texto}"
    rounded: "{rounded.distintivo}"
  distintivo-sugerido:
    backgroundColor: "{colors.estado-sugerido-fondo}"
    textColor: "{colors.estado-sugerido-texto}"
    rounded: "{rounded.distintivo}"
  distintivo-bien:
    backgroundColor: "{colors.estado-bien-fondo}"
    textColor: "{colors.estado-bien-texto}"
    rounded: "{rounded.distintivo}"
  distintivo-problema:
    backgroundColor: "{colors.estado-problema-fondo}"
    textColor: "{colors.estado-problema-texto}"
    rounded: "{rounded.distintivo}"
  distintivo-transito:
    backgroundColor: "{colors.estado-transito-fondo}"
    textColor: "{colors.estado-transito-texto}"
    rounded: "{rounded.distintivo}"
  distintivo-revisar-contorno:
    backgroundColor: "{colors.estado-revisar-borde}"
    height: 1px
  distintivo-atencion-contorno:
    backgroundColor: "{colors.estado-atencion-borde}"
    height: 1px
  distintivo-sugerido-contorno:
    backgroundColor: "{colors.estado-sugerido-borde}"
    height: 1px
  distintivo-bien-contorno:
    backgroundColor: "{colors.estado-bien-borde}"
    height: 1px
  distintivo-problema-contorno:
    backgroundColor: "{colors.estado-problema-borde}"
    height: 1px
  distintivo-transito-contorno:
    backgroundColor: "{colors.estado-transito-borde}"
    height: 1px
---

# Concurso Cecilia · DESIGN.md

Dirección C · Foco, elegida por Alejo el 21 de noviembre de 2026 (`docs/decisions/0003-rediseno-de-la-interfaz.md`, «Fase 2»), con la letra y el color de la opción B desde el 1 de diciembre de 2026 (ver «Decisión del 01/12/2026: letra y color, opción B»). Este archivo quedó con una sola dirección después de la fase 1, que tenía tres. Los tokens de arriba son la norma; en código viven en `app/globals.css` como tokens de shadcn/ui (`--primary`, `--warning`, `--success`, `--sugerido`, `--revisar`…), en oklch, con el hex de aquí en un comentario. Fuentes: `PRODUCT.md`, `docs/diseno/investigacion.md`, `docs/diseno/auditoria-antes.md` y `docs/diseno/auditoria-despues.md`. Entre corchetes, la fuente de cada regla: [método] es el método de Alejo, [WIG] la guía de Vercel, [frontend-design] la skill de Anthropic e [impeccable] sus referencias.

## Overview

**Creative North Star: «Una cosa a la vez»**

Una herramienta de trabajo, no una página que vende: modo «Operate» de impeccable, donde manda la contención [impeccable `operate.md`]. La dirección que fijó Alejo el 20/11/2026: sobria, tipo herramienta fintech, neutro limpio, un solo color de acento y color solo para estados; la decisión 0008 (23/11/2026) la ajustó: la acción sigue siendo el único acento, el color de estado es solo para estados y un matiz de marca colorea la estructura (petróleo hasta el 01/12/2026; mora oscuro desde la opción B). La dirección C la lleva a una idea: en cada pantalla hay una cosa al frente, en una tarjeta con foco (la sede más urgente, el documento abierto, el soporte atrasado), y lo demás espera quieto alrededor.

Tres personas, tres ritmos (`PRODUCT.md`, principio 3):

- **La dueña**, en el teléfono, quiere saber en diez segundos si cada sede cerró el mes y qué le toca a ella.
- **El contador**, en escritorio y con teclado, revisa, corrige y aprueba en lote.
- **El colaborador de sede**, en el teléfono y poco técnico, carga un soporte en menos de un minuto.

Lo normal no se anuncia; lo que pide atención se ve primero (`PRODUCT.md`). La audacia se gasta en un solo elemento, el estado de lo que pide atención [frontend-design, «Spend your boldness in one place»].

**Rasgos clave:**

- Mora oscuro en la estructura (la barra en degradado con su raya mango, el ingreso, la franja de cada bloque y el tinte del fondo), bloques en blanco encima, y un mora que solo marca la acción, la selección y el foco.
- Bloques con sombra suave; la tarjeta en foco, un poco más alta.
- Bricolage Grotesque en los títulos y las cifras grandes, Figtree en el texto.
- Barra lateral con secciones en escritorio e «Ir a…» con teclado; en el teléfono, la misma barra en un cajón.
- Estados con color, icono y palabra; «Sugerido» en petróleo y «Por revisar» en índigo, que nunca se confunden con la acción.

## Decisión del 01/12/2026: letra y color, opción B

Alejo vio el Inicio limpio de la dueña (R49) y dijo que la letra y el color «están muy planos». De cinco propuestas sobre esa pantalla (`docs/diseno/limpieza/letra-y-color/fuentes-y-colores.html`) eligió la B, con sus palabras: **«me gusta opcion B, implementa y continua con lo pendiente»** (1 de diciembre de 2026; `docs/decisions/0009-letra-y-color-opcion-b.md`). Cambia solo la letra, el color y la profundidad; nada cambia de lugar y las maquetas de `maquetas/limpieza/` siguen mandando en la forma. Caen tres reglas de la dirección C: una sola familia, la sombra única y «sin degradados» (quedan tres: la barra, el botón principal y «Te toca a ti»). Dos supuestos [S], para que Martina los mire: «Por revisar» se queda en índigo y «Sugerido» pasa al petróleo de antes; `marca-tinte-2` (#EFE3EC) no venía en la propuesta.

## Colors

Tres familias, cada una con un solo trabajo (decisión 0008, con los valores de la 0009; `docs/diseno/rebuild/decisiones.md`, DR-12). **La acción** es el único acento: mora, para el botón principal, la selección actual, el foco sobre fondos claros y «Te toca a ti» [impeccable `operate.md`: «Accent color used for primary actions, current selection, and state indicators only»]. **Los seis matices de estado** quedan reservados para los estados. **La marca**, mora oscuro con una raya mango, colorea solo la estructura. Los estados usan la escala de Radix Colors: fondo en el paso 3, borde en el 6 y texto en el 11, oscurecido donde el 11 no llegaba a 4,5:1 (ámbar y verde). Todos los pares de texto se midieron: 4,5:1 o más; los de la marca los vuelve a medir `tests/color.test.ts` con la fórmula de WCAG 2.x.

### Primary

- **Mora** (`primary`, #8E2A6E): foco de 2 px sobre fondos claros (7,76:1 sobre blanco, 6,97:1 sobre el tinte del fondo, 6,23:1 sobre la franja) y enlaces. El **botón principal** va en degradado vertical de `primary-claro` a `primary-oscuro` (texto blanco: 6,66:1 en el tono claro, 9,19:1 en el oscuro) con sombra `0 6px 14px -6px` mora al 55 % (`--primary-degradado` y `--shadow-boton`); al pasar el puntero queda en el mora liso.
- **«Te toca a ti»** (`acento-fondo` a `acento-fondo-fin`, `--toca` en código): degradado a 135°, borde `acento-borde` y texto `acento-texto` (7,56:1 en el tono oscuro; el texto tenue, 5,06:1). Su tono claro, liso, marca la fila abierta, el panel de Ajustes elegido y la pantalla elegida en «Ir a…». Fuera de la barra; en ella el foco es blanco.

### Marca (estructura)

- **Mora oscuro** (`marca` a `marca-fin`, degradado vertical en `[data-superficie="marca"]`): la barra lateral y el cajón del teléfono, y el panel de identidad de «Ingresar». Encima, texto `marca-texto` (11,37:1 en el tono claro, el peor caso), títulos de sección `marca-seccion` (7,07:1), y el nombre, la marca y el foco en blanco (12,94:1).
- **Entrada activa de la barra** (`marca-activa`): blanco al 14 % sobre la barra (#624266 sobre el tono claro). Su fondo contra la barra da 1,53:1, así que no basta; lleva además una raya de 3 px en **mango** (`marca-chispa`, 4,13:1 contra ella) a la izquierda y letra más gruesa, con texto blanco (8,43:1). El mango también pinta la cuenta de pendientes de una entrada (el número en mora, 6,34:1) y nada más.
- **Tinte** (`marca-tinte`): el fondo de la aplicación. Los bloques, los campos, las tablas y la cima van en blanco encima (texto 15,43:1 y tenue 5,73:1 sobre el tinte, por si algo queda fuera de un bloque).
- **Tinte 2** (`marca-tinte-2`) [S]: la franja del título de cada bloque, con el título en mora oscuro (10,39:1). Un bloque que es un estado o una decisión no lleva franja (`<Card franja={false}>`).
- **Borde de marca** (`marca-borde`): el borde del bloque, decorativo. Un bloque se separa por el espacio y su franja, no por el borde.
- **Nunca**: en un distintivo de estado, en un botón, por módulo, por sede ni en un gráfico. La prueba `tests/color.test.ts` falla si un archivo fuera de la estructura (marco, bloque, ingreso) usa la marca.

### Neutral

- **Fondo** (`surface`): blanco, el de los bloques, los campos y la cima. **Fondo sutil** (`surface-sutil`): plegables y esqueletos.
- **Fondo de control** (`surface-control`): el mes elegido, las cifras de las pestañas.
- **Texto** (`on-surface`, casi negro con matiz mora) y **texto tenue** (`on-surface-tenue`, 6,38:1 sobre blanco).
- **Borde** (`borde`): separa sin pesar. **Borde de campo** (`borde-campo`, 3,32:1): cumple 3:1 [WCAG 1.4.11; auditoría A3]. Los campos van sobre blanco.

### Estados

- **Revisar:** índigo (5,41:1). Espera una decisión de quien mira. Ya no es el color principal: desde la opción B es solo un estado [S].
- **Atención:** ámbar (5,13:1). Algo detuvo el camino y alguien tiene que actuar.
- **Sugerido:** petróleo (7,90:1 sobre su fondo). Lo propuso el modelo de lenguaje. Fue ciruela hasta la opción B; el ciruela quedaba casi igual al mora de la acción [S].
- **Bien:** verde (5,11:1). Terminado o al día. Casi siempre va sin fondo.
- **Problema:** rojo (4,85:1 sobre su fondo, 5,57:1 sobre blanco). Devuelto o atrasado. Con deuteranopia, su texto y el verde de «En World Office» quedan a 1,28:1 y sus fondos se confunden (simulación de Machado 2009; R13): no se distinguen por el matiz sino por la forma, el icono y la palabra. «En World Office» va sin fondo y «Devuelto» siempre en píldora con borde; por eso no se cambió su fondo [S].
- **En tránsito:** gris (5,19:1 sobre su fondo). Aprobado, en cola o enviado: va bien y no pide nada.

Los seis estados se leen igual sobre el tinte del fondo (de 5,00 a 7,77:1).

**La regla del acento escaso.** Si en una pantalla hay más de un botón mora lleno, sobra uno.

**La regla de la estructura.** Si un color de marca dice algo sobre el trabajo (que algo está bien, mal, pendiente o es de una sede), está mal puesto.

### Estados del dominio

Cada estado tiene un color, un icono de Lucide y un texto. Nunca solo color [WIG «Redundant status cues»; regla 2 de `investigacion.md`]. Los textos salen de la tabla «Palabras en pantalla» de `docs/prd.md` o de los que ya usa la aplicación; ninguno nombra un estado interno. En código: `components/estado.tsx` (`Estado` con fondo, `EstadoQuieto` sin fondo, `EstadoDeDocumento`).

| Estado (interno) | En pantalla | Color | Icono (lucide) | Cuándo se muestra con fondo |
| --- | --- | --- | --- | --- |
| Por revisar (`en_revision`) | Por revisar | Revisar si le toca a quien mira; En tránsito si le toca a otro | `circle-dot` | Solo si le toca a quien mira (al contador en la bandeja; a la dueña, lo que ella autoriza, con «Te toca a ti») |
| Fuente cargada, sin procesar | Recibido, sin procesar | En tránsito | `clock` | No: va bien y todavía no terminó (no es verde) |
| Necesita atención (excepción) | Necesita atención | Atención | `triangle-alert` | Siempre, con «Qué sigue» al lado |
| Sugerido (marca del modelo) | Sugerido | Sugerido | `sparkles` | Siempre, junto al campo sugerido, con su «por qué» |
| Aprobado (`aprobado`) | Aprobado | En tránsito | `check` | No: texto e icono en gris |
| En cola (`en_cola`) | Por enviar a World Office | En tránsito | `clock` | No |
| Enviado, sin respuesta (`incierto`) | Sin confirmar | Atención | `circle-help` | Sí: pide preguntar a World Office |
| Confirmado (`confirmado`) | En World Office | Bien | `circle-check` | No: lo normal no se anuncia |
| Error de envío (`rechazado`) | Devuelto por World Office | Problema | `circle-x` | Siempre, con la frase del error y qué hacer |
| Atrasado (fuente vencida) | Atrasado N días | Problema | `calendar-x` | Siempre, con los días |
| Con pendientes, en plazo | Con pendientes | En tránsito | `clock` | Sí, en gris: le toca a otro y sigue en plazo; lo que necesita atención se marca en su línea, en ámbar |
| Al día | Al día | Bien | `circle-check` | No |
| Cerrado (periodo) | Cerrado | En tránsito | `lock` | No |

## Typography

Dos familias, cargadas con `next/font/google` en `app/layout.tsx` (opción B, 01/12/2026; antes, Public Sans sola): **Bricolage Grotesque** en los títulos (`--font-heading`; los `h1` a `h3` la toman desde `app/globals.css`), solo en 700 y con −0,02em, y **Figtree** en el texto (`--font-sans`), de 400 a 700. De Bricolage solo se carga el 700: un título que pida 600 sale en 700. Tres niveles por pantalla como máximo: título, texto y detalle [regla 10 de `investigacion.md`; impeccable `operate.md`: «One family is often right»]. Escala fija en px, sin tamaños fluidos.

- **Título** (`titulo`): el `h1` de cada pantalla, uno solo. El saludo del Inicio (`saludo`) sube a 30 px.
- **Sección** (`seccion`): los `h2`; un lector de pantalla salta entre ellos [auditoría M2].
- **Texto** (`texto`) y **detalle** (`detalle`): el cuerpo y lo secundario. Los campos suben a 16 px en el teléfono para que iOS no acerque la pantalla [WIG].
- **Cifra** (`cifra`): Figtree con `tabular-nums`, alineada a la derecha, en pesos colombianos [WIG]. Toda cifra en columna va así, para que ninguna columna se desalinee.
- **Cifra grande** (`cifra-grande`, clase `.cifra-grande`): una cifra suelta que se lee sola (las ventas de una sede en el Inicio, el valor de la nómina por autorizar, el total de un documento) va en Bricolage Grotesque. Nunca en una columna.

## Layout

Escala de 4 y 8 px (`spacing`); se empieza con espacio de sobra y se quita (Refactoring UI). Ancho máximo del contenido: 1200 px.

- **Escritorio:** barra lateral de 248 px en mora oscuro, con el nombre de la empresa arriba, secciones con título (cinco entradas o menos, sin submenús) y, abajo, la persona con «Ajustes» y «Salir» (decisión 0007). Arriba del contenido, una cima blanca de 56 px con el título de la pantalla e «Ir a una pantalla…» (Ctrl K o Cmd K).
- **Teléfono:** el botón de menú, arriba a la izquierda, abre la misma barra en un cajón; «Ir a…» queda arriba a la derecha.
- **«Ir a…»:** una lista filtrable de las pantallas que el rol puede abrir (incluye cada módulo por su nombre), en un `<dialog>` modal: flechas para moverse, Enter para abrir, Escape para cerrar.
- **«Saltar al contenido»:** primera parada de Tab en todas las pantallas [WIG; WCAG 2.4.1].
- **Navegación:** las secciones de cada rol salen de un solo registro (`components/marco/navegacion.ts`, decisión 0007); lo administrativo va en «Ajustes» (DR-15).
- **Toques:** 44 px en el teléfono y 40 px en escritorio (WIG pide 24) [WIG; WCAG 2.5.8].
- **Tablas de escritorio:** `caption`, `th` con `scope`, encabezado fijo dentro de una región que se desplaza, recibe el foco y tiene nombre; cifras a la derecha. En el teléfono, renglones de dos líneas en lugar de tablas que se salen de lado [auditoría M6].

## Elevation & Depth

Profundidad suave (opción B, 01/12/2026; antes, plano con una sola sombra). Tres sombras, en dos capas y teñidas de mora, en `app/globals.css` [WIG «Layered shadows»]:

- **Tarjeta** (`--shadow-tarjeta`, `0 1px 2px` al 6 % y `0 12px 26px -16px` al 30 %): todo bloque blanco, desde un solo lugar (`[data-slot="card"]` y `.bg-card.rounded-xl`, en la capa base).
- **Foco** (`--shadow-foco`, un poco más alta): lo que tiene el foco del trabajo: la sede al frente, el documento abierto, el soporte atrasado, «Ir a…» y la lista de «Más».
- **Botón principal** (`--shadow-boton`).

La jerarquía sigue saliendo del desénfasis y del espacio: la sombra separa el bloque del fondo, no ordena.

## Shapes

Un radio, 12 px (`rounded.base`, `--radius`), para botones, campos y contenedores; las teclas, 6 px; los distintivos de estado son píldoras. Radios anidados: el hijo nunca más redondo que el padre [WIG «Nested radii»].

## Components

Componentes de shadcn/ui (estilo `base-nova` de `components.json`) con los tokens de arriba. Ningún componente cambia una regla de la base ni una palabra de la tabla «Palabras en pantalla». Nada de colores sueltos: solo tokens semánticos.

- **Botón principal:** uno por vista, en el acento. El texto dice lo que pasa, con verbo y objeto («Autorizar las nóminas», «Cargar el extracto bancario», «Aprobar los marcados»), sin «→» al final [método; frontend-design]. Contorno para lo secundario; fantasma para lo terciario.
- **Distintivo de estado:** píldora con icono y texto, de la tabla de estados. Lo normal va sin fondo. Nunca un distintivo negro para «tiene pendientes» [auditoría A4].
- **Te toca a ti (cierre):** franja en el degradado del acento (`border-toca-border fondo-toca`) arriba del cierre, con lo que solo la dueña puede hacer y el único botón principal. Si no le toca nada, lo dice en una línea, sin color.
- **Sede al frente (cierre, teléfono):** una sede a la vez, la más urgente primero, con «1 de N», su respuesta corta («No ha cerrado el mes: …»), siete marcas de progreso, lo más urgente y «Ver qué falta», que abre la checklist por módulo con lo que está bien plegado [regla 6].
- **Bandeja:** la cola a la izquierda, con «Distintos» aparte y arriba y los lotes por regla que se abren y se cierran; el documento abierto en una tarjeta en foco a la derecha (`?doc=`); pestañas que cambian la dirección y la vista (`?vista=`); barra de acción fija abajo con el conteo de marcados y el único botón principal [regla 5].
- **Sugerencia:** dentro de la tarjeta, en petróleo: la cuenta, su origen («Sugerido por el modelo de lenguaje; no fijó ningún monto»), su confianza y su porqué, con «Usar esta cuenta y aprobar» (U) y «Elegir otra cuenta…» (E) [regla 4; Ramp, Linear].
- **Atajos de la bandeja:** J y K para moverse, X para marcar, T para todos, A para aprobar los marcados; U y E sobre el documento abierto, nunca sobre los marcados. La regla vive en `nucleo/atajos.ts`, con su prueba.
- **Carga de un soporte:** el pendiente más urgente ocupa la pantalla, con una sola acción principal que elige el archivo y lo envía apenas se elige; confirmación inmediata «Recibido, sin procesar» con «Qué sigue» [regla 7].
- **Deshacer (fase 3):** en lugar del aviso «Listo» de una acción que se puede revertir (aprobar en la bandeja, cargar un soporte): lo que se hizo, un solo botón en contorno «Deshacer» con los segundos a la vista y nada de «¿estás seguro?». La pantalla cuenta 5 s y la base da 8 (`docs/decisions/0004-deshacer-sin-salir-a-world-office.md`). El aviso se oye una vez; el conteo no se anuncia; el foco no se queda en el aire al vencer [método; WIG] (`components/deshacer.tsx`).
- **Confianza de la sugerencia (fase 3):** «Confianza baja» con fondo ámbar, en la fila y en la tarjeta; media y alta, sin fondo; siempre con su porqué en una línea. No la dice el modelo: sale de lo que personas ya aprobaron. Sin confianza guardada, no se muestra [Ramp] (`components/confianza.tsx`).
- **Primeros pasos:** una franja de una línea que se abre al tocarla; no tapa el trabajo [auditoría M3].
- **Estados de una vista con datos:** carga (esqueleto con la forma final y «Cargando…» para el lector), error (qué pasó y cómo seguir), vacío (por qué está vacío y el siguiente paso) y contenido [Stripe; WIG; regla 8].
- **Avisos:** el resultado de una acción, con color, icono y texto; el lector de pantalla lo oye por una región cortés que se llena después de montar, no en el primer render [WIG].
- **Avisos obligatorios:** «Cálculo sin validar por un contador» en nómina e ICA, como franja de atención arriba de la vista; no se pliega ni se quita (`CLAUDE.md`).

### Iconos

Lucide (`components.json`), a 16 px en escritorio y 20 px en el teléfono. Un icono acompaña un estado o una entrada de navegación; nunca va solo sin nombre accesible [WIG]. Sin emoji ni signos como iconos [impeccable `craft-floor.md`].

### Movimiento

Solo para mostrar un cambio de estado: 150 a 200 ms, `ease-out`, sobre `opacity` y `transform` [impeccable `operate.md`; WIG]. Con `prefers-reduced-motion`, nada se desplaza.

### Voz

Español de Colombia, voz activa, frases cortas, sin términos internos [`docs/prd.md`, «Palabras en pantalla»; frontend-design]. Una acción conserva su nombre en todo el flujo. Toda excepción dice qué sigue y quién actúa [regla 3]. Fechas como «31 de octubre» y cifras como «$ 1.239.700» con `Intl` en `es-CO` [WIG]. Los textos que lee `docs/recorrido.md` solo cambian junto con el recorrido y sus pruebas.

## Do's and Don'ts

**Qué sí**

- Do: lo que pide atención va primero y con su color; lo normal va en gris o no aparece (`PRODUCT.md`).
- Do: cada estado con color, icono y texto, de la tabla de estados.
- Do: una cosa al frente por pantalla, en la tarjeta con foco y su sombra más alta.
- Do: toda excepción dice qué sigue, quién actúa y con qué botón.
- Do: cada sugerencia del modelo dice «Sugerido», su origen, su confianza y su porqué; nunca fija un monto.
- Do: deshacer en lugar de «¿estás seguro?», cuando la acción se puede revertir.
- Do: toques de 44 px y campos de 16 px en el teléfono; foco de 2 px en el mora, 3:1 o más; blanco sobre la barra de marca.
- Do: la marca en la estructura y en nada más: la barra y el cajón, la identidad del ingreso, la franja y el título de cada bloque, y el tinte del fondo con los bloques en blanco.
- Do: la entrada activa de la barra con fondo, raya mango y letra más gruesa: su fondo solo no llega a 3:1.
- Do: cifras en columna en Figtree con `tabular-nums`, a la derecha, en pesos colombianos; la cifra grande y suelta, en Bricolage Grotesque.
- Do: cinco entradas o menos por sección de la barra; lo administrativo en «Ajustes» e «Ir a…» para llegar rápido.
- Do: mantener el aviso «Cálculo sin validar por un contador» en nómina e ICA.

**Qué no** (tomado del método de Alejo y de frontend-design)

- Don't: aspecto generado por IA: fondo crema con serif y acento terracota.
- Don't: tarjetas dentro de tarjetas, ni una sombra que ordene lo que ya ordena el espacio.
- Don't: etiqueta en mayúsculas sobre cada título, ni palabras resaltadas en un titular.
- Don't: flechas («→») al final de botones y enlaces.
- Don't: la plantilla del número grande con etiqueta pequeña para los totales.
- Don't: color de estado fuera de un estado, texto con degradado, o un degradado fuera de la barra, el botón principal y «Te toca a ti»; el mora no decora. El mango solo va en la barra.
- Don't: la marca en un estado, un botón, un módulo, una sede o un gráfico.
- Don't: «Te toca a ti» en el mora oscuro de la marca: es una decisión y va en el degradado de la acción.
- Don't: el foco mora sobre la barra de marca: allí va blanco.
- Don't: «Sugerido» en mora o en rojo: va en petróleo. Ni «Por revisar» en mora: va en índigo.
- Don't: un solo distintivo negro para todo lo que no está terminado.
- Don't: muros de texto ni descripciones que repiten el título.
- Don't: mostrar secretos, nombres de estados internos o la llave de origen.
