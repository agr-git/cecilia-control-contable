# 0009 · Letra y color nuevos: la opción B, «Mora y mango»

Fecha: 1 de diciembre de 2026. Estado: aprobada por Alejo; construida por Sara el mismo día.

## Contexto

Alejo vio el Inicio de la dueña ya limpio (R49) y dijo que le gustaba, pero que la letra y el color «están muy planos». Rodolfo le mostró cinco propuestas sobre esa misma pantalla (`docs/diseno/limpieza/letra-y-color/fuentes-y-colores.html`).

## Decisión

Alejo, con sus palabras: **«me gusta opcion B, implementa y continua con lo pendiente»**.

La opción B cambia solo la letra, el color y la profundidad. Nada cambia de lugar; las maquetas de `maquetas/limpieza/` siguen mandando en la forma.

- **Letra:** Bricolage Grotesque (700, −0,02em) en los títulos y en las cifras grandes y sueltas; Figtree (400 a 700) en el texto y en las cifras en columna, con números tabulares. Se retira Public Sans. El saludo del Inicio sube a 30 px.
- **Color:** el principal pasa del índigo al mora (#8E2A6E), con el botón principal en degradado y sombra. La marca pasa del petróleo a un degradado mora oscuro (#48234D a #2C1430) con la entrada activa en blanco al 14 % y una raya mango (#F5A524). El fondo de la aplicación, los textos y los bordes toman un matiz mora. «Te toca a ti» va en un degradado rosado con su propio token (`--toca`).
- **Profundidad:** las tarjetas llevan sombra suave teñida de mora.
- **Estados:** atención, bien, problema y tránsito no cambian. «Por revisar» se queda en índigo: es un estado y ya no el color principal [S]. «Sugerido», que quedaría casi igual al mora, pasa al petróleo de antes [S]. Las dos [S] son de Rodolfo; Martina las mira después.

## Lo que reemplaza

De la decisión 0008 se conserva la regla (la marca solo en la estructura, la acción como único acento, el color de estado solo para estados) y cambian los valores. De `DESIGN.md` caen tres reglas de la dirección C: «una sola familia», «la sombra única» y «sin degradados»: los degradados quedan solo en la barra, el botón principal y «Te toca a ti».

## Contraste

Todos los pares de la tabla del encargo pasan AA sin tocar un valor (los mide `tests/color.test.ts`): el blanco sobre el botón principal da 6,66:1 en su tono más claro; sobre la barra, 12,94:1; el texto de «Te toca a ti», 7,56:1 en su tono más oscuro.
