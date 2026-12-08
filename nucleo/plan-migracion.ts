// El plan de migración (módulo 8), en lenguaje llano. Desde R23 dice lo mismo que docs/migracion/plan.md: los seis
// pasos en su orden, quién hace cada uno y quién da el visto bueno; sin plazos (Alejo, 05/12/2026: no se muestran ni
// se prometen por ahora). Es un plan y lo dice: cada paso lleva escrito cómo va. Desde B9, el archivo histórico, el
// control de saldos y las partidas abiertas son un prototipo con datos de prueba en la misma página. Desde R42, el
// archivo histórico está construido: se carga con el contrato de R23 y se consulta desde la base. Desde R43, el
// control de saldos cuadra el histórico contra los saldos iniciales de la nube por cuenta y tercero, y por tipo y mes.
// Lo que no tiene fuente pública es supuesto (docs/migracion/formatos-world-office.md).

export type ComoVa = "Plan" | "Prototipo con datos de prueba" | "Construido con datos de prueba" | "Datos de prueba cargados; la pantalla falta" | "Sin construir";

export interface PasoDeMigracion {
  titulo: string;
  que: string;
  comoVa: ComoVa;
  nota: string;
  quien: string;
}

export const PLAN_DE_MIGRACION: {
  problema: string;
  pasos: PasoDeMigracion[];
  vistoBueno: string[];
  aCargoDeQuienImplemente: string[];
  sinResolver: string[];
} = {
  problema:
    "Al pasar del World Office de escritorio a World Office Cloud, la migración que hace World Office lleva los productos, los terceros y los saldos a una fecha de corte. La historia de documentos del escritorio no pasa. Este plan cubre ese vacío con los informes que se exportan del escritorio: la historia queda en esta plataforma, para consultar, y las facturas que quedaron abiertas siguen cruzando con los pagos.",
  pasos: [
    {
      titulo: "Inventario de lo que pasa y lo que no",
      que: "Una lista, validada con World Office antes del corte, de qué lleva su migración (productos, terceros, plan de cuentas y saldos) y qué se queda en el escritorio (los documentos).",
      comoVa: "Plan",
      nota: "Nadie ha hecho esa lista con World Office. Lo que se sabe sale de su documentación pública y del brief; lo demás es supuesto.",
      quien: "La empresa y su contador, con World Office",
    },
    {
      titulo: "Exportaciones del escritorio",
      que: "Sacar del escritorio, a Excel, el libro auxiliar por cuenta y tercero de cada año (el movimiento contable renglón por renglón), el balance de prueba por tercero a la fecha de corte y la cartera y las cuentas por pagar abiertas, documento por documento.",
      comoVa: "Plan",
      nota: "Las columnas que se piden están en docs/migracion/formatos-world-office.md. Ninguna exportación real se ha visto: las de prueba tienen un formato supuesto, y la carga se ajustará al real el día que la empresa lo entregue.",
      quien: "El contador de la empresa, desde su World Office de escritorio",
    },
    {
      titulo: "Corte",
      que: "Una fecha de corte acordada, al cierre de un mes. World Office lleva a la nube los saldos a esa fecha, y los dos sistemas trabajan en paralelo un tiempo, para comparar, antes de dejar el escritorio.",
      comoVa: "Plan",
      nota: "La fecha la acuerdan la empresa, su contador y World Office. Después del corte no se digita nada nuevo en el escritorio con fecha anterior, o la exportación deja de servir.",
      quien: "World Office migra; la empresa y su contador fijan la fecha",
    },
    {
      titulo: "Archivo histórico",
      que: "Cargar esa historia en la plataforma, solo para consulta, con búsqueda por tercero, documento, fecha y sede, y con los soportes enlazados. No se sube a World Office Cloud: gastaría el cupo de 100 documentos al mes y duplicaría lo migrado.",
      comoVa: "Construido con datos de prueba",
      nota: "Abajo, en esta misma página: «Cargar al histórico» lee la exportación con las columnas acordadas, aparta lo que no cuadra diciendo por qué y guarda el resto por lotes; la búsqueda va por tercero, documento, fechas y sede, y abre cada documento con sus renglones. Se probó con una exportación de prueba de enero de 2024 a septiembre de 2026. Solo se consulta: nada en ella se edita. Los soportes enlazados no están: la exportación de prueba no los trae.",
      quien: "Quien implemente la plataforma",
    },
    {
      titulo: "Control de saldos",
      que: "Tres cuadres antes de dar por buena la migración: débitos y créditos iguales en cada periodo; el saldo final de cada cuenta y tercero en el escritorio igual al saldo inicial en la nube; y el conteo de documentos por tipo y mes. Si hay diferencia, se muestra; no se esconde.",
      comoVa: "Construido con datos de prueba",
      nota: "Abajo, en «Cuadre»: con el movimiento cargado y los saldos iniciales de la nube, compara cuenta y tercero, cuenta los documentos por tipo y mes y dice qué número falta en la numeración. Cada diferencia sale con su razón probable. Se probó con una exportación de prueba que trae tres diferencias a propósito (un egreso que no se exportó, un proveedor con otro NIT en la nube y una cuenta reclasificada), y las encuentra todas. Débitos y créditos se revisan documento por documento al cargar. Ninguna exportación real se ha visto: ni la del escritorio ni los saldos que cargue World Office.",
      quien: "La plataforma calcula; el contador de la empresa revisa",
    },
    {
      titulo: "Partidas abiertas",
      que: "Las facturas que estaban pendientes antes del corte entran como partidas abiertas, para que Egresos y Conciliación bancaria crucen los pagos que lleguen después.",
      comoVa: "Prototipo con datos de prueba",
      nota: "Egresos cruza un pago de octubre con una factura abierta de septiembre del archivo, y Conciliación bancaria concilia ese egreso con el extracto. Abajo se ve cuál partida ya se pagó y cuáles siguen abiertas. Solo para pagos a proveedores: la cartera de clientes no está.",
      quien: "La plataforma, con la cartera y las cuentas por pagar exportadas",
    },
  ],
  vistoBueno: [
    "El contador de Cecilia firma los cuadres: débitos y créditos por periodo, saldos por cuenta y tercero, y conteo por tipo y mes.",
    "Aztec da el visto bueno por el contrato, con los criterios de aceptación que allí se fijen.",
  ],
  aCargoDeQuienImplemente: [
    "Validar con World Office la lista de lo que su migración lleva y lo que no.",
    "Conseguir las exportaciones reales del escritorio y ajustar la lectura a su formato.",
    "Conectar la plataforma con la API real de World Office Cloud: hoy todo lo que se envía llega a una copia de pruebas.",
    "Acordar la fecha de corte y acompañar el periodo en paralelo.",
    "Revisar con un contador las diferencias que muestre el control de saldos antes de dar por buena la migración.",
  ],
  sinResolver: [
    "No se sabe con qué columnas exactas exporta el escritorio de la empresa: nadie de este proyecto lo ha tenido al frente.",
    "No se sabe si World Office lleva también la cartera y las cuentas por pagar abiertas documento por documento, o solo el saldo por tercero.",
    "No está decidido dónde quedan los soportes escaneados de la historia ni quién responde por ellos los años que pide la ley.",
    "No está decidido qué se hace con una diferencia de saldos que nadie logre explicar.",
    "La conexión está planteada sobre la versión 1 de la API de World Office, la que tiene documentación pública abierta. World Office anuncia que esa versión dejará de estar disponible y que lo nuevo debe hacerse sobre la versión 2, sin fecha, y la documentación de la versión 2 pide autenticación: el paso a la versión 2 se hace con la cuenta real, antes de salir a producción. El archivo histórico no depende de la API.",
  ],
};
