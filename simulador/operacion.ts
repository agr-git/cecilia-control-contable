// La operación del mes por sede: ventas, datáfonos, pagos, extracto, inventario y nómina.
// Devuelve archivos de texto (CSV), como los cargaría cada sede. Todo es ficticio.
import { dePesos, multiplicarPorTasa, tasa } from "../nucleo/dinero";
import { crearAzar, type Azar } from "./azar";
import { DIAS_DEL_MES, empleadosDe, PLATO_SIN_RECETA, PLATOS, PRODUCTOS, PROVEEDORES, SUMINISTROS, type Sede } from "./catalogo";
import { fechaDe, type DocumentoCompra } from "./compras";
import { DATAFONO, IMPOCONSUMO, PROVEEDOR_DEL_ANTICIPO, RETENCION } from "./parametros";

export interface Archivo {
  tipo: string;
  modulo: "egresos" | "conciliacion" | "inventarios" | "nomina";
  nombre: string;
  contenido: string;
}

export interface OperacionDeSede {
  archivos: Archivo[];
  // Dónde quedó cada anomalía de esta sede, para la lista del simulador.
  notas: Partial<Record<"pago_sin_factura" | "deposito_datafono_menor" | "retencion_datafono_distinta" | "faltante_ingrediente" | "novedad_sin_fecha" | "forma_pago_desconocida", string>>;
  // R6: los tiquetes del punto de venta del mes y las ventas por plato que dan (lo que cargaba la sede hasta R5).
  tiquetes: TiqueteSimulado[];
  ventasPorPlato: string;
  // R8: la existencia teórica de cada producto al día del conteo («14.500», en la unidad de compra). En una sede con
  // World Office POS es lo que World Office da por su bodega: descuenta lo vendido por receta (supuesto).
  existencias: { producto: string; cantidad: string }[];
  // R24: lo que había de cada producto de aseo y empaques al empezar octubre (el conteo de septiembre), en milésimas de
  // la unidad de compra. La historia (historia.ts) arranca de aquí hacia atrás.
  suministrosAlCorte: { producto: string; milesimas: number }[];
}

export type FormaSimulada = "EFECTIVO" | "TDEBITO" | "TCREDITO" | "TRANSFERENCIA" | "BONO";

export interface TiqueteSimulado {
  dia: number;
  fecha: string;
  numero: string;
  terminal: string;
  forma: FormaSimulada;
  platos: { nombre: string; cantidad: number; precio: number; paraLlevar: number }[]; // pesos, sin impuesto; R24: cuántos para llevar
  base: bigint; // pesos
  impoconsumo: bigint;
  propina: bigint;
}

type Celda = string | number | bigint;
const csv = (encabezado: string, filas: Celda[][]): string => [encabezado, ...filas.map((f) => f.join(","))].join("\n") + "\n";

// Pesos por una tasa, redondeado al peso con la única función de redondeo del núcleo.
const porTasa = (valor: bigint, decimal: string): bigint => multiplicarPorTasa(dePesos(valor), tasa(decimal)) / 100n;

// 1 de octubre de 2026 es jueves. 0 es domingo.
const diaDeLaSemana = (dia: number): number => (dia + 3) % 7;
const milesimas = (m: number): string => `${Math.floor(m / 1000)}.${String(m % 1000).padStart(3, "0")}`;

const BANCO = "Banco Cafetero del Eje";
const SEMILLA_SUMINISTROS = 20261024; // R24: el azar propio del aseo y los empaques
const CAJA_QUE_FALTA = "E001"; // R34: el empaque con un faltante pequeño en Cable
const FALTANTE_CARNE = 18_000; // milésimas de kilo que faltan en el conteo de Cable
const DIFERENCIA_DEPOSITO = 35_000n; // pesos que le faltan a un depósito de datáfono de Cable

export function retencionDe(factura: DocumentoCompra): bigint {
  const tipo = factura.proveedor.retencion;
  if (tipo === null) return 0n;
  const regla = RETENCION[tipo];
  return factura.base >= regla.baseMinima ? porTasa(factura.base, regla.tarifa) : 0n;
}

