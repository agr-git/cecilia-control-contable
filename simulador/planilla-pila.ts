// R39 · Las planillas PILA ficticias de octubre de 2026, una por sede, en el formato reducido de motores/nomina/pila.ts
// (D119 [S]). Salen de la nómina sembrada: se procesan los empleados y las novedades de cada sede con el motor de
// nómina y cada fila es lo que calcularAportes dice de la persona, con el redondeo de la PILA. Puro y determinista:
// sin red, sin reloj, sin base y sin disco (scripts/planilla.ts las escribe en docs/pruebas/planillas/).
//
// Centro y Circunvalar cuadran con la nómina. Cable trae dos diferencias a propósito, para la revisión de R39:
//   (a) IBC menor: a la cocinera de Cable (empleados[1] de la sede en simulador/operacion.ts, la de las 3 horas extra
//       nocturnas del festivo del 12 de octubre) la planilla le pone de IBC solo el sueldo, sin las extras y los
//       recargos, en los cuatro IBC (pensión, salud, riesgos y caja; SENA e ICBF toman el de la caja), con los aportes
//       de ese IBC menor y el mismo redondeo de la PILA (IBC al peso superior, aporte al múltiplo de 100 superior).
//   (b) Falta una persona: la última de la nómina de Cable no aparece en la planilla.
// El nombre, la identificación y los valores de cada una los dice `diferencias` (y docs/pruebas/planillas/README.md).
import { CERO, formatoPesos, type Centavos } from "../nucleo/dinero";
import { calcularAportes, COLUMNAS_DE_LA_PLANILLA, type AportesCalculados } from "../motores/nomina/pila";
import { procesarNomina } from "../motores/nomina/motor";
import { mesesDeLosDocumentos, type PersonaDelMes } from "../motores/nomina/prestaciones";
import { leerCsv } from "../motores/lectura";
import type { FuenteEntrada, ParametroEntrada, SedeEntrada } from "../motores/tipos";
import { SEDES, type Sede } from "./catalogo";
import { generarMes, type MesSembrado } from "./index";

export const PERIODO_DE_LA_PLANILLA = "2026-10";
const FECHA = "2026-10-31";

export interface PlanillaDeSede { sede: Sede["clave"]; nombreArchivo: string; contenido: string; diferencias: string[] }
export interface NominaDeSede { sede: Sede["clave"]; sedeId: string; personas: PersonaDelMes[]; parametros: ParametroEntrada[]; salarios: Map<string, string> }

/** Lo que la nómina sembrada de octubre liquidó por persona en cada sede, como lo guarda el comprobante mensual. */
export function nominaDeOctubre(mes: MesSembrado = generarMes()): NominaDeSede[] {
  const parametros = mes.tablas.parametros.map((x): ParametroEntrada => ({ clave: String(x.clave), valor: String(x.valor), unidad: String(x.unidad), vigente_desde: String(x.vigente_desde), estado: "supuesto", fuente: String(x.fuente) }));
  const sedes = mes.tablas.sedes.map((s): SedeEntrada => ({ id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo), bodega_wo: String(s.bodega_wo), codigo_municipio: String(s.codigo_municipio) }));
  const fuentes = mes.tablas.fuentes
    .filter((f) => f.modulo === "nomina" && f.periodo === PERIODO_DE_LA_PLANILLA && (f.tipo === "empleados" || f.tipo === "novedades"))
    .map((f): FuenteEntrada => ({ id: String(f.id), sede_id: String(f.sede_id), modulo: "nomina", periodo: String(f.periodo), tipo: String(f.tipo), nombre: String(f.nombre), formato: "csv", contenido: String(f.contenido), ocurrencia: 1, cargada_en: String(f.cargada_en) }));
  const { propuestas } = procesarNomina({ fuentes, sedes, parametros, catalogo: [], reglas: [], existentes: [] });
  return SEDES.map((s) => {
    const sede = sedes.find((x) => x.centro_costo_wo === s.centroCosto);
    if (!sede) throw new Error(`La siembra no tiene la sede ${s.nombre}`);
    const llave = `nomina:${sede.centro_costo_wo}:${PERIODO_DE_LA_PLANILLA}:mensual`;
    const comprobante = propuestas.find((p) => p.llave_origen === llave);
    if (!comprobante) throw new Error(`La nómina de ${s.nombre} no propuso el comprobante ${llave}`);
    const personas = mesesDeLosDocumentos([{ estado: "propuesto", sede_id: comprobante.sede_id, explicacion: comprobante.explicacion as unknown as Record<string, unknown> }], sede.id)
      .find((m) => m.periodo === PERIODO_DE_LA_PLANILLA)?.personas ?? [];
    const empleados = fuentes.find((f) => f.sede_id === sede.id && f.tipo === "empleados");
    const csv = empleados ? leerCsv(empleados.contenido, ["identificacion", "salario"]) : null;
    if (!csv?.legible) throw new Error(`No se pudo leer el archivo de empleados de ${s.nombre}`);
    const salarios = new Map(csv.filas.map((f) => [String(f.identificacion).trim(), String(f.salario).trim()]));
    return { sede: s.clave, sedeId: sede.id, personas, parametros, salarios };
  });
}

