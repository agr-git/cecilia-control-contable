// R19 (N7, D87): las novedades que la sede reportó en la plataforma y el contador incluyó (tabla novedades_nomina,
// migración 107) entran al motor de nómina de hoy como filas de su archivo de novedades. La fórmula no cambia: lo que
// cambia es de dónde llegan los datos. Pura: sin red, sin reloj y sin base (prohibición 8).
//
// La tabla habla en minutos o días y con seis tipos; el archivo, en horas o días con dos decimales y con cinco tipos.
// La traducción, tipo por tipo [S] (ningún contador la validó, como todo el cálculo de nómina):
//   horas_extra        → hora_extra_nocturna si la sede dijo «de noche»; si no, hora_extra_diurna (R37)
//   recargo_nocturno   → recargo_nocturno
//   recargo_dominical  → dominical_nocturno si la sede dijo «de noche»; si no, dominical (R37)
// El domingo o festivo no viaja: el motor lo deduce de la fecha con el calendario de festivos (motores/nomina/extras.ts).
//   ausencia           → dia_no_trabajado
//   incapacidad y vacaciones: no entran; el motor no las liquida (motores/nomina/modulo.ts) y se dice.
import type { FuenteEntrada } from "../tipos";
import { tipoDelMotor } from "./extras";

export interface NovedadDeLaTabla {
  id: string;
  sede_id: string;
  periodo: string; // AAAA-MM
  empleado: string; // la identificación
  tipo: string;
  fecha: string; // AAAA-MM-DD
  minutos: number | null;
  dias: string | number | null; // numeric(5,1) llega como texto o número
  jornada?: string | null; // R37: «diurna» o «nocturna»; nula si nadie la dijo
}

export interface FilaDeNovedad {
  id: string;
  identificacion: string;
  fecha: string;
  tipo: string;
  cantidad: string; // como la escribiría el archivo: «4.00», «1.0»
}

export const NO_LA_LIQUIDA = "El cálculo de hoy no liquida incapacidades ni vacaciones: se registran a mano en World Office.";

const DE_DIAS: Record<string, string> = { ausencia: "dia_no_trabajado" };

// Minutos a horas con dos decimales, con un solo redondeo, mitad hacia arriba: 20 min = 0,333… → «0.33»; 50 min = 0,8333… → «0.83».
function horasDe(minutos: number): string {
  const m = BigInt(Math.trunc(minutos));
  const centesimas = (m * 100n * 2n + 60n) / 120n; // (m × 100 ÷ 60), redondeado a la mitad hacia arriba
  return `${centesimas / 100n}.${String(centesimas % 100n).padStart(2, "0")}`;
}

function diasDe(dias: string | number): string {
  const textoDias = String(dias).trim();
  return /^\d+([.,]\d{1,2})?$/.test(textoDias) ? textoDias.replace(",", ".") : "";
}

export function novedadesParaElMotor(novedades: readonly NovedadDeLaTabla[]): { filas: FilaDeNovedad[]; fuera: { id: string; porque: string }[] } {
  const filas: FilaDeNovedad[] = [];
  const fuera: { id: string; porque: string }[] = [];
  for (const n of novedades) {
    const deHoras = tipoDelMotor(n.tipo, n.jornada);
    const deDias = DE_DIAS[n.tipo];
    if (deHoras && n.minutos !== null && n.minutos > 0) filas.push({ id: n.id, identificacion: n.empleado, fecha: n.fecha, tipo: deHoras, cantidad: horasDe(n.minutos) });
    else if (deDias && n.dias !== null && diasDe(n.dias) !== "") filas.push({ id: n.id, identificacion: n.empleado, fecha: n.fecha, tipo: deDias, cantidad: diasDe(n.dias) });
    else if (n.tipo === "incapacidad" || n.tipo === "vacaciones") fuera.push({ id: n.id, porque: NO_LA_LIQUIDA });
    else fuera.push({ id: n.id, porque: "Le falta la cantidad: pregúntale a la sede cuántas horas o días fueron." });
  }
  return { filas, fuera };
}

const ENCABEZADO = "identificacion,fecha,tipo,cantidad";
const comoCsv = (filas: readonly FilaDeNovedad[]): string => filas.map((f) => `${f.identificacion},${f.fecha},${f.tipo},${f.cantidad}`).join("\n");
const conSalto = (contenido: string): string => (contenido === "" || contenido.endsWith("\n") ? contenido : `${contenido}\n`);

// Suma las novedades de la tabla al archivo de novedades que rige en cada sede y mes (el más reciente, como lee el
// motor). Si la sede no cargó archivo de novedades, entra uno con solo las de la tabla, en el contexto (no es una
// carga pendiente) y con el identificador del archivo de empleados que rige: si una fila no sirve, la excepción queda
// sobre un archivo que existe [S]. Las novedades de una sede y un mes sin archivo de empleados no entran (sin
// salarios no hay con qué liquidar). No cambia cuántas fuentes hay ni sus identificadores.
export function conNovedadesDeLaTabla(fuentes: readonly FuenteEntrada[], contexto: readonly FuenteEntrada[], novedades: readonly NovedadDeLaTabla[]): { fuentes: FuenteEntrada[]; contexto: FuenteEntrada[] } {
  const salida = { fuentes: fuentes.map((f) => ({ ...f })), contexto: contexto.map((f) => ({ ...f })) };
  const { filas } = novedadesParaElMotor(novedades);
  const porGrupo = new Map<string, FilaDeNovedad[]>();
  for (const fila of filas) {
    const n = novedades.find((x) => x.id === fila.id);
    if (!n) continue;
    const clave = `${n.sede_id}|${n.periodo}`;
    porGrupo.set(clave, [...(porGrupo.get(clave) ?? []), fila]);
  }
  const todas = [...salida.contexto, ...salida.fuentes];
  const masReciente = (tipo: string, sede: string, periodo: string): FuenteEntrada | undefined =>
    todas
      .filter((f) => f.tipo === tipo && (f.sede_id ?? "") === sede && f.periodo === periodo)
      .sort((a, b) => (a.cargada_en ?? "").localeCompare(b.cargada_en ?? ""))
      .at(-1);
  for (const [clave, delGrupo] of porGrupo) {
    const [sede = "", periodo = ""] = clave.split("|");
    const archivo = masReciente("novedades", sede, periodo);
    if (archivo) {
      archivo.contenido = `${conSalto(archivo.contenido)}${comoCsv(delGrupo)}\n`;
      continue;
    }
    const deEmpleados = masReciente("empleados", sede, periodo);
    if (!deEmpleados) continue;
    salida.contexto.push({
      id: deEmpleados.id, sede_id: sede, modulo: "nomina", periodo, tipo: "novedades", nombre: "Novedades reportadas en la plataforma", formato: "csv",
      contenido: `${ENCABEZADO}\n${comoCsv(delGrupo)}\n`, ocurrencia: 1, cargada_en: deEmpleados.cargada_en ?? "",
    });
  }
  return salida;
}
