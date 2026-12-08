// R30 · El anticipo cruzado con la factura que llega después (D127 [S]). Función pura: sin red, sin reloj y sin base.
// Un anticipo es un CE que pagó a un proveedor sin factura (débito a la cuenta de anticipos, crédito a bancos). Cuando
// llega la factura del mismo proveedor y la misma sede, se propone el cruce como una nota de contabilidad (tipo CC, que
// sale a World Office como NC por crearDocContable): débito a proveedores y crédito a la cuenta del anticipo, por lo
// menor entre lo que queda del anticipo y lo que se debe de la factura. Si el anticipo es mayor, su resto queda abierto;
// si es menor, la factura queda con su saldo por pagar (un egreso posterior lo paga).
// Qué factura: la que el anticipo nombra; si no nombra ninguna, la única del proveedor que llegó después; si hay
// varias, la única con el valor del anticipo (dentro de la tolerancia); si no, a revisión con las dos más cercanas.
// Límite verificado en la especificación: el asiento de crearDocContable no lleva documento cruce. La NC deja bien el
// saldo de la cuenta y del tercero, pero la cartera por documento de World Office puede seguir mostrando la FC por
// pagar y el anticipo abierto (D130, supuesto a probar con una cuenta real).
import { diasEntre } from "../../nucleo/cruce";
import { CERO, centavos, formatoPesos, restar, sumar, type Centavos } from "../../nucleo/dinero";
import { lectorDeParametros, leerEntero } from "../lectura";
import type { CampoExplicado, DocumentoExistente, DocumentoPropuesto, EntradaMotor, ExcepcionPropuesta, LineaPropuesta, ParametroEntrada, SedeEntrada } from "../tipos";
import { facturasAbiertas, magnitud, objeto, texto, type Factura } from "./facturas";

export const TIPO_DEL_CRUCE = "CC"; // nota de contabilidad: sale como NC por crearDocContable (conector-wo/rutas.ts)
export const LIMITE_DEL_DOCUMENTO_CRUCE =
  "World Office no recibe por la API a qué factura se cruza: el asiento no lleva documento cruce. Esta nota deja bien el saldo de la cuenta y del proveedor; si la cartera por documento de World Office sigue mostrando la factura por pagar y el anticipo abierto, el contador los cruza allá con los números de abajo.";

// Un anticipo con lo que le queda por cruzar.
export interface Anticipo {
  llave: string;
  sede_id: string;
  nit: string;
  fecha: string;
  valor: Centavos; // lo que se giró
  saldo: Centavos; // lo que queda por cruzar
  cuenta: string | null; // la que debitó su CE, si se conocen sus líneas
  numero: string; // cómo lo conoce World Office
  referencia: string;
  facturaEsperada: string | null;
  cruces: { llave: string; factura: string; valor: Centavos; estado: string }[];
}

// Estados que ya pasaron por una persona: un anticipo por revisar todavía no se cruza.
const CRUZABLE = new Set(["aprobado", "en_cola", "incierto", "confirmado"]);

const datosDe = (doc: DocumentoExistente): Record<string, unknown> => objeto(doc.explicacion["datos"]);
// Un cruce descartado, devuelto o reversado no cuenta: el anticipo y la factura vuelven a quedar abiertos.
const esCruce = (doc: DocumentoExistente): boolean => !["descartado", "rechazado", "reversado"].includes(doc.estado) && datosDe(doc)["tipo"] === "cruce_anticipo";
const entero = (valor: unknown): bigint | null => (typeof valor === "string" && /^\d+$/.test(valor) ? BigInt(valor) : null);

// La historia (R25) deja el anticipo en el primer nivel de la explicación; el motor, en `datos`.
function pendienteDe(doc: DocumentoExistente): bigint | null {
  return entero(doc.explicacion["anticipo_pendiente"]) ?? entero(datosDe(doc)["anticipo_pendiente"]);
}

