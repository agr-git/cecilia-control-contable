// R25 · Modelo de datos y siembra de la v3, parte 2 (tasks/r25-modelo-y-siembra-bancos-impuestos-historico.md):
// los anticipos de la historia, el extracto de la tarjeta de crédito de la empresa, el crédito bancario con su tabla de
// amortización, lo que World Office causó y concilió de los gastos bancarios del extracto, y el auxiliar por cuenta de
// las retenciones y el impuesto al consumo (D121). Funciones puras: sin red, sin reloj, sin base y sin azar (para no
// mover el resto del mes). El dinero va en pesos enteros (`bigint`) o en centavos; nunca en punto flotante.
// Todo es SUPUESTO [S] (D117, D121, D127) y ficticio, hasta que Cecilia entregue un extracto real o un contador lo vea.
import { BANCO_TERCERO, type Sede } from "./catalogo";
import type { DocumentoCompra } from "./compras";
import { retencionDe } from "./operacion";

type Celda = string | number | bigint;
const csv = (encabezado: string, filas: Celda[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";
const dos = (n: number): string => String(n).padStart(2, "0");

// Pesos por una tasa en cien milésimas, redondeado al peso, mitad hacia arriba. Sin punto flotante.
const porCienMil = (valor: bigint, cienmilesimas: bigint): bigint => (valor * cienmilesimas + 50_000n) / 100_000n;

// La retención en la fuente es la misma que usa la operación del mes para armar los pagos (retencionDe).
export const retencionEnLaFuenteDe = retencionDe;

// --- 1. Anticipos (D127 [S]) ---------------------------------------------------------------------------------------
// Tres anticipos que la empresa giró en septiembre de 2026 (historia) a proveedores cuya factura llega en octubre,
// semanas después. Las facturas son de después del día 22, así que el archivo de pagos de octubre no las paga
// (operacion.ts paga hasta el 22): el anticipo queda abierto hasta que R30 lo cruce. Sin abonos parciales (D128).
// Ninguna es de una historia de R2 que cambie su valor en World Office (la de «fuera de tolerancia», AC-1077, no sirve).
//   igual: el anticipo es lo que se le debe al proveedor (total menos retención en la fuente);
//   mayor: sobra; queda saldo a favor de la empresa;
//   menor: falta; la factura queda con saldo por pagar.
export const ANTICIPOS_DE_LA_HISTORIA = [
  { caso: "igual", sede: "cable", factura: "FS-1482", fecha: "2026-09-29" },
  { caso: "mayor", sede: "circunvalar", factura: "GC-1410", fecha: "2026-09-24" },
  { caso: "menor", sede: "centro", factura: "AL-1297", fecha: "2026-09-30" },
] as const;

export interface AnticipoSembrado {
  caso: "igual" | "mayor" | "menor";
  sede: Sede["clave"];
  fecha: string; // cuándo se giró (septiembre de 2026)
  nit: string;
  nombre: string;
  proveedor: string; // la clave del proveedor
  valor: number; // pesos
  referencia: string; // la del pago en el banco
  factura: { numero: string; fecha: string; total: number; retencion: number; porPagar: number }; // pesos
}

export function anticiposDe(compras: readonly DocumentoCompra[]): AnticipoSembrado[] {
  return ANTICIPOS_DE_LA_HISTORIA.map((a, k) => {
    const f = compras.find((c) => c.clase === "factura" && c.numero === a.factura && c.sede.clave === a.sede);
    if (!f) throw new Error(`simulador: el anticipo espera la factura ${a.factura}, que no está en octubre`);
    const retencion = retencionEnLaFuenteDe(f);
    const porPagar = f.total - retencion;
    const valor = a.caso === "igual" ? porPagar : a.caso === "mayor" ? ((porPagar + 300_000n) / 100_000n) * 100_000n : ((porPagar / 2n) / 10_000n) * 10_000n;
    return {
      caso: a.caso, sede: a.sede, fecha: a.fecha, nit: f.proveedor.nit, nombre: f.proveedor.nombre, proveedor: f.proveedor.clave, valor: Number(valor),
      referencia: `ANTICIPO-${f.proveedor.prefijo}-${dos(k + 1)}`,
      factura: { numero: f.numero, fecha: f.fecha, total: Number(f.total), retencion: Number(retencion), porPagar: Number(porPagar) },
    };
  });
}

// --- 2. Tarjeta de crédito de la empresa (D117 [S]) ----------------------------------------------------------------
// El extracto de octubre de la tarjeta empresarial: un CSV propio (docs/v3.md, «Supuestos de datos»):
//   fecha,comercio,valor,cuotas,tipo
// `valor` en pesos: positivo es un cargo a la tarjeta y negativo un pago o abono. `tipo`: compra, interes,
// cuota_manejo o pago. Las compras con factura son de compras que World Office ya causó en octubre y que el extracto del
// banco no paga (son de después del 22); dos compras no tienen factura; el pago es el saldo de septiembre, que sale del
// extracto bancario de Centro (una sola vez: operacion.ts lo pone allá).
export const TARJETA = {
  numero: "4410-XXXX-XXXX-7782", // enmascarado [S]
  emisor: BANCO_TERCERO.nit,
  compras: [
    { factura: "GC-1408", sede: "centro", cuotas: 1 },
    { factura: "AL-1298", sede: "circunvalar", cuotas: 3 },
  ],
  sinFactura: [
    { fecha: "2026-10-14", comercio: "PAPELERIA LA ESTRELLA DEL EJE", valor: 86_400n, cuotas: 1 },
    { fecha: "2026-10-20", comercio: "RESTAURANTE MIRADOR DEL NEVADO", valor: 214_000n, cuotas: 1 },
  ],
  intereses: 41_380n,
  cuotaDeManejo: 32_900n,
  pago: { fecha: "2026-10-15", valor: 1_865_200n }, // el saldo del corte de septiembre [S]
  corte: "2026-10-30",
} as const;

export interface LineaDeTarjeta { fecha: string; comercio: string; valor: bigint; cuotas: number; tipo: "compra" | "interes" | "cuota_manejo" | "pago"; factura: string | null }

export function extractoDeTarjeta(compras: readonly DocumentoCompra[]): { lineas: LineaDeTarjeta[]; contenido: string } {
  const lineas: LineaDeTarjeta[] = [];
  for (const c of TARJETA.compras) {
    const f = compras.find((x) => x.clase === "factura" && x.numero === c.factura && x.sede.clave === c.sede);
    if (!f) throw new Error(`simulador: la tarjeta pagó ${c.factura}, que no está en octubre`);
    lineas.push({ fecha: f.fecha, comercio: f.proveedor.nombre.toUpperCase().replace(/\./g, ""), valor: f.total, cuotas: c.cuotas, tipo: "compra", factura: f.numero });
  }
  for (const s of TARJETA.sinFactura) lineas.push({ fecha: s.fecha, comercio: s.comercio, valor: s.valor, cuotas: s.cuotas, tipo: "compra", factura: null });
  lineas.push({ fecha: TARJETA.pago.fecha, comercio: "PAGO RECIBIDO GRACIAS", valor: -TARJETA.pago.valor, cuotas: 0, tipo: "pago", factura: null });
  lineas.push({ fecha: TARJETA.corte, comercio: "INTERESES CORRIENTES", valor: TARJETA.intereses, cuotas: 0, tipo: "interes", factura: null });
  lineas.push({ fecha: TARJETA.corte, comercio: "CUOTA DE MANEJO", valor: TARJETA.cuotaDeManejo, cuotas: 0, tipo: "cuota_manejo", factura: null });
  const ordenadas = lineas.map((l, k) => ({ l, k })).sort((a, b) => a.l.fecha.localeCompare(b.l.fecha) || a.k - b.k).map(({ l }) => l);
  return { lineas: ordenadas, contenido: csv("fecha,comercio,valor,cuotas,tipo", ordenadas.map((l) => [l.fecha, l.comercio, l.valor, l.cuotas, l.tipo])) };
}

// --- 3. Crédito bancario (D117 [S]) --------------------------------------------------------------------------------
// Un crédito de 60 millones desembolsado el 13 de marzo de 2026 a 36 meses, tasa del 1,45 % mes vencido, cuota fija
// (sistema francés). La tabla del banco es un CSV propio (docs/v3.md):
//   cuota,fecha,valor_cuota,capital,interes,saldo
// en pesos. La fila 0 es el desembolso (saldo = valor del crédito). En octubre (cuota 7) el banco cobró de más en el
// interés: capital + interés no da la cuota de esa fila, y el extracto de Centro debita lo que el banco cobró.
// El extracto de marzo no se siembra (la historia no guarda archivos): el desembolso queda en la fila 0 (R32).
export const CREDITO = {
  numero: "CR-4410-0326",
  banco: BANCO_TERCERO.nit,
  valor: 60_000_000n,
  tasaMensualCienMil: 1450n, // 1,45 % = 1450 por cien mil
  tasaMensual: "0.0145", // la misma, como texto decimal: así la guarda el alta del crédito (R32)
  plazo: 36,
  desembolso: "2026-03-13",
  diaDePago: 13,
  mesCobradoDistinto: "2026-10",
  interesDeMas: 15_300n, // pesos que el banco cobró de más en el interés de octubre [S]
} as const;

export interface CuotaDeCredito { cuota: number; fecha: string; valorCuota: bigint; capital: bigint; interes: bigint; saldo: bigint }

// Cuota fija: P·i·(1+i)^n / ((1+i)^n − 1), con i = t/100000, en enteros: P·t·(100000+t)^n / (100000·((100000+t)^n − 100000^n)).
export function cuotaFija(valor: bigint, cienmilesimas: bigint, plazo: number): bigint {
  const base = 100_000n;
  const arriba = (base + cienmilesimas) ** BigInt(plazo);
  const abajo = base ** BigInt(plazo);
  const numerador = valor * cienmilesimas * arriba;
  const denominador = base * (arriba - abajo);
  return (numerador + denominador / 2n) / denominador; // al peso, mitad hacia arriba
}

export function tablaDelCredito(): { cuotas: CuotaDeCredito[]; contenido: string } {
  const fija = cuotaFija(CREDITO.valor, CREDITO.tasaMensualCienMil, CREDITO.plazo);
  const cuotas: CuotaDeCredito[] = [{ cuota: 0, fecha: CREDITO.desembolso, valorCuota: 0n, capital: 0n, interes: 0n, saldo: CREDITO.valor }];
  let saldo = CREDITO.valor;
  let anio = Number(CREDITO.desembolso.slice(0, 4));
  let mes = Number(CREDITO.desembolso.slice(5, 7));
  for (let n = 1; n <= CREDITO.plazo; n += 1) {
    mes += 1;
    if (mes > 12) { mes = 1; anio += 1; }
    const periodo = `${anio}-${dos(mes)}`;
    const interes = porCienMil(saldo, CREDITO.tasaMensualCienMil);
    const capital = n === CREDITO.plazo ? saldo : fija - interes; // la última cuota cierra el saldo
    const valorCuota = n === CREDITO.plazo ? capital + interes : fija;
    saldo -= capital;
    const cobrado = periodo === CREDITO.mesCobradoDistinto ? interes + CREDITO.interesDeMas : interes;
    cuotas.push({ cuota: n, fecha: `${periodo}-${dos(CREDITO.diaDePago)}`, valorCuota, capital, interes: cobrado, saldo });
  }
  return { cuotas, contenido: csv("cuota,fecha,valor_cuota,capital,interes,saldo", cuotas.map((c) => [c.cuota, c.fecha, c.valorCuota, c.capital, c.interes, c.saldo])) };
}

// Lo que el extracto bancario de Centro de octubre trae por la tarjeta y el crédito (operacion.ts lo agrega).
export function movimientosDeBancosEnOctubre(): { dia: number; descripcion: string; referencia: string; valor: bigint }[] {
  const octubre = tablaDelCredito().cuotas.find((c) => c.fecha.startsWith("2026-10"));
  if (!octubre) throw new Error("simulador: el crédito no tiene cuota en octubre");
  return [
    { dia: Number(TARJETA.pago.fecha.slice(8)), descripcion: "PAGO TARJETA CREDITO EMPRESARIAL", referencia: TARJETA.numero.slice(0, 4), valor: -TARJETA.pago.valor },
    { dia: Number(octubre.fecha.slice(8)), descripcion: "DEBITO CUOTA CREDITO", referencia: CREDITO.numero, valor: -(octubre.capital + octubre.interes) },
  ];
}

// --- 4. Gastos bancarios: lo que World Office causó y concilió (6e; decisión 0005 §a) -------------------------------
// World Office concilia el extracto y causa los gastos bancarios (cuota de manejo, comisiones y 4×1000). Desde R6 la
// plataforma no los propone. El doble guarda lo que World Office causó como un documento contable por sede y mes, que
// lista la ruta real `listarDocContable`; qué líneas del extracto concilió no está en la especificación y va bajo
// `/demo/` (supuesto). La diferencia a propósito: en Cable World Office causó una sola de las dos comisiones.
export const GASTOS_BANCARIOS = ["CUOTA DE MANEJO", "COMISION TRANSFERENCIA", "GMF 4X1000"] as const;
export const GASTO_QUE_WO_NO_CAUSO = { sede: "cable", descripcion: "COMISION TRANSFERENCIA", ocurrencia: 2 } as const;
export const TIPO_DE_LOS_GASTOS_CAUSADOS = "NC"; // [S]: el tipo con que la conciliación de World Office los causa

export interface LineaDeExtracto { fecha: string; descripcion: string; referencia: string; valor: bigint }
export interface ContableCausadoSembrado {
  id: number;
  tipo: string;
  fecha: string;
  numero: number;
  prefijo: string;
  idTercero: number;
  valorTotal: number; // pesos
  concepto: string;
  sede: Sede["clave"];
  asientos: { cuentaContableId: number; terceroId: number; centroCostosId: number; concepto: string; valorDebito: number; valorCredito: number }[];
  conciliado: { fecha: string; descripcion: string; valor: number }[]; // líneas del extracto que concilió (solo /demo/)
  modo?: "MANUAL"; // R30: lo registró una persona en World Office; sin él, lo causó la conciliación
}

export function leerExtracto(contenido: string): LineaDeExtracto[] {
  return contenido.trim().split("\n").slice(1).map((l) => {
    const [fecha = "", descripcion = "", referencia = "", valor = "0"] = l.split(",");
    return { fecha, descripcion, referencia, valor: BigInt(valor) };
  });
}

export function gastosCausadosPorWo(
  extractos: { sede: Sede; contenido: string }[],
  idWo: (tipo: string, codigo: string) => number,
): ContableCausadoSembrado[] {
  let numero = 0;
  return extractos.map(({ sede, contenido }) => {
    numero += 1;
    const vistas = new Map<string, number>();
    const causadas = leerExtracto(contenido).filter((l) => {
      if (!(GASTOS_BANCARIOS as readonly string[]).includes(l.descripcion)) return false;
      const n = (vistas.get(l.descripcion) ?? 0) + 1;
      vistas.set(l.descripcion, n);
      return !(sede.clave === GASTO_QUE_WO_NO_CAUSO.sede && l.descripcion === GASTO_QUE_WO_NO_CAUSO.descripcion && n === GASTO_QUE_WO_NO_CAUSO.ocurrencia);
    });
    const total = causadas.reduce((s, l) => s - l.valor, 0n);
    const tercero = idWo("tercero", BANCO_TERCERO.nit);
    const centro = idWo("centro_costo", sede.centroCosto);
    return {
      id: 90_000 + numero, tipo: TIPO_DE_LOS_GASTOS_CAUSADOS, fecha: "2026-10-31", numero: 7000 + numero, prefijo: "", idTercero: tercero, valorTotal: Number(total),
      concepto: `Gastos bancarios de octubre de 2026, ${sede.nombre} (conciliación bancaria de World Office)`, sede: sede.clave,
      asientos: [
        ...causadas.map((l) => ({ cuentaContableId: idWo("cuenta", "530505"), terceroId: tercero, centroCostosId: centro, concepto: `${l.descripcion} ${l.fecha}`, valorDebito: Number(-l.valor), valorCredito: 0 })),
        { cuentaContableId: idWo("cuenta", "111005"), terceroId: tercero, centroCostosId: centro, concepto: "Bancos", valorDebito: 0, valorCredito: Number(total) },
      ],
      conciliado: causadas.map((l) => ({ fecha: l.fecha, descripcion: l.descripcion, valor: Number(l.valor) })),
    };
  });
}

// --- 4b. Un egreso que el contador registró a mano en World Office (R30; D128, 2e) ---------------------------------
// El primer pago del archivo de Cable que nombra su factura ya está en World Office como CE, registrado a mano el día
// siguiente [S]: la plataforma no lo vuelve a proponer, lo muestra «Ya está en World Office» y la factura queda pagada.
// Lo lista la ruta real listarDocContable con el tipo CE, modoGeneracionDocumento MANUAL (supuesto: el valor existe
// en la especificación; que un CE hecho a mano llegue así es supuesto).
export const EGRESO_YA_EN_WO = { sede: "cable", id: 91_001, numero: 7101, tipo: "CE" } as const;

export function egresoRegistradoEnWo(pagos: { sede: Sede; contenido: string }[], idWo: (tipo: string, codigo: string) => number): ContableCausadoSembrado[] {
  const deLaSede = pagos.find((p) => p.sede.clave === EGRESO_YA_EN_WO.sede);
  if (!deLaSede) return [];
  const fila = deLaSede.contenido.trim().split("\n").slice(1).map((l) => l.split(",")).find(([, , referencia = ""]) => !/^(TRF|ANTICIPO|LM)-/.test(referencia) && referencia !== "");
  if (!fila) throw new Error("simulador: el archivo de pagos de Cable no trae un pago que nombre su factura");
  const [, fecha = "", referencia = "", nit = "", nombre = "", valor = "0"] = fila;
  const siguiente = new Date(`${fecha}T00:00:00Z`);
  siguiente.setUTCDate(siguiente.getUTCDate() + 1);
  const registrado = siguiente.toISOString().slice(0, 10);
  const tercero = idWo("tercero", nit);
  const centro = idWo("centro_costo", deLaSede.sede.centroCosto);
  return [{
    id: EGRESO_YA_EN_WO.id, tipo: EGRESO_YA_EN_WO.tipo, fecha: registrado, numero: EGRESO_YA_EN_WO.numero, prefijo: "", idTercero: tercero, valorTotal: Number(valor),
    concepto: `Pago de la factura ${referencia} a ${nombre}`, sede: deLaSede.sede.clave, modo: "MANUAL",
    asientos: [
      { cuentaContableId: idWo("cuenta", "220505"), terceroId: tercero, centroCostosId: centro, concepto: `Pago de la factura ${referencia}`, valorDebito: Number(valor), valorCredito: 0 },
      { cuentaContableId: idWo("cuenta", "111005"), terceroId: tercero, centroCostosId: centro, concepto: "Bancos", valorDebito: 0, valorCredito: Number(valor) },
    ],
    conciliado: [],
  }];
}

// --- 5. Retenciones e impuesto al consumo contabilizados (D121 [S]) -------------------------------------------------
// La compra que lista la API no trae sus retenciones (docs/contrato-wo.md). Lo contabilizado llega en el auxiliar por
// cuenta que exporta World Office, con el formato del archivo de movimiento de la migración (R23,
// docs/migracion/formatos-world-office.md): CSV con «;», fechas dd/mm/yyyy y coma decimal.
// Retención de ICA [S]: la practica la empresa a los proveedores que ya llevan retención en la fuente, con la tarifa
// del municipio de la sede que compró (parámetros reteica.tarifa.<código>) y una base mínima (reteica.base_minima).
// Tres diferencias a propósito, para R40 y R41:
export const RETEICA = { tarifaPorMil: { "17001": 5n, "66001": 6n } as Record<string, bigint>, baseMinima: 300_000n } as const;
export const DIFERENCIAS_DEL_AUXILIAR = {
  retefuente: { factura: "BE-1260", menos: 10_000n }, // World Office contabilizó 10.000 pesos menos de retención
  reteica: { factura: "AT-1373", tarifaPorMil: 5n }, // Circunvalar (Pereira) con la tarifa de Manizales
  impoconsumo: { sede: "cable", fecha: "2026-10-17", menos: 12_000n }, // un día con 12.000 pesos menos de impuesto al consumo
} as const;
export const CUENTA_RETEICA = "236801";

export function retencionIcaDe(factura: DocumentoCompra): bigint {
  if (factura.clase !== "factura" || factura.proveedor.retencion === null || factura.base < RETEICA.baseMinima) return 0n;
  const tarifa = RETEICA.tarifaPorMil[factura.sede.codigoMunicipio];
  if (tarifa === undefined) return 0n;
  return (factura.base * tarifa + 500n) / 1000n;
}

const fechaWo = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const pesosWo = (valor: bigint): string => `${valor},00`;

export interface RenglonDelAuxiliar { fecha: string; tipo: string; prefijo: string; numero: string; tercero: string; nombre: string; cuenta: string; centroCosto: string; detalle: string; debito: bigint; credito: bigint }

export function auxiliarDeImpuestos(
  compras: readonly DocumentoCompra[],
  impoconsumoPorDia: { sede: Sede; fecha: string; valor: bigint }[],
  // Lo que World Office causó de cada factura (por número): la base de cada causación, en pesos. La duplicada sale dos
  // veces y la de fuera de tolerancia con la base que World Office causó, no con la de la plataforma (revisión de R25).
  causadasEnWo: ReadonlyMap<string, readonly bigint[]>,
): { renglones: RenglonDelAuxiliar[]; contenido: string } {
  const renglones: RenglonDelAuxiliar[] = [];
  const facturas = compras.filter((f) => f.clase === "factura");
  const vistas = new Set<string>();
  for (const original of facturas) {
    if (vistas.has(original.numero)) continue; // la duplicada de octubre es la misma factura del proveedor
    vistas.add(original.numero);
    for (const base of causadasEnWo.get(original.numero) ?? []) {
      const f: DocumentoCompra = { ...original, base };
      const [prefijo = "", numero = ""] = f.numero.split("-");
      const comun = { fecha: f.fecha, tipo: "FC", prefijo, numero, tercero: f.proveedor.nit, nombre: f.proveedor.nombre, centroCosto: f.sede.centroCosto, debito: 0n };
      let rete = retencionEnLaFuenteDe(f);
      if (f.numero === DIFERENCIAS_DEL_AUXILIAR.retefuente.factura) rete -= DIFERENCIAS_DEL_AUXILIAR.retefuente.menos;
      if (rete > 0n) renglones.push({ ...comun, cuenta: f.proveedor.retencion === "servicios" ? "236525" : "236540", detalle: `Retención en la fuente ${f.numero}`, credito: rete });
      let ica = retencionIcaDe(f);
      if (f.numero === DIFERENCIAS_DEL_AUXILIAR.reteica.factura) ica = (f.base * DIFERENCIAS_DEL_AUXILIAR.reteica.tarifaPorMil + 500n) / 1000n;
      if (ica > 0n) renglones.push({ ...comun, cuenta: CUENTA_RETEICA, detalle: `Retención de ICA ${f.numero}`, credito: ica });
    }
  }
  for (const d of impoconsumoPorDia) {
    const menos = d.sede.clave === DIFERENCIAS_DEL_AUXILIAR.impoconsumo.sede && d.fecha === DIFERENCIAS_DEL_AUXILIAR.impoconsumo.fecha ? DIFERENCIAS_DEL_AUXILIAR.impoconsumo.menos : 0n;
    renglones.push({ fecha: d.fecha, tipo: "FV", prefijo: d.sede.prefijo, numero: `Z-${d.fecha.slice(8)}`, tercero: "222222222222", nombre: "Consumidor final", cuenta: "246005", centroCosto: d.sede.centroCosto, detalle: `Impuesto al consumo del ${d.fecha}, ${d.sede.nombre}`, debito: 0n, credito: d.valor - menos });
  }
  renglones.sort((a, b) => a.cuenta.localeCompare(b.cuenta) || a.fecha.localeCompare(b.fecha) || a.centroCosto.localeCompare(b.centroCosto) || a.numero.localeCompare(b.numero));
  const encabezado = "fecha;tipo_documento;prefijo;numero;tercero_nit;tercero_nombre;cuenta;centro_costo;detalle;debito;credito";
  const contenido = [encabezado, ...renglones.map((r) => [fechaWo(r.fecha), r.tipo, r.prefijo, r.numero, r.tercero, r.nombre, r.cuenta, r.centroCosto, r.detalle, pesosWo(r.debito), pesosWo(r.credito)].join(";"))].join("\n") + "\n";
  return { renglones, contenido };
}
