// Motor de planeación de compras. Función pura: sin red, sin reloj y sin base.
// No recibe archivos propios: usa las ventas, las recetas y las existencias que se cargan en Inventarios.
// Para cada sede e ingrediente:
//   consumo diario promedio de las últimas cuatro semanas × días de cobertura (planeacion.dias_cobertura)
//   + mínimo (consumo diario × planeacion.dias_minimo) − existencia actual,
//   redondeado hacia arriba a la unidad de compra.
// «Hoy» es el último día con ventas cargadas: el motor no mira el reloj. La existencia actual es el último conteo
// físico, movido con las entradas y el consumo posteriores; sin conteo, la teórica (inicial + entradas − consumo).
// No es un asiento: sale como reporte, con la cuenta hecha a la vista. Nada de aquí va a World Office.
// R36 (D118 [S]): entran las tres clases. El empaque se gasta con los platos para llevar (el empaque de cada plato en el
// catálogo) y se calcula igual que la materia prima. El aseo no tiene receta: su consumo diario es el promedio de los
// últimos tres meses con conteo seguido (conteosAnteriores y el conteo del mes) ÷ 30 días [S]. Cada renglón trae el
// proveedor al que se pide: el de la última compra del producto en esa sede o, sin compras, el del catálogo [S]
// (proveedor.ts), y el costo estimado en centavos para el total por proveedor.
import { centavos, formatoPesos } from "../../nucleo/dinero";
import { consumoDeEmpaques, empaquesDePlatos, historiaDe } from "../inventarios/clases";
import { CLASES, consumoTeorico, dividir, etiquetaDe, formatoCantidad, leerSede, NOMBRE_DE_CLASE, productosDe, sumarPorProducto, type Venta } from "../inventarios/consumo";
import { proveedorDe, ultimaCompraPorProducto } from "./proveedor";
import { lectorDeParametros, leerEntero, normalizar, ParametroFaltante } from "../lectura";
import type { EntradaMotor, ExcepcionPropuesta, FilaReporte, ResultadoMotor } from "../tipos";

const DIAS_DE_HISTORIA = 28;
// El aseo: el consumo promedio de un mes se reparte en 30 días [S].
const DIAS_DEL_MES = 30n;
const mesSiguiente = (mes: string): string => {
  const [anio = 0, numero = 1] = mes.split("-").map(Number);
  return numero === 12 ? `${anio + 1}-01` : `${anio}-${String(numero + 1).padStart(2, "0")}`;
};
const enLista = (cosas: readonly string[]): string => (cosas.length <= 1 ? cosas.join("") : `${cosas.slice(0, -1).join(", ")} y ${cosas.at(-1) ?? ""}`);

// Suma días a una fecha AAAA-MM-DD. Aritmética de calendario, sin reloj.
function sumarDias(fecha: string, dias: number): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
}
const diasEntre = (desde: string, hasta: string): number => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

