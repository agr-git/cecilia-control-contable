# 0008 · Evolución de color: un matiz de marca para la estructura

Fecha: 23 de noviembre de 2026. Estado: **aceptada**. Propuesta por Martina el 23/11/2026 (borrador, D84 y B62); aprobada por Alejo el mismo día: «Mucho mejor la propuesta» y, al recorrer B62, «Aprobado» (D84 respondida); confirmada al aprobar las maquetas de los cuatro roles hacia las 16:15 (hora de Colombia, commit `7fa25fd`). La registra Sara.

**Esta decisión modifica la 0003** («sobria, tipo herramienta fintech, neutro limpio, un solo color de acento y color solo para estados»). La navegación la modifica la 0007.

## Contexto

La 0003 (20 y 21/11/2026) fijó «sobria, tipo herramienta fintech, neutro limpio, un solo color de acento y color solo para estados». El 23/11/2026, al responder D74, Alejo pidió «algo de color tomando algunas referencias de branding para que no sea tan plano». Seis matices ya tienen significado: índigo (la acción y «Por revisar»), ámbar, rojo, verde, ciruela y gris.

## Decisión

1. **La acción sigue siendo el único acento**: índigo, en el botón principal, la selección y el foco sobre fondos claros.
2. **Los seis matices de estado quedan reservados** y no cambian; cada estado sigue con color, icono y palabra.
3. **Un matiz de marca, petróleo** (`oklch(0.41 0.068 215)` = #0D5361), con su tinte (#E9F7FB) y su tinte 2 (#D4EDF4), colorea **solo la estructura**: la barra lateral y el cajón, y la identidad del ingreso (texto y foco blancos); el título y la franja de cada bloque; y el fondo de la aplicación, con los bloques en blanco encima.
4. **Nunca** en un estado, en un botón, por módulo, por sede ni en un gráfico. El tono medio de marca no se usa. «Te toca a ti» conserva el tinte de la acción: es una decisión, no estructura.
5. El borde de un bloque de marca es decorativo (1,61:1); un bloque se separa por espacio y por su franja.
6. En la barra, la entrada activa lleva, además de su fondo (#1D6878, 1,36:1 contra la barra), una raya blanca a la izquierda y letra más gruesa; el foco es blanco sobre la barra.

## Qué revoca de la 0003

- «Color solo para estados» pasa a «**color de estado** solo para estados; la marca colorea la estructura».
- «Un solo color de acento» se conserva para la acción.
- `DESIGN.md`, «Colors» y «Do's and Don'ts» («Don't: color decorativo»; «el índigo no decora») se reescriben con la regla de arriba.

## Evidencia

`docs/diseno/rebuild/decisiones.md`, DR-12 (referencias de GOV.UK, Wise, Bancolombia y Nubank, ninguna copiada; tabla de pares medidos con la fórmula de WCAG 2.x); `docs/diseno/rebuild/investigacion/d-telefono-accesibilidad-color.md` (I-D17 a I-D22). Con deuteranopia, el peor par entre la marca y un estado es 10,75, mejor que el peor par que ya existía (índigo contra ciruela, 8,13). Lado a lado con C en la maqueta (página «Color»).

## Cómo se construye

Bloque R13 (después del marco, R12): tokens nuevos en `app/globals.css` (`--marca`, `--marca-foreground`, `--marca-tinte`, `--marca-tinte-2`, `--marca-borde`), ninguno en lugar de `--primary`, `--ring` ni `--revisar`; `DESIGN.md` reescrito y `npx @google/design.md lint` en verde; capturas nuevas de las pantallas tocadas. Riesgo anotado para la construcción (`revision.md`, sección 2, punto 7): con deuteranopia, «En World Office» y «Devuelto» se parecen en las dos paletas; los salva el icono y la palabra, y R13 evalúa un fondo distinto para «Devuelto».
