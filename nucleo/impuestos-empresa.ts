// Impuestos de la empresa (R8; decisión 0005, i): los impuestos nacionales son de la empresa, no de la sede. Una vista
// aparte del cierre por sede, para el contador y la dueña. No declara ni calcula vencimientos.
//   · Retención en la fuente practicada en el mes: la que causaron las compras (lo que la empresa le retuvo a sus
//     proveedores, al crédito de las cuentas de retención) y la que le practicaron los datáfonos (al débito de los
//     anticipos de retención en la fuente y de ICA), por sede y en total.
//   · Impuesto al consumo o IVA de las ventas, según el parámetro de régimen (impuestos.regimen_ventas, supuesto), del
//     mes y del bimestre en curso.
//   · Las diferencias de B6 (lo esperado según los parámetros contra lo registrado), sumadas por concepto.
// Función pura: sin red, sin reloj y sin base. Todo en centavos.
import { CERO, formatoPesos, restar, sumar, type Centavos } from "./dinero";
import { mesLargo } from "./calendario";
import type { Veredicto } from "./veredicto";

export interface EntradaImpuestosEmpresa {
  periodo: string;
  // R40: el municipio de la sede en el mes («Manizales (17001)»), para la retención de ICA. Sin él, «Sin municipio».
  sedes: readonly { id: string; nombre: string; municipio?: string }[];
  regimen: "impoconsumo" | "iva";
  cuentas: { retefuente: readonly string[]; anticipoRetefuente: string; anticipoIca: string };
  documentos: readonly { sede_id: string; modulo: string; fecha: string; estado: string; lineas: readonly { cuenta: string; debito: Centavos; credito: Centavos }[] }[];
  ventas: readonly { sede_id: string; fecha: string; impuesto: Centavos }[];
  // #58: en los cruces contra World Office, lo que World Office registró y la plataforma no pudo recalcular (va dentro de
  // lo esperado y de lo registrado, no de la base) y cuántas retenciones son. Sin el dato (un cálculo de antes), cero.
  diferencias: readonly { sede_id: string; concepto: string; base: Centavos | null; esperado: Centavos | null; registrado: Centavos | null; sinRecalcular?: Centavos; sinRecalcularCuantas?: number }[];
}

// #58: lo que World Office registró y la plataforma no pudo recalcular, sumado. Lo esperado = base × tarifa + esto.
export interface SinRecalcular { sinRecalcular: Centavos; sinRecalcularCuantas: number }

export interface Bimestre {
  nombre: string;
  desde: string;
  hasta: string;
}

export interface ImpuestosDeLaEmpresa {
  retencion: {
    porSede: { sede: string; practicada: Centavos; datafonoRetefuente: Centavos; datafonoReteica: Centavos }[];
    total: { practicada: Centavos; datafonoRetefuente: Centavos; datafonoReteica: Centavos };
  };
  ventas: { nombre: string; bimestre: Bimestre; porSede: { sede: string; delMes: Centavos; delBimestre: Centavos }[]; delMes: Centavos; delBimestre: Centavos };
  diferencias: ({ concepto: string; base: Centavos; esperado: Centavos; registrado: Centavos; diferencia: Centavos; sedesConDiferencia: string[] } & SinRecalcular)[];
  // R40: la retención de ICA por municipio: la que la empresa practicó a sus proveedores (esperado según la tarifa,
  // registrado según el auxiliar de World Office, que es lo que se declara) y, aparte, la que le practicaron los datáfonos.
  reteica: {
    practicada: ({ municipio: string; sedes: string[]; base: Centavos; esperado: Centavos; registrado: Centavos | null; diferencia: Centavos | null } & SinRecalcular)[];
    aDeclarar: Centavos | null;
    datafonos: { municipio: string; sedes: string[]; retenido: Centavos }[];
  };
  // R41: contra lo contabilizado en World Office (el auxiliar por cuenta): la retención en la fuente por concepto, de
  // toda la empresa, y el impuesto al consumo por sede. Registrado nulo: falta el auxiliar de alguna sede.
  contraWo: {
    retefuente: ({ concepto: "compras" | "servicios"; base: Centavos; esperado: Centavos; registrado: Centavos | null; diferencia: Centavos | null } & SinRecalcular)[];
    impoconsumo: ({ sede: string; base: Centavos; esperado: Centavos; registrado: Centavos | null; diferencia: Centavos | null } & SinRecalcular)[];
  };
}