export function anticiposDe(existentes: readonly DocumentoExistente[]): Anticipo[] {
  const cruces = existentes.filter(esCruce);
  const anticipos: Anticipo[] = [];
  for (const doc of existentes) {
    const valor = pendienteDe(doc);
    if (doc.tipo_documento !== "CE" || doc.estado === "descartado" || valor === null || valor <= 0n || !doc.sede_id || !doc.fecha || !doc.tercero) continue;
    const suyos = cruces.filter((c) => datosDe(c)["anticipo"] === doc.llave_origen).map((c) => ({
      llave: c.llave_origen, factura: texto(datosDe(c)["factura"]), valor: centavos(entero(datosDe(c)["aplicado"]) ?? 0n), estado: c.estado,
    }));
    const debito = (doc.lineas ?? []).find((l) => l.debito > 0n);
    const referencia = texto(doc.explicacion["referencia"]) || texto(datosDe(doc)["referencia"]);
    const esperada = texto(doc.explicacion["factura_esperada"]) || texto(datosDe(doc)["factura_esperada"]);
    anticipos.push({
      llave: doc.llave_origen, sede_id: doc.sede_id, nit: doc.tercero, fecha: doc.fecha, valor: centavos(valor),
      saldo: restar(centavos(valor), sumar(...suyos.map((c) => c.valor))), cuenta: debito?.cuenta ?? null,
      numero: doc.numero_wo ?? `CE del ${doc.fecha}`, referencia, facturaEsperada: esperada === "" ? null : esperada, cruces: suyos,
    });
  }
  return anticipos;
}

export type Eleccion = { factura: Factura; como: string } | { revisar: Factura[] } | null;

// Qué factura cruza con el anticipo, entre las del mismo proveedor y sede que llegaron después y siguen por pagar.
export function facturaDelAnticipo(anticipo: Anticipo, facturas: readonly Factura[], tolerancia: Centavos): Eleccion {
  const candidatas = facturas.filter((f) => !f.partida && f.sede_id === anticipo.sede_id && f.nit === anticipo.nit && f.fecha >= anticipo.fecha && f.saldo > tolerancia);
  if (candidatas.length === 0) return null;
  // El anticipo que nombra su factura solo cruza con ella: si no llegó (o no está por pagar), espera.
  if (anticipo.facturaEsperada) {
    const nombrada = candidatas.find((f) => f.numero === anticipo.facturaEsperada);
    return nombrada ? { factura: nombrada, como: `El anticipo nombra la factura ${nombrada.numero}` } : null;
  }
  const [unica, ...otras] = candidatas;
  if (unica && otras.length === 0) return { factura: unica, como: `Es la única factura del proveedor que llegó después del anticipo: ${unica.numero}` };
  const conSuValor = candidatas.filter((f) => magnitud(restar(f.saldo, anticipo.saldo)) <= tolerancia);
  const [igual, ...masIguales] = conSuValor;
  if (igual && masIguales.length === 0) return { factura: igual, como: `Es la única factura del proveedor que llegó después con el valor del anticipo: ${igual.numero}` };
  // Las dos más cercanas en valor y, entre iguales, en fecha.
  const cercania = (f: Factura): [bigint, number] => [magnitud(restar(f.saldo, anticipo.saldo)), Math.abs(diasEntre(anticipo.fecha, f.fecha))];
  const ordenadas = [...candidatas].sort((a, b) => {
    const [va, fa] = cercania(a);
    const [vb, fb] = cercania(b);
    return va < vb ? -1 : va > vb ? 1 : fa - fb || a.fecha.localeCompare(b.fecha);
  });
  return { revisar: ordenadas.slice(0, 2) };
}

export interface ContextoDelCruce {
  entrada: EntradaMotor;
  facturas: Factura[]; // se les baja el saldo con cada cruce propuesto
  yaPropuestas: Set<string>;
  nombreDe: Map<string, string>;
}

