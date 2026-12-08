# La prueba de la migración con datos ficticios

R43, 29/11/2026, Sara, sin supervisión. Brief: módulo 8 (filas 8a y 8b) y criterio 6.6. Qué se corrió, qué cuadró, qué no y por qué, y hasta dónde respalda el plan de `docs/migracion/plan.md`. **Todo lo de aquí es con datos inventados**: no hay datos de Cecilia ni de World Office. Lo que falta para probarlo de verdad está al final (prueba C11).

## Lo que se corrió

1. **La exportación de prueba**: `ENTORNO=pruebas pnpm migracion:exportar` escribe en `docs/pruebas/migracion/` cuatro archivos con las columnas de «El contrato del archivo de carga» de `docs/migracion/formatos-world-office.md` (R23), cada uno con una primera línea que dice que es ficticio, y un README con las diferencias sembradas. Salen de la historia del demo (el simulador con la semilla de la siembra) y son deterministas: dos corridas dan los mismos bytes (`simulador/historico.test.ts`).
   - `movimiento.csv`: el libro auxiliar de enero de 2024 a septiembre de 2026, 2.168 renglones, 1.084 documentos de ocho tipos y prefijos (compras, egresos, ventas de tres sedes, costo de ventas, saldos iniciales del escritorio y nómina). Es el mismo `public/ejemplos/historico-movimiento.csv` que se descarga en Migración.
   - `saldos-al-corte.csv` y `partidas-abiertas.csv`: el balance de prueba del escritorio y las seis facturas abiertas al 30/09/2026 (los que la siembra ya traía desde R42).
   - `saldos-iniciales-nube.csv`: los saldos con que World Office Cloud arranca al 30/09/2026 (el documento SI), 42 filas por cuenta, tercero y centro de costo, con las columnas del archivo de saldos de R23. Es el mismo `public/ejemplos/saldos-iniciales-nube.csv`.
   - La tarea pedía «catorce meses más un año anterior simulado»; la historia del demo ya tenía 33 meses (desde R25), y se dejó así [S]: más meses, más documentos para contar, dentro del freno de volumen de R42 (unos 20.000 renglones por archivo).
2. **La carga**, por el mismo camino que usa el contador en Migración: «Cargar al histórico» con el movimiento (R42, por lotes de 250 documentos) y con «Saldos iniciales de la nube» (R43; la migración 152 los guarda en la tabla `saldos_iniciales_nube` de R25, y un archivo nuevo del mismo corte reemplaza al anterior [S]).
3. **El cuadre** (`nucleo/historico.ts`, `cuadreContraLaNube`; en pantalla, «Cuadre» en Migración):
   - por cuenta y tercero, el saldo del histórico hasta el corte (sin anulados) contra el saldo inicial de la nube (sumando sus centros de costo);
   - por tipo y mes, cuántos documentos hay, y si la numeración de cada tipo y prefijo tiene huecos;
   - cada diferencia con su razón probable, de tres formas que se reconocen solas (el tercero con otro NIT, la cuenta reclasificada y el documento que falta); lo que no se parece a ninguna queda «sin explicar», a la vista.

Las pruebas que lo corren: `simulador/historico.test.ts` y `nucleo/historico.test.ts` sin base (A182), `tests/migracion-cuadre.test.ts` contra la base, de punta a punta (A183), y en la pantalla `tests/recorrido-contador.test.ts`, `tests/recorrido-robustez.test.ts` y el paso 24 del recorrido del demo (A184).

## Lo que cuadró y lo que no

De 18 parejas de cuenta y tercero, **10 cuadran** y 8 no. Las 8 son las tres diferencias sembradas a propósito, y el cuadre las encuentra todas, con su razón, **y ninguna más**:

| Diferencia sembrada | Lo que dice «Cuadre» | Por qué lo reconoce |
| --- | --- | --- |
| Un egreso que no se exportó: el CE 658 del 28/06/2025, pago de $ 13.686.000 a Graneros del Ruiz (NIT 900100003) en Cable | «Falta en el histórico un documento: CE 658, de junio de 2025». La numeración de los egresos salta del CE 657 al CE 659; lo que no cuadra en las cuentas 111005 y 220505 se compensa entre ellas como un documento entero | El conteo por tipo encuentra el hueco, y las dos diferencias que quedan suman cero |
| Un tercero con otro NIT: en la nube, Bebidas del Eje S.A.S. quedó con 9001000074, su NIT (900100007) con el dígito de verificación pegado | «Bebidas del Eje S.A.S. está en la nube con el NIT 9001000074», en las cuentas 143510 y 220505; «probablemente el dígito de verificación, que no va en el número» | En la misma cuenta, el saldo del NIT que la nube no tiene es igual al del NIT que el histórico no tiene; el de la nube es el otro con un dígito más |
| Una cuenta reclasificada: en la nube, los sueldos (510506) quedaron en horas extra y recargos (510515) | «La cuenta 510506 está en la nube como 510515» | El saldo de una cuenta que la nube no tiene está, igual y sin tercero, en una cuenta que el histórico no tiene |

