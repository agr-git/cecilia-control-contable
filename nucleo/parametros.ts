import { fechaLarga } from "./calendario";
import type { Rol } from "./permisos";

// Parámetros con vigencia: cómo se nombran en pantalla, cuál rige en una fecha y qué se acepta al agregar uno.
// Un parámetro no se edita ni se borra (la base lo impide): el contador agrega un valor con fecha de inicio, y
// cada motor toma el que rige en la fecha del documento. Funciones puras.

const NOMBRES: Record<string, string> = {
  "wo.prefijo.causacion_dian": "Prefijo de las compras que World Office causa desde la DIAN",
  "wo.prefijo.gastos_bancarios": "Prefijo de las notas de gastos bancarios de la conciliación de World Office",
  "nomina.salario_minimo": "Salario mínimo mensual",
  "nomina.auxilio_transporte": "Auxilio de transporte",
  "nomina.auxilio_transporte.tope": "Tope del auxilio de transporte, en salarios mínimos",
  "nomina.divisor_horas_mes": "Divisor de horas del mes",
  "nomina.inicio_jornada_nocturna": "Inicio de la jornada nocturna",
  "nomina.recargo_nocturno": "Recargo nocturno",
  "nomina.hora_extra_diurna": "Recargo de la hora extra diurna",
  "nomina.hora_extra_nocturna": "Recargo de la hora extra nocturna",
  "nomina.recargo_dominical_festivo": "Recargo dominical y festivo",
  "nomina.hora_extra_diurna_dominical_festiva": "Recargo de la hora extra diurna en domingo o festivo",
  "nomina.hora_extra_nocturna_dominical_festiva": "Recargo de la hora extra nocturna en domingo o festivo",
  "nomina.salud_empleado": "Salud, aporte del empleado",
  "nomina.pension_empleado": "Pensión, aporte del empleado",
  "nomina.pension_empleador": "Pensión, aporte del empleador",
  "nomina.salud_empleador": "Salud, aporte del empleador",
  "nomina.sena": "SENA",
  "nomina.icbf": "ICBF",
  "nomina.exoneracion_salud_sena_icbf": "Exoneración de salud, SENA e ICBF del empleador",
  "nomina.riesgos_laborales": "Riesgos laborales",
  "nomina.caja_compensacion": "Caja de compensación",
  "nomina.cesantias": "Cesantías",
  "nomina.intereses_cesantias": "Intereses sobre cesantías, anual",
  "nomina.prima_servicios": "Prima de servicios",
  "nomina.vacaciones": "Vacaciones",
  "tratamiento_iva_compras": "Tratamiento del IVA de las compras",
  "retefuente.compras.tarifa": "Retención en la fuente por compras, tarifa",
  "retefuente.compras.base_minima": "Retención en la fuente por compras, base mínima",
  "retefuente.servicios.tarifa": "Retención en la fuente por servicios, tarifa",
  "retefuente.servicios.base_minima": "Retención en la fuente por servicios, base mínima",
  "impoconsumo.tarifa": "Impuesto al consumo, tarifa",
  "ica.avisos_tableros.tarifa": "Avisos y tableros, sobre el ICA de la sede con aviso",
  "impuestos.regimen_ventas": "Con qué impuesto vende la empresa (impoconsumo o iva)",
  "cruce.ventana_dias": "Ventana de días para cruzar por valor",
  "cruce.tolerancia": "Tolerancia de un cruce",
  "datafono.comision": "Comisión del datáfono",
  "datafono.retefuente": "Retención en la fuente del datáfono",
  "datafono.reteica": "Retención de ICA del datáfono",
  "tercero.banco": "Tercero de las notas bancarias",
  "tercero.datafono": "Tercero de las liquidaciones de datáfono",
  "tarjeta.centro_costo": "Centro de costo de la tarjeta de crédito de la empresa",
  "tercero.empresa": "Tercero de la propia empresa",
  "inventarios.tolerancia": "Tolerancia de inventarios",
  "inventarios.tolerancia.empaque": "Tolerancia de los empaques",
  "inventarios.aseo.rango": "Rango del consumo de aseo",
  "planeacion.dias_cobertura": "Días de cobertura de la sugerencia de compra",
  "planeacion.dias_minimo": "Días de existencia mínima",
  "redondeo.modo": "Modo de redondeo",
  "redondeo.multiplo": "Múltiplo de redondeo",
  "compras.tolerancia_precio": "Tolerancia del precio de una compra",
  "compras.tolerancia_cantidad": "Tolerancia de la cantidad de una compra",
  "compras.recibo_dias": "Días para que la sede confirme lo que llegó de una compra a crédito",
  "compras.formas_pago_contado": "Formas de pago de contado (no piden recibo del bien)",
  "compras.no_llego_dias": "Días que espera una factura del buzón antes de «No llegó a World Office»",
  // R5: soportes que no son factura electrónica
  "soportes.codigo_documento_soporte": "Código del documento soporte en World Office",
  "soportes.cuenta_caja_menor": "Cuenta de la caja menor",
  "soportes.cuenta_por_pagar": "Cuenta por pagar de un gasto con recibo",
  "soportes.cuenta_proveedores": "Cuenta del proveedor en el documento soporte",
  "soportes.tarifas_iva": "Tarifas de IVA para validar un soporte",
  "soportes.tolerancia": "Tolerancia de redondeo al validar un soporte",
  "compras.soporte_recordar_dias": "Días para recordar una factura electrónica pedida al proveedor",
};