// Los cruces de los anticipos abiertos: propuestas (CC) y, si hay dos facturas candidatas, una excepción.
export function cruzarAnticipos(ctx: ContextoDelCruce): { propuestas: DocumentoPropuesto[]; excepciones: ExcepcionPropuesta[] } {
  const propuestas: DocumentoPropuesto[] = [];
  const excepciones: ExcepcionPropuesta[] = [];
  for (const anticipo of anticiposDe(ctx.entrada.existentes)) {
    const doc = ctx.entrada.existentes.find((d) => d.llave_origen === anticipo.llave);
    if (!doc || !CRUZABLE.has(doc.estado) || anticipo.saldo <= 0n) continue;
    // Un cruce por revisar o por enviar de este anticipo: se espera a que salga antes de proponer otro.
    if (anticipo.cruces.some((c) => c.estado !== "confirmado")) continue;
    const sede = ctx.entrada.sedes.find((s) => s.id === anticipo.sede_id);
    if (!sede) continue;
    let vigentes: { proveedores: string; anticipos: string; tolerancia: Centavos };
    try {
      const leer = lectorDeParametros(ctx.entrada.parametros, anticipo.fecha);
      vigentes = { proveedores: leer("cuenta.proveedores"), anticipos: leer("cuenta.anticipos_proveedores"), tolerancia: centavos(leerEntero(leer, "cruce.tolerancia")) };
    } catch {
      continue; // sin parámetros no se arma; el pago que falte parámetro ya lo dice como excepción
    }
    const eleccion = facturaDelAnticipo(anticipo, ctx.facturas, vigentes.tolerancia);
    if (!eleccion) continue;
    const proveedor = `${ctx.nombreDe.get(anticipo.nit) ?? "Proveedor"} (NIT ${anticipo.nit})`;
    if ("revisar" in eleccion) {
      const llave = `anticipo_con_dos_facturas:${anticipo.llave}`;
      const ultima = eleccion.revisar.map((f) => f.fecha).sort().at(-1) ?? anticipo.fecha;
      excepciones.push({
        motivo: "anticipo_con_dos_facturas", sede_id: anticipo.sede_id, modulo: "egresos", periodo: ultima.slice(0, 7), fuente_id: null, llave,
        detalle: {
          proveedor, anticipo: anticipo.numero, valor: formatoPesos(anticipo.saldo), fecha: anticipo.fecha,
          facturas: eleccion.revisar.map((f) => `${f.numero} del ${f.fecha} por ${formatoPesos(f.saldo)}`).join("; "),
        },
        siguiente_accion: `El anticipo no nombra su factura y dos del mismo proveedor pueden ser la suya. Escriba en World Office a cuál se aplica o pida al proveedor que lo diga, y vuelva a procesar Egresos; mientras tanto el anticipo sigue abierto.`,
      });
      continue;
    }
    const { factura, como } = eleccion;
    const llave = `anticipo:${anticipo.llave}:${factura.llave}`;
    if (ctx.yaPropuestas.has(llave)) continue;
    ctx.yaPropuestas.add(llave);
    const aplicado = anticipo.saldo < factura.saldo ? anticipo.saldo : factura.saldo;
    const saldoAnticipo = restar(anticipo.saldo, aplicado);
    const saldoFactura = restar(factura.saldo, aplicado);
    propuestas.push(armarCruce({ anticipo, factura, como, aplicado, saldoAnticipo, saldoFactura, sede, proveedor, cuentaProveedores: vigentes.proveedores, cuentaAnticipo: anticipo.cuenta ?? vigentes.anticipos, cuentaDelAnticipoConocida: anticipo.cuenta !== null }));
    factura.saldo = saldoFactura;
  }
  return { propuestas, excepciones };
}

export function saldoQueQueda(saldoAnticipo: Centavos, saldoFactura: Centavos, factura: string): string {
  if (saldoAnticipo > 0n) return `Del anticipo quedan ${formatoPesos(saldoAnticipo)} abiertos`;
  if (saldoFactura > 0n) return `De la factura ${factura} quedan ${formatoPesos(saldoFactura)} por pagar`;
  return "Ninguno: el anticipo cubre lo que se debía de la factura";
}

