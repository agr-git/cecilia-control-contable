# 0004 · «Deshacer» de 5 s sin que nada salga a World Office

Fecha: 21 de noviembre de 2026, sesión de día sin supervisión (fase 3 del rediseño). Estado: vigente. Revisable por Alejo.

## Contexto

Alejo pidió (21/11/2026, decisión 0003, «Fase 3») «Deshacer» de 5 s, sin «¿estás seguro?», al aprobar en la bandeja y al cargar un soporte en Mi sede (método de Alejo). Hasta la fase 2, aprobar dejaba el documento en la cola de salida en el mismo instante, y un envío que alguien oprimiera en ese momento lo sacaba hacia World Office. Lo que ya está en World Office no se deshace: se reversa (B9). Así que «Deshacer» solo es honesto si, mientras corre, lo aprobado no puede salir.

Se consideraron dos formas:

1. **La cola solo toma lo aprobado hace más de N segundos.** El documento entra a la cola al aprobar, y el envío lo salta mientras tanto. Deshacer tendría que sacar una fila de la cola, que hoy no se borra ni se anula, y el número de intento del siguiente envío quedaría corrido (un segundo intento se trata como reenvío en B9).
2. **La aprobación entra a la cola cuando vence la ventana.** El documento queda «aprobado», sin fila en la cola, hasta que la ventana vence. Deshacer es un cambio de estado de vuelta, sin tocar la cola.

## Decisión

La segunda, con la puerta en la base (`supabase/migrations/92_deshacer.sql`):

- **`ciclo_aprobar` recibe una ventana** de 0 a 10 s (`p_deshacer_s`). Con ventana, cada documento guarda su lote, hasta cuándo se puede deshacer y cómo estaban su prefijo y su número. Sin ventana (el demo, las pruebas y la aprobación automática), todo sigue como en B3: entra a la cola enseguida.
- **La cola no recibe lo que está en su ventana.** El disparador de la cola (puerta 5) rechaza con `CC011` cualquier fila de un documento cuya ventana no ha vencido, venga de la función del ciclo o de una escritura directa por la API.
- **Un envío que empieza en la ventana espera a que venza** (unos segundos, con un tope de 11 s) y vuelve a leer lo aprobado: lo que se deshizo mientras tanto ya no está. Así «Enviar» oprimido justo después de aprobar no falla ni deja nada atrás.
- **Deshacer** (`ciclo_deshacer_aprobacion`) devuelve el lote a «Por revisar» exactamente como estaba: sin aprobación, con el prefijo y el número de antes, con la marca «Sugerido» intacta (la base nunca la deja quitar), las sugerencias otra vez sin aceptar y las confirmaciones de sus reglas como estaban. Solo quien aprobó, y solo dentro de la ventana; después, la base responde «Pasaron los 5 segundos: la aprobación ya no se deshace» y la pantalla lo muestra. Lo deshecho por otra llamada al mismo tiempo no da error ni cuenta dos veces.
- **La ventana en la base es de 8 s; la pantalla cuenta 5 desde que aparece el botón.** Los 3 s de más son por la redirección, la carga de la página en el teléfono y el viaje de la petición: un toque en el último segundo visible llega a tiempo (`nucleo/deshacer.ts`). Empezó en 6 s; la crítica de la fase 3 mostró que en un teléfono lento la carga de la página se comía 1 o 2 de esos segundos, y se subió (migración 94).
- **Cargar un soporte**: la carga se retira (`ciclo_retirar_fuente`) si la pide quien la cargó, si nadie la procesó y dentro de los 8 s siguientes (migración 94). Si alguien la procesó antes, la pantalla lo nota (pregunta cada segundo) y quita el botón.
- **Bitácora**: aprobar, deshacer una aprobación y retirar una carga quedan con quién y cuándo.

## Alcance

- Aplica a lo que se aprueba **en la bandeja**: uno («Usar esta cuenta y aprobar»), un lote o los marcados. «Aprobar este documento», en la página del documento, sigue sin ventana: es una decisión hecha con el documento abierto y su prueba (`tests/recorrido-confianza.test.ts`) exige que quede en la cola enseguida. Alejo puede pedir que también la tenga.
- La autorización de la nómina por la dueña no tiene ventana.
- La carga desde la pantalla del módulo recibe el mismo «Deshacer» que la de Mi sede, porque usa la misma acción.

## Consecuencias

- Un documento aprobado en la bandeja se ve «Por enviar a World Office» durante la ventana, sin fila en la cola todavía. `/salida` muestra el cuerpo exacto que saldrá, armado con la misma función que usa la cola (`cuerpoDeDocumento`, en `nucleo/ciclo.ts`): el recorrido de la columna lo exige y lo encontró en la primera corrida.
- Al aprobar en la bandeja con el campo `ventana=1` (solo ese formulario lo lleva) hay ventana; desde el documento y al autorizar la nómina, no.
- WCAG 2.2.1 pide que un límite de tiempo se pueda alargar. Aquí no se alarga: vencida la ventana, lo aprobado se corrige devolviéndolo (si World Office lo devuelve) o reversándolo, y una carga equivocada se le avisa al contador. Queda anotado para Alejo.
- Lo que no rompe: un documento «Sugerido» nunca se aprueba solo; nada entra a la cola sin aprobación (la puerta 5 tiene una condición más, no una menos); el mismo documento no sale dos veces (la cola no tiene filas anuladas ni intentos corridos).
- Pruebas: `tests/deshacer.test.ts` (contra la base) y `nucleo/deshacer.test.ts`.