const humanizar = (clave: string): string => {
  const texto = clave.replace(/[._]/g, " ").trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

export function nombreDeParametro(clave: string): string {
  const propio = NOMBRES[clave];
  if (propio) return propio;
  const ica = /^ica\.tarifa\.(\d+)$/.exec(clave);
  if (ica) return `Tarifa de ICA del municipio ${ica[1] ?? ""}`;
  const tolerancia = /^inventarios\.tolerancia\.(.+)$/.exec(clave);
  if (tolerancia) return `Tolerancia de inventarios del producto ${tolerancia[1] ?? ""}`;
  if (clave.startsWith("cuenta.")) return `Cuenta: ${clave.slice("cuenta.".length).replace(/[._]/g, " ")}`;
  return humanizar(clave);
}

// Una fracción exacta como decimal con coma, sin ceros de sobra. Solo para mostrar: nunca punto flotante.
export function decimalDe(numerador: bigint, denominador: bigint): string {
  const entero = numerador / denominador;
  let resto = numerador % denominador;
  let decimales = "";
  for (let k = 0; k < 6 && resto !== 0n; k += 1) {
    resto *= 10n;
    decimales += (resto / denominador).toString();
    resto %= denominador;
  }
  return decimales === "" ? entero.toString() : `${entero.toString()},${decimales}`;
}

// «0.0833» → «8,33 %»; «0.01044» → «1,044 %». Si no es un decimal simple, devuelve el texto tal cual.
export function porCiento(decimal: string): string {
  const partes = /^(\d+)(?:\.(\d+))?$/.exec(decimal);
  if (!partes) return decimal;
  const fraccion = partes[2] ?? "";
  return `${decimalDe(BigInt(`${partes[1] ?? "0"}${fraccion}`) * 100n, 10n ** BigInt(fraccion.length))} %`;
}

// Un valor guardado, como se lee en pantalla según su unidad.
export function valorEnPantalla(valor: string, unidad: string): string {
  if (unidad === "pesos" && /^\d+$/.test(valor)) return `$ ${valor.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
  if (unidad === "tasa") return `${valor} (${porCiento(valor)})`;
  if (unidad === "centavos" && /^\d+$/.test(valor)) return `${valor} centavos`;
  if (unidad === "dias" || unidad === "horas") return `${valor} ${unidad === "dias" ? "días" : "horas"}`;
  if (unidad === "salarios_minimos") return `${valor} salarios mínimos`;
  if (unidad === "documentos") return `${valor} documentos`;
  if (unidad === "meses") return `${valor} meses`;
  return valor;
}

// Rige la fila de mayor fecha de inicio que no pase del día. La misma regla de motores/lectura.ts.
export function queRige<T extends { clave: string; vigente_desde: string }>(filas: readonly T[], clave: string, fecha: string): T | undefined {
  let vigente: T | undefined;
  for (const fila of filas) {
    const desde = fila.vigente_desde.slice(0, 10);
    if (fila.clave !== clave || desde > fecha) continue;
    if (!vigente || desde > vigente.vigente_desde.slice(0, 10)) vigente = fila;
  }
  return vigente;
}

// Una clave que todavía no existe solo se abre para lo que nace con una sede o un producto: la tarifa de ICA de
// un municipio (código DANE de cinco dígitos) y la tolerancia de inventarios de un producto. Así un error de
// digitación no crea un parámetro que ningún motor lee.
export function unidadDeClaveNueva(clave: string): string | null {
  if (/^ica\.tarifa\.\d{5}$/.test(clave)) return "tasa";
  if (/^inventarios\.tolerancia\.[A-Za-z0-9-]{1,20}$/.test(clave)) return "tasa";
  // Encargo del 29/11/2026: los prefijos que la empresa configuró en World Office (docs/contrato-wo.md). Opcionales.
  if (clave === "wo.prefijo.causacion_dian" || clave === "wo.prefijo.gastos_bancarios") return "texto";
  return null;
}

// Las tarifas que pueden pasar del 100 %.
const TARIFAS_DE_MAS_DE_UNO: ReadonlySet<string> = new Set(["nomina.hora_extra_diurna_dominical_festiva", "nomina.hora_extra_nocturna_dominical_festiva"]);

// Los parámetros de texto que solo admiten ciertos valores.
const LISTAS: Record<string, readonly string[]> = {
  "nomina.exoneracion_salud_sena_icbf": ["si", "no"],
  "tratamiento_iva_compras": ["mayor_valor", "descontable"],
  "redondeo.modo": ["mitad_arriba", "hacia_abajo", "hacia_arriba"],
};

const esFecha = (texto: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(texto) && !Number.isNaN(Date.parse(`${texto}T00:00:00Z`)) && new Date(`${texto}T00:00:00Z`).toISOString().slice(0, 10) === texto;

export interface VigenciaNueva {
  clave: string;
  unidad: string;
  valor: string;
  vigente_desde: string;
  fuente: string;
}

// Revisa una vigencia nueva y devuelve el valor como se guarda: texto, con punto decimal y sin puntos de miles.
export function validarVigencia(nueva: VigenciaNueva): { ok: true; valor: string } | { ok: false; mensaje: string } {
  const escrito = nueva.valor.trim();
  if (!esFecha(nueva.vigente_desde)) return { ok: false, mensaje: "Elige la fecha desde la que rige el valor." };
  if (nueva.fuente.trim().length < 5) return { ok: false, mensaje: "Escribe la norma o la fuente que respalda el valor: decreto, ley, acuerdo municipal o decisión de la empresa." };
  if (escrito === "") return { ok: false, mensaje: "Escribe el valor." };

  switch (nueva.unidad) {
    case "tasa": {
      const valor = escrito.replace(",", ".");
      if (!/^\d+(\.\d+)?$/.test(valor)) return { ok: false, mensaje: "Una tarifa se escribe como decimal, por ejemplo 0.009 para el 9 por mil o 0.04 para el 4 %." };
      const [entero = "0", fraccion = ""] = valor.split(".");
      // R37: la extra en domingo o festivo suma la extra y el dominical, y pasa del 100 % (1.15 es el 115 %).
      const tope = TARIFAS_DE_MAS_DE_UNO.has(nueva.clave) ? 3n : 1n;
      if (BigInt(entero) > tope || (BigInt(entero) === tope && /[1-9]/.test(fraccion))) {
        return { ok: false, mensaje: tope === 1n ? "Una tarifa se escribe como decimal entre 0 y 1: 0.04 es el 4 %." : "Esta tarifa se escribe como decimal entre 0 y 3: 1.15 es el 115 %." };
      }
      return { ok: true, valor };
    }
    case "pesos":
    case "centavos":
    case "dias":
    case "horas":
    case "documentos":
    case "meses":
    case "salarios_minimos": {
      const valor = /^\d{1,3}(\.\d{3})+$/.test(escrito) ? escrito.replace(/\./g, "") : escrito;
      if (!/^\d+$/.test(valor)) return { ok: false, mensaje: "Ese valor es un número entero, sin decimales: por ejemplo 1750905." };
      return { ok: true, valor: BigInt(valor).toString() };
    }
    case "hora":
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(escrito)) return { ok: false, mensaje: "Una hora se escribe como HH:MM, en 24 horas: por ejemplo 19:00." };
      return { ok: true, valor: escrito };
    case "cuenta":
      if (!/^\d{4,10}$/.test(escrito)) return { ok: false, mensaje: "Una cuenta es el código del catálogo, solo con números." };
      return { ok: true, valor: escrito };
    default: {
      const lista = LISTAS[nueva.clave];
      if (lista && !lista.includes(escrito)) return { ok: false, mensaje: `Ese parámetro solo admite: ${lista.join(", ")}.` };
      if (escrito.length > 200) return { ok: false, mensaje: "El valor es demasiado largo." };
      return { ok: true, valor: escrito };
    }
  }
}

// R54 · Parámetros por grupos (regla 8; maquetas/limpieza/_partes/80-parametros.js). A la vista, las decisiones de la
// empresa en sus grupos; lo que fija la norma o el plan de cuentas, en «Ver los fijos». Cada clave cae en un grupo y
// solo en uno: el primero de la tabla que la incluye. Los nombres son los de la maqueta [S].
export interface GrupoDeParametros {
  nombre: string;
  /** «decision»: a la vista; «fijo»: en «Ver los fijos». */
  zona: "decision" | "fijo";
  incluye: (clave: string) => boolean;
}

// Impuestos y retenciones: la tarifa la pone la norma o el municipio. D182 [S]: la retención de ICA en compras
// (reteica.*) va aquí; antes de R54 caía en «Operación» porque el patrón no la nombraba.
const ES_IMPUESTO = (c: string): boolean => /^(ica|reteica|impoconsumo|retefuente|datafono)\./.test(c) || c === "tratamiento_iva_compras";

export const GRUPOS_FIJOS: readonly GrupoDeParametros[] = [
  { nombre: "Nómina", zona: "fijo", incluye: (c) => c.startsWith("nomina.") },
  { nombre: "Impuestos y retenciones", zona: "fijo", incluye: ES_IMPUESTO },
  { nombre: "Cuentas contables", zona: "fijo", incluye: (c) => c.startsWith("cuenta.") },
];

const ES_FIJO = (c: string): boolean => GRUPOS_FIJOS.some((g) => g.incluye(c));
const decision = (nombre: string, patron: RegExp): GrupoDeParametros => ({ nombre, zona: "decision", incluye: (c) => !ES_FIJO(c) && patron.test(c) });

// Los siete de la maqueta, y dos que la maqueta no trae porque sus claves no estaban en su lista [S]: «Ventas y caja»
// (el código del punto de venta, los medios de pago y la tolerancia de la caja) y «Otras decisiones», que recoge una
// clave que ningún grupo nombra (no sale con lo sembrado).
const GRUPOS_CON_NOMBRE: readonly GrupoDeParametros[] = [
  decision("Compras", /^(compras|buzon)\./),
  decision("Soportes en papel", /^soportes\./),
  decision("Conciliación", /^cruce\./),
  decision("Inventarios", /^inventarios\./),
  decision("Planeación de compras", /^planeacion\./),
  decision("Redondeo", /^redondeo\./),
  decision("Terceros y World Office", /^(tercero|tarjeta|wo|impuestos)\./),
  decision("Ventas y caja", /^(ventas|caja)\./),
];

export const GRUPOS_DE_DECISIONES: readonly GrupoDeParametros[] = [
  ...GRUPOS_CON_NOMBRE,
  { nombre: "Otras decisiones", zona: "decision", incluye: (c) => !ES_FIJO(c) && !GRUPOS_CON_NOMBRE.some((g) => g.incluye(c)) },
];

export function grupoDeParametro(clave: string): GrupoDeParametros {
  const grupo = [...GRUPOS_DE_DECISIONES, ...GRUPOS_FIJOS].find((g) => g.incluye(clave));
  // «Otras decisiones» recoge todo lo que no es fijo: siempre hay uno.
  return grupo ?? (GRUPOS_DE_DECISIONES[GRUPOS_DE_DECISIONES.length - 1] as GrupoDeParametros);
}

export const esDecisionDeLaEmpresa = (clave: string): boolean => grupoDeParametro(clave).zona === "decision";

// L1 y D174 [S]: la dueña cambia solo las decisiones de la empresa; el contador agrega cualquier valor. La lista se
// acorta en la pantalla; quién puede agregar lo dice la base (contador y dueña), igual que antes.
export function clavesDelFormulario(claves: readonly string[], rol: Rol): string[] {
  if (rol === "contador") return [...claves];
  if (rol === "dueno") return claves.filter(esDecisionDeLaEmpresa);
  return [];
}

export interface VigenciaGuardada {
  id: string;
  clave: string;
  valor: string;
  unidad: string;
  vigente_desde: string;
  fuente: string;
  estado: string;
}

// Cómo va una vigencia frente a hoy: rige, regirá o fue reemplazada (la misma frase de antes de R54).
export function situacionDeVigencia<T extends VigenciaGuardada>(filas: readonly T[], fila: T, dia: string): string {
  if (fila.vigente_desde > dia) return `Regirá desde el ${fechaLarga(fila.vigente_desde)}`;
  return queRige(filas, fila.clave, dia)?.id === fila.id ? "Rige hoy" : "Reemplazado por uno posterior";
}

/** Una fila por parámetro, en el orden de llegada: la que rige hoy o, si ninguna rige todavía, la primera que regirá. */
export function unaFilaPorParametro<T extends VigenciaGuardada>(filas: readonly T[], dia: string): T[] {
  const claves = [...new Set(filas.map((f) => f.clave))];
  return claves.map((clave) => {
    const rige = queRige(filas, clave, dia);
    if (rige) return rige;
    return filas.filter((f) => f.clave === clave).sort((a, b) => (a.vigente_desde < b.vigente_desde ? -1 : 1))[0] as T;
  });
}

/** El panel de un parámetro: la vigencia que rige hoy y las demás, de la más nueva a la más vieja. */
export function historiaDeParametro<T extends VigenciaGuardada>(filas: readonly T[], clave: string, dia: string): { rige: T | undefined; otras: { fila: T; situacion: string }[] } {
  const rige = queRige(filas, clave, dia);
  const otras = filas
    .filter((f) => f.clave === clave && f !== rige)
    .sort((a, b) => (a.vigente_desde < b.vigente_desde ? 1 : -1))
    .map((fila) => ({ fila, situacion: situacionDeVigencia(filas, fila, dia) }));
  return { rige, otras };
}

/** El valor en la fila: una tarifa, solo en por ciento; lo demás, como en el panel. */
export const valorCorto = (valor: string, unidad: string): string => (unidad === "tasa" ? porCiento(valor) : valorEnPantalla(valor, unidad));

/** Lo que el buscador compara: minúsculas y sin tildes (la página lo pone en cada fila y el buscador en lo escrito). */
export const normalizarBusqueda = (t: string): string =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
