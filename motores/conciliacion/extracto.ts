// R33 · La vista del extracto entero y los gastos bancarios del mes (decisión 0005 §f; brief, módulo 6, filas 6a y 6e).
// Función pura: sin red, sin reloj y sin base. World Office causa y concilia; la plataforma controla que esté bien.
//   · Cada línea del extracto de la sede queda en un solo estado:
//       «Cruzó la plataforma»: el depósito de un datáfono, un egreso, el desembolso o la cuota de un crédito, o el pago
//         de la tarjeta de la empresa (el que trae el extracto de la tarjeta);
//       «La concilia World Office»: un gasto bancario que causó la conciliación de World Office (leído por API: el
//         documento NC y sus asientos) o un comprobante de egreso que alguien registró allá;
//       «Sin cruzar»: lo demás. Lo que World Office concilia por dentro y la API no expone cae aquí (supuesto).
//     Los totales por estado suman el movimiento del extracto (el extracto no trae saldo).
//   · Los gastos bancarios del extracto (cuota de manejo, comisiones y 4×1000) contra lo que World Office causó en el
//     mes en el centro de costo de la sede, con la diferencia y qué hacer. La plataforma no los causa (prohibición 10).
//   · No propone documentos ni abre excepciones: solo dos reportes, «Extracto del banco» y «Gastos bancarios».
import { diasEntre } from "../../nucleo/cruce";
import { CERO, formatoPesos, restar, sumar, type Centavos } from "../../nucleo/dinero";
import { leerCsv, normalizar, pesosDe } from "../lectura";
import type { DocumentoDeWorldOffice, FilaReporte, FuenteEntrada, GastoCausadoPorWo, ReportePropuesto, SedeEntrada } from "../tipos";

export const TITULO_DEL_EXTRACTO = "Extracto del banco";
export const TITULO_DE_GASTOS = "Gastos bancarios";
export const ESTADOS_DE_LINEA = ["Cruzó la plataforma", "La concilia World Office", "Sin cruzar"] as const;
type Estado = (typeof ESTADOS_DE_LINEA)[number];

// Las clases de gasto bancario, por la descripción del extracto o el concepto del asiento [S]: las del extracto
// sembrado. Un banco real puede nombrarlas distinto (D145).
const GASTOS = [
  { nombre: "Cuota de manejo", patron: /CUOTA\s+DE\s+MANEJO/ },
  { nombre: "Comisiones", patron: /COMISION/ },
  { nombre: "4×1000", patron: /GMF|4\s*X\s*1000|GRAVAMEN/ },
] as const;
type ClaseDeGasto = (typeof GASTOS)[number]["nombre"] | "Otros";
const claseDe = (texto: string): ClaseDeGasto | null => GASTOS.find((g) => g.patron.test(normalizar(texto).toUpperCase()))?.nombre ?? null;

const NOMBRE_DEL_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesEnPalabras = (periodo: string): string => `${NOMBRE_DEL_MES[Number(periodo.slice(5, 7)) - 1] ?? periodo} de ${periodo.slice(0, 4)}`;
const ESTADOS_MUERTOS = ["descartado", "rechazado", "reversado"];
const texto = (valor: unknown): string => (typeof valor === "string" ? valor : "");
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});
const magnitud = (valor: Centavos): Centavos => (valor < 0n ? (-valor as Centavos) : valor);
const lineas = (n: number): string => `${n} ${n === 1 ? "línea" : "líneas"}`;

export interface LineaDelExtracto {
  id: string;
  fecha: string;
  descripcion: string;
  referencia: string;
  valor: Centavos; // con signo: negativo es una salida
}

// Un documento de la plataforma, para reconocer la línea que cruzó el crédito (su campo «Extracto»).
export interface DocumentoConExtracto {
  llave_origen: string;
  estado?: string;
  explicacion: object;
}