const pesos = (c: Centavos): string => {
  if (c % 100n !== 0n) throw new Error(`La planilla lleva pesos enteros: ${c.toString()} centavos`);
  return (c / 100n).toString();
};
const cincoDecimales = (t: string): string => {
  const [entero = "0", fraccion = ""] = t.split(".");
  if (fraccion.length > 5) throw new Error(`La tarifa ${t} tiene más de cinco decimales`);
  return `${entero}.${fraccion.padEnd(5, "0")}`;
};

function fila(persona: PersonaDelMes, aportes: AportesCalculados, salario: string): string[] {
  // El primer nombre es la primera palabra y el primer apellido, la última [S]: «Jhon Fredy Loaiza» → Jhon, Loaiza.
  const palabras = persona.nombre.split(/\s+/);
  const nombre = palabras[0] ?? "";
  const apellido = palabras.length > 1 ? (palabras.at(-1) ?? "") : "";
  const s = aportes.subsistemas;
  const valores: Record<string, string> = {
    periodo: PERIODO_DE_LA_PLANILLA, tipo_documento: "CC", numero_documento: persona.identificacion, primer_apellido: apellido, primer_nombre: nombre,
    dias_pension: String(s.pension.dias), dias_salud: String(s.salud.dias), dias_riesgos: String(s.riesgos.dias), dias_caja: String(s.caja.dias),
    salario_basico: salario,
    ibc_pension: pesos(s.pension.ibc), ibc_salud: pesos(s.salud.ibc), ibc_riesgos: pesos(s.riesgos.ibc), ibc_caja: pesos(s.caja.ibc),
    tarifa_pension: cincoDecimales(s.pension.tarifa), cotizacion_pension: pesos(s.pension.aporte),
    tarifa_salud: cincoDecimales(s.salud.tarifa), cotizacion_salud: pesos(s.salud.aporte),
    tarifa_riesgos: cincoDecimales(s.riesgos.tarifa), cotizacion_riesgos: pesos(s.riesgos.aporte),
    tarifa_caja: cincoDecimales(s.caja.tarifa), valor_caja: pesos(s.caja.aporte),
    tarifa_sena: cincoDecimales(s.sena.tarifa), valor_sena: pesos(s.sena.aporte),
    tarifa_icbf: cincoDecimales(s.icbf.tarifa), valor_icbf: pesos(s.icbf.aporte),
    exonerado: aportes.exonerado ? "S" : "N",
  };
  return COLUMNAS_DE_LA_PLANILLA.map((c) => {
    const v = valores[c];
    if (v === undefined) throw new Error(`La planilla no sabe llenar la columna ${c}`);
    if (/[",\n]/.test(v)) throw new Error(`El valor «${v}» de ${c} no cabe en un CSV sin comillas`);
    return v;
  });
}

/** Las planillas de octubre de 2026, una por sede, con las dos diferencias a propósito de Cable. */
export function planillasDeOctubre(mes: MesSembrado = generarMes()): PlanillaDeSede[] {
  return nominaDeOctubre(mes).map((n) => {
    const diferencias: string[] = [];
    let personas = n.personas;
    let cocinera: string | null = null;
    if (n.sede === "cable") {
      const ultima = personas.at(-1);
      const conExtras = personas[1];
      if (!ultima || !conExtras || conExtras.extras <= CERO || conExtras === ultima) throw new Error("La nómina de Cable no tiene a la cocinera con extras ni una última persona distinta");
      cocinera = conExtras.identificacion;
      const completo = calcularAportes(conExtras, n.parametros, FECHA).subsistemas.pension.ibc;
      const soloSueldo = calcularAportes({ ...conExtras, extras: CERO }, n.parametros, FECHA).subsistemas.pension.ibc;
      diferencias.push(`IBC menor: ${conExtras.nombre} (${conExtras.identificacion}), la cocinera, con IBC de ${formatoPesos(soloSueldo)} (solo el sueldo) en pensión, salud, riesgos y caja; la nómina calcula ${formatoPesos(completo)}, con ${formatoPesos(conExtras.extras)} de extras y recargos.`);
      diferencias.push(`Falta: ${ultima.nombre} (${ultima.identificacion}), la última persona de la nómina de Cable, no está en la planilla; la nómina calcula un IBC de ${formatoPesos(calcularAportes(ultima, n.parametros, FECHA).subsistemas.pension.ibc)}.`);
      personas = personas.slice(0, -1);
    }
    const filas = personas.map((p) => {
      const salario = n.salarios.get(p.identificacion);
      if (salario === undefined) throw new Error(`${p.identificacion} no está en el archivo de empleados`);
      const aportes = calcularAportes(p.identificacion === cocinera ? { ...p, extras: CERO } : p, n.parametros, FECHA);
      return fila(p, aportes, salario);
    });
    const contenido = [COLUMNAS_DE_LA_PLANILLA, ...filas].map((f) => `${f.join(",")}\n`).join("");
    return { sede: n.sede, nombreArchivo: `planilla-pila-${n.sede}-${PERIODO_DE_LA_PLANILLA}.csv`, contenido, diferencias };
  });
}