export function procesarPlaneacion(entrada: EntradaMotor): ResultadoMotor {
  const resultado: ResultadoMotor = { propuestas: [], excepciones: [], reportes: [] };
  const reportes = resultado.reportes ?? [];
  const productos = productosDe(entrada.catalogo, CLASES);
  const platos = empaquesDePlatos(entrada.catalogo);
  const ultimas = ultimaCompraPorProducto(entrada.ultimasCompras ?? []);
  const todas = [...(entrada.contexto ?? []), ...entrada.fuentes];
  // El mes de lo que no tiene ventas: el más reciente con algún archivo. Sin ningún archivo no hay qué planear.
  const mesGeneral = todas.map((f) => f.periodo).sort().at(-1);
  if (mesGeneral === undefined) return resultado;

  // Las excepciones de planeación no llevan archivo: los archivos son de Inventarios y su estado no se toca.
  const excepcion = (motivo: string, sedeId: string, sufijo: string, periodo: string, detalle: Record<string, string>, siguiente_accion: string): void => {
    const nueva: ExcepcionPropuesta = { motivo, sede_id: sedeId, modulo: "planeacion", periodo, fuente_id: "", detalle, siguiente_accion, llave: `${motivo}:planeacion:${sedeId}${sufijo}` };
    if (!resultado.excepciones.some((x) => x.llave === nueva.llave)) resultado.excepciones.push(nueva);
  };

  for (const sede of entrada.sedes) {
    const datos = leerSede(todas, sede, productos);
    const corte = datos.ventas.map((v) => v.fecha).sort().at(-1);
    if (corte === undefined) {
      const ilegible = datos.ilegibles.find((x) => x.fuente.tipo === "ventas");
      excepcion("sede_sin_historia_de_ventas", sede.id, "", mesGeneral,
        { sede: sede.nombre, razon: ilegible ? `El archivo de ventas ${ilegible.fuente.nombre} no se pudo leer: ${ilegible.motivo}` : "La sede no tiene ventas por plato cargadas en Inventarios: sin historia no hay consumo promedio con qué sugerir la compra" },
        "Cargue en Inventarios las ventas por plato de la sede (con al menos una semana de historia) y calcule otra vez la sugerencia.");
      continue;
    }
    const mes = corte.slice(0, 7);
    const primera = datos.ventas.map((v) => v.fecha).sort()[0] ?? corte;
    const desdeCuatroSemanas = sumarDias(corte, -(DIAS_DE_HISTORIA - 1));
    const desde = primera > desdeCuatroSemanas ? primera : desdeCuatroSemanas;
    const dias = BigInt(diasEntre(desde, corte) + 1);

    let cobertura: bigint;
    let minimo: bigint;
    try {
      const leer = lectorDeParametros(entrada.parametros, corte);
      cobertura = leerEntero(leer, "planeacion.dias_cobertura");
      minimo = leerEntero(leer, "planeacion.dias_minimo");
    } catch (error) {
      if (!(error instanceof ParametroFaltante)) throw error;
      excepcion("parametro_sin_vigencia", sede.id, `:${error.clave}`, mes, { parametro: error.clave, razon: error.razon, fecha: corte, sede: sede.nombre }, `Registre el parámetro ${error.clave} con vigencia desde esa fecha o antes, y calcule otra vez la sugerencia.`);
      continue;
    }

    // Lo que se gastó: la materia prima por las recetas y el empaque por los platos para llevar.
    const consumoDe = (ventas: readonly Venta[]) => {
      const teorico = consumoTeorico(ventas, datos.recetas, productos);
      for (const [codigo, empaque] of consumoDeEmpaques(ventas, platos, productos)) teorico.porProducto.set(codigo, { total: empaque.total, partes: [] });
      return teorico;
    };
    const reciente = consumoDe(datos.ventas.filter((v) => v.fecha >= desde && v.fecha <= corte));
    for (const plato of reciente.sinReceta) {
      excepcion("receta_sin_ingrediente", sede.id, `:${normalizar(plato.plato)}`, mes,
        { plato: plato.plato, unidades_vendidas: plato.vendido.toString(), sede: sede.nombre, archivo: plato.fuente.nombre, razon: plato.razon, efecto: "La sugerencia de compra no incluye lo que ese plato gasta" },
        "Cargue en Inventarios un archivo de recetas que incluya ese plato con sus ingredientes, cantidades y rendimiento, y calcule otra vez la sugerencia.");
    }

    // Existencia actual: el último conteo hasta el corte, o la teórica del mes.
    const conteo = datos.conteos.filter((c) => c.fecha <= corte).at(-1);
    const despuesDelConteo = (fecha: string): boolean => conteo !== undefined && fecha > conteo.fecha && fecha <= corte;
    const delMes = (fecha: string): boolean => fecha.slice(0, 7) === mes && fecha <= corte;
    const entradasDespues = sumarPorProducto(datos.entradas, despuesDelConteo);
    const consumoDespues = consumoDe(datos.ventas.filter((v) => despuesDelConteo(v.fecha))).porProducto;
    const entradasDelMes = sumarPorProducto(datos.entradas, delMes);
    const consumoDelMes = consumoDe(datos.ventas.filter((v) => delMes(v.fecha))).porProducto;
    const iniciales = datos.iniciales.get(mes);
    // Aseo y empaques: los conteos de los meses ya trabajados (de los dos) más los de aseo de los archivos hasta el corte, con lo que entró en cada mes.
    const conteosDeSuministros = [...(entrada.conteosAnteriores ?? []).filter((c) => c.sede_id === sede.id), ...datos.conteos.filter((c) => c.fecha <= corte).flatMap((c) =>
      [...c.cantidades].filter(([codigo]) => productos.get(codigo)?.clase === "aseo").map(([codigo, cantidad]) => {
        const periodo = c.fecha.slice(0, 7);
        const entro = sumarPorProducto(datos.entradas.filter((e) => e.producto === codigo), (f) => f.slice(0, 7) === periodo && f <= c.fecha).get(codigo) ?? 0n;
        return { sede_id: sede.id, periodo, fecha: c.fecha, producto: codigo, cantidad_milesimas: cantidad.toString(), entradas_milesimas: entro.toString() };
      }))];

    const filas: FilaReporte[] = [];
    for (const producto of productos.values()) {
      const unidad = producto.unidadCompra;
      const cantidad = (m: bigint): string => formatoCantidad(m, unidad);
      const esAseo = producto.clase === "aseo";
      // `consumido` en `dias`: cuatro semanas de ventas, o (aseo) el promedio de un mes en 30 días.
      let consumido: bigint;
      let diasDelConsumo = dias;
      let deDondeSaleElConsumo = "";
      if (esAseo) {
        const historia = historiaDe(conteosDeSuministros, sede.id, producto.codigo, mesSiguiente(mes));
        if (historia.consumos.length === 0) continue; // sin dos conteos seguidos no hay con qué medir el consumo
        const suma = historia.consumos.reduce((total, c) => total + c.consumo, 0n);
        consumido = dividir(suma < 0n ? 0n : suma, BigInt(historia.consumos.length));
        diasDelConsumo = DIAS_DEL_MES;
        deDondeSaleElConsumo = `Aseo, sin receta: ${cantidad(consumido)} al mes, el promedio de ${enLista(historia.consumos.map((c) => c.periodo))} (conteo del mes anterior + entradas − conteo), ÷ 30 días = ${cantidad(dividir(consumido, DIAS_DEL_MES))} por día. `;
      } else {
        consumido = reciente.porProducto.get(producto.codigo)?.total ?? 0n;
        if (producto.clase === "empaque") deDondeSaleElConsumo = "Empaque: lo que gastaron los platos para llevar de las cuatro semanas, por el empaque de cada plato. ";
      }
      if (consumido === 0n) continue; // lo que no se gastó no se sugiere

      const anterior = esAseo || producto.clase === "empaque" ? conteosDeSuministros.filter((c) => c.producto === producto.codigo && c.fecha <= corte).sort((a, b) => a.fecha.localeCompare(b.fecha)).at(-1) : undefined;
      const contado = conteo?.cantidades.get(producto.codigo);
      let existencia: bigint;
      let origen: string;
      if (conteo !== undefined && contado !== undefined) {
        const entro = entradasDespues.get(producto.codigo) ?? 0n;
        const salio = consumoDespues.get(producto.codigo)?.total ?? 0n;
        existencia = contado + entro - salio;
        origen = entro === 0n && salio === 0n ? `Conteo físico del ${conteo.fecha}` : `Conteo físico del ${conteo.fecha} (${cantidad(contado)}), más entradas (${cantidad(entro)}) y menos consumo teórico (${cantidad(salio)}) hasta el ${corte}`;
      } else if (iniciales) {
        const inicial = iniciales.get(producto.codigo) ?? 0n;
        const entro = entradasDelMes.get(producto.codigo) ?? 0n;
        const salio = consumoDelMes.get(producto.codigo)?.total ?? 0n;
        existencia = inicial + entro - salio;
        origen = `Existencia teórica al ${corte}, sin conteo: inicial ${cantidad(inicial)} + entradas ${cantidad(entro)} − consumo teórico ${cantidad(salio)}`;
      } else if (anterior) {
        // Aseo o empaque sin conteo en los archivos: el último conteo ya trabajado, más lo que entró después.
        const entro = sumarPorProducto(datos.entradas.filter((e) => e.producto === producto.codigo), (f) => f > anterior.fecha && f <= corte).get(producto.codigo) ?? 0n;
        existencia = BigInt(anterior.cantidad_milesimas) + entro;
        origen = entro === 0n ? `Conteo físico del ${anterior.fecha}` : `Conteo físico del ${anterior.fecha} (${cantidad(BigInt(anterior.cantidad_milesimas))}), más entradas (${cantidad(entro)}) hasta el ${corte}`;
      } else {
        existencia = 0n;
        origen = "No hay conteo ni existencias iniciales cargadas: se toma cero";
      }
      if (existencia < 0n) {
        origen = `${origen}. Da menos que cero (${cantidad(existencia)}): se toma cero`;
        existencia = 0n;
      }

      // Todo sobre el mismo denominador (los días de historia), para redondear una sola vez y hacia arriba.
      const d = diasDelConsumo;
      const diario = dividir(consumido, d);
      const paraCobertura = dividir(consumido * cobertura, d);
      const paraMinimo = dividir(consumido * minimo, d);
      const faltante = consumido * (cobertura + minimo) - existencia * d; // en milésimas × días
      const unidades = faltante <= 0n ? 0n : (faltante + d * 1000n - 1n) / (d * 1000n);
      const costo = centavos(unidades * producto.costo);
      const proveedor = proveedorDe(sede.id, producto.codigo, ultimas, entrada.catalogo);
      const necesidad = `${deDondeSaleElConsumo}${cantidad(diario)} por día × ${cobertura.toString()} días de cobertura = ${cantidad(paraCobertura)}; más el mínimo de ${minimo.toString()} días = ${cantidad(paraMinimo)}; menos la existencia de ${cantidad(existencia)}`;
      filas.push({
        ingrediente: etiquetaDe(producto),
        clase: NOMBRE_DE_CLASE[producto.clase],
        proveedor: proveedor.nombre,
        proveedor_nit: proveedor.nit,
        consumo_de_cuatro_semanas: cantidad(esAseo ? dividir(consumido * BigInt(DIAS_DE_HISTORIA), d) : consumido),
        consumo_diario: cantidad(diario),
        existencia: cantidad(existencia),
        comprar: cantidad(unidades * 1000n),
        costo_estimado: formatoPesos(costo),
        costo_estimado_centavos: costo.toString(),
        cuenta: unidades === 0n ? `${necesidad}: alcanza, no hace falta comprar` : `${necesidad} = ${cantidad(dividir(faltante, d))}; hacia arriba, ${cantidad(unidades * 1000n)}`,
        de_donde_sale_la_existencia: origen,
        de_donde_sale_el_proveedor: proveedor.deDondeSale,
      });
    }

    reportes.push({
      sede_id: sede.id, periodo: mes, titulo: "Sugerencia de compra de la semana",
      nota: `Consumo promedio de ${dias.toString()} días de ventas, del ${desde} al ${corte}, por las recetas. Cobertura de ${cobertura.toString()} días y mínimo de ${minimo.toString()} días (parámetros planeacion.dias_cobertura y planeacion.dias_minimo). Se redondea hacia arriba a la unidad de compra. El costo estimado usa el costo promedio del catálogo. El empaque sale de los platos para llevar y el aseo del consumo promedio de sus últimos meses con conteo, entre 30 días (supuesto). El proveedor es el de la última compra del producto en la sede o, sin compras, el habitual del catálogo (supuesto). No es un asiento ni sale hacia World Office.`,
      filas,
    });
  }

  return resultado;
}
