// Motor de compras (R2, decisión 0005: World Office causa; la plataforma controla).
// La entrada es la compra que World Office causó solo desde la DIAN, leída por API (fuente «compra_wo», en JSON;
// la lectura vive fuera del motor, en lib/compras-wo.ts). De cada compra sale una propuesta o una excepción:
//   · la sede, el centro de costo y la bodega, con su origen: una regla de sede; si no, el centro de costo que trae
//     World Office, si es el de una sede; si no, el historial de lo que personas aprobaron; si no, «sin sede»;
//   · la contabilización esperada (cuenta por renglón, IVA, retención y proveedor), que debe cuadrar;
//   · si la sede o el centro de costo cambian frente a lo que trae World Office, la marca de corrección: al
//     aprobarla sale por editarCompra. Si no cambian, aprobarla no escribe nada en World Office.
// Función pura: sin red, sin reloj, sin azar y sin base. El dinero va en centavos enteros (`Centavos`).
import {
  CERO, centavos, dePesos, formatoPesos, redondear, restar, sumar, tasa,
  type Centavos, type ReglaRedondeo,
} from "../../nucleo/dinero";
import { POR_HISTORIAL } from "../../nucleo/sugerencias";
import type {
  CampoExplicado, CompraLeida, DocumentoExistente, DocumentoPropuesto, EntradaMotor, ExcepcionPropuesta, FuenteEntrada,
  HistorialCompra, LineaPropuesta, Origen, ParametroEntrada, ReglaEntrada, RenglonLeido, RenglonPorSugerir, ResultadoMotor, SedeEntrada, SugerenciaEntrada,
} from "../tipos";
import { reglasDeSede } from "../lectura";

type Concepto = "compras" | "servicios";
const esConcepto = (valor: unknown): valor is Concepto => valor === "compras" || valor === "servicios";
const DECIMAL = /^\d+(?:\.\d+)?$/;

// Un parámetro que no existe o no rige en la fecha del documento. Se atrapa aquí mismo y sale como excepción.
class ParametroFaltante extends Error {
  constructor(readonly clave: string, readonly razon: string) {
    super(`${clave}: ${razon}`);
  }
}

type Lector = (clave: string) => string;

// Rige la fila de mayor `vigente_desde` que no pase de la fecha del documento.
function lectorDeParametros(parametros: readonly ParametroEntrada[], fecha: string): Lector {
  return (clave) => {
    let vigente: ParametroEntrada | undefined;
    for (const parametro of parametros) {
      const desde = parametro.vigente_desde.slice(0, 10);
      if (parametro.clave !== clave || desde > fecha) continue;
      if (!vigente || desde > vigente.vigente_desde.slice(0, 10)) vigente = parametro;
    }
    if (!vigente) throw new ParametroFaltante(clave, `no hay un valor vigente al ${fecha}`);
    return vigente.valor;
  };
}

function leerTarifa(leer: Lector, clave: string): string {
  const valor = leer(clave);
  if (!DECIMAL.test(valor)) throw new ParametroFaltante(clave, `«${valor}» no es una tarifa decimal, como 0.025`);
  return valor;
}

function leerRedondeo(leer: Lector): ReglaRedondeo {
  const modo = leer("redondeo.modo");
  if (modo !== "mitad_arriba" && modo !== "hacia_abajo" && modo !== "hacia_arriba") {
    throw new ParametroFaltante("redondeo.modo", `«${modo}» no es un modo de redondeo conocido`);
  }
  const multiplo = leer("redondeo.multiplo");
  if (!/^\d+$/.test(multiplo) || BigInt(multiplo) <= 0n) {
    throw new ParametroFaltante("redondeo.multiplo", `«${multiplo}» no es un múltiplo en centavos`);
  }
  return { modo, multiplo: BigInt(multiplo) };
}

// Igualdad de ítems sin tildes, en minúsculas y con espacios simples.
function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const monto = (texto: string): Centavos => centavos(/^-?\d+$/.test(texto) ? BigInt(texto) : 0n);
// Una cantidad decimal en milésimas enteras: «12.5» → 12500. Nunca punto flotante.
function milesimas(texto: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,3})\d*)?$/.exec(texto.trim());
  if (!m) return null;
  return BigInt(m[1] ?? "0") * 1000n + BigInt((m[2] ?? "").padEnd(3, "0") || "0");
}
const cantidadEnTexto = (valor: bigint): string => (valor % 1000n === 0n ? (valor / 1000n).toString() : `${valor / 1000n}.${(valor % 1000n).toString().padStart(3, "0").replace(/0+$/, "")}`);
const porciento = (decimal: string): string => {
  const t = tasa(decimal);
  const cien = (t.numerador * 100n * 10n) / t.denominador; // en décimas de punto
  return `${cien / 10n}${cien % 10n === 0n ? "" : `,${cien % 10n}`} %`;
};

// La compra que trae la fuente, o el motivo por el que no se puede leer.
function leerCompra(fuente: FuenteEntrada): { compra: CompraLeida } | { motivo: string } {
  if (fuente.formato !== "json" || fuente.tipo !== "compra_wo") {
    return { motivo: "Desde la decisión 0005 las compras con factura electrónica se leen de World Office, que ya las causó desde la DIAN: este archivo no se procesa como compra" };
  }
  try {
    const c = JSON.parse(fuente.contenido) as CompraLeida;
    if (typeof c.id_wo !== "number" || (c.tipo !== "FC" && c.tipo !== "NCC") || !/^\d{4}-\d{2}-\d{2}$/.test(c.fecha) || !c.proveedor || !Array.isArray(c.renglones) || c.renglones.length === 0) {
      return { motivo: "La compra leída de World Office no trae id, tipo, fecha, proveedor o renglones" };
    }
    return { compra: c };
  } catch {
    return { motivo: "La compra leída de World Office no es JSON" };
  }
}

