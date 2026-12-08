# Maquetas del rediseño (fases 2 y 3: los cuatro roles)

**Abrir:** `rediseno-cuatro-roles.html`. Abre en «Ingresar»: cada usuario de prueba lleva al inicio de su rol. `rediseno-fase2-duena.html` es solo una redirección al nombre nuevo (fase 3, 23/11/2026). Un solo archivo, sin servidor ni red: la fuente Public Sans y los iconos de Lucide van dentro. `noindex`. Solo datos ficticios del demo (correos `.test`); lo que no sale del demo dice «[maqueta]». La página «· Cómo usar esta maqueta» explica los controles.

**No es código del producto.** Nada de aquí se importa desde `app/`.

| Archivo | Qué es |
| --- | --- |
| `rediseno-cuatro-roles.html` | La maqueta generada. No se edita a mano |
| `rediseno-fase2-duena.html` | Redirección al nombre nuevo, generada también por `generar.mjs` |
| `fuente/datos.js` | Los datos del demo que usa (R10, «hoy» es el 10 de noviembre de 2026), las tres personas del colaborador y los traspasos entre roles |
| `fuente/app.js` | Marco, navegación por rol, Ajustes (DR-15), meses por trimestre (DR-16), inicio de la dueña y detalle de sede |
| `fuente/vistas-1-ingreso.js`, `vistas-2-accesos.js`, `vistas-3-resto.js`, `vistas-4-meta.js` | Las demás vistas de la dueña y las páginas «Color» y «Cómo usar» |
| `fuente/vistas-5-colaborador.js`, `vistas-6-auxiliar.js`, `vistas-7-contador.js` | Los otros tres roles (fase 3, DR-18 a DR-20) |
| `fuente/vistas-8-paginas.js` | «Quién hace qué» y «Cómo responde al brief» (fase 3, DR-21) |
| `fuente/principal.js` | Los controles de la maqueta (rol, pantalla, dispositivo, color, estados) |
| `fuente/estilos.css` | Tokens de C y de la propuesta en variables, y el estilo |
| `fuente/generar.mjs` | `node maquetas/rebuild/fuente/generar.mjs` arma el HTML |
| `fuente/medir.mjs` | `node maquetas/rebuild/fuente/medir.mjs --capturas`: axe, desborde a 390 y 320 px, controles pequeños y palabras, en todos los roles, vistas, estados y paletas (la actual solo en la dueña) → `medidas.md`, `medidas.json` y `capturas/`. **`capturas/` es de la fase 2** (la dueña): no se regeneró en la fase 3 |

Documentos: `docs/diseno/rebuild/` (investigación, decisiones, journeys, arquitectura, medida y revisión).
