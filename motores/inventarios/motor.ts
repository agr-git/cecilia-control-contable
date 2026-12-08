// Motor de inventarios. Función pura: sin red, sin reloj y sin base.
// Fuentes: ventas por plato, recetas (de toda la empresa), existencias iniciales, entradas del mes y conteo físico.
// Para cada conteo de una sede:
//   · Consumo teórico: ventas del mes hasta el día del conteo, por la cantidad de cada ingrediente en su receta,
//     con conversión de unidades y rendimiento (./consumo.ts).
//   · Existencia teórica = inicial + entradas − consumo teórico. Diferencia = teórica − conteo físico.
//   · Dentro de la tolerancia (parámetro inventarios.tolerancia, o inventarios.tolerancia.<producto>, sobre el
//     consumo teórico) propone un ajuste de inventario valorado al costo promedio del catálogo: el faltante va al
//     débito de la merma y al crédito del inventario; el sobrante, al revés.
//   · Fuera de la tolerancia, excepción con la cantidad y el valor. Además: conteo incompleto, receta sin
//     ingrediente y sede sin historia de ventas.
// R34, por clase de producto (D118 [S]): la materia prima, como arriba. El empaque, igual, con el consumo teórico de los
// platos para llevar × el empaque de cada plato (catálogo) y la tolerancia inventarios.tolerancia.empaque. El aseo, por
// conteo: inicial + entradas − conteo = consumo del mes, contra el promedio de los tres meses anteriores
// (conteosAnteriores) con el rango inventarios.aseo.rango; dentro, se propone el consumo del mes del inventario de aseo
// al gasto (cuenta.consumo_aseo); fuera, excepción. Sin inicial en el archivo, lo que había es el conteo del mes anterior.
// Llave de origen del ajuste por producto: sede, conteo y producto; R35 los agrupa por sede y conteo (./agrupado.ts). La comparación completa de la sede sale como reporte.
// SUPUESTO: cuentas, tolerancia y costo promedio no fueron validados por un contador.
import { CERO, formatoPesos, redondear, tasa, type Centavos } from "../../nucleo/dinero";
import { mesAnterior as mesAnteriorDe } from "./clases";
import { lectorDeParametros, leerRedondeo, leerTarifa, normalizar, ParametroFaltante } from "../lectura";
import type { CampoExplicado, EntradaMotor, ExcepcionPropuesta, FilaReporte, FuenteEntrada, LineaPropuesta, ResultadoMotor } from "../tipos";
import { agruparAjustes } from "./agrupado";
import { nombreDeParametro } from "../../nucleo/parametros";
import { consumoDeEmpaques, empaquesDePlatos, historiaDe } from "./clases";
import { CLASES, columnasDe, consumoTeorico, dividir, etiquetaDe, formatoCantidad, leerSede, milesimasDe, NOMBRE_DE_CLASE, productosDe, sumarPorProducto, TIPOS_DE_FUENTE, type ProductoDeInventario } from "./consumo";

const NOMBRE_DE_ARCHIVO: Record<string, string> = { conteo: "conteo físico", ventas: "ventas por plato", entradas: "entradas del mes", existencias_iniciales: "existencias iniciales", recetas: "recetas" };

// R35: el motor agrupa los ajustes de cada conteo (./agrupado.ts): un SA con los faltantes y un documento «Por digitar
// en World Office» con los sobrantes, por sede y conteo.
export function procesarInventarios(entrada: EntradaMotor): ResultadoMotor {
  const porProducto = ajustesPorProducto(entrada);
  return { ...porProducto, propuestas: agruparAjustes(porProducto.propuestas, entrada.existentes) };
}