export interface EntradaDeLaVista {
  sede: SedeEntrada;
  periodo: string;
  lineas: readonly LineaDelExtracto[];
  // Lo que ya cruzó motor.ts: id de la línea → con qué (depósito de datáfono o egreso).
  plataforma: ReadonlyMap<string, string>;
  // Lo que ya se sabe que está en World Office (el egreso registrado allá a mano, R30): id de la línea → con qué.
  deWorldOffice?: ReadonlyMap<string, string>;
  documentos: readonly DocumentoConExtracto[];
  pagosDeTarjeta: readonly { id: string; fecha: string; valor: Centavos }[]; // en positivo
  gastosDeWo: readonly GastoCausadoPorWo[] | null; // null: World Office no dejó leer
  mensajeDeWo: string;
  mensajeDeEgresos?: string; // si World Office no dejó leer sus CE
  egresosDeWo: readonly DocumentoDeWorldOffice[];
  ventanaDias: number;
  usados: Set<string>; // pagos de la tarjeta y egresos de World Office ya usados (entre sedes)
}

// El texto con que credito.ts nombra la línea en el campo «Extracto» de su nota.
const enTexto = (l: LineaDelExtracto): string => `${l.fecha} · ${l.descripcion}${l.referencia === "" ? "" : ` · ${l.referencia}`} · ${formatoPesos(l.valor)}`;

// Los pagos del extracto de la tarjeta de la empresa (R31), de lo pendiente y lo ya procesado.
export function pagosDeLaTarjeta(fuentes: readonly FuenteEntrada[]): { id: string; fecha: string; valor: Centavos }[] {
  const pagos: { id: string; fecha: string; valor: Centavos }[] = [];
  const vistos = new Set<string>();
  for (const f of fuentes) {
    const csv = leerCsv(f.contenido, ["fecha", "comercio", "valor", "tipo"]);
    if (!csv.legible) continue;
    for (const fila of csv.filas) {
      const valor = pesosDe((fila["valor"] ?? "").replace(/^-/, ""));
      if (fila["tipo"] !== "pago" || valor === null || valor === CERO) continue;
      // La misma línea en dos copias del extracto de la tarjeta es un solo pago.
      const id = `${fila["fecha"] ?? ""}:${valor.toString()}`;
      if (vistos.has(id)) continue;
      vistos.add(id);
      pagos.push({ id: `tarjeta:${id}`, fecha: fila["fecha"] ?? "", valor });
    }
  }
  return pagos;
}