const numeroDe = (c: CompraLeida): string => `${c.prefijo_externo}-${c.numero_externo}`;
const llaveDe = (c: CompraLeida): string => `wo:${c.id_wo}`;

interface Contexto {
  entrada: EntradaMotor;
  existentes: Map<string, DocumentoExistente>; // por llave de origen, sin lo descartado
  // De cada (proveedor, tipo, prefijo y número) el id de World Office que se queda: el menor del lote o el ya propuesto.
  primeras: Map<string, number>;
  facturasDelLote: Map<string, Map<Concepto, string>>; // por número de factura y proveedor, las tarifas que retuvo
}

const claveDeFactura = (nit: string, tipo: string, numero: string): string => `${nit}|${tipo}|${numero}`;

type Salida = { propuesta: DocumentoPropuesto; excepcion?: undefined } | { excepcion: ExcepcionPropuesta; propuesta?: undefined; porSugerir?: RenglonPorSugerir[] } | { nada: true; propuesta?: undefined; excepcion?: undefined };

function excepcion(fuente: FuenteEntrada, sede: string | null, motivo: string, detalle: Record<string, string>, siguiente_accion: string): Salida {
  return {
    excepcion: {
      motivo, sede_id: sede, modulo: "compras", periodo: fuente.periodo, fuente_id: fuente.id,
      detalle, siguiente_accion, llave: `${motivo}:${fuente.id}`,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// La sede: regla, World Office, historial o nada
// ---------------------------------------------------------------------------------------------

interface SedeDecidida {
  sede: SedeEntrada;
  origen: Origen; // regla, world_office o historial
  detalle: string;
  regla?: ReglaEntrada;
}

function decidirSede(ctx: Contexto, c: CompraLeida): SedeDecidida | null {
  const { sedes, reglas } = ctx.entrada;
  const nit = c.proveedor.identificacion;
  // 1. Regla de sede: proveedor (y, si la lleva, ítem) → sede.
  const deSede = reglas.filter((r) => r.modulo === "compras" && r.condicion["proveedor"] === nit && typeof r.resultado["sede"] === "string");
  const items = new Set(c.renglones.map((r) => normalizar(r.descripcion)));
  const regla = deSede.find((r) => typeof r.condicion["item"] === "string" && items.has(normalizar(r.condicion["item"])))
    ?? deSede.find((r) => r.condicion["item"] === undefined || r.condicion["item"] === null);
  const sedeDeRegla = regla ? sedes.find((s) => s.id === regla.resultado["sede"]) : undefined;
  if (regla && sedeDeRegla) {
    const item = regla.condicion["item"];
    return { sede: sedeDeRegla, origen: "regla", regla, detalle: `Regla de sede: ${typeof item === "string" ? `proveedor ${nit} e ítem «${item}»` : `proveedor ${nit}`} → ${sedeDeRegla.nombre}` };
  }
  // 2. Lo que trae World Office: si todos los renglones vienen con el centro de costo de una misma sede.
  const centros = new Set(c.renglones.map((r) => r.centro_costo ?? ""));
  const [unico] = [...centros];
  const deWo = centros.size === 1 ? sedes.find((s) => s.centro_costo_wo === unico) : undefined;
  if (deWo) return { sede: deWo, origen: "world_office", detalle: `World Office la causó con el centro de costo ${deWo.centro_costo_wo}, que es el de la sede ${deWo.nombre}` };
  // 3. El historial: lo que personas aprobaron para este proveedor y estos productos, si apunta a una sola sede.
  const productos = new Set(c.renglones.map((r) => r.producto).filter((p) => p !== ""));
  const delProveedor = (ctx.entrada.historial ?? []).filter((h) => h.proveedor === nit);
  const deLosItems = delProveedor.filter((h) => productos.has(h.producto));
  const base = deLosItems.length > 0 ? deLosItems : delProveedor;
  const sedesDelHistorial = new Set(base.map((h) => h.sede_id));
  const [unaSede] = [...sedesDelHistorial];
  const deHistorial = sedesDelHistorial.size === 1 ? sedes.find((s) => s.id === unaSede) : undefined;
  if (deHistorial) {
    // Confianza calculada con lo aprobado, como en la fase 3: tres o más aprobaciones, alta; una o dos, media.
    const compras = new Set(base.map((h) => `${h.fecha}|${h.valor_unitario}|${h.cantidad}`)).size;
    const nivel = compras >= 3 ? "alta" : "media";
    return {
      sede: deHistorial, origen: "historial",
      detalle: `Del historial: las ${compras === 1 ? "1 compra" : `${compras} compras`} de este proveedor${deLosItems.length > 0 ? " con estos productos" : ""} que aprobaron personas fueron a ${deHistorial.nombre}. Confianza ${nivel}. World Office la causó sin la sede (centro de costo ${unico || "vacío"})`,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// La cuenta de cada renglón: la regla gana; si no, la contabilización del producto en World Office
// ---------------------------------------------------------------------------------------------

// La regla de un renglón: la del ítem gana sobre la general del proveedor. Solo las que fijan una cuenta.
function reglaDe(reglas: readonly ReglaEntrada[], nit: string, descripcion: string): ReglaEntrada | null {
  const delProveedor = reglas.filter(
    (r) => r.modulo === "compras" && r.condicion["proveedor"] === nit && typeof r.resultado["cuenta"] === "string" && r.resultado["cuenta"] !== "",
  );
  const item = normalizar(descripcion);
  const porItem = delProveedor.find((r) => typeof r.condicion["item"] === "string" && normalizar(r.condicion["item"]) === item);
  return porItem ?? delProveedor.find((r) => r.condicion["item"] === undefined || r.condicion["item"] === null) ?? null;
}

function condicionDe(regla: ReglaEntrada): string {
  const proveedor = String(regla.condicion["proveedor"]);
  const item = regla.condicion["item"];
  return typeof item === "string" ? `proveedor ${proveedor} e ítem «${item}»` : `proveedor ${proveedor}, cualquier ítem`;
}

interface RenglonResuelto {
  renglon: RenglonLeido;
  valor: Centavos;
  iva: Centavos;
  regla: ReglaEntrada | null;
  sugerencia: SugerenciaEntrada | null;
  cuenta: string;
  origenCuenta: Origen; // regla, world_office o sugerencia
  centro: string;
  concepto: Concepto | null;
  costo: Centavos; // lo que va a la cuenta: el valor, más el IVA si es mayor valor
}

// Las tarifas que retuvo una factura ya propuesta, para que su nota crédito las revierta.
function tarifasDe(existente: DocumentoExistente): Map<Concepto, string> | null {
  const datos = existente.explicacion["datos"];
  if (typeof datos !== "object" || datos === null) return null;
  const { retencion_concepto: concepto, retencion_tarifa: tarifa } = datos as Record<string, unknown>;
  const tarifas = new Map<Concepto, string>();
  if (concepto === null || concepto === undefined) return tarifas;
  if (typeof concepto !== "string" || typeof tarifa !== "string") return null;
  const valores = tarifa.split(",");
  for (const [k, uno] of concepto.split(",").entries()) {
    const valor = valores[k];
    if (!esConcepto(uno) || valor === undefined || !DECIMAL.test(valor)) return null;
    tarifas.set(uno, valor);
  }
  return tarifas;
}

// ---------------------------------------------------------------------------------------------
// Una compra
// ---------------------------------------------------------------------------------------------

function procesarCompra(ctx: Contexto, fuente: FuenteEntrada, c: CompraLeida): Salida {
  const esNota = c.tipo === "NCC";
  const nombreClase = esNota ? "nota crédito" : "factura";
  const nit = c.proveedor.identificacion;
  const proveedor = `${c.proveedor.nombre} (NIT ${nit})`;
  const numero = numeroDe(c);

  // Ya tiene documento: una lectura anterior la trajo. No se propone otra vez.
  if (ctx.existentes.has(llaveDe(c))) return { nada: true };

  const decidida = decidirSede(ctx, c);
  const sedeId = decidida?.sede.id ?? null;

  // Duplicada: el mismo proveedor, tipo, prefijo y número en otra compra de World Office, con otro id.
  const primera = ctx.primeras.get(claveDeFactura(nit, c.tipo, numero));
  if (primera !== undefined && primera !== c.id_wo) {
    return excepcion(
      fuente, sedeId, "factura_duplicada",
      { factura: numero, proveedor, id_en_world_office: String(c.id_wo), id_de_la_primera: String(primera), razon: "World Office tiene dos compras con el mismo proveedor, prefijo y número" },
      `World Office causó dos veces la ${nombreClase} ${numero}. Anule en World Office la compra repetida (id ${c.id_wo}) y descarte este aviso; la primera (id ${primera}) sigue su revisión.`,
    );
  }

  const enCatalogo = ctx.entrada.catalogo.some((x) => x.tipo === "tercero" && x.codigo === nit);
  const conHistorial = (ctx.entrada.historial ?? []).some((h) => h.proveedor === nit);
  if (!enCatalogo && !conHistorial) {
    return excepcion(
      fuente, sedeId, "proveedor_nuevo",
      { identificacion: nit, proveedor: c.proveedor.nombre, factura: numero, id_en_world_office: String(c.id_wo) },
      "World Office creó este proveedor solo al causar la factura desde la DIAN, y nadie le ha aprobado nada. Revise en World Office su NIT, nombre y responsabilidades, actualice el catálogo de terceros y vuelva a procesar.",
    );
  }

  // Un producto que World Office puso y que se contabiliza en otra cuenta que la de la regla. Va antes que el total:
  // con el producto equivocado también el IVA esperado sale mal, y la causa es el producto.
  const reglasDeLaSede = reglasDeSede(ctx.entrada.reglas, decidida?.sede.id ?? "");
  for (const renglon of c.renglones) {
    const regla = reglaDe(reglasDeLaSede, nit, renglon.descripcion);
    const cuenta = regla ? String(regla.resultado["cuenta"]) : null;
    if (cuenta && renglon.cuenta && renglon.cuenta !== cuenta) {
      return excepcion(
        fuente, sedeId, "cuenta_distinta_a_la_regla",
        { factura: numero, proveedor, renglon: renglon.descripcion, producto: renglon.producto || "sin código", cuenta_del_producto: renglon.cuenta, cuenta_de_la_regla: cuenta },
        `En World Office el renglón «${renglon.descripcion}» quedó con un producto que se contabiliza en ${renglon.cuenta}, y la regla dice ${cuenta}. Cambie el producto del renglón en World Office, o corrija la regla si la que está mal es ella, y vuelva a procesar.`,
      );
    }
  }

  // Lo que declara World Office debe ser la suma de los renglones más su IVA.
  const valores = c.renglones.map((r) => monto(r.valor));
  const ivas = c.renglones.map((r, k) => centavos(((valores[k] ?? CERO) * BigInt(r.iva_por_ciento ?? 0)) / 100n));
  const base = sumar(...valores);
  const iva = sumar(...ivas);
  const declarado = monto(c.valor_total);
  if (sumar(base, iva) !== declarado) {
    const suma = sumar(base, iva);
    return excepcion(
      fuente, sedeId, "total_distinto_a_renglones",
      { suma_de_renglones: formatoPesos(suma), total_declarado: formatoPesos(declarado), diferencia: formatoPesos(restar(declarado, suma)), factura: numero, proveedor },
      "Compare en World Office la compra con la factura del proveedor: el total no es la suma de los renglones más su IVA. Pida la nota o la factura corregida; esta no se revisa mientras no cuadre.",
    );
  }

  if (!decidida) {
    const centrosWo = [...new Set(c.renglones.map((r) => r.centro_costo ?? "vacío"))].join(", ");
    return excepcion(
      fuente, null, "sin_sede",
      { factura: numero, proveedor, centro_de_costo_en_world_office: centrosWo, razon: "Ninguna regla dice la sede, el centro de costo que trae World Office no es el de una sede y el historial no apunta a una sola" },
      "Cree una regla de sede para este proveedor (o para el ítem) en la pantalla de reglas, o corrija el centro de costo de la compra en World Office, y vuelva a procesar.",
    );
  }
  const sede = decidida.sede;

  try {
    const leer = lectorDeParametros(ctx.entrada.parametros, c.fecha);

    // Precio y cantidad contra lo que personas aprobaron antes para este proveedor y producto.
    const toleranciaPrecio = leerTarifa(leer, "compras.tolerancia_precio");
    const toleranciaCantidad = leerTarifa(leer, "compras.tolerancia_cantidad");
    for (const r of c.renglones) {
      const antes = (ctx.entrada.historial ?? []).filter((h) => h.proveedor === nit && r.producto !== "" && h.producto === r.producto);
      if (antes.length === 0) continue;
      const n = BigInt(antes.length);
      const promedio = sumar(...antes.map((h) => monto(h.valor_unitario))) / n;
      const precio = monto(r.valor_unitario);
      const tp = tasa(toleranciaPrecio);
      const desvio = precio > promedio ? precio - promedio : promedio - precio;
      const cantidad = milesimas(r.cantidad);
      const cantidades = antes.map((h) => milesimas(h.cantidad)).filter((x): x is bigint => x !== null);
      const cantidadPromedio = cantidades.length > 0 ? cantidades.reduce((s, x) => s + x, 0n) / BigInt(cantidades.length) : null;
      const tc = tasa(toleranciaCantidad);
      const fueraPrecio = promedio > 0n && desvio * tp.denominador > promedio * tp.numerador;
      const fueraCantidad = cantidad !== null && cantidadPromedio !== null && cantidadPromedio > 0n
        && (cantidad * tc.denominador > cantidadPromedio * (tc.denominador + tc.numerador) || cantidad * (tc.denominador + tc.numerador) < cantidadPromedio * tc.denominador);
      if (fueraPrecio || fueraCantidad) {
        return excepcion(
          fuente, sede.id, "compra_fuera_de_tolerancia",
          {
            factura: numero, proveedor, renglon: r.descripcion,
            ...(fueraPrecio
              ? { precio: formatoPesos(centavos(precio)), promedio_aprobado: formatoPesos(centavos(promedio)), tolerancia: porciento(toleranciaPrecio) }
              : { cantidad: r.cantidad, cantidad_promedio_aprobada: cantidadEnTexto(cantidadPromedio ?? 0n), tolerancia: porciento(toleranciaCantidad) }),
            compras_del_historial: String(antes.length),
          },
          `${fueraPrecio ? "El precio" : "La cantidad"} de «${r.descripcion}» se sale de lo que se ha aprobado a este proveedor. Confírmelo con la sede y con el proveedor: si está mal, pida la nota crédito; si es lo pactado, descarte este aviso con ese motivo (la compra ya está causada en World Office).`,
        );
      }
    }

    const tratamiento = leer("tratamiento_iva_compras");
    if (tratamiento !== "mayor_valor" && tratamiento !== "descontable") {
      throw new ParametroFaltante("tratamiento_iva_compras", `«${tratamiento}» no es un tratamiento conocido (mayor_valor o descontable)`);
    }
    const mayorValor = tratamiento === "mayor_valor";
    const cuentaIva = !mayorValor && iva !== CERO ? leer("cuenta.iva_descontable") : null;

    // Cuenta y centro de costo por renglón.
    const reglas = reglasDeSede(ctx.entrada.reglas, sede.id);
    const resueltos: RenglonResuelto[] = [];
    const sinCuenta: RenglonLeido[] = [];
    for (const [k, renglon] of c.renglones.entries()) {
      const valor = valores[k] ?? CERO;
      const ivaRenglon = ivas[k] ?? CERO;
      const costo = mayorValor ? sumar(valor, ivaRenglon) : valor;
      const regla = reglaDe(reglas, nit, renglon.descripcion);
      const delProducto = renglon.cuenta;
      if (regla) {
        const cuenta = String(regla.resultado["cuenta"]);
        const retencion = regla.resultado["retencion"];
        const centroDeLaRegla = regla.resultado["centro_costo"];
        resueltos.push({
          renglon, valor, iva: ivaRenglon, regla, sugerencia: null, cuenta, origenCuenta: "regla",
          centro: typeof centroDeLaRegla === "string" && centroDeLaRegla !== "" ? centroDeLaRegla : sede.centro_costo_wo,
          concepto: esConcepto(retencion) ? retencion : null, costo,
        });
        continue;
      }
      if (delProducto) {
        resueltos.push({ renglon, valor, iva: ivaRenglon, regla: null, sugerencia: null, cuenta: delProducto, origenCuenta: "world_office", centro: sede.centro_costo_wo, concepto: null, costo });
        continue;
      }
      // Sin regla y sin contabilización conocida: vale una sugerencia ya validada (B8). Nunca decide la retención.
      const item = normalizar(renglon.descripcion);
      const sugerencia = (ctx.entrada.sugerencias ?? []).find((s) => s.proveedor === nit && normalizar(s.item) === item && (s.sede_id === undefined || s.sede_id === sede.id));
      if (sugerencia) {
        resueltos.push({ renglon, valor, iva: ivaRenglon, regla: null, sugerencia, cuenta: sugerencia.cuenta, origenCuenta: "sugerencia", centro: sugerencia.centro_costo, concepto: null, costo });
        continue;
      }
      sinCuenta.push(renglon);
    }
    if (sinCuenta.length > 0) {
      const salida = excepcion(
        fuente, sede.id, "sin_regla",
        { renglones_sin_regla: sinCuenta.map((r) => r.descripcion).join("; "), proveedor, identificacion: nit, factura: numero },
        "Ítem general: falta clasificar el gasto. World Office trae esos renglones con un producto sin contabilización conocida. Indique la cuenta creando una regla para el proveedor o para el ítem, y vuelva a procesar.",
      );
      if (!salida.excepcion) return salida;
      return { excepcion: salida.excepcion, porSugerir: sinCuenta.map((r) => ({ fuente_id: fuente.id, sede_id: sede.id, proveedor: nit, nombre: c.proveedor.nombre, item: r.descripcion })) };
    }

    // Retención en la fuente, por concepto y en el orden en que aparecen en los renglones.
    const conceptos: Concepto[] = [];
    for (const r of resueltos) if (r.concepto && !conceptos.includes(r.concepto)) conceptos.push(r.concepto);
    const alertas: string[] = resueltos.filter((r) => r.sugerencia).map((r) =>
      `Cuenta sugerida por ${r.sugerencia?.modelo === POR_HISTORIAL ? "el historial de lo aprobado" : "el modelo"} para «${r.renglon.descripcion}»: ${r.cuenta}, centro de costo ${r.centro}. Ninguna regla cubre ese renglón; revísela antes de aprobar. A ese renglón no se le calculó retención en la fuente.`);

    let aLaVista: Map<Concepto, string> | null = null;
    if (esNota) {
      const referida = c.factura_que_corrige ?? "";
      const existente = [...ctx.existentes.values()].find((e) => e.tipo_documento === "FC" && e.tercero === nit && (e.explicacion["datos"] as Record<string, unknown> | undefined)?.["numero"] === referida);
      aLaVista = ctx.facturasDelLote.get(`${nit}|${referida}`) ?? (existente ? tarifasDe(existente) : null);
      if (!aLaVista) {
        alertas.push(referida !== ""
          ? `No está a la vista la factura ${referida} que esta nota corrige: no se revierte retención en la fuente. Revise si la factura retuvo.`
          : "La nota crédito no dice qué factura corrige: no se revierte retención en la fuente. Revise si la factura retuvo.");
      }
    }

    interface Retencion { concepto: Concepto; cuenta: string; tarifa: string; valor: Centavos }
    const retenciones: Retencion[] = [];
    const notasDeRetencion: string[] = [];
    for (const concepto of conceptos) {
      const baseConcepto = sumar(...resueltos.filter((r) => r.concepto === concepto).map((r) => r.valor));
      let tarifa: string;
      if (esNota) {
        const deLaFactura = aLaVista?.get(concepto);
        if (deLaFactura === undefined) {
          notasDeRetencion.push(aLaVista ? `Por ${concepto}: la factura no retuvo, así que la nota no revierte retención.` : `Por ${concepto}: sin la factura a la vista no se revierte retención.`);
          continue;
        }
        tarifa = deLaFactura;
        notasDeRetencion.push(`Por ${concepto}: se revierte la tarifa ${tarifa} que retuvo la factura, sobre la base de la nota ${formatoPesos(baseConcepto)} (sin IVA), sin mirar la base mínima.`);
      } else {
        tarifa = leerTarifa(leer, `retefuente.${concepto}.tarifa`);
        const minimaEscrita = leer(`retefuente.${concepto}.base_minima`);
        if (!/^\d+$/.test(minimaEscrita)) throw new ParametroFaltante(`retefuente.${concepto}.base_minima`, `«${minimaEscrita}» no es un valor en pesos`);
        const minima = dePesos(BigInt(minimaEscrita));
        if (baseConcepto < minima) {
          notasDeRetencion.push(`Por ${concepto}: no se retuvo, porque la base ${formatoPesos(baseConcepto)} (sin IVA) no llega a la base mínima ${formatoPesos(minima)}. Tarifa ${tarifa}.`);
          continue;
        }
        notasDeRetencion.push(`Por ${concepto}: tarifa ${tarifa} sobre la base ${formatoPesos(baseConcepto)} (sin IVA), que llega a la base mínima ${formatoPesos(minima)}.`);
      }
      const fraccion = tasa(tarifa);
      const valor = redondear(baseConcepto * fraccion.numerador, fraccion.denominador, leerRedondeo(leer));
      if (valor === CERO) continue;
      retenciones.push({ concepto, cuenta: leer(`cuenta.retefuente_${concepto}`), tarifa, valor });
    }

    const total = sumar(base, iva);
    const retenido = sumar(...retenciones.map((r) => r.valor));
    const neto = restar(total, retenido);
    const cuentaProveedores = leer("cuenta.proveedores");

    // Las líneas de costo van primero, una por renglón y en su orden (la corrección de vuelta las lee así); la
    // nota crédito invierte débitos y créditos.
    const centro = sede.centro_costo_wo;
    const linea = (cuenta: string, descripcion: string, debito: Centavos, credito: Centavos, origen: Origen, detalle: string, centroDeLaLinea: string = centro): LineaPropuesta => ({
      cuenta, tercero: nit, centro_costo: centroDeLaLinea, descripcion, debito, credito, explicacion: { origen, detalle },
    });
    const lado = (valor: Centavos, natural: "debito" | "credito"): [Centavos, Centavos] => ((natural === "debito") !== esNota ? [valor, CERO] : [CERO, valor]);
    const conIva = (r: RenglonResuelto): string => (mayorValor && r.iva !== CERO ? `; incluye IVA de ${formatoPesos(r.iva)} como mayor valor` : "");
    const deCosto = resueltos.map((r) => linea(
      r.cuenta, r.renglon.descripcion, ...lado(r.costo, "debito"), r.origenCuenta,
      r.regla
        ? `Cuenta de la regla (${condicionDe(r.regla)})${r.centro !== centro ? `, que también fija el centro de costo ${r.centro}` : ""}${conIva(r)}`
        : r.sugerencia
          ? r.sugerencia.modelo === POR_HISTORIAL
            ? `Cuenta ${r.cuenta} y centro de costo ${r.centro} sugeridos por el historial de lo aprobado (${r.sugerencia.confianza_porque ?? ""}); no salen de una regla${conIva(r)}`
            : `Cuenta ${r.cuenta} y centro de costo ${r.centro} sugeridos por el modelo ${r.sugerencia.modelo} (petición ${r.sugerencia.version_prompt}); no salen de una regla${conIva(r)}`
          : `Cuenta de la contabilización del producto ${r.renglon.producto} en World Office (supuesto: el renglón no trae la cuenta); ninguna regla la contradice${conIva(r)}`,
      r.centro,
    ));
    const deIva = cuentaIva !== null ? [linea(cuentaIva, `IVA descontable de la ${nombreClase} ${numero}`, ...lado(iva, "debito"), "parametro", "Parámetros tratamiento_iva_compras = descontable y cuenta.iva_descontable")] : [];
    const deRetencion = retenciones.map((r) => linea(
      r.cuenta, `Retención en la fuente por ${r.concepto}, ${nombreClase} ${numero}`, ...lado(r.valor, "credito"), "parametro",
      esNota ? `Reversión de la retención de la factura: tarifa ${r.tarifa}; cuenta del parámetro cuenta.retefuente_${r.concepto}` : `Parámetros retefuente.${r.concepto}.tarifa = ${r.tarifa} y cuenta.retefuente_${r.concepto}`,
    ));
    const deProveedor = linea(
      cuentaProveedores, `${esNota ? "Nota crédito" : "Factura"} ${numero} de ${c.proveedor.nombre}`, ...lado(neto, "credito"), "parametro",
      `Cuenta del parámetro cuenta.proveedores; ${retenido === CERO ? "total del documento" : "total menos retención en la fuente"}`,
    );
    const lineas = [...deCosto, ...deIva, ...deRetencion, deProveedor];

    // ¿Cambia algo frente a lo que trae World Office? Sede, centro de costo o bodega de algún renglón.
    const cambios = resueltos.filter((r) => r.centro !== (r.renglon.centro_costo ?? "") || sede.bodega_wo !== (r.renglon.bodega ?? ""));
    const corrige = cambios.length > 0;
    if (corrige) {
      alertas.push(`Al aprobarla sale una corrección a World Office (editarCompra): ${cambios.map((r) => `«${r.renglon.descripcion}» de ${r.renglon.centro_costo ?? "sin centro de costo"} a ${r.centro}${sede.bodega_wo !== (r.renglon.bodega ?? "") ? ` y de la bodega ${r.renglon.bodega ?? "vacía"} a ${sede.bodega_wo}` : ""}`).join("; ")}. Gasta 1 del cupo de documentos del mes.`);
    }

    const deRegla = resueltos.flatMap((r) => (r.regla ? [{ ...r, regla: r.regla }] : []));
    const cuentasDeRegla = [...new Set(deRegla.map((r) => r.cuenta))];
    const deProducto = resueltos.filter((r) => r.origenCuenta === "world_office");
    const sugeridos = resueltos.filter((r) => r.sugerencia !== null);
    const centroDetalle = (centroWo: string): string => (centroWo === centro ? decidida.detalle : `${decidida.detalle}. World Office trae ${centroWo || "ningún centro de costo"}: al aprobarla se corrige a ${centro}`);
    const centrosWo = [...new Set(c.renglones.map((r) => r.centro_costo ?? ""))].join(", ");
    const bodegasWo = [...new Set(c.renglones.map((r) => r.bodega ?? ""))].join(", ");
    const otrosCentros = [...new Set(deRegla.filter((r) => r.centro !== centro).map((r) => `${r.centro} para «${r.renglon.descripcion}»`))];
    const campos: CampoExplicado[] = [
      { campo: "Sede", valor: sede.nombre, origen: decidida.origen, detalle: decidida.detalle },
      { campo: "Centro de costo", valor: centro, origen: decidida.origen, detalle: centroDetalle(centrosWo) },
      { campo: "Bodega", valor: sede.bodega_wo, origen: decidida.origen, detalle: bodegasWo === sede.bodega_wo ? `La bodega de la sede ${sede.nombre}, la misma que trae World Office` : `La bodega de la sede ${sede.nombre}. World Office trae ${bodegasWo || "ninguna"}: al aprobarla se corrige` },
      { campo: "Proveedor", valor: proveedor, origen: "world_office" },
      { campo: esNota ? "Nota crédito" : "Factura", valor: numero, origen: "world_office" },
      ...(esNota ? [{ campo: "Factura que corrige", valor: c.factura_que_corrige ?? "Sin referencia", origen: "world_office" as const }] : []),
      { campo: "Fecha", valor: c.fecha, origen: "world_office" },
      {
        campo: "Causada por World Office", valor: `Compra ${c.id_wo}`, origen: "world_office",
        detalle: `World Office la causó desde la DIAN (modo ${c.modo}; que ese modo sea la causación automática es supuesto) y ya la tiene contabilizada. Aprobarla no la envía otra vez: ${corrige ? "solo sale la corrección de la sede y el centro de costo" : "solo queda revisada"}.`,
      },
      ...(otrosCentros.length > 0 ? [{ campo: "Centro de costo de la regla", valor: otrosCentros.join("; "), origen: "regla" as const, detalle: "Una regla fija ese centro de costo para ese renglón, en lugar del de la sede" }] : []),
      ...(cuentasDeRegla.length > 0 ? [{ campo: "Cuenta", valor: cuentasDeRegla.join(", "), origen: "regla" as const, detalle: `Regla de compras: ${[...new Set(deRegla.map((r) => condicionDe(r.regla)))].join("; ")}` }] : []),
      ...(deProducto.length > 0
        ? [{ campo: cuentasDeRegla.length > 0 ? "Cuenta del producto" : "Cuenta", valor: [...new Set(deProducto.map((r) => r.cuenta))].join(", "), origen: "world_office" as const, detalle: "La contabilización del producto que World Office puso en el renglón (supuesto: el renglón no trae la cuenta). Ninguna regla la contradice." }]
        : []),
      ...(sugeridos.length > 0
        ? [{
          campo: "Cuenta sugerida", valor: sugeridos.map((r) => `${r.cuenta} y centro de costo ${r.centro} para «${r.renglon.descripcion}»`).join("; "), origen: "sugerencia" as const,
          detalle: sugeridos.every((r) => r.sugerencia?.modelo === POR_HISTORIAL)
            ? "Sugerencia del historial de lo aprobado por personas, elegida entre cuentas del catálogo. Nadie la ha revisado todavía: no viene de una regla. No fija ningún monto."
            : `Sugerencia del modelo ${sugeridos.find((r) => r.sugerencia?.modelo !== POR_HISTORIAL)?.sugerencia?.modelo ?? ""}, elegida entre cuentas del catálogo. Nadie la ha revisado todavía: no viene de una regla. El modelo no fijó ningún monto.`,
        }]
        : []),
      {
        campo: "IVA de la compra", valor: formatoPesos(iva), origen: "parametro",
        detalle: mayorValor
          ? "Supuesto sin validar por un contador: el IVA se suma al costo de cada renglón (parámetro tratamiento_iva_compras = mayor_valor). El IVA de cada renglón sale del producto en el espejo (supuesto)"
          : "Supuesto sin validar por un contador: el IVA va a la cuenta de IVA descontable (parámetro tratamiento_iva_compras = descontable)",
      },
      ...(conceptos.length > 0 ? [{ campo: "Retención en la fuente", valor: retenido === CERO ? "No aplica" : formatoPesos(retenido), origen: "parametro" as const, detalle: notasDeRetencion.join(" ") }] : []),
      { campo: "Total", valor: formatoPesos(total), origen: "calculo", detalle: `Suma de los renglones ${formatoPesos(base)} más IVA ${formatoPesos(iva)}, igual al total que declara World Office` },
    ];

    return {
      propuesta: {
        sede_id: sede.id, modulo: "compras", periodo: c.fecha.slice(0, 7), fecha: c.fecha, clase: "contable",
        tipo_documento: esNota ? "NC" : "FC", tercero: nit, llave_origen: llaveDe(c), fuente_id: fuente.id,
        regla_id: deRegla[0]?.regla.id ?? decidida.regla?.id ?? null, total, lineas,
        explicacion: {
          campos, alertas,
          ...(deRegla.length > 0 || decidida.regla ? { reglas: [...new Set([...(decidida.regla ? [decidida.regla.id] : []), ...deRegla.map((r) => r.regla.id)])] } : {}),
          ...(sugeridos.length > 0
            ? { sugerencias: sugeridos.map((r) => ({
              item: r.renglon.descripcion, cuenta: r.cuenta, centro_costo: r.centro, modelo: r.sugerencia?.modelo ?? "", version_prompt: r.sugerencia?.version_prompt ?? "",
              ...(r.sugerencia?.confianza ? { confianza: r.sugerencia.confianza, confianza_porque: r.sugerencia.confianza_porque ?? "" } : {}),
            })) }
            : {}),
          // Lo que necesitan la corrección de vuelta (nucleo/correccion-wo.ts), egresos, impuestos y la nota crédito.
          datos: {
            numero, cufe: c.cufe, id_wo: String(c.id_wo), tipo_wo: c.tipo, proveedor_id_wo: String(c.proveedor.id_wo), id_prefijo: c.id_prefijo === null ? null : String(c.id_prefijo),
            concepto_wo: c.concepto, origen_sede: decidida.origen, correccion: corrige ? "si" : "no", forma_pago: c.forma_pago ?? null,
            renglones_wo: JSON.stringify(c.renglones.map((r) => ({ id: r.id_wo, producto: r.producto, producto_id_wo: r.producto_id_wo, unidad: r.unidad, cantidad: r.cantidad, valor_unitario: r.valor_unitario, valor: r.valor, centro_costo: r.centro_costo, bodega: r.bodega, descripcion: r.descripcion }))),
            ...(esNota ? {} : {
              retencion_concepto: retenciones.length > 0 ? retenciones.map((r) => r.concepto).join(",") : null,
              retencion_tarifa: retenciones.length > 0 ? retenciones.map((r) => r.tarifa).join(",") : null,
            }),
          },
        },
      },
    };
  } catch (error) {
    if (!(error instanceof ParametroFaltante)) throw error;
    return excepcion(
      fuente, sede.id, "parametro_sin_vigencia",
      { parametro: error.clave, razon: error.razon, fecha: c.fecha, factura: numero },
      `Registre el parámetro ${error.clave} con vigencia desde la fecha de la factura o antes, y vuelva a procesar.`,
    );
  }
}

export function procesarCompras(entrada: EntradaMotor): ResultadoMotor {
  const lecturas = entrada.fuentes.map((fuente) => ({ fuente, lectura: leerCompra(fuente) }));
  const existentes = new Map(entrada.existentes.filter((e) => e.estado !== "descartado").map((e) => [e.llave_origen, e]));

  // De cada factura (proveedor, tipo, prefijo y número) se queda la ya propuesta o, si no hay, el menor id del lote.
  const primeras = new Map<string, number>();
  for (const e of existentes.values()) {
    const datos = (e.explicacion["datos"] ?? {}) as Record<string, unknown>;
    const id = Number(datos["id_wo"]);
    if (!e.llave_origen.startsWith("wo:") || !Number.isFinite(id) || typeof datos["numero"] !== "string" || !e.tercero) continue;
    primeras.set(claveDeFactura(e.tercero, e.tipo_documento === "NC" ? "NCC" : "FC", datos["numero"]), id);
  }
  for (const { lectura } of lecturas) {
    if (!("compra" in lectura)) continue;
    const c = lectura.compra;
    const clave = claveDeFactura(c.proveedor.identificacion, c.tipo, numeroDe(c));
    if (existentes.has(llaveDe(c))) continue;
    const actual = primeras.get(clave);
    const yaPropuesta = actual !== undefined && existentes.has(`wo:${actual}`);
    if (actual === undefined || (!yaPropuesta && c.id_wo < actual)) primeras.set(clave, c.id_wo);
  }

  const ctx: Contexto = { entrada, existentes, primeras, facturasDelLote: new Map() };

  // Primero las facturas y después las notas, para que cada nota encuentre su factura aunque llegue antes.
  const salidas: (Salida | undefined)[] = lecturas.map(() => undefined);
  for (const turno of ["FC", "NCC"] as const) {
    for (const [posicion, { fuente, lectura }] of lecturas.entries()) {
      if (!("compra" in lectura)) {
        salidas[posicion] ??= excepcion(
          fuente, fuente.sede_id, "fuente_ilegible", { archivo: fuente.nombre, razon: lectura.motivo },
          "Las facturas electrónicas de compra llegan a World Office desde la DIAN y se leen de allá con «Procesar». Descarte este archivo; si es un soporte sin factura electrónica, entra por la ruta de soportes.",
        );
        continue;
      }
      const c = lectura.compra;
      if (c.tipo !== turno) continue;
      const salida = procesarCompra(ctx, fuente, c);
      salidas[posicion] = salida;
      const datos = salida.propuesta?.explicacion.datos;
      if (turno === "FC" && datos) {
        const tarifas = tarifasDe({ llave_origen: llaveDe(c), estado: "propuesto", tipo_documento: "FC", explicacion: { datos } });
        if (tarifas) ctx.facturasDelLote.set(`${c.proveedor.identificacion}|${numeroDe(c)}`, tarifas);
      }
    }
  }

  // Se devuelve en el orden de las fuentes.
  const resultado: ResultadoMotor = { propuestas: [], excepciones: [] };
  const porSugerir: RenglonPorSugerir[] = [];
  for (const salida of salidas) {
    if (salida?.propuesta) resultado.propuestas.push(salida.propuesta);
    else if (salida?.excepcion) {
      resultado.excepciones.push(salida.excepcion);
      if ("porSugerir" in salida) porSugerir.push(...(salida.porSugerir ?? []));
    }
  }
  if (porSugerir.length > 0) resultado.porSugerir = porSugerir;
  return resultado;
}

export type { HistorialCompra };