export const RETEICA_PRACTICADA = "Retención de ICA practicada a proveedores";
// R41 · Los conceptos de los cruces contra World Office (los escribe motores/impuestos/motor.ts).
export const CONCEPTO_RETEFUENTE_WO = {
  compras: "Retención en la fuente por compras, contra World Office",
  servicios: "Retención en la fuente por servicios, contra World Office",
} as const;
export const CONCEPTO_IMPOCONSUMO_WO = "Impuesto al consumo, contra World Office";

// #58: la línea que va debajo de cada municipio o concepto cuyo «según la tarifa» incluye lo que no se recalculó.
export function lineaSinRecalcular(s: SinRecalcular): string | null {
  if (s.sinRecalcularCuantas === 0 && s.sinRecalcular === CERO) return null;
  const cuantas = s.sinRecalcularCuantas === 1 ? "1 retención" : `${s.sinRecalcularCuantas} retenciones`;
  return `Incluye ${formatoPesos(s.sinRecalcular)} de ${cuantas} que World Office registró y la plataforma no pudo recalcular (su compra está en «Necesita atención» de Compras).`;
}

const dos = (n: number): string => String(n).padStart(2, "0");

// El bimestre del impuesto al consumo (y del IVA bimestral): enero y febrero, marzo y abril…
export function bimestreDe(periodo: string): Bimestre {
  const [anio = "2026", mes = "01"] = periodo.split("-");
  const primero = Math.floor((Number(mes) - 1) / 2) * 2 + 1;
  const desde = `${anio}-${dos(primero)}`;
  const hasta = `${anio}-${dos(primero + 1)}`;
  const nombreDe = (p: string): string => mesLargo(p).replace(/ de \d{4}$/, "");
  return { nombre: `${nombreDe(desde)} y ${mesLargo(hasta)}`, desde, hasta };
}

const VIVOS = (estado: string): boolean => estado !== "descartado" && estado !== "reversado";

const sinRecalcularDe = (filas: readonly EntradaImpuestosEmpresa["diferencias"][number][]): SinRecalcular => ({
  sinRecalcular: sumar(...filas.map((f) => f.sinRecalcular ?? CERO)),
  sinRecalcularCuantas: filas.reduce((n, f) => n + (f.sinRecalcularCuantas ?? 0), 0),
});