export function vistaDelExtracto(e: EntradaDeLaVista): ReportePropuesto[] {
  const { sede, periodo, ventanaDias: ventana } = e;
  const cerca = (a: string, b: string): boolean => Math.abs(diasEntre(a, b)) <= ventana;

  // Las notas del crédito, por la línea que nombran.
  const delCredito = new Map<string, DocumentoConExtracto[]>();
  for (const d of e.documentos) {
    const explicacion = objeto(d.explicacion);
    if (ESTADOS_MUERTOS.includes(d.estado ?? "") || objeto(explicacion["datos"])["tipo"] !== "credito_bancario") continue;
    const campos = Array.isArray(explicacion["campos"]) ? (explicacion["campos"] as unknown[]) : [];
    const extracto = campos.map(objeto).find((c) => c["campo"] === "Extracto");
    const clave = texto(extracto?.["valor"]);
    if (clave === "") continue;
    delCredito.set(clave, [...(delCredito.get(clave) ?? []), d]);
  }
  const conQueDelCredito = (d: DocumentoConExtracto): string => {
    const [, numero = "", que = "", k = ""] = d.llave_origen.split(":");
    const estado = d.estado === "confirmado" ? "en World Office" : ["en_cola", "enviando", "enviado", "incierto"].includes(d.estado ?? "") ? "enviada a World Office, sin confirmar" : "por enviar a World Office";
    return `Nota del crédito ${numero}, ${que === "cuota" ? `cuota ${k}` : "desembolso"} (${estado})`;
  };

  // Lo que causó World Office en el centro de costo de la sede, ese mes, por clase de gasto.
  const causados = (e.gastosDeWo ?? []).filter((g) => g.centro_costo === sede.centro_costo_wo && g.fecha.slice(0, 7) === periodo).map((g, k) => ({ ...g, k, clase: claseDe(g.concepto) ?? ("Otros" as ClaseDeGasto) }));
  const causadoUsado = new Set<number>();

  const filas: FilaReporte[] = [];
  const totales = new Map<Estado, { n: number; valor: Centavos }>(ESTADOS_DE_LINEA.map((s) => [s, { n: 0, valor: CERO }]));
  const delExtracto = new Map<ClaseDeGasto, { n: number; valor: Centavos; sinCausar: LineaDelExtracto[] }>();
  const ordenadas = [...e.lineas].sort((a, b) => a.fecha.localeCompare(b.fecha));

  // --- Pasada 1: lo que cruzó la plataforma, lo que ya se sabe en World Office, y cuáles son gastos bancarios ---
  const conocido = new Map<string, { estado: Estado; conQue: string }>();
  const gastos: { l: LineaDelExtracto; clase: ClaseDeGasto }[] = [];
  for (const l of ordenadas) {
    const plataforma = e.plataforma.get(l.id);
    const enWo = e.deWorldOffice?.get(l.id);
    const delCreditoAqui = delCredito.get(enTexto(l)) ?? [];
    if (plataforma) {
      conocido.set(l.id, { estado: "Cruzó la plataforma", conQue: plataforma });
      continue;
    }
    if (enWo) {
      conocido.set(l.id, { estado: "La concilia World Office", conQue: enWo });
      // Su CE leído de World Office ya no sirve para otra línea.
      const ce = e.egresosDeWo.find((d) => enWo.startsWith(`${d.numero},`));
      if (ce) e.usados.add(`ce:${ce.numero}:${ce.id_wo ?? ""}`);
      continue;
    }
    const credito = delCreditoAqui.shift();
    if (credito) {
      conocido.set(l.id, { estado: "Cruzó la plataforma", conQue: conQueDelCredito(credito) });
      continue;
    }
    if (l.valor < 0n) {
      const pago = e.pagosDeTarjeta.find((p) => !e.usados.has(p.id) && p.valor === magnitud(l.valor) && cerca(p.fecha, l.fecha));
      if (pago) {
        e.usados.add(pago.id);
        conocido.set(l.id, { estado: "Cruzó la plataforma", conQue: `Pago de la tarjeta de crédito de la empresa: el abono del ${pago.fecha} en el extracto de la tarjeta` });
        continue;
      }
    }
    const clase = l.valor < 0n ? claseDe(l.descripcion) : null;
    if (clase) {
      gastos.push({ l, clase });
      continue;
    }
    const ce = l.valor < 0n ? e.egresosDeWo.find((d) => !e.usados.has(`ce:${d.numero}:${d.id_wo ?? ""}`) && d.valor === magnitud(l.valor) && cerca(d.fecha, l.fecha)) : undefined;
    if (ce) {
      e.usados.add(`ce:${ce.numero}:${ce.id_wo ?? ""}`);
      conocido.set(l.id, { estado: "La concilia World Office", conQue: `${ce.numero}, registrado en World Office el ${ce.fecha}` });
    } else {
      conocido.set(l.id, { estado: "Sin cruzar", conQue: "Ni la plataforma ni lo que se lee de World Office la explica: revísala en la conciliación bancaria de World Office" });
    }
  }

  // --- Pasada 2: cada gasto bancario con un asiento de lo que causó World Office ---------------------------
  // Primero el asiento del mismo valor que nombra la fecha de la línea; después, el del mismo valor; al final, si lo
  // que queda de una clase suma lo mismo que sus líneas sin cruzar (un asiento por varias líneas), esas líneas también.
  const asientoDe = new Map<string, (typeof causados)[number]>();
  if (e.gastosDeWo !== null) {
    for (const conFecha of [true, false]) {
      for (const { l, clase } of gastos) {
        if (asientoDe.has(l.id)) continue;
        const g = causados.find((x) => !causadoUsado.has(x.k) && x.clase === clase && x.valor === magnitud(l.valor) && (!conFecha || x.concepto.includes(l.fecha)));
        if (g) {
          causadoUsado.add(g.k);
          asientoDe.set(l.id, g);
        }
      }
    }
    for (const g of GASTOS) {
      const libres = gastos.filter((x) => x.clase === g.nombre && !asientoDe.has(x.l.id));
      const sobrantes = causados.filter((x) => x.clase === g.nombre && !causadoUsado.has(x.k));
      if (libres.length === 0 || sobrantes.length === 0) continue;
      if (sumar(CERO, ...libres.map((x) => magnitud(x.l.valor))) !== sumar(CERO, ...sobrantes.map((x) => x.valor))) continue;
      for (const x of sobrantes) causadoUsado.add(x.k);
      for (const x of libres) asientoDe.set(x.l.id, sobrantes[0] as (typeof causados)[number]);
    }
  }
  for (const { l, clase } of gastos) {
    const actual = delExtracto.get(clase) ?? { n: 0, valor: CERO, sinCausar: [] };
    actual.n += 1;
    actual.valor = sumar(actual.valor, magnitud(l.valor));
    delExtracto.set(clase, actual);
    const g = asientoDe.get(l.id);
    if (e.gastosDeWo === null) conocido.set(l.id, { estado: "Sin cruzar", conQue: `Gasto bancario: ${e.mensajeDeWo === "" ? "no se pudo leer lo que causó World Office" : e.mensajeDeWo}` });
    else if (g) conocido.set(l.id, { estado: "La concilia World Office", conQue: `Gasto bancario que causó World Office en ${g.documento}` });
    else {
      actual.sinCausar.push(l);
      conocido.set(l.id, { estado: "Sin cruzar", conQue: "Gasto bancario que World Office no causó: mira «Gastos bancarios»" });
    }
  }

  for (const l of ordenadas) {
    const { estado, conQue } = conocido.get(l.id) ?? { estado: "Sin cruzar" as Estado, conQue: "" };
    const total = totales.get(estado) ?? { n: 0, valor: CERO };
    totales.set(estado, { n: total.n + 1, valor: sumar(total.valor, l.valor) });
    filas.push({ fecha: l.fecha, descripcion: l.descripcion, referencia: l.referencia, valor: formatoPesos(l.valor), estado, con_que: conQue });
  }

  const totalDelExtracto = sumar(CERO, ...ordenadas.map((l) => l.valor));
  const porEstado = ESTADOS_DE_LINEA.map((s) => {
    const t = totales.get(s) ?? { n: 0, valor: CERO };
    return `${s}: ${lineas(t.n)}, ${formatoPesos(t.valor)}`;
  }).join(" · ");
  const notaDelExtracto = `Extracto de ${sede.nombre}, ${mesEnPalabras(periodo)}: ${lineas(ordenadas.length)}. ${porEstado}. Total del extracto: ${formatoPesos(totalDelExtracto)}, la suma de los tres estados (el movimiento del mes; el extracto no trae saldo). World Office causa y concilia; la plataforma controla que esté bien. «La concilia World Office» es lo que se lee de World Office por API: los gastos bancarios que causó su conciliación y los egresos registrados allá. Lo que World Office concilia por dentro y la API no expone queda «Sin cruzar» (supuesto).${e.mensajeDeEgresos ? ` ${e.mensajeDeEgresos}` : ""}`;

  // --- Gastos bancarios: lo del extracto contra lo que causó World Office ---------------------------------
  const clases: ClaseDeGasto[] = [...GASTOS.map((g) => g.nombre), ...(causados.some((g) => g.clase === "Otros") ? (["Otros"] as const) : [])];
  const filasDeGastos: FilaReporte[] = [];
  let enElExtracto = CERO;
  let causadoTotal = CERO;
  for (const clase of clases) {
    const ext = delExtracto.get(clase) ?? { n: 0, valor: CERO, sinCausar: [] };
    const deWo = causados.filter((g) => g.clase === clase);
    const causado = sumar(CERO, ...deWo.map((g) => g.valor));
    enElExtracto = sumar(enElExtracto, ext.valor);
    causadoTotal = sumar(causadoTotal, causado);
    const diferencia = restar(ext.valor, causado);
    let queHacer = "Nada: cuadra.";
    if (e.gastosDeWo === null) queHacer = "Cuando World Office deje leer, carga otra vez el extracto en «Fuentes» y procésalo.";
    else if (diferencia > 0n) {
      const cuales = ext.sinCausar.map((l) => `${l.descripcion} del ${l.fecha} por ${formatoPesos(magnitud(l.valor))}`).join("; ");
      queHacer = `Falta causar ${formatoPesos(diferencia)}: pídele a World Office que concilie ${cuales === "" ? "esas líneas" : cuales} en su conciliación bancaria (o regístralo allá) y, cuando esté, carga otra vez el extracto en «Fuentes» y procésalo.`;
    } else if (diferencia < 0n) {
      const sobrantes = [...new Set(deWo.filter((g) => !causadoUsado.has(g.k)).map((g) => g.documento))].join(", ");
      queHacer = `World Office causó ${formatoPesos(magnitud(diferencia))} de más: corrígelo en World Office${sobrantes === "" ? "" : ` (${sobrantes})`} y, cuando esté, carga otra vez el extracto en «Fuentes» y procésalo.`;
    }
    filasDeGastos.push({
      gasto: clase, lineas_del_extracto: String(ext.n), en_el_extracto: formatoPesos(ext.valor),
      causado_por_world_office: e.gastosDeWo === null ? "Sin leer" : formatoPesos(causado), diferencia: e.gastosDeWo === null ? "Sin leer" : formatoPesos(diferencia),
      que_hacer: queHacer,
    });
  }
  const diferenciaTotal = restar(enElExtracto, causadoTotal);
  filasDeGastos.push({
    gasto: "Total", lineas_del_extracto: String(filasDeGastos.reduce((s, f) => s + Number(f["lineas_del_extracto"]), 0)), en_el_extracto: formatoPesos(enElExtracto),
    causado_por_world_office: e.gastosDeWo === null ? "Sin leer" : formatoPesos(causadoTotal), diferencia: e.gastosDeWo === null ? "Sin leer" : formatoPesos(diferenciaTotal),
    que_hacer: e.gastosDeWo === null ? "Cuando World Office deje leer, carga otra vez el extracto en «Fuentes» y procésalo." : diferenciaTotal === CERO && filasDeGastos.every((f) => f["diferencia"] === formatoPesos(CERO)) ? "Nada: cuadra." : "Revisa las filas con diferencia.",
  });
  const leido = e.gastosDeWo === null
    ? `${e.mensajeDeWo === "" ? "No se pudo leer lo que causó World Office." : e.mensajeDeWo} El extracto trae ${formatoPesos(enElExtracto)} en gastos bancarios; lo causado queda «Sin leer».`
    : `El extracto trae ${formatoPesos(enElExtracto)} en gastos bancarios; World Office causó ${formatoPesos(causadoTotal)} (diferencia: ${formatoPesos(diferenciaTotal)}).`;
  const notaDeGastos = `${leido} Gastos de ${sede.nombre}, ${mesEnPalabras(periodo)}: cuota de manejo, comisiones y 4×1000 del extracto, contra los asientos de los documentos NC que generó la conciliación bancaria de World Office en el centro de costo ${sede.centro_costo_wo}, leídos por API (listarDocContable y contabilidad/asientos). La plataforma no causa estos gastos ni los corrige: World Office causa y concilia; la plataforma controla que esté bien. Que World Office los cause como NC generada por él y que se reconozcan por la descripción es supuesto.`;

  return [
    { sede_id: sede.id, periodo, titulo: TITULO_DEL_EXTRACTO, nota: notaDelExtracto, filas },
    { sede_id: sede.id, periodo, titulo: TITULO_DE_GASTOS, nota: notaDeGastos, filas: filasDeGastos },
  ];
}