// El cálculo por producto, de las tres clases: un ajuste por producto, con la llave sede, conteo y producto. Lo usa
// procesarInventarios para agrupar; las pruebas de cada clase lo leen así para ver la cuenta de cada producto.
export function ajustesPorProducto(entrada: EntradaMotor): ResultadoMotor {
  const resultado: ResultadoMotor = { propuestas: [], excepciones: [], reportes: [] };
  const reportes = resultado.reportes ?? [];
  const productos = productosDe(entrada.catalogo, CLASES);
  const platos = empaquesDePlatos(entrada.catalogo);
  const todas = [...(entrada.contexto ?? []), ...entrada.fuentes];
  const pendientes = new Set(entrada.fuentes.map((f) => f.id));
  const yaPropuestas = new Set(entrada.existentes.filter((d) => d.estado !== "descartado").map((d) => d.llave_origen));
  const llavesDeExcepcion = new Set<string>();

  const excepcion = (fuente: FuenteEntrada, motivo: string, sufijo: string, periodo: string, detalle: Record<string, string>, siguiente_accion: string, sedeId: string | null = fuente.sede_id): void => {
    const nueva: ExcepcionPropuesta = { motivo, sede_id: sedeId, modulo: "inventarios", periodo, fuente_id: fuente.id, detalle, siguiente_accion, llave: `${motivo}:${fuente.id}${sufijo}` };
    if (llavesDeExcepcion.has(nueva.llave)) return;
    llavesDeExcepcion.add(nueva.llave);
    resultado.excepciones.push(nueva);
  };
  const ilegible = (fuente: FuenteEntrada, razon: string): void =>
    excepcion(fuente, "fuente_ilegible", "", fuente.periodo, { archivo: fuente.nombre, razon },
      columnasDe(fuente.tipo).length > 0
        ? `Cargue de nuevo el archivo de ${NOMBRE_DE_ARCHIVO[fuente.tipo] ?? fuente.tipo} con las columnas ${columnasDe(fuente.tipo).join(", ")}; este no se pudo leer.`
        : "Cargue el archivo eligiendo qué es: conteo físico, ventas por plato, entradas del mes, existencias iniciales o recetas.");

  // Un archivo pendiente que no es de inventarios, o que no tiene una sede conocida, no se puede usar.
  for (const fuente of entrada.fuentes) {
    if (!(TIPOS_DE_FUENTE as readonly string[]).includes(fuente.tipo)) ilegible(fuente, `Inventarios recibe conteos, ventas, entradas, existencias iniciales y recetas; este archivo es de tipo «${fuente.tipo}»`);
    else if (fuente.sede_id !== null && !entrada.sedes.some((s) => s.id === fuente.sede_id)) ilegible(fuente, "El archivo no está asociado a una sede conocida");
    else if (fuente.sede_id === null && fuente.tipo !== "recetas") ilegible(fuente, "Solo las recetas son de toda la empresa: este archivo debe cargarse en su sede");
  }

  // Unas recetas nuevas cambian el consumo de todas las sedes: se vuelve a comparar cada una.
  const recetasNuevas = entrada.fuentes.some((f) => f.tipo === "recetas" && f.sede_id === null);
  const sedes = entrada.sedes.filter((s) => entrada.fuentes.some((f) => f.sede_id === s.id) || (recetasNuevas && todas.some((f) => f.sede_id === s.id)));

  for (const sede of sedes) {
    const datos = leerSede(todas, sede, productos);
    for (const { fuente, motivo } of datos.ilegibles) if (pendientes.has(fuente.id)) ilegible(fuente, motivo);
    const centro = sede.centro_costo_wo;
    // R8: con World Office POS, la existencia de cada producto la lleva World Office; el conteo se compara contra ella.
    const deWorldOffice = (entrada.existenciasDeWorldOffice ?? []).filter((e) => e.sede_id === sede.id);
    const contraWorldOffice = deWorldOffice.length > 0;
    const existenciaWo = new Map(deWorldOffice.map((e) => [e.producto, milesimasDe(e.cantidad) ?? 0n]));
    // R35: un sobrante aprobado que sigue por digitar en World Office todavía no está en esa existencia: se suma, para
    // no proponerlo otra vez el mes siguiente (D131 [S]).
    const pendienteDe = new Map<string, bigint>();
    const conteoMasViejo = datos.conteos.reduce((m, c) => (m === "" || c.fecha < m ? c.fecha : m), "");
    for (const p of (entrada.porDigitar ?? []).filter((x) => x.sede_id === sede.id && x.fecha < conteoMasViejo)) pendienteDe.set(p.producto, (pendienteDe.get(p.producto) ?? 0n) + BigInt(p.cantidad_milesimas));
    if (contraWorldOffice) for (const [codigo, pendiente] of pendienteDe) existenciaWo.set(codigo, (existenciaWo.get(codigo) ?? 0n) + pendiente);
    const leidaEl = deWorldOffice[0]?.fecha ?? "";

    for (const conteo of datos.conteos) {
      const dia = conteo.fecha;
      const mes = dia.slice(0, 7);
      const delMes = (fecha: string): boolean => fecha.slice(0, 7) === mes && fecha <= dia;
      const base = { sede: sede.nombre, conteo: `${conteo.fuente.nombre}, del ${dia}` };

      const ventas = datos.ventas.filter((v) => delMes(v.fecha));
      if (ventas.length === 0) {
        excepcion(conteo.fuente, "sede_sin_historia_de_ventas", "", mes, { ...base, razon: `La sede no tiene ventas cargadas entre el inicio de ${mes} y el ${dia}: sin ventas no hay consumo teórico contra el cual comparar el conteo` },
          "Cargue el archivo de ventas por plato de la sede y procese otra vez este conteo.");
        continue;
      }
      const iniciales = datos.iniciales.get(mes) ?? (contraWorldOffice ? new Map<string, bigint>() : undefined);
      if (!iniciales) {
        excepcion(conteo.fuente, "conteo_incompleto", ":sin-iniciales", mes, { ...base, razon: `Faltan las existencias iniciales de ${mes}: sin ellas no hay existencia teórica contra la cual comparar el conteo` },
          "Cargue el archivo de existencias iniciales de la sede para ese mes y procese otra vez este conteo.");
        continue;
      }

      const consumo = consumoTeorico(ventas, datos.recetas, productos);
      for (const plato of consumo.sinReceta) {
        excepcion(plato.fuente, "receta_sin_ingrediente", `:${normalizar(plato.plato)}`, mes, { plato: plato.plato, unidades_vendidas: plato.vendido.toString(), sede: sede.nombre, razon: plato.razon, efecto: "Lo que ese plato gastó no está en el consumo teórico: los ingredientes que usa pueden aparecer con faltante" },
          "Cargue en Inventarios un archivo de recetas que incluya ese plato con sus ingredientes, cantidades y rendimiento, y procese otra vez.", sede.id);
      }

      // Lo que hace falta para proponer. Si falta un parámetro, no se adivina: el conteo espera.
      let parametros: { leer: (clave: string) => string; merma: string; inventario: string; tercero: string; redondeo: ReturnType<typeof leerRedondeo>; tolerancia: string };
      try {
        const leer = lectorDeParametros(entrada.parametros, dia);
        parametros = { leer, merma: leer("cuenta.merma"), inventario: leer("cuenta.inventario"), tercero: leer("tercero.empresa"), redondeo: leerRedondeo(leer), tolerancia: leerTarifa(leer, "inventarios.tolerancia") };
      } catch (error) {
        if (!(error instanceof ParametroFaltante)) throw error;
        excepcion(conteo.fuente, "parametro_sin_vigencia", `:${error.clave}`, mes, { parametro: error.clave, razon: error.razon, fecha: dia, archivo: conteo.fuente.nombre }, `Registre el parámetro ${error.clave} con vigencia desde esa fecha o antes, y vuelva a procesar.`);
        continue;
      }
      const nombreDelTercero = entrada.catalogo.find((c) => c.tipo === "tercero" && c.codigo === parametros.tercero)?.nombre;
      const toleranciaDe = (codigo: string): { valor: string; clave: string } => {
        try {
          return { valor: leerTarifa(parametros.leer, `inventarios.tolerancia.${codigo}`), clave: `inventarios.tolerancia.${codigo}` };
        } catch (error) {
          if (!(error instanceof ParametroFaltante)) throw error;
          return { valor: parametros.tolerancia, clave: "inventarios.tolerancia" };
        }
      };

      const entradas = sumarPorProducto(datos.entradas, delMes);
      const filas: FilaReporte[] = [];
      const sinContar: string[] = [];

      for (const producto of [...productos.values()].filter((x) => x.clase === "materia_prima")) {
        const unidad = producto.unidadCompra;
        const cantidad = (m: bigint): string => formatoCantidad(m, unidad);
        const inicial = iniciales.get(producto.codigo) ?? 0n;
        const entrado = entradas.get(producto.codigo) ?? 0n;
        const gastado = consumo.porProducto.get(producto.codigo);
        const consumido = gastado?.total ?? 0n;
        const contado = conteo.cantidades.get(producto.codigo);
        const enWorldOffice = existenciaWo.get(producto.codigo);
        if (inicial === 0n && entrado === 0n && consumido === 0n && contado === undefined && enWorldOffice === undefined) continue; // el producto no se movió ni se contó
        const teorica = inicial + entrado - consumido;
        // Contra qué se compara el conteo: la existencia de World Office (R8) o la teórica.
        const referencia = contraWorldOffice ? (enWorldOffice ?? 0n) : teorica;
        const fila = (conteoFisico: string, diferencia: string, tolerancia: string, resultadoDeLaFila: string): FilaReporte => contraWorldOffice
          ? { producto: etiquetaDe(producto), clase: NOMBRE_DE_CLASE.materia_prima, existencia_world_office: cantidad(referencia), consumo_teorico: cantidad(consumido), conteo_fisico: conteoFisico, diferencia, tolerancia, resultado: resultadoDeLaFila }
          : {
            producto: etiquetaDe(producto), clase: NOMBRE_DE_CLASE.materia_prima, existencia_inicial: cantidad(inicial), entradas: cantidad(entrado), consumo_teorico: cantidad(consumido), existencia_teorica: cantidad(teorica),
            conteo_fisico: conteoFisico, diferencia, tolerancia, resultado: resultadoDeLaFila,
          };
        if (contado === undefined) {
          sinContar.push(etiquetaDe(producto));
          filas.push(fila("Sin contar", "", "", "Sin contar: necesita atención"));
          continue;
        }

        // Diferencia = existencia teórica (o de World Office) − conteo físico. Positiva: falta. Negativa: sobra.
        const diferencia = referencia - contado;
        const magnitud = diferencia < 0n ? -diferencia : diferencia;
        const enPalabras = diferencia === 0n ? "Sin diferencia" : `${diferencia > 0n ? "Faltan" : "Sobran"} ${cantidad(magnitud)}`;
        const regla = toleranciaDe(producto.codigo);
        const fraccion = tasa(regla.valor);
        const admitido = dividir(consumido * fraccion.numerador, fraccion.denominador);
        const porcentaje = formatoCantidad(dividir(fraccion.numerador * 100_000n, fraccion.denominador), "%");
        const dentro = magnitud * fraccion.denominador <= consumido * fraccion.numerador;
        const valor: Centavos = redondear(magnitud * producto.costo, 1000n, parametros.redondeo);
        const cuentaDeLaTeorica = contraWorldOffice
          ? `Existencia de ${producto.nombre} en la bodega ${sede.bodega_wo} según World Office (existencias/bodega), leída el ${leidaEl}: ${cantidad(referencia)}`
          : `Inicial más entradas menos consumo teórico: ${cantidad(inicial)} + ${cantidad(entrado)} − ${cantidad(consumido)} = ${cantidad(teorica)}`;
        const nombreDeLaReferencia = contraWorldOffice ? "Existencia en World Office" : "Existencia teórica";
        const cuentaDelValor = `${cantidad(magnitud)} × ${formatoPesos(producto.costo)} = ${formatoPesos(valor)}`;

        if (diferencia === 0n || (dentro && valor === CERO)) {
          filas.push(fila(cantidad(contado), enPalabras, cantidad(admitido), "Sin diferencia"));
          continue;
        }
        if (!dentro) {
          filas.push(fila(cantidad(contado), enPalabras, cantidad(admitido), "Fuera de tolerancia: necesita atención"));
          excepcion(conteo.fuente, "diferencia_fuera_de_tolerancia", `:${producto.codigo}`, mes,
            {
              producto: etiquetaDe(producto), ...base, ...(contraWorldOffice ? { existencia_world_office: cantidad(referencia) } : { existencia_teorica: cantidad(teorica) }), conteo_fisico: cantidad(contado), cantidad: enPalabras, valor: formatoPesos(valor), tolerancia: cantidad(admitido),
              como_se_calcula: `${cuentaDeLaTeorica}. Valor: ${cuentaDelValor}, al costo promedio. Tolerancia: ${porcentaje} del consumo teórico («${nombreDeParametro(regla.clave)}», en Parámetros)`,
            },
            diferencia > 0n
              ? "Cuente otra vez el producto y revise si falta registrar una salida, una merma grande o una entrada mal digitada. Si el conteo estaba mal, cargue el conteo corregido y procese otra vez; si el faltante es real, decida con la dueña cómo se registra y descarte esto con su motivo."
              : "Cuente otra vez el producto y revise si falta cargar una entrada o si una receta pide más de lo que se sirve. Si el conteo estaba mal, cargue el conteo corregido y procese otra vez; si el sobrante es real, descarte esto con su motivo.");
          continue;
        }

        filas.push(fila(cantidad(contado), enPalabras, cantidad(admitido), "Ajuste por revisar"));
        const llave = `inventario:${centro}:${dia}:${producto.codigo}`;
        if (yaPropuestas.has(llave)) continue;
        yaPropuestas.add(llave);
        const inventario = producto.cuenta ?? parametros.inventario;
        const falta = diferencia > 0n;
        const descripcion = `Ajuste de inventario de ${producto.nombre}: ${enPalabras.toLowerCase()} en el conteo del ${dia}`;
        const linea = (cuenta: string, debito: Centavos, credito: Centavos, origen: "parametro" | "regla", detalle: string): LineaPropuesta => ({
          cuenta, tercero: parametros.tercero, centro_costo: centro, descripcion, debito, credito, explicacion: { origen, detalle },
        });
        const deLaMerma = (debito: Centavos, credito: Centavos): LineaPropuesta => linea(parametros.merma, debito, credito, "parametro", `Cuenta del parámetro cuenta.merma: ${falta ? "lo que faltó se reconoce como merma" : "lo que sobró disminuye la merma"}`);
        const delInventario = (debito: Centavos, credito: Centavos): LineaPropuesta => linea(inventario, debito, credito, "parametro", producto.cuenta ? "Cuenta de inventario del producto en el catálogo" : "Cuenta del parámetro cuenta.inventario");
        const campos: CampoExplicado[] = [
          { campo: "Sede", valor: sede.nombre, origen: "sede", detalle: "La sede que cargó el conteo" },
          { campo: "Centro de costo", valor: centro, origen: "sede", detalle: `Centro de costo de la sede ${sede.nombre}` },
          { campo: "Conteo", valor: `${etiquetaDe(producto)} del ${dia}`, origen: "fuente", detalle: `Archivo ${conteo.fuente.nombre}` },
          { campo: "Tercero", valor: nombreDelTercero ? `${nombreDelTercero} (NIT ${parametros.tercero})` : parametros.tercero, origen: "parametro", detalle: "La propia empresa (parámetro tercero.empresa): un ajuste de inventario no tiene un tercero externo" },
          { campo: "Fecha", valor: dia, origen: "fuente", detalle: "El día del conteo" },
          ...(contraWorldOffice
            ? [{ campo: "Existencia en World Office", valor: cantidad(referencia), origen: "world_office", detalle: `${cuentaDeLaTeorica}. La sede vende con World Office POS, que descuenta lo vendido de su bodega: el conteo se compara contra esa existencia. La forma de la respuesta es un supuesto` } satisfies CampoExplicado]
            : [
              { campo: "Existencia inicial", valor: cantidad(inicial), origen: "fuente", detalle: "Del archivo de existencias iniciales del mes" } satisfies CampoExplicado,
              { campo: "Entradas", valor: cantidad(entrado), origen: "fuente", detalle: `Suma del archivo de entradas, del inicio del mes al ${dia}` } satisfies CampoExplicado,
            ]),
          { campo: "Consumo teórico", valor: cantidad(consumido), origen: "calculo", detalle: gastado ? `Platos vendidos × cantidad de la receta ÷ rendimiento. ${gastado.partes.map((p) => p.cuenta).join("; ")}` : "Ningún plato vendido lleva este producto en su receta" },
          ...(contraWorldOffice ? [] : [{ campo: "Existencia teórica", valor: cantidad(teorica), origen: "calculo", detalle: cuentaDeLaTeorica } satisfies CampoExplicado]),
          { campo: "Conteo físico", valor: cantidad(contado), origen: "fuente", detalle: `Lo que se contó el ${dia}` },
          { campo: "Diferencia", valor: enPalabras, origen: "calculo", detalle: `${nombreDeLaReferencia} menos conteo físico: ${cantidad(referencia)} − ${cantidad(contado)}` },
          { campo: "Tolerancia", valor: cantidad(admitido), origen: "parametro", detalle: `${porcentaje} del consumo teórico de ${cantidad(consumido)} («${nombreDeParametro(regla.clave)}», en Parámetros). La diferencia está dentro: se propone el ajuste` },
          { campo: "Costo promedio", valor: `${formatoPesos(producto.costo)} por ${unidad}`, origen: "fuente", detalle: "Costo promedio del producto en el catálogo. En el demo sale del simulador; en operación, de World Office" },
          { campo: "Valor del ajuste", valor: formatoPesos(valor), origen: "calculo", detalle: cuentaDelValor },
          { campo: "Cuenta", valor: falta ? `${parametros.merma}, ${inventario}` : `${inventario}, ${parametros.merma}`, origen: "parametro", detalle: `${falta ? "Faltante: débito a la merma y crédito al inventario" : "Sobrante: débito al inventario y crédito a la merma"}. Supuesto sin validar por un contador` },
        ];
        resultado.propuestas.push({
          sede_id: sede.id, modulo: "inventarios", periodo: mes, fecha: dia, clase: "contable", tipo_documento: "AI", tercero: parametros.tercero,
          llave_origen: llave, fuente_id: conteo.fuente.id, regla_id: null, total: valor,
          lineas: falta ? [deLaMerma(valor, CERO), delInventario(CERO, valor)] : [delInventario(valor, CERO), deLaMerma(CERO, valor)],
          explicacion: { campos, alertas: [], datos: { producto: producto.codigo, conteo: dia, diferencia_milesimas: diferencia.toString(), conteo_milesimas: contado.toString() } },
        });
      }

      // --- R34 · Aseo y empaques -------------------------------------------------------------------------
      const suministros = [...productos.values()].filter((x) => x.clase !== "materia_prima");
      let deAseo: { rango: string; gasto: string } | null = null;
      if (suministros.some((x) => x.clase === "aseo")) {
        try {
          deAseo = { rango: leerTarifa(parametros.leer, "inventarios.aseo.rango"), gasto: parametros.leer("cuenta.consumo_aseo") };
        } catch (error) {
          if (!(error instanceof ParametroFaltante)) throw error;
          excepcion(conteo.fuente, "parametro_sin_vigencia", `:${error.clave}`, mes, { parametro: error.clave, razon: error.razon, fecha: dia, archivo: conteo.fuente.nombre }, `Registre el parámetro ${error.clave} con vigencia desde esa fecha o antes, y vuelva a procesar: sin él no se compara el aseo.`);
        }
      }
      // La historia: los conteos guardados (conteos_inventario) y, encima, los conteos de meses anteriores que la sede ya
      // cargó en la plataforma, con las entradas de su mes.
      const historiaDeLaSede = [...(entrada.conteosAnteriores ?? []), ...datos.conteos.filter((c) => c.fecha.slice(0, 7) < mes).flatMap((c) => {
        const suyas = sumarPorProducto(datos.entradas, (f) => f.slice(0, 7) === c.fecha.slice(0, 7) && f <= c.fecha);
        return suministros.filter((x) => c.cantidades.has(x.codigo)).map((x) => ({
          sede_id: sede.id, periodo: c.fecha.slice(0, 7), fecha: c.fecha, producto: x.codigo, cantidad_milesimas: String(c.cantidades.get(x.codigo) ?? 0n), entradas_milesimas: String(suyas.get(x.codigo) ?? 0n),
        }));
      })];
      const empacado = consumoDeEmpaques(ventas, platos, productos);
      const sinInicial: string[] = [];
      const toleranciaDeEmpaque = (codigo: string): { valor: string; clave: string } => {
        for (const clave of [`inventarios.tolerancia.${codigo}`, "inventarios.tolerancia.empaque"]) {
          try {
            return { valor: leerTarifa(parametros.leer, clave), clave };
          } catch (error) {
            if (!(error instanceof ParametroFaltante)) throw error;
          }
        }
        return { valor: parametros.tolerancia, clave: "inventarios.tolerancia" };
      };
      const junto = (partes: string[]): string => (partes.length <= 1 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1) ?? ""}`);

      for (const producto of suministros) {
        if (producto.clase === "aseo" && !deAseo) continue;
        const unidad = producto.unidadCompra;
        const cantidad = (m: bigint): string => formatoCantidad(m, unidad);
        const clase = NOMBRE_DE_CLASE[producto.clase];
        const historia = historiaDe(historiaDeLaSede, sede.id, producto.codigo, mes);
        const delArchivo = iniciales.get(producto.codigo);
        const inicial = delArchivo ?? historia.inicial;
        const deDondeElInicial = delArchivo !== undefined ? "Del archivo de existencias iniciales del mes" : `El conteo de fin de ${historia.inicial === null ? "mes" : mesAnteriorDe(mes)} de la sede: lo que había al empezar el mes`;
        const entrado = entradas.get(producto.codigo) ?? 0n;
        const contado = conteo.cantidades.get(producto.codigo);
        const gastado = producto.clase === "empaque" ? empacado.get(producto.codigo) : undefined;
        const consumido = gastado?.total ?? 0n;
        if ((inicial ?? 0n) === 0n && entrado === 0n && consumido === 0n && contado === undefined) continue; // no se movió ni se contó
        const esAseo = producto.clase === "aseo";
        const vacia: Record<string, string> = esAseo
          ? { producto: etiquetaDe(producto), clase, existencia_inicial: "", entradas: cantidad(entrado), conteo_fisico: "", consumo_del_mes: "", consumo_teorico: "", existencia_teorica: "", diferencia: "", tolerancia: "", resultado: "" }
          : { producto: etiquetaDe(producto), clase, existencia_inicial: "", entradas: cantidad(entrado), consumo_teorico: cantidad(consumido), existencia_teorica: "", conteo_fisico: "", diferencia: "", tolerancia: "", resultado: "" };
        if (inicial === null) {
          sinInicial.push(etiquetaDe(producto));
          filas.push({ ...vacia, existencia_inicial: "Sin dato", conteo_fisico: contado === undefined ? "Sin contar" : cantidad(contado), resultado: "Sin existencia inicial: necesita atención" });
          continue;
        }
        if (contado === undefined) {
          sinContar.push(etiquetaDe(producto));
          filas.push({ ...vacia, existencia_inicial: cantidad(inicial), conteo_fisico: "Sin contar", resultado: "Sin contar: necesita atención" });
          continue;
        }

        // Empaque: el consumo teórico es el de los platos para llevar. Aseo: el promedio de los meses anteriores.
        const consumoDelMes = inicial + entrado - contado;
        const esperado = esAseo ? (historia.consumos.length === 0 ? null : dividir(historia.consumos.reduce((n, c) => n + c.consumo, 0n), BigInt(historia.consumos.length))) : consumido;
        const regla = esAseo ? { valor: deAseo?.rango ?? "0", clave: "inventarios.aseo.rango" } : toleranciaDeEmpaque(producto.codigo);
        const fraccion = tasa(regla.valor);
        const porcentaje = formatoCantidad(dividir(fraccion.numerador * 100_000n, fraccion.denominador), "%");
        const teorica = esperado === null ? null : inicial + entrado - esperado;
        const diferencia = teorica === null ? null : teorica - contado;
        const magnitud = diferencia === null ? 0n : diferencia < 0n ? -diferencia : diferencia;
        const enPalabras = diferencia === null ? "" : diferencia === 0n ? "Sin diferencia" : `${diferencia > 0n ? "Faltan" : "Sobran"} ${cantidad(magnitud)}`;
        // En el aseo el rango no baja de una unidad de compra [S]: nadie cuenta media bolsa de basura.
        const exacto = esperado === null ? null : dividir(esperado * fraccion.numerador, fraccion.denominador);
        const admitido = exacto === null ? null : esAseo && exacto < 1000n ? 1000n : exacto;
        const dentro = esperado === null || admitido === null
          ? consumoDelMes >= 0n
          : esAseo ? consumoDelMes >= 0n && magnitud <= admitido : magnitud * fraccion.denominador <= esperado * fraccion.numerador;
        const valorDe = (m: bigint): Centavos => redondear(m * producto.costo, 1000n, parametros.redondeo);
        // Lo que vale el ajuste: el consumo del mes en el aseo; la diferencia en el empaque.
        const delAjuste = esAseo ? consumoDelMes : magnitud;
        const valor = valorDe(delAjuste);
        const fila = (resultadoDeLaFila: string): Record<string, string> => ({
          ...vacia, existencia_inicial: cantidad(inicial), conteo_fisico: cantidad(contado),
          ...(esAseo ? { consumo_del_mes: cantidad(consumoDelMes), consumo_teorico: esperado === null ? "Sin meses anteriores" : cantidad(esperado) } : {}),
          existencia_teorica: teorica === null ? "" : cantidad(teorica), diferencia: enPalabras, tolerancia: admitido === null ? "" : cantidad(admitido), resultado: resultadoDeLaFila,
        });
        const cuentaDelConsumo = `${cantidad(inicial)} + ${cantidad(entrado)} − ${cantidad(contado)} = ${cantidad(consumoDelMes)}`;
        const cuentaDeLaTeorica = teorica === null || esperado === null ? "" : `Inicial más entradas menos ${esAseo ? "el consumo de los meses anteriores" : "consumo teórico"}: ${cantidad(inicial)} + ${cantidad(entrado)} − ${cantidad(esperado)} = ${cantidad(teorica)}`;
        const losMeses = historia.consumos.length === 0 ? "" : `${junto(historia.consumos.map((c) => cantidad(c.consumo)))}; promedio ${cantidad(esperado ?? 0n)}`;

        if (esAseo ? consumoDelMes === 0n && dentro : diferencia === 0n || (dentro && valor === CERO)) {
          filas.push(fila(esAseo ? "Sin consumo" : "Sin diferencia"));
          continue;
        }
        if (!dentro) {
          filas.push(fila("Fuera de tolerancia: necesita atención"));
          excepcion(conteo.fuente, "diferencia_fuera_de_tolerancia", `:${producto.codigo}`, mes,
            {
              producto: etiquetaDe(producto), clase, ...base, existencia_teorica: teorica === null ? "" : cantidad(teorica), conteo_fisico: cantidad(contado),
              ...(esAseo ? { consumo_del_mes: cantidad(consumoDelMes), consumo_teorico: esperado === null ? "Sin meses anteriores" : cantidad(esperado) } : {}),
              cantidad: enPalabras || `Se contaron ${cantidad(-consumoDelMes)} más de lo que había`, valor: formatoPesos(valorDe(diferencia === null ? -consumoDelMes : magnitud)), tolerancia: admitido === null ? "" : cantidad(admitido),
              como_se_calcula: esAseo
                ? `Consumo del mes: ${cuentaDelConsumo}. ${losMeses === "" ? "No hay conteos de los meses anteriores para comparar" : `Consumo de los meses anteriores: ${losMeses}`}. Rango: ${porcentaje} del promedio («${nombreDeParametro(regla.clave)}», en Parámetros)`
                : `${cuentaDeLaTeorica}. Valor: ${cantidad(magnitud)} × ${formatoPesos(producto.costo)} = ${formatoPesos(valor)}, al costo promedio. Tolerancia: ${porcentaje} del consumo teórico («${nombreDeParametro(regla.clave)}», en Parámetros)`,
            },
            esAseo
              ? "Cuente otra vez el producto y revise si falta cargar una compra de aseo o si hubo un consumo fuera de lo común. Si el conteo estaba mal, cargue el conteo corregido y procese otra vez; si el consumo es real, decida con la dueña cómo se registra y descarte esto con su motivo."
              : diferencia !== null && diferencia > 0n
                ? "Cuente otra vez el empaque y revise si salieron platos para llevar sin registrar, una entrada mal digitada o empaques que se dañaron. Si el conteo estaba mal, cargue el conteo corregido y procese otra vez; si el faltante es real, decida con la dueña cómo se registra y descarte esto con su motivo."
                : "Cuente otra vez el empaque y revise si falta cargar una entrada o si un plato dice más empaques de los que lleva. Si el conteo estaba mal, cargue el conteo corregido y procese otra vez; si el sobrante es real, descarte esto con su motivo.");
          continue;
        }

        filas.push(fila("Ajuste por revisar"));
        const llave = `inventario:${centro}:${dia}:${producto.codigo}`;
        if (yaPropuestas.has(llave)) continue;
        yaPropuestas.add(llave);
        propuestaDeSuministro({
          producto, clase, esAseo, inicial, entrado, contado, consumoDelMes, esperado, teorica, diferencia: diferencia ?? 0n, enPalabras, admitido, porcentaje, regla: regla.clave, valor, delAjuste,
          deDondeElInicial, cuentaDelConsumo, cuentaDeLaTeorica, losMeses, partes: gastado?.partes.map((x) => x.cuenta) ?? [], llave,
        });
      }
      if (sinInicial.length > 0) {
        excepcion(conteo.fuente, "conteo_incompleto", ":sin-inicial", mes, { ...base, productos_sin_existencia_inicial: sinInicial.join("; "), razon: "No se sabe cuánto había de esos productos al empezar el mes: no vienen en el archivo de existencias iniciales ni hay conteo del mes anterior" },
          "Cargue el archivo de existencias iniciales del mes con esos productos y procese otra vez este conteo. Los demás productos ya quedaron comparados.");
      }

      function propuestaDeSuministro(x: {
        producto: ProductoDeInventario; clase: string; esAseo: boolean; inicial: bigint; entrado: bigint; contado: bigint; consumoDelMes: bigint; esperado: bigint | null; teorica: bigint | null;
        diferencia: bigint; enPalabras: string; admitido: bigint | null; porcentaje: string; regla: string; valor: Centavos; delAjuste: bigint;
        deDondeElInicial: string; cuentaDelConsumo: string; cuentaDeLaTeorica: string; losMeses: string; partes: string[]; llave: string;
      }): void {
        const { producto, valor } = x;
        const cantidad = (m: bigint): string => formatoCantidad(m, producto.unidadCompra);
        const falta = x.esAseo || x.diferencia > 0n;
        const inventario = producto.cuenta ?? parametros.inventario;
        const descripcion = x.esAseo
          ? `Consumo de ${producto.nombre} en el mes, según el conteo del ${dia}`
          : `Ajuste de inventario de ${producto.nombre}: ${x.enPalabras.toLowerCase()} en el conteo del ${dia}`;
        const linea = (cuenta: string, debito: Centavos, credito: Centavos, detalle: string): LineaPropuesta => ({
          cuenta, tercero: parametros.tercero, centro_costo: centro, descripcion, debito, credito, explicacion: { origen: "parametro", detalle },
        });
        const delInventario = (debito: Centavos, credito: Centavos): LineaPropuesta => linea(inventario, debito, credito, producto.cuenta ? "Cuenta de inventario del producto en el catálogo" : "Cuenta del parámetro cuenta.inventario");
        const contrapartida = (debito: Centavos, credito: Centavos): LineaPropuesta => x.esAseo
          ? linea(deAseo?.gasto ?? "", debito, credito, "Cuenta del parámetro cuenta.consumo_aseo: lo que se gastó de aseo en el mes pasa del inventario al gasto")
          : linea(parametros.merma, debito, credito, `Cuenta del parámetro cuenta.merma: ${falta ? "lo que faltó se reconoce como merma" : "lo que sobró disminuye la merma"}`);
        const gasto = x.esAseo ? deAseo?.gasto ?? "" : parametros.merma;
        const cuentaDelValor = `${cantidad(x.delAjuste)} × ${formatoPesos(producto.costo)} = ${formatoPesos(valor)}`;
        const campos: CampoExplicado[] = [
          { campo: "Sede", valor: sede.nombre, origen: "sede", detalle: "La sede que cargó el conteo" },
          { campo: "Centro de costo", valor: centro, origen: "sede", detalle: `Centro de costo de la sede ${sede.nombre}` },
          { campo: "Clase", valor: x.clase, origen: "fuente", detalle: x.esAseo ? "Implemento de aseo: se gasta por conteo, sin receta" : "Empaque: se gasta con cada plato para llevar" },
          { campo: "Conteo", valor: `${etiquetaDe(producto)} del ${dia}`, origen: "fuente", detalle: `Archivo ${conteo.fuente.nombre}` },
          { campo: "Tercero", valor: nombreDelTercero ? `${nombreDelTercero} (NIT ${parametros.tercero})` : parametros.tercero, origen: "parametro", detalle: "La propia empresa (parámetro tercero.empresa): un ajuste de inventario no tiene un tercero externo" },
          { campo: "Fecha", valor: dia, origen: "fuente", detalle: "El día del conteo" },
          { campo: "Existencia inicial", valor: cantidad(x.inicial), origen: "fuente", detalle: x.deDondeElInicial },
          { campo: "Entradas", valor: cantidad(x.entrado), origen: "fuente", detalle: `Suma del archivo de entradas, del inicio del mes al ${dia}` },
          { campo: "Conteo físico", valor: cantidad(x.contado), origen: "fuente", detalle: `Lo que se contó el ${dia}` },
          ...(x.esAseo
            ? [
              { campo: "Consumo del mes", valor: cantidad(x.consumoDelMes), origen: "calculo", detalle: `Inicial más entradas menos conteo: ${x.cuentaDelConsumo}` } satisfies CampoExplicado,
              { campo: "Consumo de los meses anteriores", valor: x.esperado === null ? "Sin meses anteriores" : cantidad(x.esperado), origen: "calculo", detalle: x.losMeses === "" ? "No hay conteos de los meses anteriores de la sede para comparar" : `Lo que se gastó en los últimos meses, según sus conteos: ${x.losMeses}` } satisfies CampoExplicado,
            ]
            : [
              { campo: "Consumo teórico", valor: cantidad(x.esperado ?? 0n), origen: "calculo", detalle: x.partes.length > 0 ? `Platos para llevar × empaque del plato. ${x.partes.join("; ")}` : "Ningún plato para llevar lleva este empaque" } satisfies CampoExplicado,
              { campo: "Existencia teórica", valor: cantidad(x.teorica ?? 0n), origen: "calculo", detalle: x.cuentaDeLaTeorica } satisfies CampoExplicado,
              { campo: "Diferencia", valor: x.enPalabras, origen: "calculo", detalle: `Existencia teórica menos conteo físico: ${cantidad(x.teorica ?? 0n)} − ${cantidad(x.contado)}` } satisfies CampoExplicado,
            ]),
          ...(x.admitido === null ? [] : [{ campo: "Tolerancia", valor: cantidad(x.admitido), origen: "parametro", detalle: `${x.porcentaje} del ${x.esAseo ? "consumo de los meses anteriores" : "consumo teórico"} de ${cantidad(x.esperado ?? 0n)} («${nombreDeParametro(x.regla)}», en Parámetros). ${x.esAseo ? "El consumo del mes está dentro del rango" : "La diferencia está dentro"}: se propone el ajuste` } satisfies CampoExplicado]),
          { campo: "Costo promedio", valor: `${formatoPesos(producto.costo)} por ${producto.unidadCompra}`, origen: "fuente", detalle: "Costo promedio del producto en el catálogo. En el demo sale del simulador; en operación, de World Office" },
          { campo: "Valor del ajuste", valor: formatoPesos(valor), origen: "calculo", detalle: cuentaDelValor },
          { campo: "Cuenta", valor: falta ? `${gasto}, ${inventario}` : `${inventario}, ${gasto}`, origen: "parametro", detalle: `${x.esAseo ? "Consumo: débito al gasto de aseo y crédito al inventario de aseo" : falta ? "Faltante: débito a la merma y crédito al inventario" : "Sobrante: débito al inventario y crédito a la merma"}. Supuesto sin validar por un contador` },
        ];
        const alertas = x.esAseo && x.esperado === null ? ["Para este producto de aseo no hay conteos de los meses anteriores con qué comparar el consumo del mes: revise que sea razonable antes de aprobar."] : [];
        resultado.propuestas.push({
          sede_id: sede.id, modulo: "inventarios", periodo: mes, fecha: dia, clase: "contable", tipo_documento: "AI", tercero: parametros.tercero,
          llave_origen: x.llave, fuente_id: conteo.fuente.id, regla_id: null, total: valor,
          lineas: falta ? [contrapartida(valor, CERO), delInventario(CERO, valor)] : [delInventario(valor, CERO), contrapartida(CERO, valor)],
          explicacion: { campos, alertas, datos: { producto: producto.codigo, clase: producto.clase, conteo: dia, diferencia_milesimas: (x.esAseo ? x.consumoDelMes : x.diferencia).toString(), conteo_milesimas: x.contado.toString() } },
        });
      }

      if (sinContar.length > 0) {
        excepcion(conteo.fuente, "conteo_incompleto", "", mes, { ...base, productos_sin_contar: sinContar.join("; "), razon: "Esos productos tuvieron existencia, entradas o consumo en el mes y el conteo no trae su cantidad" },
          "Cuente los productos que faltan, cargue el conteo completo y procese otra vez. Los productos que sí se contaron ya quedaron comparados.");
      }
      // Un reporte por sede y mes: si hay varios conteos en el mes, queda el del más reciente.
      const conSuministros = filas.some((f) => f.clase !== NOMBRE_DE_CLASE.materia_prima);
      // #64: una frase por clase, que empieza por «En la materia prima», «En los empaques» o «En el aseo»: con una clase
      // elegida, la pantalla deja solo la suya (notaDeLaClase). El parámetro, con el nombre que tiene en Parámetros.
      const deLosSuministros = conSuministros ? ` En los empaques, el consumo teórico es lo que gastan los platos para llevar («${nombreDeParametro("inventarios.tolerancia.empaque")}», en Parámetros). En el aseo, se compara lo que se gastó en el mes contra el promedio de los tres meses anteriores («${nombreDeParametro("inventarios.aseo.rango")}», en Parámetros).` : "";
      const deLaMateriaPrima = `«${nombreDeParametro("inventarios.tolerancia")}», en Parámetros`;
      const previo = reportes.findIndex((r) => r.sede_id === sede.id && r.periodo === mes);
      if (previo >= 0) reportes.splice(previo, 1);
      reportes.push({
        sede_id: sede.id, periodo: mes,
        ...(contraWorldOffice
          ? {
            titulo: "Conteo físico contra la existencia de World Office",
            nota: `Conteo del ${dia}, contra la existencia que World Office da de la bodega ${sede.bodega_wo} (leída el ${leidaEl}): la sede vende con World Office POS, que descuenta lo vendido. Que World Office responda la existencia así es un supuesto. En la materia prima, la tolerancia es una parte del consumo teórico de sus ventas (${deLaMateriaPrima}).${deLosSuministros}`,
          }
          : {
            titulo: "Inventario teórico contra conteo físico",
            nota: `Conteo del ${dia}. Existencia teórica = inicial + entradas − consumo teórico, con las ventas y las entradas del mes hasta ese día. En la materia prima, la tolerancia es una parte del consumo teórico (${deLaMateriaPrima}).${deLosSuministros}`,
          }),
        filas,
      });
    }
  }

  return resultado;
}
