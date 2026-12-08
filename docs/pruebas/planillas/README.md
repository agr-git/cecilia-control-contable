# Planillas PILA de octubre de 2026

Archivos de carga ficticios, uno por sede, en el formato reducido de la planilla PILA (D119 [S]; columnas en `motores/nomina/pila.ts`). Salen de la nómina sembrada de octubre de 2026: cada fila es lo que la plataforma calcula de la persona, con el redondeo de la PILA.

Centro y Circunvalar cuadran con la nómina. Cable trae dos diferencias a propósito:

- IBC menor: Gloria Patiño (1000000007), la cocinera, con IBC de $ 2.223.333 (solo el sueldo) en pensión, salud, riesgos y caja; la nómina calcula $ 2.337.785, con $ 114.452 de extras y recargos.
- Falta: Elkin Montoya (1000000010), la última persona de la nómina de Cable, no está en la planilla; la nómina calcula un IBC de $ 1.965.143.

Se cargan como el contador, en Nómina, «Seguridad social», uno por sede.

`pnpm planilla` o `pnpm demo` los vuelven a escribir igual; `simulador/planilla-pila.test.ts` comprueba que no se desvíen de lo que genera `simulador/planilla-pila.ts`.
