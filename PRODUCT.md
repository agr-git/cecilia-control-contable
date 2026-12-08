# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Dueña (Cecilia).** Usa el teléfono. Quiere saber en menos de 10 segundos si cada sede cerró el mes, y decidir quién puede hacer qué: dar y quitar accesos, abrir una sede. No necesita entender contabilidad.
- **Contador (Hernán).** Es el usuario de todos los días. Trabaja en escritorio, con teclado, y revisa, corrige y aprueba en lote. Meta: 50 facturas en menos de 5 minutos. Si la bandeja es lenta, el producto fracasa aunque el panel se vea bien.
- **Colaborador de sede.** Usa el teléfono y es poco técnico. Carga facturas, extractos y conteos de inventario de su sede. Meta: cargar un soporte en menos de 1 minuto y ver en qué estado quedó.
- **Jurado del concurso.** Ve el producto una sola vez, en un video de 20 minutos, sin tocar nada. Lo que no se ve en pantalla en pocos segundos no puntúa (docs/prd.md, «Usuarios y trabajos por hacer»).

## Product Purpose

Una capa de control contable sobre World Office para la cadena Restaurantes Cecilia, que tiene tres sedes. Cada hecho contable se convierte en un documento propuesto que explica su razón, pasa por la bandeja del contador y se envía a World Office por una sola cola auditable. Si funciona, la dueña delega sin preguntar por WhatsApp, el contador confía en lo que no revisó y los datos de las sedes llegan a tiempo.

## Positioning

No es un sistema contable nuevo. World Office sigue siendo el libro oficial. La plataforma guarda propuestas, soportes, reglas, aprobaciones y un espejo de los catálogos, y cada documento dice de dónde salió cada valor antes de salir hacia World Office.

## Operating Context

- Los siete módulos (compras, egresos y conciliación, inventarios y planeación, nómina, impuestos, entre otros) comparten una bandeja, una cola de salida y un conector. La interfaz tiene una sola pantalla genérica de módulo, no una pantalla por módulo.
- El panel de la dueña y los formularios del colaborador se diseñan primero para teléfono. La bandeja del contador se diseña primero para teclado.
- El producto se muestra en un video de 20 minutos, con un recorrido de 28 pasos por rol (docs/recorrido.md), sobre una base preparada con `pnpm demo`.
- No hay acceso a la API real de World Office: el conector apunta a un servidor doble, y cada formato va rotulado como verificado, inferido o supuesto (docs/contrato-wo.md, `/limites`).

## Capabilities and Constraints

- Español de Colombia y cifras en pesos colombianos.
- Nada se envía a World Office sin una aprobación registrada.
- El modelo de lenguaje solo sugiere identificadores del catálogo y redacta el resumen semanal. Toda sugerencia va marcada «Sugerido», y un documento así nunca se aprueba solo.
- Nómina e ICA muestran el aviso de cálculo sin validar por un contador. El aviso no se quita.
- Nunca se muestran credenciales, contraseñas, tokens ni llaves.
- Los datos son ficticios.
- Los términos internos no llegan a la pantalla. Se usa la tabla «Palabras en pantalla» de docs/prd.md: «Por revisar», «Necesita atención», «Por enviar a World Office», «En World Office», «Devuelto por World Office», «Se aprueba solo cuando…». La llave de origen no aparece.
- Lo que está fuera del concurso: cotizaciones, facturación de venta, un chat para conversar con la contabilidad y cualquier libro contable propio.

## Brand Commitments

- Tono sobrio, confiable y claro, de herramienta financiera (las referencias de Alejo: Ramp y Linear).
- Lo normal no se anuncia. Solo resalta lo que necesita atención.
- Qué evitar: el aspecto genérico de página hecha por IA, las tarjetas idénticas, los colores decorativos, los muros de texto y los menús largos.

## Evidence on Hand

- La historia de octubre de 2026, ficticia y sembrada: Centro y Cable con casi todo en World Office, Circunvalar atrasada con su lote por revisar, una factura devuelta y la nómina de las tres sedes sin autorizar (`ENTORNO=pruebas pnpm demo`).
- `docs/recorrido.md` (28 pasos por rol) y `docs/aceptacion.md` (34 preguntas de aceptación).
- No hay testimonios, clientes reales, cifras de uso ni logotipo. No se inventan.

## Product Principles

1. Lo que pide atención se ve primero; lo que está bien se queda callado.
2. Cada número explica de dónde salió antes de pedir que se apruebe.
3. Cada rol tiene su ritmo: diez segundos en el teléfono para la dueña, lote y teclado para el contador, un minuto para el colaborador.
4. Lo sugerido, lo supuesto y lo sin validar se dicen siempre, y nunca pasan por hechos.
5. Todo lo que importa se puede mostrar en pantalla en pocos segundos.
