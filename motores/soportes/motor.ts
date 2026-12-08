// R5 · Motor de soportes que no son factura electrónica (decisión 0005, d y g; decisión 0006). Función pura: sin red,
// sin reloj y sin base. El día llega como dato (`hoy`), igual que los soportes, las reglas y lo ya propuesto.
// Nunca llama al modelo de lenguaje: los soportes le llegan ya completos y con el tratamiento que decidió el contador
// (o que propuso una regla por proveedor), y la cuenta de la decisión, la regla o el historial.
//
// Propone:
//   · documento soporte (DS): compras a un no obligado a facturar, por proveedor, sede y semana. Sale por crearCompra
//     con el código del parámetro `soportes.codigo_documento_soporte` (SUPUESTO) y prefijo y número externos.
//   · nota de contabilidad (CC interno, NC en World Office): caja menor y gastos con recibo, por sede y semana, con un
//     asiento por soporte (el gasto al débito y la caja menor o la cuenta por pagar al crédito).
// La semana va de lunes a domingo; si el mes termina antes del domingo, la parte del mes cierra el último día. El
// documento de una semana solo se propone cuando su cierre ya pasó: antes, espera. Un soporte que llega después de
// propuesta su semana va a la siguiente, con la nota «llegó tarde»; no reabre lo propuesto.
import type { Centavos } from "../../nucleo/dinero";
import { centavos } from "../../nucleo/dinero";
import type { SoporteEntrada } from "../../nucleo/soportes/tipos";
import { finDeMes, parametroVigente } from "../lectura";
import type { CampoExplicado, CatalogoEntrada, DocumentoExistente, DocumentoPropuesto, ExcepcionPropuesta, LineaPropuesta, ParametroEntrada, ResultadoMotor, SedeEntrada } from "../tipos";

export interface EntradaSoportes {
  soportes: SoporteEntrada[];
  sedes: SedeEntrada[];
  catalogo: CatalogoEntrada[];
  parametros: ParametroEntrada[];
  existentes: DocumentoExistente[]; // lo ya propuesto de Compras (menos lo descartado)
  periodosCerrados: { sede_id: string; mes: string }[]; // de Compras
  hoy: string; // AAAA-MM-DD en hora de Bogotá: es un dato, no un reloj
}

export interface ResultadoSoportes extends ResultadoMotor {
  // Qué soporte quedó en qué documento (por su llave de origen). La base lo guarda en el soporte.
  asignaciones: { soporte_id: string; llave: string; tarde: boolean }[];
  // Los de una semana que todavía no cierra: salen cuando pase `hasta`.
  esperan: { soporte_id: string; hasta: string }[];
}