Por tipo y mes: los ocho tipos y prefijos suman los 1.084 documentos; solo los egresos tienen un hueco. El control de saldos de R42 (el movimiento contra el balance del escritorio, por cuenta) sigue mostrando su diferencia de siempre, la cuenta 143505 con 250.000 pesos de más; es otro control, y no cuenta entre las tres.

Además, en la base: la auxiliar y una sede no cargan ni leen los saldos de la nube; la función de guardar no las deja ni con la carga del contador (42501) y no acepta una carga que no sea de la nube (CC028); un archivo con dos fechas de corte no entra; cargar otra vez el mismo corte reemplaza, no suma.

## En qué medida respalda el plan

**Respalda**, con datos ficticios:

- Que el contrato de R23 alcanza para los tres cuadres de la parte 4 del plan: débitos y créditos por documento (al cargar, R42), saldo por cuenta y tercero contra la nube, y conteo por tipo y mes.
- Que la plataforma separa lo que cuadra de lo que no y no esconde nada: cada diferencia sale con su cuenta, su tercero, los dos valores y la diferencia.
- Que las tres causas más probables de un descuadre al migrar (un documento que no vino, un tercero creado con otro número, una cuenta movida) se reconocen solas y se dicen en palabras que un contador entiende sin abrir el código.
- Que cargar es repetible: el movimiento no se duplica (R42) y los saldos de la nube se reemplazan por corte.
- Que el volumen de 33 meses de tres sedes no satura la base (R42 lo midió: 3,4 s para 1.085 documentos).

**No respalda**, porque nadie ha visto los datos reales:

- **Las columnas reales.** Ni la exportación del escritorio de Cecilia ni lo que World Office cargue en la nube se han visto (D124, D134). Si el auxiliar sale con subtotales, sin prefijo o sin documento cruce, hace falta el traductor que el plan ya prevé, y este cuadre no dice nada de él.
- **Que la nube entregue sus saldos como archivo.** Aquí los saldos iniciales llegan con las columnas del archivo de saldos de R23, que son las de la plantilla de saldos iniciales de World Office; que World Office entregue lo que cargó, o que se pueda sacar de Cloud al corte, es supuesto [S] (D134).
- **Diferencias que no tengan estas formas.** Un descuadre real puede mezclar causas (un tercero con otro NIT y además un valor distinto), y entonces no se empareja: queda «sin explicar». La prueba solo muestra que las tres formas limpias se reconocen y que lo demás se ve.
- **El conteo contra el escritorio.** El conteo por tipo y mes encuentra huecos en la numeración del propio archivo; no se compara con el informe de auditoría de documentos del escritorio, cuyas columnas no son públicas. Un documento que falte al final de una numeración, o en un tipo sin número, no deja hueco.
- **El centro de costo y el vencimiento.** El cuadre suma los centros de costo de la nube por cuenta y tercero; no compara sede por sede ni las edades.
- **Las partidas abiertas contra el saldo del proveedor.** El plan pide que la suma de las partidas de cada tercero dé su saldo en la 2205; no se construyó en R43 (la tarea no lo pedía) [S].
- **La firma.** El visto bueno es del contador de Cecilia y de Aztec (plan, parte 6). Esta prueba no reemplaza ninguna de las dos.

## Lo que falta para probarlo con la exportación real (C11)

Prueba **C11** en `docs/pruebas.md`: con la exportación real del escritorio de Cecilia (el libro auxiliar de un año, el balance de prueba por tercero y el 30-60-90 de proveedores) y los saldos que World Office cargue en la nube:

1. Pasar cada archivo al contrato de R23 y anotar las columnas que no vinieron (D124).
2. Cargar el movimiento y ver qué documentos no entran y por qué.
3. Cargar los saldos de la nube y leer «Cuadre»: cuántas cuentas y terceros cuadran, qué diferencias salen y si la razón probable es la de verdad, según el contador de Cecilia.
4. Contar los documentos por tipo y mes contra el informe de auditoría de documentos del escritorio.

Espera: la exportación de Cecilia (D124), la respuesta de World Office sobre qué migra y cómo entrega los saldos (D134) y la decisión de D164 (si una exportación corregida reemplaza lo cargado).
