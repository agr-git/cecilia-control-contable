# 0003 · Rediseño de la interfaz

Fecha: 20 de noviembre de 2026 (decisiones de Alejo), registrada el 21 de noviembre por la sesión de día. Estado: vigente.

**Modificada el 23/11/2026** por la 0007 (navegación por secciones, Ajustes en el engranaje y el inicio de cada rol, en lugar de «seis entradas como máximo por rol; lo demás bajo "Más"» y del riel de iconos) y por la 0008 (un matiz de marca, petróleo, colorea la estructura; el color de estado sigue solo para estados y la acción sigue siendo el único acento). Lo demás sigue vigente.

## Contexto

La versión 1 funciona: B0 a B10 están cerrados y las preguntas de aceptación 1 a 30 pasan. Pero la interfaz se construyó con la regla de 0001, «shadcn/ui sin personalizar; pulido en el último bloque», sin maquetas ni auditoría, y quedó cruda: un menú plano de 16 a 19 enlaces que se envuelve en varias líneas, todos los estados con el mismo distintivo negro («Con pendientes»), muros de texto, tablas que se salen de la pantalla y ninguna jerarquía. Nadie la ha mirado en un teléfono. Hay que entregarla a un usuario tercero que no es técnico.

## Decisión

Alejo decidió el 20 de noviembre de 2026, tal cual:

- **Dirección visual:** sobria, tipo herramienta fintech (Ramp, Linear): neutro limpio, un solo color de acento, color solo para estados.
- **Proceso:** maquetas aprobadas antes de construir.
- **Playwright aprobado** como dependencia de desarrollo, para capturas y medidas.

En consecuencia:

1. **Se revoca de 0001 la parte de interfaz.** La fila «Guías de diseño y auditoría de interfaz: shadcn/ui sin personalizar; pulido en B8» y la fila «Guion y maquetas aprobados antes de construir», en lo que toca a las maquetas, dejan de regir. Vuelve a estar en vigor la sección «Interfaz» de `docs/tecnico.md`: toda tarea de interfaz sigue el método de diseño (`docs/diseno/guias/metodo-diseno-ux.md`), con plan de dirección antes del código, auditoría antes de mostrar maquetas y la fuente de cada decisión citada; y el cierre por sede, la matriz de permisos y la bandeja se aprueban como maquetas antes de construir.
2. **Se revoca en `CLAUDE.md` «shadcn/ui sin personalizar».** Se siguen usando los componentes de shadcn/ui (estilo `base-nova` de `components.json`), con los tokens de `DESIGN.md`.
3. **«Una sola pantalla genérica de módulo» se mantiene como estructura**: un registro de módulos y una ruta (`/modulos/[clave]`). Dentro de ella, cada módulo puede tener su propia presentación de tabla o de detalle.
4. **Fuentes de la interfaz:** `DESIGN.md` en la raíz (tokens y reglas) y `docs/diseno/` (guías, investigación, auditorías, capturas y maquetas).

## Qué se mantiene

- La tabla «Palabras en pantalla» de `docs/prd.md`: ningún término interno llega a la interfaz.
- El aviso «Cálculo sin validar por un contador» en nómina e ICA. No se quita.
- La marca «Sugerido» en todo lo que propuso el modelo de lenguaje.
- Ningún secreto en pantalla: ni contraseñas, ni tokens, ni llaves.
- Los textos que lee `docs/recorrido.md` y sus pruebas (`tests/recorrido*.test.ts`). Un texto de esos solo cambia junto con el recorrido y sus pruebas, en el mismo commit.

## Cómo se ejecuta

- **Fase 0** (21/11/2026, con Alejo): herramientas instaladas a nivel de proyecto (impeccable, shadcn, web-design-guidelines, `@playwright/test`, `@axe-core/playwright`, `@google/design.md`) y `PRODUCT.md`.
- **Fase 1** (esta): esta decisión, la auditoría medida del antes, `DESIGN.md` en borrador con tres direcciones y maquetas en `/maquetas`. No cambia las pantallas reales.
- **Fase 2**: Alejo elige una dirección; `DESIGN.md` queda solo con la elegida y se construye pantalla por pantalla, con la auditoría del después medida igual que la del antes.

## Fase 2

Decisión de Alejo del 21 de noviembre de 2026, tal cual:

- Dirección elegida: C · Foco (índigo #5753C6, «Sugerido» en ciruela, Public Sans, radio de 12 px, riel de iconos con «Ir a…» en escritorio, y en el teléfono saludo e «Ir a…», el trabajo enseguida y los accesos al final). Se descarta la recomendación A.

Decisiones que quedaban abiertas, tomadas por omisión por la sesión de día del 21/11/2026 y revisables por Alejo (`docs/estado.md`, «Lo que espera a Alejo»):

- Guía de primeros pasos (auditoría, M3): franja de una línea, no tarjeta («lo normal no se anuncia»).
- Carga de un soporte: sin vista previa. Se envía directo y la confirmación trae «Deshacer» durante 5 s (método de Alejo).
- Foto del extracto: no se agrega. La carga sigue recibiendo los formatos de hoy (CSV y XML) con la presentación de C. La foto queda como propuesta.
- Textos que lee `docs/recorrido.md` (auditoría, M8): no se cambian. `pnpm recorrido` debe seguir pasando sin tocar el recorrido ni sus pruebas.

Tarea: `tasks/diseno-fase-2.md`.

## Fase 3

Pedido de Alejo del 21 de noviembre de 2026, tal cual: construir «Deshacer», resolver la confianza de la sugerencia y ordenar el documento y la pantalla de módulo.

A diferencia de la fase 2, la fase 3 sí cambia lógica y base donde haga falta, con pruebas primero. Cómo se construyó «Deshacer» sin que nada salga a World Office durante la ventana: `docs/decisions/0004-deshacer-sin-salir-a-world-office.md`. Siguen abiertos a propósito, para Alejo: los accesos al final del inicio en el teléfono y «Sedes al día» frente a «No ha cerrado el mes».

Tarea: `tasks/diseno-fase-3.md`.

## Consecuencias

- Las pantallas reales no cambian hasta que Alejo elija.
- Las rutas de `app/maquetas/` no están en el menú y llevan arriba el aviso «Maqueta». Sus datos son ficticios.
- La revisión con web-design-guidelines e impeccable entra en el cierre de todo cambio de interfaz.