function armarCruce(d: {
  anticipo: Anticipo; factura: Factura; como: string; aplicado: Centavos; saldoAnticipo: Centavos; saldoFactura: Centavos; sede: SedeEntrada; proveedor: string;
  cuentaProveedores: string; cuentaAnticipo: string; cuentaDelAnticipoConocida: boolean;
}): DocumentoPropuesto {
  const { anticipo, factura, aplicado, sede } = d;
  const fecha = factura.fecha > anticipo.fecha ? factura.fecha : anticipo.fecha;
  const linea = (cuenta: string, descripcion: string, debito: Centavos, credito: Centavos, detalle: string): LineaPropuesta => ({
    cuenta, tercero: anticipo.nit, centro_costo: sede.centro_costo_wo, descripcion, debito, credito, explicacion: { origen: "parametro", detalle },
  });
  const lineas = [
    linea(d.cuentaProveedores, `Cruce del anticipo ${anticipo.numero} con la factura ${factura.numero}`, aplicado, CERO, `Cuenta del parámetro cuenta.proveedores; lo que se debía de ${factura.numero}: ${formatoPesos(factura.saldo)}`),
    linea(d.cuentaAnticipo, `Anticipo ${anticipo.numero} aplicado a ${factura.numero}`, CERO, aplicado, d.cuentaDelAnticipoConocida ? "La cuenta que debitó el comprobante del anticipo" : "Cuenta del parámetro cuenta.anticipos_proveedores"),
  ];
  const retencion = restar(factura.total, factura.neto);
  const saldo = saldoQueQueda(d.saldoAnticipo, d.saldoFactura, factura.numero);
  const campos: CampoExplicado[] = [
    { campo: "Sede", valor: sede.nombre, origen: "sede", detalle: "La sede del anticipo y de la factura" },
    { campo: "Centro de costo", valor: sede.centro_costo_wo, origen: "sede", detalle: `Centro de costo de la sede ${sede.nombre}` },
    { campo: "Proveedor", valor: d.proveedor, origen: "fuente" },
    { campo: "Factura", valor: factura.numero, origen: "fuente", detalle: `Factura de compra en World Office, del ${factura.fecha}: total ${formatoPesos(factura.total)}${retencion > 0n ? ` menos retención en la fuente ${formatoPesos(retencion)}` : ", sin retención en la fuente"}; se debía ${formatoPesos(factura.saldo)}` },
    { campo: "Anticipo", valor: `${anticipo.numero}, del ${anticipo.fecha}, por ${formatoPesos(anticipo.valor)}`, origen: "fuente", detalle: `Comprobante de egreso del anticipo en World Office${anticipo.referencia ? `, pago ${anticipo.referencia}` : ""}; quedaba por cruzar ${formatoPesos(anticipo.saldo)}` },
    { campo: "Cómo cruzó", valor: d.como, origen: "calculo" },
    { campo: "Valor que cruza", valor: formatoPesos(aplicado), origen: "calculo", detalle: `Lo menor entre lo que quedaba del anticipo (${formatoPesos(anticipo.saldo)}) y lo que se debía de la factura (${formatoPesos(factura.saldo)})` },
    { campo: "Saldo que queda", valor: saldo, origen: "calculo" },
    { campo: "Cuenta", valor: `${d.cuentaProveedores} y ${d.cuentaAnticipo}`, origen: "parametro", detalle: "Débito a proveedores (parámetro cuenta.proveedores) y crédito a anticipos a proveedores. Supuesto sin validar por un contador" },
  ];
  return {
    sede_id: sede.id, modulo: "egresos", periodo: fecha.slice(0, 7), fecha, clase: "contable", tipo_documento: TIPO_DEL_CRUCE, tercero: anticipo.nit,
    llave_origen: `anticipo:${anticipo.llave}:${factura.llave}`, fuente_id: null, regla_id: null, total: aplicado, lineas,
    explicacion: {
      campos,
      alertas: [`Cruza el anticipo ${anticipo.numero} con la factura ${factura.numero}. ${saldo}.`, LIMITE_DEL_DOCUMENTO_CRUCE],
      // Con esto el egreso siguiente sabe qué quedó por pagar de la factura, y el anticipo sabe qué le queda.
      datos: {
        tipo: "cruce_anticipo", anticipo: anticipo.llave, anticipo_numero: anticipo.numero, factura: factura.numero, facturas: factura.llave, aplicado: aplicado.toString(),
        saldo_anticipo: d.saldoAnticipo.toString(), saldo_factura: d.saldoFactura.toString(),
      },
    },
  };
}

// --- Lo que Egresos muestra de cada anticipo ------------------------------------------------------------------------
export type EstadoDelAnticipo =
  | "esperando" // no llegó ninguna factura del proveedor después del anticipo
  | "factura_llego" // llegó y el cruce no se ha propuesto: «Cruzar con FC-…»
  | "mes_cerrado" // llegó, pero el mes del cruce está cerrado para la sede: se cruza al reabrirlo
  | "factura_en_atencion" // World Office la causó, pero Compras la tiene en «Necesita atención»: se cruza al resolverla
  | "dos_facturas" // a revisión: dos facturas pueden ser la suya
  | "por_cruzar" // el cruce está por revisar o por enviar a World Office
  | "cruzado"; // en World Office y sin saldo

export interface VistaDeAnticipo {
  llave: string;
  sede_id: string;
  nit: string;
  numero: string;
  fecha: string;
  valor: Centavos;
  saldo: Centavos; // lo que le queda por cruzar, contando los cruces propuestos
  estado: EstadoDelAnticipo;
  factura: string | null; // la factura con que cruza o cruzaría
  saldoQueQueda: string | null; // dicho en una frase
  periodo: string | null; // el mes en que quedaría el cruce (el de la fecha más tardía entre anticipo y factura)
  cruces: Anticipo["cruces"];
}

