# 0002 · El alcance se mantiene

Fecha: 17 de noviembre de 2026, 10:13 p. m. Decidió: Alejo. Estado: vigente.

## Contexto

La decisión 0001 recortó el producto para entregar en un día: módulos delgados, modelo de lenguaje fuera, seis preguntas de aceptación aplazadas y un orden de corte. Alejo la revisó y la descartó.

## Decisión

Se construye el alcance completo de la tabla «Alcance» de `docs/prd.md` y rigen las treinta y cuatro preguntas de aceptación. No hay orden de corte: ningún módulo se muestra como plan si el PRD lo muestra funcionando. Solo Alejo puede recortar.

## Qué vuelve

- Profundidad del PRD por módulo: compras e inventarios a fondo; egresos, nómina, planeación, conciliación e impuestos a profundidad media; migración como plan más prototipo del archivo histórico con control de saldos.
- Nota crédito, anticipos, liquidación de datáfonos, retenciones e impuesto al consumo en el módulo 7.
- Modelo de lenguaje: sugiere identificadores del catálogo y redacta el resumen semanal.
- Política de aprobación automática, corrección que se vuelve regla y vista como otro rol.
- Estados `incierto` y `reversado`, verificación antes de reintentar y vigilancia de divergencia.
- Primer uso guiado por rol, resumen semanal y comentarios por documento.

## Qué sigue de 0001

La forma de trabajar: un solo entorno (`pruebas`), la rama `v1` con un PR hacia `main`, las puertas en la base, el orden que pone primero lo que más pesa en la rúbrica y los topes de tiempo por bloque. Un tope vencido ya no autoriza recortar: el agente para, informa y Alejo decide.

## Consecuencias

- Son once bloques, B0 a B10, en `docs/handoff.md`. La estimación sube a unas veinte horas de agente; para que quepa en el plazo, B4 a B9 corren en sesiones paralelas.
- Se agrega `ANTHROPIC_API_KEY` a `.env.local`, que pone Alejo.
- Nómina e ICA conservan el aviso de cálculo sin validar por un contador: el alcance completo no cambia que nadie los validó.