const DIA_MS = 86_400_000;
const comoFecha = (texto: string): Date => new Date(`${texto}T00:00:00Z`);
const aTexto = (fecha: Date): string => fecha.toISOString().slice(0, 10);
const sumarDias = (texto: string, dias: number): string => aTexto(new Date(comoFecha(texto).getTime() + dias * DIA_MS));
const esFecha = (texto: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(texto) && aTexto(comoFecha(texto)) === texto;

// El lunes de la semana de una fecha.
export function semanaDe(fecha: string): string {
  const dia = comoFecha(fecha).getUTCDay(); // 0 domingo … 6 sábado
  return sumarDias(fecha, -((dia + 6) % 7));
}

// El último día de la parte de la semana que cae en el mes de la fecha: el domingo, o el fin de mes si llega antes.
export function cierreDeSemana(fecha: string): string {
  const domingo = sumarDias(semanaDe(fecha), 6);
  const fin = finDeMes(fecha.slice(0, 7));
  return domingo < fin ? domingo : fin;
}

// La llave de origen de un documento de soportes. El mes va en la llave porque una semana puede partirse en dos meses.
export function llaveDeSoportes(tratamiento: SoporteEntrada["tratamiento"], grupo: { sede: string; proveedor: string; fecha: string }): string {
  const semana = semanaDe(grupo.fecha);
  const mes = grupo.fecha.slice(0, 7);
  return tratamiento === "documento_soporte" ? `soportes:DS:${grupo.proveedor}:${grupo.sede}:${mes}:${semana}` : `soportes:NC:${grupo.sede}:${mes}:${semana}`;
}

// Las mismas claves de excepción al reprocesar: no se abre dos veces la misma.
const llaveDeExcepcion = (soporte: SoporteEntrada, motivo: string): string => `soporte:${soporte.id}:${motivo}`;

const SIGUIENTE: Record<string, string> = {
  soporte_sin_datos: "Completa en el soporte la fecha y qué se compró. Lo hace el auxiliar contable. Al guardarlo, el siguiente «Procesar» lo toma.",
  proveedor_sin_identificacion: "Un documento soporte necesita la cédula o el NIT del proveedor. Escríbela en el soporte, o cambia su tratamiento a nota de contabilidad si es un gasto con recibo.",
  valor_ilegible: "Escribe el valor del soporte tal como aparece en la foto. Si la foto no se lee, pídele a la sede otra foto.",
  soporte_repetido: "Ya hay otro soporte con la misma foto, o con el mismo proveedor, fecha y valor. Si es el mismo, descarta este; si son dos compras distintas, dilo en el concepto y procésalo otra vez.",
  soporte_periodo_cerrado: "El mes de este soporte está cerrado para la sede. Si debe entrar, reabre el mes con su motivo; si no, descártalo y regístralo en el mes siguiente.",
  sin_regla: "Elige la cuenta del gasto en el soporte. Al guardar el tratamiento queda como regla del proveedor para la próxima vez.",
};

const esCentavos = (texto: string): boolean => /^\d+$/.test(texto.trim());

function parametro(parametros: readonly ParametroEntrada[], fecha: string, clave: string, omision: string): string {
  return parametroVigente(parametros, fecha, clave)?.valor ?? omision;
}

export function procesarSoportes(entrada: EntradaSoportes): ResultadoSoportes {
  const propuestas: DocumentoPropuesto[] = [];
  const excepciones: ExcepcionPropuesta[] = [];
  const asignaciones: ResultadoSoportes["asignaciones"] = [];
  const esperan: ResultadoSoportes["esperan"] = [];

  const llavesTomadas = new Set(entrada.existentes.map((d) => d.llave_origen));
  const cerrados = new Set(entrada.periodosCerrados.map((p) => `${p.sede_id}:${p.mes}`));
  const sedeDe = new Map(entrada.sedes.map((s) => [s.id, s]));
  const nombreCuenta = new Map(entrada.catalogo.filter((c) => c.tipo === "cuenta").map((c) => [c.codigo, c.nombre]));

  // Orden fijo: el primero que se cargó gana en los repetidos, y la salida no depende del orden de llegada.
  const ordenados = [...entrada.soportes].sort((a, b) => (a.cargado_en === b.cargado_en ? (a.id < b.id ? -1 : 1) : a.cargado_en < b.cargado_en ? -1 : 1));

  const excepcion = (s: SoporteEntrada, motivo: string, detalle: Record<string, string> = {}) => {
    excepciones.push({
      motivo, sede_id: s.sede_id, modulo: "compras", periodo: esFecha(s.fecha) ? s.fecha.slice(0, 7) : s.cargado_en.slice(0, 7), fuente_id: "",
      detalle: { soporte: s.id, proveedor: s.proveedor_nombre || s.proveedor, concepto: s.concepto, ...detalle }, siguiente_accion: SIGUIENTE[motivo] ?? "Revísalo en el soporte.", llave: llaveDeExcepcion(s, motivo),
    });
  };

  // 1. Lo que no se puede proponer, con su motivo; y los repetidos.
  const vistos = { huellas: new Map<string, string>(), datos: new Map<string, string>() };
  const validos: SoporteEntrada[] = [];
  for (const s of ordenados) {
    // Lo que ya está en un documento que sigue vivo no se vuelve a mirar.
    if (s.llave_documento && llavesTomadas.has(s.llave_documento)) {
      vistos.huellas.set(s.huella, s.id);
      continue;
    }
    if (!esFecha(s.fecha) || s.concepto.trim() === "") {
      excepcion(s, "soporte_sin_datos");
      continue;
    }
    if (!esCentavos(s.valor) || BigInt(s.valor) === 0n) {
      excepcion(s, "valor_ilegible", { valor: s.valor });
      continue;
    }
    if (s.tratamiento === "documento_soporte" && s.proveedor.trim() === "") {
      excepcion(s, "proveedor_sin_identificacion");
      continue;
    }
    const claveDatos = `${s.proveedor || s.proveedor_nombre.toUpperCase()}|${s.fecha}|${s.valor}`;
    const igual = (s.huella !== "" ? vistos.huellas.get(s.huella) : undefined) ?? vistos.datos.get(claveDatos);
    if (igual) {
      excepcion(s, "soporte_repetido", { igual_a: igual });
      continue;
    }
    if (s.huella !== "") vistos.huellas.set(s.huella, s.id);
    vistos.datos.set(claveDatos, s.id);
    if (cerrados.has(`${s.sede_id}:${s.fecha.slice(0, 7)}`)) {
      excepcion(s, "soporte_periodo_cerrado", { mes: s.fecha.slice(0, 7) });
      continue;
    }
    if (!s.cuenta) {
      excepcion(s, "sin_regla");
      continue;
    }
    validos.push(s);
  }

  // 2. La semana de cada soporte: la suya, o la siguiente libre si la suya ya tiene documento («llegó tarde»).
  interface Ubicado { s: SoporteEntrada; fecha: string; llave: string; tarde: boolean }
  const grupos = new Map<string, Ubicado[]>();
  for (const s of validos) {
    let fecha = s.fecha;
    let tarde = false;
    let llave = llaveDeSoportes(s.tratamiento, { sede: s.sede_id, proveedor: s.proveedor, fecha });
    for (let vueltas = 0; llavesTomadas.has(llave) && vueltas < 60; vueltas += 1) {
      fecha = sumarDias(cierreDeSemana(fecha), 1);
      tarde = true;
      llave = llaveDeSoportes(s.tratamiento, { sede: s.sede_id, proveedor: s.proveedor, fecha });
    }
    const cierre = cierreDeSemana(fecha);
    if (!(entrada.hoy > cierre)) {
      esperan.push({ soporte_id: s.id, hasta: cierre });
      continue;
    }
    const lista = grupos.get(llave) ?? [];
    lista.push({ s, fecha, llave, tarde });
    grupos.set(llave, lista);
  }

  // 3. Un documento por grupo.
  for (const llave of [...grupos.keys()].sort()) {
    const lista = grupos.get(llave) ?? [];
    const primero = lista[0];
    if (!primero) continue;
    const { s: base } = primero;
    const sede = sedeDe.get(base.sede_id);
    const fecha = cierreDeSemana(primero.fecha);
    const esDs = base.tratamiento === "documento_soporte";
    const lineas: LineaPropuesta[] = [];
    let total = 0n;
    for (const { s, tarde } of lista) {
      const valor = centavos(BigInt(s.valor));
      total += valor;
      const cuenta = s.cuenta ?? "";
      const descripcion = `${s.concepto.trim()}${s.numero ? ` · ${s.numero}` : ""}${s.no_deducible ? " (no deducible)" : ""}${tarde ? " (llegó tarde)" : ""}`.slice(0, 240);
      const tercero = s.proveedor.trim() === "" ? null : s.proveedor;
      lineas.push({
        cuenta, tercero, centro_costo: sede?.centro_costo_wo ?? null, descripcion, debito: valor, credito: centavos(0n),
        explicacion: { origen: "fuente", detalle: `Soporte de ${s.proveedor_nombre || "proveedor sin nombre"} del ${s.fecha}${nombreCuenta.has(cuenta) ? `; cuenta ${cuenta} ${nombreCuenta.get(cuenta)}` : ""}` },
      });
      if (!esDs) {
        const contrapartida = s.caja_menor ? parametro(entrada.parametros, fecha, "soportes.cuenta_caja_menor", "110510") : parametro(entrada.parametros, fecha, "soportes.cuenta_por_pagar", "233595");
        lineas.push({
          cuenta: contrapartida, tercero, centro_costo: sede?.centro_costo_wo ?? null, descripcion: s.caja_menor ? "Caja menor" : "Por pagar al proveedor", debito: centavos(0n), credito: valor,
          explicacion: { origen: "parametro", detalle: s.caja_menor ? "soportes.cuenta_caja_menor" : "soportes.cuenta_por_pagar" },
        });
      }
    }
    if (esDs) {
      lineas.push({
        cuenta: parametro(entrada.parametros, fecha, "soportes.cuenta_proveedores", "220505"), tercero: base.proveedor, centro_costo: sede?.centro_costo_wo ?? null,
        descripcion: `Por pagar a ${base.proveedor_nombre || base.proveedor}`, debito: centavos(0n), credito: centavos(total),
        explicacion: { origen: "parametro", detalle: "soportes.cuenta_proveedores" },
      });
    }

    const tardes = lista.filter((u) => u.tarde).length;
    const semana = semanaDe(primero.fecha);
    const campos: CampoExplicado[] = [
      { campo: "Soportes", valor: `${lista.length} ${lista.length === 1 ? "soporte" : "soportes"} de la semana del ${semana} al ${fecha}`, origen: "fuente" },
      esDs
        ? { campo: "Proveedor", valor: base.proveedor_nombre || base.proveedor, origen: "fuente", detalle: "No obligado a facturar: documento soporte, acumulado por semana (investigación, §2)." }
        : { campo: "Sede", valor: sede?.nombre ?? "", origen: "sede", detalle: "Caja menor y gastos con recibo de la sede, agrupados por semana." },
      { campo: "Tratamiento", valor: esDs ? "Documento soporte" : "Nota de contabilidad", origen: lista.every((u) => u.s.cuenta) ? "regla" : "correccion", detalle: "Lo decidió el contador o lo propuso la regla del proveedor." },
      { campo: "Cupo de World Office", valor: "1 documento", origen: "calculo", detalle: `Agrupa ${lista.length} ${lista.length === 1 ? "soporte" : "soportes"} en un solo envío.` },
    ];
    if (esDs) campos.push({ campo: "Tipo de documento en World Office", valor: parametro(entrada.parametros, fecha, "soportes.codigo_documento_soporte", "DS"), origen: "parametro", detalle: "soportes.codigo_documento_soporte: SUPUESTO; no está entre los tipos de compra de la especificación." });
    const alertas: string[] = [];
    if (tardes > 0) alertas.push(tardes === 1 ? "1 soporte llegó tarde: su semana ya tenía documento y va en esta." : `${tardes} soportes llegaron tarde: su semana ya tenía documento y van en esta.`);
    const noDeducibles = lista.filter((u) => u.s.no_deducible).length;
    if (noDeducibles > 0) alertas.push(noDeducibles === 1 ? "1 gasto va marcado no deducible." : `${noDeducibles} gastos van marcados no deducibles.`);

    const tercero = esDs ? base.proveedor : parametro(entrada.parametros, fecha, "tercero.empresa", "") || lineas.find((l) => l.tercero)?.tercero || null;
    propuestas.push({
      sede_id: base.sede_id, modulo: "compras", periodo: fecha.slice(0, 7), fecha, clase: "contable", tipo_documento: esDs ? "DS" : "CC", tercero,
      llave_origen: llave, fuente_id: null, regla_id: null, total: centavos(total) as Centavos, lineas,
      explicacion: {
        campos, alertas,
        datos: { soportes: lista.map((u) => u.s.id).join(","), semana, ...(esDs ? { codigo_wo: parametro(entrada.parametros, fecha, "soportes.codigo_documento_soporte", "DS") } : {}) },
      },
    });
    for (const u of lista) asignaciones.push({ soporte_id: u.s.id, llave, tarde: u.tarde });
  }

  asignaciones.sort((a, b) => (a.soporte_id < b.soporte_id ? -1 : 1));
  esperan.sort((a, b) => (a.soporte_id < b.soporte_id ? -1 : 1));
  excepciones.sort((a, b) => (a.llave < b.llave ? -1 : 1));
  return { propuestas, excepciones, asignaciones, esperan };
}