// Calcula, con las mismas reglas del motor, qué le pasa a cada anticipo. `existentes`: los de egresos y las facturas de
// compras, como los recibe el motor.
// `enAtencion`: las facturas de compra que World Office causó y que Compras tiene en «Necesita atención» (sin documento
// todavía), con su número, el proveedor y la sede: el anticipo dice que su factura llegó y por qué no cruza aún.
export function estadoDeAnticipos(
  existentes: readonly DocumentoExistente[], parametros: readonly ParametroEntrada[] = [], enAtencion: readonly { numero: string; nit: string; sede_id: string | null }[] = [],
): Map<string, VistaDeAnticipo> {
  const entrada: EntradaMotor = { fuentes: [], sedes: [], catalogo: [], reglas: [], parametros: [...parametros], existentes: [...existentes] };
  const facturas = facturasAbiertas(entrada);
  const vistas = new Map<string, VistaDeAnticipo>();
  for (const a of anticiposDe(existentes)) {
    let tolerancia = CERO;
    try {
      tolerancia = centavos(leerEntero(lectorDeParametros(parametros, a.fecha), "cruce.tolerancia"));
    } catch {
      // sin el parámetro, tolerancia cero
    }
    const base = { llave: a.llave, sede_id: a.sede_id, nit: a.nit, numero: a.numero, fecha: a.fecha, valor: a.valor, saldo: a.saldo, cruces: a.cruces, periodo: null };
    // Un anticipo por revisar todavía no se cruza (el motor tampoco lo cruza).
    const doc = existentes.find((d) => d.llave_origen === a.llave);
    if (doc && !CRUZABLE.has(doc.estado)) {
      vistas.set(a.llave, { ...base, estado: "esperando", factura: null, saldoQueQueda: null });
      continue;
    }
    const pendiente = a.cruces.find((c) => c.estado !== "confirmado");
    if (pendiente) {
      vistas.set(a.llave, { ...base, estado: "por_cruzar", factura: pendiente.factura, saldoQueQueda: null });
      continue;
    }
    if (a.saldo <= 0n) {
      vistas.set(a.llave, { ...base, estado: "cruzado", factura: a.cruces.at(-1)?.factura ?? null, saldoQueQueda: null });
      continue;
    }
    const eleccion = facturaDelAnticipo(a, facturas, tolerancia);
    const atascada = enAtencion.find((f) => f.nit === a.nit && (f.sede_id === null || f.sede_id === a.sede_id) && (a.facturaEsperada === null || f.numero === a.facturaEsperada));
    if (!eleccion && atascada) vistas.set(a.llave, { ...base, estado: "factura_en_atencion", factura: atascada.numero, saldoQueQueda: null });
    else if (!eleccion) vistas.set(a.llave, { ...base, estado: "esperando", factura: null, saldoQueQueda: null });
    else if ("revisar" in eleccion) vistas.set(a.llave, { ...base, estado: "dos_facturas", factura: eleccion.revisar.map((f) => f.numero).join(" o "), saldoQueQueda: null });
    else {
      const aplicado = a.saldo < eleccion.factura.saldo ? a.saldo : eleccion.factura.saldo;
      const periodo = (eleccion.factura.fecha > a.fecha ? eleccion.factura.fecha : a.fecha).slice(0, 7);
      vistas.set(a.llave, { ...base, periodo, estado: "factura_llego", factura: eleccion.factura.numero, saldoQueQueda: saldoQueQueda(restar(a.saldo, aplicado), restar(eleccion.factura.saldo, aplicado), eleccion.factura.numero) });
    }
  }
  // Lo que queda de un cruce por revisar: el saldo que dirá la nota.
  for (const doc of existentes.filter(esCruce)) {
    const vista = vistas.get(texto(datosDe(doc)["anticipo"]));
    if (!vista || vista.estado !== "por_cruzar") continue;
    vista.saldoQueQueda = saldoQueQueda(centavos(entero(datosDe(doc)["saldo_anticipo"]) ?? 0n), centavos(entero(datosDe(doc)["saldo_factura"]) ?? 0n), texto(datosDe(doc)["factura"]));
  }
  return vistas;
}
