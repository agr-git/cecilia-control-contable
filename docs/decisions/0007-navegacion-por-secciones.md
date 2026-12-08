# 0007 · Navegación por secciones, Ajustes en el engranaje y el inicio de cada rol

Fecha: 23 de noviembre de 2026. Estado: **aceptada**. Aprobada por Alejo el 23/11/2026, hacia las 16:15 (hora de Colombia), al recorrer `maquetas/rebuild/rediseno-cuatro-roles.html` («Aprobado. Entonces, si ya tenemos todo el diseño, ya podemos empezar la construcción con Sara»), junto con B57, B58 y B60 a B66 (commit `7fa25fd`). La propuso Martina en `docs/diseno/rebuild/arquitectura.md` (borrador de la fase 2) y la ajustó en la fase 3 (DR-15 a DR-17). La registra Sara el mismo día.

**Modifica la 0003** en lo que toca a la navegación («seis entradas como máximo por rol; lo demás bajo "Más"» y el riel de iconos de 96 px de la dirección C). El color lo modifica la 0008.

## Contexto

En el teléfono, el menú de la dueña está al fondo del inicio (I-C2) y tiene 13 entradas en «Más» (I-A4). El riel de iconos de 96 px no admite secciones con nombre (revisión de la fase 2, H5). Las pantallas que solo le dicen «no» a un rol siguen en su menú (I-A17, I-A27) y el menú no coincide con lo que la base deja abrir (I-C12). Alejo pidió, al revisar la dueña (D77), lo administrativo en un engranaje junto al nombre, abajo de la barra, y los meses agrupados por trimestre.

## Decisión

1. **Barra lateral de 248 px con secciones con título**, cada una de 5 entradas o menos, sin submenús anidados (DR-03). Reemplaza al riel de 96 px y a «Más». Cada rol ve solo lo suyo:
   - **Dueña**: Inicio (con el número de lo que le toca) · «Para revisar»: Cierre por sede, Módulos, Por enviar a World Office, Bitácora, Bandeja · Ayuda.
   - **Contador**: Inicio · «Tu trabajo»: Cierre por sede, Bandeja, Módulos, Nómina, Por enviar a World Office · Bitácora · Ayuda.
   - **Auxiliar contable**: Tu día · «Tu trabajo»: Bandeja, De las sedes, Módulos, Por enviar a World Office · Bitácora · Ayuda. Sin Se aprueba solo ni Parámetros (I-A27).
   - **Colaborador de sede**: Mi sede · «En <sede>»: Lo que cargaste y los módulos que la dueña le dio · Ayuda.
2. **Ajustes, en el bloque de la persona** (abajo de la barra): las iniciales, el nombre, el rol (y la sede del colaborador) y dos botones del mismo tamaño, «Ajustes» (engranaje y palabra) y «Salir» (DR-15). Ajustes muestra solo lo que cada rol administra:
   - **Dueña** · «Lo que decides tú»: Personas y accesos, Se aprueba solo, Abrir una sede, Modelo de lenguaje · «De la empresa»: Parámetros y Migración, para mirar (los mantiene el contador).
   - **Contador** · «Lo que mantienes tú»: Parámetros, Se aprueba solo (propone) y Migración.
   - **Auxiliar contable y colaborador**: no tienen Ajustes; el bloque muestra su nombre, su rol y «Salir».
   La sección «Ayuda y ajustes» desaparece. **Límites** vive dentro de Ayuda («Lo que la plataforma no hace») y conserva su ruta `/limites` (paso 9 del recorrido e «Ir a…»).
3. **En el teléfono, la misma barra en un cajón** (`dialog` modal) que abre el botón de menú, arriba a la izquierda, en todas las pantallas (D73, recomendada). Ajustes reemplaza al menú dentro del cajón, con «Volver al menú». Escape cierra; el foco entra al cajón y vuelve al botón que lo abrió.
4. **«Ir a una pantalla…»** (Ctrl K o Cmd K) arriba a la derecha en todas las pantallas, con lo que el rol puede abrir.
5. **El inicio de cada rol es su trabajo del día**: la dueña, un panel de decisiones («Te toca a ti», sus sedes, «Lo que debes saber»; DR-01, DR-02); el contador, lo que le pasaron, «Necesita atención» agrupado, el cierre y «Esperando a otros» (DR-20); la auxiliar, «Tu día» en cinco pasos (DR-19); el colaborador, Mi sede (DR-18). «Cierre por sede» deja de ser el inicio de la dueña y pasa al menú.
6. **Meses por trimestre** (DR-16): los tres meses del trimestre de trabajo como botones; los trimestres anteriores del año y los años anteriores, agrupados; cualquier mes viejo a dos toques. Lo que es de hoy («Te toca a ti», «Lo que debes saber», «Esperando a otros», la bandeja) no cambia con el mes.
7. **Se conserva** la ruta única de módulo (`/modulos/[clave]`), con su fila para pasar de un módulo a otro; las presentaciones propias de cada módulo (0003) siguen dentro de ella. Ninguna entrada se agrega ni se quita del registro de accesos por rol (`components/marco/navegacion.ts`): se regrupa, y **la guarda de cada ruta en el servidor coincide con el menú** (S15).

## Qué cambia de la 0003

«Navegación: seis entradas como máximo por rol; lo demás bajo "Más"» pasa a «secciones de 5 entradas o menos, todas visibles en escritorio y en el cajón del teléfono; lo administrativo en Ajustes». El riel de iconos de 96 px de C pasa a barra con nombres. Lo demás de la 0003 (pantalla genérica de módulo, palabras en pantalla, textos protegidos, maquetas antes de construir) sigue igual.

## Lo que no decide

- El selector de empresa (D80): una persona, una empresa, en la versión 1; el selector queda como «más adelante».
- El correo automático (D82): la invitación y la contraseña nueva son un enlace que la dueña copia.

## Cómo se construye

Bloques R12 (el marco y el selector de meses) y R16 a R19 (el inicio y el trabajo de cada rol), sobre los datos de R11. Plan: `docs/estado.md`, «Plan de construcción del rediseño». Evidencia: `docs/diseno/rebuild/decisiones.md` (DR-01 a DR-21), `journeys.md`, `revision.md` y la maqueta.