export function impuestosDeLaEmpresa(entrada: EntradaImpuestosEmpresa): ImpuestosDeLaEmpresa {
  const delMes = entrada.documentos.filter((d) => VIVOS(d.estado) && d.fecha.startsWith(entrada.periodo));
  const neto = (lineas: EntradaImpuestosEmpresa["documentos"][number]["lineas"], cuentas: readonly string[], lado: "credito" | "debito"): Centavos =>
    sumar(...lineas.filter((l) => cuentas.includes(l.cuenta)).map((l) => (lado === "credito" ? restar(l.credito, l.debito) : restar(l.debito, l.credito))));

  const porSede = entrada.sedes.map((sede) => {
    const docs = delMes.filter((d) => d.sede_id === sede.id);
    const compras = docs.filter((d) => d.modulo === "compras");
    const datafonos = docs.filter((d) => d.modulo === "conciliacion");
    return {
      sede: sede.nombre,
      practicada: sumar(...compras.map((d) => neto(d.lineas, entrada.cuentas.retefuente, "credito"))),
      datafonoRetefuente: sumar(...datafonos.map((d) => neto(d.lineas, [entrada.cuentas.anticipoRetefuente], "debito"))),
      datafonoReteica: sumar(...datafonos.map((d) => neto(d.lineas, [entrada.cuentas.anticipoIca], "debito"))),
    };
  });

  const bimestre = bimestreDe(entrada.periodo);
  const enBimestre = (fecha: string): boolean => fecha.slice(0, 7) >= bimestre.desde && fecha.slice(0, 7) <= entrada.periodo;
  const ventasPorSede = entrada.sedes.map((sede) => {
    const deLaSede = entrada.ventas.filter((v) => v.sede_id === sede.id);
    return {
      sede: sede.nombre,
      delMes: sumar(...deLaSede.filter((v) => v.fecha.startsWith(entrada.periodo)).map((v) => v.impuesto)),
      delBimestre: sumar(...deLaSede.filter((v) => enBimestre(v.fecha)).map((v) => v.impuesto)),
    };
  });

  const conceptos = [...new Set(entrada.diferencias.map((d) => d.concepto))];
  const nombreDeSede = new Map(entrada.sedes.map((s) => [s.id, s.nombre]));
  const diferencias = conceptos.map((concepto) => {
    const filas = entrada.diferencias.filter((d) => d.concepto === concepto);
    const base = sumar(...filas.map((f) => f.base ?? CERO));
    const esperado = sumar(...filas.map((f) => f.esperado ?? CERO));
    const registrado = sumar(...filas.map((f) => f.registrado ?? CERO));
    const sedesConDiferencia = filas.filter((f) => f.esperado !== null && f.registrado !== null && f.esperado !== f.registrado).map((f) => nombreDeSede.get(f.sede_id) ?? "");
    return { concepto, base, esperado, registrado, diferencia: restar(registrado, esperado), sedesConDiferencia, ...sinRecalcularDe(filas) };
  });

  const municipioDe = new Map(entrada.sedes.map((s) => [s.id, s.municipio ?? "Sin municipio"]));
  const municipios = [...new Set(entrada.sedes.map((s) => municipioDe.get(s.id) ?? ""))];
  const filasPracticada = entrada.diferencias.filter((d) => d.concepto === RETEICA_PRACTICADA);
  const practicada = municipios.flatMap((municipio) => {
    const filas = filasPracticada.filter((f) => municipioDe.get(f.sede_id) === municipio);
    if (filas.length === 0) return [];
    const conocido = filas.every((f) => f.registrado !== null);
    const esperado = sumar(...filas.map((f) => f.esperado ?? CERO));
    const registrado = conocido ? sumar(...filas.map((f) => f.registrado ?? CERO)) : null;
    return [{
      municipio, sedes: filas.map((f) => nombreDeSede.get(f.sede_id) ?? ""), base: sumar(...filas.map((f) => f.base ?? CERO)), esperado, registrado,
      diferencia: registrado === null ? null : restar(registrado, esperado), ...sinRecalcularDe(filas),
    }];
  });
  const datafonos = municipios.map((municipio) => {
    const sedes = entrada.sedes.filter((s) => municipioDe.get(s.id) === municipio);
    return { municipio, sedes: sedes.map((s) => s.nombre), retenido: sumar(...porSede.filter((p) => sedes.some((s) => s.nombre === p.sede)).map((p) => p.datafonoReteica)) };
  });

  const juntas = (filas: readonly EntradaImpuestosEmpresa["diferencias"][number][]) => {
    const esperado = sumar(...filas.map((f) => f.esperado ?? CERO));
    const registrado = filas.every((f) => f.registrado !== null) ? sumar(...filas.map((f) => f.registrado ?? CERO)) : null;
    return { base: sumar(...filas.map((f) => f.base ?? CERO)), esperado, registrado, diferencia: registrado === null ? null : restar(registrado, esperado), ...sinRecalcularDe(filas) };
  };
  const retefuenteWo = (["compras", "servicios"] as const).flatMap((concepto) => {
    const filas = entrada.diferencias.filter((d) => d.concepto === CONCEPTO_RETEFUENTE_WO[concepto]);
    return filas.length === 0 ? [] : [{ concepto, ...juntas(filas) }];
  });
  const impoconsumoWo = entrada.sedes.flatMap((sede) => {
    const filas = entrada.diferencias.filter((d) => d.concepto === CONCEPTO_IMPOCONSUMO_WO && d.sede_id === sede.id);
    return filas.length === 0 ? [] : [{ sede: sede.nombre, ...juntas(filas) }];
  });

  return {
    contraWo: { retefuente: retefuenteWo, impoconsumo: impoconsumoWo },
    reteica: {
      practicada,
      aDeclarar: practicada.length === 0 || practicada.some((m) => m.registrado === null) ? null : sumar(...practicada.map((m) => m.registrado ?? CERO)),
      datafonos,
    },
    retencion: {
      porSede,
      total: {
        practicada: sumar(...porSede.map((s) => s.practicada)),
        datafonoRetefuente: sumar(...porSede.map((s) => s.datafonoRetefuente)),
        datafonoReteica: sumar(...porSede.map((s) => s.datafonoReteica)),
      },
    },
    ventas: {
      nombre: entrada.regimen === "iva" ? "IVA de las ventas" : "Impuesto al consumo",
      bimestre,
      porSede: ventasPorSede,
      delMes: sumar(...ventasPorSede.map((s) => s.delMes)),
      delBimestre: sumar(...ventasPorSede.map((s) => s.delBimestre)),
    },
    diferencias,
  };
}

