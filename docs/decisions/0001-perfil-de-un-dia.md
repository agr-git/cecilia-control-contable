# 0001 · Perfil de un día

Fecha: 17 de noviembre de 2026. Estado: revocada en lo que toca al alcance por la decisión 0002, el mismo día. Sigue vigente la forma de trabajar.

## Contexto

El PRD y el documento técnico se escribieron para un plazo de tres semanas. El 17 de noviembre el plazo pasó a un día y Alejo quedó solo. Nueve hitos, tres entornos, cuatro capas de pruebas y un PR aprobado por tarea no caben en ese plazo.

## Decisión

Se construye una versión 1 que se puede grabar: ancho sobre una sola columna vertebral. Compras recorre el camino completo y los otros seis módulos operativos entran como motores sencillos que alimentan la misma bandeja y comparten una sola pantalla. El orden lo fijan los bloques B0 a B8 de `docs/handoff.md`.

## Qué se relaja

| Regla del método o del documento técnico | En la versión 1 | Por qué se acepta |
| --- | --- | --- |
| Tres entornos: local, pruebas y producción | Uno solo, pruebas | No hay producción que proteger; el demo se graba sobre pruebas |
| Escáner de secretos y detector de datos personales en integración continua | `.gitignore`, regla de permisos y revisión al cierre de bloque | El repositorio es privado y todos los datos son sembrados |
| Un PR por tarea, aprobado por Alejo | Una rama `v1` y un solo PR, fusionado en dos puntos de control | Un aprobador solo, con un día, no revisa nueve PR |
| Guion y maquetas aprobados antes de construir | El guion es el del PRD y las pantallas son las de `docs/handoff.md` | No hay tiempo para una ronda de maquetas |
| Guías de diseño y auditoría de interfaz | shadcn/ui sin personalizar; pulido en B8 | La rúbrica pesa más los roles y la cobertura |
| Cuatro capas de pruebas | Casos dorados, permisos por rol y un recorrido | Es lo mínimo que sostiene las preguntas de aceptación de la versión 1 |
| Contrato de World Office leído antes de construir | Lectura en paralelo con tope de treinta minutos | El doble puede seguir el contrato supuesto, y cada campo queda rotulado |
| Verificación de estado tras un error de red y vigilancia de divergencia | Aplazadas | El video las explica como plan |
| Modelo de lenguaje para sugerir cuentas | Fuera | Quita una llave, un costo y un componente no determinista del camino crítico |

## Qué no se relaja

- Un documento contable descuadrado no se guarda.
- El dinero va en centavos enteros.
- La llave de origen es única y un reenvío no duplica.
- Nada entra a la cola de salida sin aprobación registrada.
- Un periodo cerrado rechaza documentos, en hora de Bogotá.
- Los permisos por sede y por nómina se hacen cumplir en la base. Si las políticas se atascan más de cuarenta y cinco minutos, pasan a una sola capa de acceso a datos en el servidor y eso se declara en `/limites` y en el video.
- Ningún secreto ni dato real entra al repositorio.
- Todo script que escribe en la base exige `ENTORNO`.
- El código que corre es el que se prueba: el conector es un cliente HTTP real y el simulador vive del lado del servidor.
- Lo no verificado se rotula.

## Consecuencias

- Seis de las treinta y cuatro preguntas de aceptación quedan aplazadas; la lista está en `docs/aceptacion.md`.
- Nómina e ICA se muestran con un aviso de cálculo sin validar.
- Lo aplazado se construye después con las reglas originales del documento técnico. Este perfil no las reemplaza: las suspende.

## Cuándo se revierte

Al entregar la versión 1. La siguiente decisión registra qué se retoma primero.