// `partidas`: facturas de antes del corte de la migración que esta sede paga en octubre (B9). Su pago sale sin
// usar el azar, para no mover el resto del mes.
export function generarOperacion(
  azar: Azar, sede: Sede, indice: number, compras: readonly DocumentoCompra[],
  partidas: readonly { dia: number; numero: string; nit: string; nombre: string; valor: bigint }[] = [],
  // R25: otros débitos del extracto (el pago de la tarjeta y la cuota del crédito, en Centro). Sin azar.
  otrosMovimientos: readonly { dia: number; descripcion: string; referencia: string; valor: bigint }[] = [],
): OperacionDeSede {
  const archivos: Archivo[] = [];
  const notas: OperacionDeSede["notas"] = {};
  const sufijo = `${sede.clave}.csv`;

  // --- Ventas por plato y por día -------------------------------------------------------------
  const vendido = new Map<string, number>(); // unidades del mes por plato
  const delDia: number[][] = []; // por día, la cantidad de cada plato (en el orden de PLATOS)
  const ventas: Celda[][] = [];
  for (let dia = 1; dia <= DIAS_DEL_MES; dia += 1) {
    const finDeSemana = [5, 6, 0].includes(diaDeLaSemana(dia));
    const cantidades: number[] = [];
    for (const plato of PLATOS) {
      const cantidad = Math.round((plato.ventaDiaria * sede.afluencia * (finDeSemana ? 130 : 100) * azar.entero(85, 115)) / 1_000_000);
      const total = BigInt(cantidad * plato.precio);
      const impuesto = porTasa(total, IMPOCONSUMO);
      ventas.push([fechaDe(dia), plato.nombre, cantidad, plato.precio, total, impuesto]);
      vendido.set(plato.nombre, (vendido.get(plato.nombre) ?? 0) + cantidad);
      cantidades.push(cantidad);
    }
    delDia.push(cantidades);
  }
  // Las ventas por plato del mes, como las cargaba la sede hasta R5. Desde R6 no se cargan: Centro y Cable las tienen
  // en World Office POS (`tiquetes`, que siembra el doble) y Circunvalar sube la exportación de su POS. Inventarios,
  // planeación e impuestos leen lo mismo que antes: tests/ventas-caja.test.ts y simulador/generador.test.ts lo comparan.

  // --- Tiquetes del punto de venta y liquidaciones de datáfono (R6) -----------------------------
  // Cada día, los platos se reparten en tiquetes por forma de pago: tarjeta débito y crédito (entre el 55 % y el 70 %
  // de cada plato), transferencia un día de cada tres y lo demás en efectivo. El tiquete de crédito lleva la propina
  // sugerida del 10 %, al ciento. La liquidación del datáfono es lo cobrado con tarjeta ese día, con la propina.
  const tiquetes: TiqueteSimulado[] = [];
  interface Movimiento { dia: number; descripcion: string; referencia: string; valor: bigint }
  const movimientos: Movimiento[] = [];
  const liquidaciones: Celda[][] = [];
  let numero = 0;
  delDia.forEach((cantidades, k) => {
    const dia = k + 1;
    const porCiento = azar.entero(55, 70);
    const reparto: Record<FormaSimulada, TiqueteSimulado["platos"]> = { TDEBITO: [], TCREDITO: [], TRANSFERENCIA: [], EFECTIVO: [], BONO: [] };
    PLATOS.forEach((plato, j) => {
      const q = cantidades[j] ?? 0;
      const tarjeta = Math.floor((q * porCiento) / 100);
      const debito = Math.floor(tarjeta / 2);
      const transferencia = dia % 3 === 0 ? Math.floor((q - tarjeta) / 4) : 0;
      const partes: [FormaSimulada, number][] = [["TDEBITO", debito], ["TCREDITO", tarjeta - debito], ["TRANSFERENCIA", transferencia], ["EFECTIVO", q - tarjeta - transferencia]];
      // R24 [S]: una parte fija de cada plato va para llevar (Plato.paraLlevar), sin usar el azar: el resto del mes no se mueve.
      for (const [forma, cantidad] of partes) if (cantidad > 0) reparto[forma].push({ nombre: plato.nombre, cantidad, precio: plato.precio, paraLlevar: Math.floor((cantidad * plato.paraLlevar) / 100) });
    });
    // Anomalía (R6): un día, la caja de Cable registró la transferencia con una forma de pago que nadie configuró.
    const conBono = sede.clave === "cable" && dia === 9;
    let tarjeta = 0n;
    for (const forma of ["EFECTIVO", "TDEBITO", "TCREDITO", "TRANSFERENCIA"] as const) {
      const platos = reparto[forma];
      if (platos.length === 0) continue;
      const base = platos.reduce((s, p) => s + BigInt(p.cantidad * p.precio), 0n);
      const propina = forma === "TCREDITO" ? ((base / 10n + 50n) / 100n) * 100n : 0n;
      numero += 1;
      const registrada: FormaSimulada = conBono && forma === "TRANSFERENCIA" ? "BONO" : forma;
      tiquetes.push({ dia, fecha: fechaDe(dia), numero: `${sede.prefijo}-${String(numero).padStart(5, "0")}`, terminal: `CAJA-${sede.prefijo}-1`, forma: registrada, platos, base, impoconsumo: porTasa(base, IMPOCONSUMO), propina });
      if (forma === "TDEBITO" || forma === "TCREDITO") tarjeta += base + porTasa(base, IMPOCONSUMO) + propina;
      if (registrada === "BONO") notas.forma_pago_desconocida = `tiquete ${sede.prefijo}-${String(numero).padStart(5, "0")} del ${fechaDe(dia)}: forma de pago BONO, que no está en ventas.medios_de_pago`;
    }
    const lote = `DAT-${sede.prefijo}-${1000 + dia}`;
    const bruta = tarjeta;
    const comision = porTasa(bruta, DATAFONO.comision);
    // Anomalía: un día el datáfono de Centro retiene a una tarifa distinta a la del parámetro.
    const otraTarifa = sede.clave === "centro" && dia === 23;
    const retefuente = porTasa(bruta, otraTarifa ? "0.025" : DATAFONO.retefuente);
    const reteica = porTasa(bruta, DATAFONO.reteica);
    const neto = bruta - comision - retefuente - reteica;
    liquidaciones.push([fechaDe(dia), lote, bruta, comision, retefuente, reteica, neto, fechaDe(dia)]);
    // Anomalía: un depósito de Cable llega por menos que la liquidación.
    const incompleto = sede.clave === "cable" && dia === 17;
    movimientos.push({ dia, descripcion: "ABONO VENTAS DATAFONO", referencia: lote, valor: incompleto ? neto - DIFERENCIA_DEPOSITO : neto });
    if (otraTarifa) notas.retencion_datafono_distinta = `lote ${lote} del ${fechaDe(dia)}: retención en la fuente al 2,5 % y no al 1,5 % del parámetro`;
    if (incompleto) notas.deposito_datafono_menor = `lote ${lote} del ${fechaDe(dia)}: el extracto trae ${DIFERENCIA_DEPOSITO} pesos menos que el neto de la liquidación`;
  });
  // R34: con cuántos de cada plato fueron para llevar ese día, que sale de los tiquetes (D136 [S]).
  const llevados = new Map<string, number>();
  for (const t of tiquetes) for (const p of t.platos) llevados.set(`${t.fecha}|${p.nombre}`, (llevados.get(`${t.fecha}|${p.nombre}`) ?? 0) + p.paraLlevar);
  const ventasPorPlato = csv("fecha,plato,cantidad,precio_unitario,total,impoconsumo,para_llevar", ventas.map((f) => [...f, llevados.get(`${String(f[0])}|${String(f[1])}`) ?? 0]));
  archivos.push({ tipo: "datafono", modulo: "conciliacion", nombre: `datafono-${sufijo}`, contenido: csv("fecha,lote,venta_bruta,comision,retefuente,reteica,neto,fecha_deposito", liquidaciones) });
  // La sede de otro POS sube la exportación de su punto de venta: un renglón por plato de cada tiquete, con la propina
  // en el primero. Es el archivo de ventas que leen inventarios, planeación e impuestos (las mismas columnas y más).
  if (sede.origenVentas === "otro_pos") {
    const filas: Celda[][] = [];
    for (const t of tiquetes) {
      t.platos.forEach((p, j) => {
        const total = BigInt(p.cantidad * p.precio);
        filas.push([t.fecha, t.numero, t.terminal, t.forma, p.nombre, p.cantidad, p.precio, total, porTasa(total, IMPOCONSUMO), j === 0 ? t.propina : 0n, p.paraLlevar]);
      });
    }
    archivos.push({ tipo: "ventas", modulo: "inventarios", nombre: `ventas-pos-${sufijo}`, contenido: csv("fecha,ticket,terminal,forma_pago,plato,cantidad,precio_unitario,total,impoconsumo,propina,para_llevar", filas) });
  }

  // --- Pagos a proveedores --------------------------------------------------------------------
  const conNota = new Set(compras.filter((d) => d.clase === "nota_credito").map((d) => d.referencia?.numero));
  const porPagar = compras.filter((d) => d.sede.clave === sede.clave && d.clase === "factura" && d.marca === undefined && !conNota.has(d.numero) && d.dia <= 22);
  const pagos: Celda[][] = [];
  let consecutivo = 0;
  const pagar = (dia: number, referencia: string, nit: string, nombre: string, valor: bigint, diasAlExtracto: number): void => {
    pagos.push([BANCO, fechaDe(dia), referencia, nit, nombre, valor]);
    movimientos.push({ dia: dia + diasAlExtracto, descripcion: `PAGO PROVEEDOR ${nombre.toUpperCase()}`, referencia, valor: -valor });
  };
  // En Centro, un solo pago cubre las dos facturas del proveedor de verduras.
  const juntas = sede.clave === "centro" ? porPagar.filter((d) => d.proveedor.clave === "verduras") : [];
  for (const factura of porPagar) {
    if (juntas.includes(factura)) continue;
    consecutivo += 1;
    // Uno de cada tres pagos no trae el número de la factura: solo cruza por valor y fecha.
    const referencia = consecutivo % 3 === 0 ? `TRF-${sede.prefijo}-${1000 + consecutivo}` : factura.numero;
    pagar(factura.dia + 6, referencia, factura.proveedor.nit, factura.proveedor.nombre, factura.total - retencionDe(factura), consecutivo % 3);
  }
  const primera = juntas[0];
  if (primera && juntas.length > 1) {
    const dia = Math.min(Math.max(...juntas.map((d) => d.dia)) + 6, 28);
    pagar(dia, `TRF-${sede.prefijo}-2001`, primera.proveedor.nit, primera.proveedor.nombre, juntas.reduce((s, d) => s + d.total - retencionDe(d), 0n), 1);
  }
  // Pago de una partida abierta de septiembre, que nombra la factura del escritorio (B9).
  for (const partida of partidas) pagar(partida.dia, partida.numero, partida.nit, partida.nombre, partida.valor, 1);
  if (sede.clave === "cable") {
    // Anomalía: pago a un proveedor del catálogo sin ninguna factura que lo respalde.
    const lacteos = PROVEEDORES.find((x) => x.clave === "lacteos");
    if (lacteos) pagar(16, "LM-9999", lacteos.nit, lacteos.nombre, 1_480_000n, 1);
    notas.pago_sin_factura = "pago del 2026-10-16 con referencia LM-9999 por 1.480.000 pesos";
  }
  if (sede.clave === "centro") {
    // Anticipo a un proveedor, sin factura en octubre: queda pendiente de cruzar.
    const anticipo = PROVEEDORES.find((x) => x.clave === PROVEEDOR_DEL_ANTICIPO);
    if (anticipo) pagar(21, "ANTICIPO-PEDIDO-DICIEMBRE", anticipo.nit, anticipo.nombre, 2_000_000n, 0);
  }
  const porFecha = pagos.map((f, k) => ({ f, k })).sort((a, b) => String(a.f[1]).localeCompare(String(b.f[1])) || a.k - b.k).map(({ f }) => f);
  archivos.push({ tipo: "pagos", modulo: "egresos", nombre: `pagos-${sufijo}`, contenido: csv("banco,fecha,referencia,identificacion,nombre,valor", porFecha) });

  // --- Extracto bancario. Circunvalar no lo cargó: es una anomalía sembrada. -------------------
  movimientos.push(...otrosMovimientos);
  if (sede.clave !== "circunvalar") {
    movimientos.push({ dia: 5, descripcion: "CUOTA DE MANEJO", referencia: "", valor: -35_900n });
    // Dos líneas idénticas y legítimas: no son un duplicado.
    movimientos.push({ dia: 12, descripcion: "COMISION TRANSFERENCIA", referencia: "", valor: -4_200n });
    movimientos.push({ dia: 12, descripcion: "COMISION TRANSFERENCIA", referencia: "", valor: -4_200n });
    const debitos = movimientos.reduce((s, m) => (m.valor < 0n ? s - m.valor : s), 0n);
    movimientos.push({ dia: 30, descripcion: "GMF 4X1000", referencia: "", valor: -porTasa(debitos, "0.004") });
    const ordenados = movimientos.map((m, k) => ({ m, k })).sort((a, b) => a.m.dia - b.m.dia || a.k - b.k).map(({ m }) => m);
    archivos.push({
      tipo: "extracto",
      modulo: "conciliacion",
      nombre: `extracto-${sufijo}`,
      contenido: csv("fecha,descripcion,referencia,valor", ordenados.map((m) => [fechaDe(m.dia), m.descripcion, m.referencia, m.valor])),
    });
  }

  // --- Inventario: existencias iniciales, entradas y conteo físico -----------------------------
  // Cantidades en milésimas de la unidad de compra.
  const consumo = new Map<string, number>();
  for (const plato of PLATOS) {
    for (const ingrediente of plato.receta ?? []) {
      const producto = PRODUCTOS.find((x) => x.codigo === ingrediente.producto);
      if (!producto) throw new Error(`La receta de ${plato.nombre} pide un producto que no existe`);
      const gastado = Math.round(((vendido.get(plato.nombre) ?? 0) * ingrediente.cantidad * 100 * 1000) / (ingrediente.rendimiento * producto.factor));
      consumo.set(producto.codigo, (consumo.get(producto.codigo) ?? 0) + gastado);
    }
  }
  const entradas: Celda[][] = [];
  const entrado = new Map<string, number>();
  for (const doc of compras) {
    if (doc.sede.clave !== sede.clave) continue;
    const signo = doc.clase === "nota_credito" ? -1 : 1;
    for (const renglon of doc.renglones) {
      if (renglon.codigo === null) continue;
      entradas.push([doc.fecha, doc.numero, renglon.codigo, signo * renglon.cantidad, renglon.unidad, renglon.precio]);
      entrado.set(renglon.codigo, (entrado.get(renglon.codigo) ?? 0) + signo * renglon.cantidad * 1000);
    }
  }
  const iniciales: Celda[][] = [];
  const conteo: Celda[][] = [];
  const existencias: OperacionDeSede["existencias"] = [];
  for (const producto of PRODUCTOS) {
    const paso = producto.unidadCompra === "und" ? 1000 : 500;
    const alPaso = (m: number): number => Math.max(0, Math.round(m / paso) * paso);
    const gastado = consumo.get(producto.codigo) ?? 0;
    const comprado = entrado.get(producto.codigo) ?? 0;
    const inicial = alPaso(Math.max(0, gastado - comprado) + (gastado * azar.entero(10, 25)) / 100);
    const teorico = inicial + comprado - gastado;
    // El conteo se aparta del teórico hasta medio punto del consumo: dentro de la tolerancia.
    let contado = alPaso(teorico - (gastado * azar.entero(-5, 5)) / 1000);
    if (sede.clave === "cable" && producto.codigo === "P001") {
      // Anomalía: faltante de carne de res, muy por fuera de la tolerancia.
      contado = alPaso(teorico - FALTANTE_CARNE);
      notas.faltante_ingrediente = `${producto.nombre} (${producto.codigo}): el conteo trae ${FALTANTE_CARNE / 1000} kg menos que la existencia teórica`;
    }
    existencias.push({ producto: producto.codigo, cantidad: milesimas(Math.max(0, teorico)) });
    iniciales.push([producto.codigo, producto.nombre, milesimas(inicial), producto.unidadCompra, producto.costo]);
    conteo.push([fechaDe(DIAS_DEL_MES), producto.codigo, producto.nombre, milesimas(contado), producto.unidadCompra]);
  }
  // R24 · Aseo y empaques (D118 [S]), en el mismo conteo de fin de mes, después de la materia prima. Llevan su propio azar
  // para no mover el resto del mes. Lo que había al empezar octubre alcanza para lo que se gastó (nunca baja de cero);
  // entra lo que traen las facturas del mes, y sale: el empaque, por los platos para llevar de los tiquetes; el aseo,
  // lo que se gasta en un mes en la sede [S]. El cálculo propio por clase es de R34.
  const azarSuministros = crearAzar(SEMILLA_SUMINISTROS + indice);
  const suministrosAlCorte: OperacionDeSede["suministrosAlCorte"] = [];
  const empacado = new Map<string, number>(); // unidades de empaque que salieron con los platos para llevar
  for (const t of tiquetes) {
    for (const p of t.platos) {
      for (const e of PLATOS.find((x) => x.nombre === p.nombre)?.empaques ?? []) empacado.set(e.producto, (empacado.get(e.producto) ?? 0) + p.paraLlevar * e.cantidad);
    }
  }
  for (const s of SUMINISTROS) {
    // R34: lo que llega en las facturas del mes también va al archivo de entradas, en unidades del producto.
    const llegaron = compras
      .filter((d) => d.sede.clave === sede.clave && d.clase === "factura")
      .flatMap((d) => d.renglones.filter((r) => s.enFactura !== null && r.codigo === null && r.descripcion === s.enFactura.descripcion).map((r) => ({ d, r })));
    for (const { d, r } of llegaron) entradas.push([d.fecha, d.numero, s.codigo, r.cantidad * (s.enFactura?.factor ?? 1), s.unidadCompra, s.costo]);
    const llegado = llegaron.reduce((n, { r }) => n + r.cantidad * (s.enFactura?.factor ?? 1), 0);
    const gastado = s.clase === "empaque" ? (empacado.get(s.codigo) ?? 0) : Math.round((s.consumoMensual * sede.afluencia * azarSuministros.entero(90, 110)) / 10_000);
    const mensual = s.clase === "empaque" ? gastado : Math.round((s.consumoMensual * sede.afluencia) / 100);
    // Al corte había entre medio mes y mes y medio de consumo, y siempre lo que faltara para no quedar en negativo.
    // R34 [S]: en Cable faltan unas cajas para llevar, dentro de la tolerancia de los empaques (3 % de lo gastado):
    // el contador ve un ajuste de empaques por revisar.
    const faltan = sede.clave === "cable" && s.codigo === CAJA_QUE_FALTA ? Math.max(1, Math.floor((gastado * 3) / 100)) : 0;
    const inicial = Math.max(Math.round((mensual * azarSuministros.entero(50, 150)) / 100), gastado + faltan - llegado + 1);
    suministrosAlCorte.push({ producto: s.codigo, milesimas: inicial * 1000 });
    // R34: lo que había al empezar octubre va también en el archivo de existencias iniciales.
    iniciales.push([s.codigo, s.nombre, milesimas(inicial * 1000), s.unidadCompra, s.costo]);
    conteo.push([fechaDe(DIAS_DEL_MES), s.codigo, s.nombre, milesimas((inicial + llegado - gastado - faltan) * 1000), s.unidadCompra]);
  }
  archivos.push({ tipo: "existencias_iniciales", modulo: "inventarios", nombre: `existencias-iniciales-${sufijo}`, contenido: csv("producto,nombre,cantidad,unidad,costo_unitario", iniciales) });
  archivos.push({ tipo: "entradas", modulo: "inventarios", nombre: `entradas-${sufijo}`, contenido: csv("fecha,documento,producto,cantidad,unidad,costo_unitario", entradas) });
  archivos.push({ tipo: "conteo", modulo: "inventarios", nombre: `conteo-${sufijo}`, contenido: csv("fecha,producto,nombre,cantidad,unidad", conteo) });

  // --- Nómina: empleados y novedades ----------------------------------------------------------
  const empleados = empleadosDe(indice);
  archivos.push({
    tipo: "empleados",
    modulo: "nomina",
    nombre: `empleados-${sufijo}`,
    contenido: csv("identificacion,nombre,cargo,tipo_contrato,salario,fecha_ingreso", empleados.map((e) => [e.identificacion, e.nombre, e.cargo, e.contrato, e.salario, e.ingreso])),
  });
  const TIPOS = ["hora_extra_diurna", "hora_extra_nocturna", "recargo_nocturno", "dominical", "dia_no_trabajado"] as const;
  const DOMINGOS = [4, 11, 18, 25];
  const novedades: Celda[][] = [];
  for (let k = 0; k < 7; k += 1) {
    const empleado = empleados[1 + (k % (empleados.length - 1))]; // el administrador no reporta novedades
    const tipo = TIPOS[k % TIPOS.length];
    if (!empleado || !tipo) continue;
    const dia = tipo === "dominical" ? azar.elegir(DOMINGOS) : azar.entero(1, 30);
    const cantidad = tipo === "dia_no_trabajado" ? 1 : tipo === "dominical" ? 8 : azar.entero(1, 4);
    novedades.push([empleado.identificacion, fechaDe(dia), tipo, cantidad]);
  }
  if (sede.clave === "cable") {
    // R37: horas extra en domingo y en festivo, que la plataforma reconoce por la fecha. Sin tocar el azar del resto.
    //   La cocinera, 3 horas extra de noche el festivo del 12 de octubre; el auxiliar, 2 de día el domingo 4.
    const cocinera = empleados[1];
    const auxiliar = empleados[2];
    if (cocinera) novedades.push([cocinera.identificacion, fechaDe(12), "hora_extra_nocturna", 3]);
    if (auxiliar) novedades.push([auxiliar.identificacion, fechaDe(4), "hora_extra_diurna", 2]);
  }
  if (sede.clave === "circunvalar") {
    // Anomalía: una novedad sin fecha.
    const empleado = empleados[2];
    if (empleado) {
      novedades.push([empleado.identificacion, "", "hora_extra_diurna", 3]);
      notas.novedad_sin_fecha = `novedad de horas extra del empleado ${empleado.identificacion}, sin fecha`;
    }
  }
  archivos.push({ tipo: "novedades", modulo: "nomina", nombre: `novedades-${sufijo}`, contenido: csv("identificacion,fecha,tipo,cantidad", novedades) });

  return { archivos, notas, tiquetes, ventasPorPlato, existencias, suministrosAlCorte };
}

export function recetasCsv(): string {
  const filas: Celda[][] = [];
  for (const plato of PLATOS) {
    if (plato.nombre === PLATO_SIN_RECETA) continue;
    for (const ingrediente of plato.receta ?? []) {
      const producto = PRODUCTOS.find((x) => x.codigo === ingrediente.producto);
      if (producto) filas.push([plato.nombre, producto.codigo, producto.nombre, ingrediente.cantidad, producto.unidadReceta, ingrediente.rendimiento]);
    }
  }
  return csv("plato,producto,ingrediente,cantidad,unidad,rendimiento_por_ciento", filas);
}