// R58 · «Impuestos de la empresa» limpio (maqueta 86-modulos.js, lado «después»): el veredicto («3 diferencias contra
// World Office») y la cabecera de cada uno de los cuatro bloques plegados, con su cifra y su diferencia. Solo leen lo que
// ya calculó impuestosDeLaEmpresa: ninguna cuenta cambia.
export type TonoDeCabecera = "atencion" | "bien" | "transito";
export interface CabeceraDeBloque { cifra: string; diferencia: string | null; tono: TonoDeCabecera }
export interface CabecerasDeImpuestos { retencion: CabeceraDeBloque; reteica: CabeceraDeBloque; consumo: CabeceraDeBloque; diferencias: CabeceraDeBloque }

const sinSigno = (v: Centavos): Centavos => (v < 0n ? restar(CERO, v) : v);

// Cuántos conceptos de «Diferencias de toda la empresa» no cuadran: en el total o en alguna sede (dos sedes que se
// compensan dan cero en el total y siguen siendo diferencias).
function conDiferencia(r: ImpuestosDeLaEmpresa): number {
  return r.diferencias.filter((d) => d.diferencia !== CERO || d.sedesConDiferencia.length > 0).length;
}

export function veredictoDeImpuestos(r: ImpuestosDeLaEmpresa): Veredicto {
  if (r.diferencias.length === 0) return { tono: "transito", frase: "Todavía no se ha calculado.", complemento: "Se calcula en «Fuentes», con «Calcular»." };
  const n = conDiferencia(r);
  if (n === 0) return { tono: "bien", frase: "Sin diferencias contra World Office." };
  return { tono: "atencion", frase: `${n} ${n === 1 ? "diferencia" : "diferencias"} contra World Office.` };
}

// La diferencia de un bloque: la suma, sin signo, de lo que no cuadra en sus filas; «falta el auxiliar» si alguna no
// sabe lo que registró World Office; «sin cruzar» (o lo que diga `vacio`) si no tiene filas.
function diferenciaDe(filas: readonly { diferencia: Centavos | null }[], vacio: string): Pick<CabeceraDeBloque, "diferencia" | "tono"> {
  if (filas.length === 0) return { diferencia: vacio, tono: "transito" };
  if (filas.some((f) => f.diferencia === null)) return { diferencia: "falta el auxiliar", tono: "transito" };
  const total = sumar(...filas.map((f) => sinSigno(f.diferencia ?? CERO)));
  return total === CERO ? { diferencia: "cuadra", tono: "bien" } : { diferencia: `difiere ${formatoPesos(total)}`, tono: "atencion" };
}

export function cabecerasDeImpuestos(r: ImpuestosDeLaEmpresa): CabecerasDeImpuestos {
  const n = conDiferencia(r);
  return {
    retencion: { cifra: formatoPesos(r.retencion.total.practicada), ...diferenciaDe(r.contraWo.retefuente, "sin cruzar") },
    // Lo que se declara es lo que registró World Office; sin el auxiliar, lo que da la tarifa.
    reteica: { cifra: formatoPesos(r.reteica.aDeclarar ?? sumar(...r.reteica.practicada.map((m) => m.esperado))), ...diferenciaDe(r.reteica.practicada, "sin calcular") },
    consumo: { cifra: formatoPesos(r.ventas.delMes), ...diferenciaDe(r.contraWo.impoconsumo, "sin cruzar") },
    diferencias: { cifra: String(n), diferencia: null, tono: n === 0 ? "bien" : "atencion" },
  };
}
