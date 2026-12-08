// Las compras de octubre como las deja la lectura de World Office (R2), sin red y sin base: arma las respuestas que
// daría el doble (fila del listado, encabezado y renglones, docs/contrato-wo.md) y las pasa por la misma traducción
// que usa la lectura real (nucleo/compras-wo.ts). Sirve a las pruebas de los motores que parten del mes sembrado.
// tests/compras-leidas.test.ts comprueba que da lo mismo que leer de verdad del doble con el conector.
import { compraLeidaDe, espejoDe } from "../nucleo/compras-wo";
import { centavos, tasa, type Centavos } from "../nucleo/dinero";
import { csvDeVentasPorPlato, mediosDePago, tarjetaPorDia, ventaLeidaDe, ventasDelArchivo, type VentaPos } from "../nucleo/ventas";
import type { CompraLeida, FuenteEntrada } from "../motores/tipos";
import type { MesSembrado } from "./index";

export function comprasLeidasDelMes(mes: MesSembrado): CompraLeida[] {
  const espejo = espejoDe(mes.tablas.catalogo_wo.map((c) => ({ tipo: c.tipo, codigo: c.codigo, id_wo: c.id_wo, datos: c.datos })));
  const terceros = new Map(mes.doble.terceros.map((t) => [t.id, t]));
  return mes.doble.comprasDian
    .filter((c) => c.estado === "causada")
    .sort((a, b) => a.id - b.id)
    .map((c) => {
      const t = terceros.get(c.idTerceroExterno);
      const fila = {
        id: c.id, fecha: c.fecha, idTerceroExterno: c.idTerceroExterno, terceroExterno: t?.nombre ?? null, prefijoExterno: c.prefijoExterno, numeroExterno: c.numeroExterno,
        idPrefijo: null, concepto: c.concepto, valorTotal: c.valorTotal, modoGeneracionDocumento: "AUTOMATICO", fechaModificacion: `${c.fecha}T08:00:00`,
        idFormaPago: c.idFormaPago,
      };
      const forma = mes.doble.formasPago.find((f) => f.id === c.idFormaPago);
      const encabezado = {
        terceroExterno: t ? { id: t.id, identificacion: t.codigo, nombreCompleto: t.nombre } : null, docAsociado: { cufe: c.cufe, numeroDocumento: c.facturaQueCorrige },
        formaPago: forma ? { id: forma.id, codigo: forma.codigo, nombre: forma.nombre } : null,
      };
      const renglones = c.reglones.map((r) => ({
        id: r.id, inventario: { id: r.idInventario }, unidadMedida: { codigo: r.unidadMedida }, cantidad: r.cantidad, valorUnitario: r.valorUnitario,
        valorTotalRenglon: r.valorTotal, centroCosto: { id: r.idCentroCosto }, inventarioBodega: { id: r.idBodega }, concepto: r.concepto,
      }));
      return compraLeidaDe(c.tipo, fila, encabezado, renglones, espejo);
    });
}

// Las fuentes «compra_wo» que dejaría la lectura, una por compra, como las guarda compras_wo_guardar_lectura.
export function fuentesDeComprasLeidas(mes: MesSembrado): FuenteEntrada[] {
  return comprasLeidasDelMes(mes).map((c) => ({
    id: `fuente-wo-${c.id_wo}`, sede_id: null, modulo: "compras", periodo: c.fecha.slice(0, 7), tipo: "compra_wo",
    nombre: `${c.tipo} ${c.prefijo_externo}-${c.numero_externo} · ${c.proveedor.nombre}`, formato: "json", contenido: JSON.stringify(c), ocurrencia: 1,
  }));
}

// --- R6: las ventas del punto de venta --------------------------------------------------------------

const espejoDelMes = (mes: MesSembrado) => espejoDe(mes.tablas.catalogo_wo.map((c) => ({ tipo: c.tipo, codigo: c.codigo, id_wo: c.id_wo, datos: c.datos })));
const parametroDelMes = (mes: MesSembrado, clave: string): string => String(mes.tablas.parametros.find((p) => p.clave === clave)?.valor ?? "");

// Las ventas de octubre como las deja la lectura: las de World Office POS (Centro y Cable), armadas como las respondería
// el doble y pasadas por la misma traducción que usa la lectura real (nucleo/ventas.ts), y las del archivo del otro
// POS (Circunvalar).
export function ventasLeidasDelMes(mes: MesSembrado): VentaPos[] {
  const espejo = espejoDelMes(mes);
  const sedePorCentro = (centro: string): string | null => {
    const sede = mes.tablas.sedes.find((s) => s.centro_costo_wo === centro);
    return sede ? String(sede.id) : null;
  };
  const delPos = mes.doble.ventasPos.map((v) => {
    const forma = mes.doble.formasPago.find((f) => f.id === v.idFormaPago);
    const fila = { id: v.id, prefijo: v.prefijo, numero: v.numero, fecha: v.fecha, formaPago: forma?.codigo ?? null, idFormaPago: v.idFormaPago, terminal: v.terminal, valorTotal: v.valorTotal };
    const renglones = v.reglones.map((r) => ({ id: r.id, inventario: { id: r.idInventario }, cantidad: r.cantidad, valorUnitario: r.valorUnitario, valorTotalRenglon: r.valorTotal, centroCosto: { id: r.idCentroCosto }, inventarioBodega: { id: r.idBodega }, concepto: r.concepto, paraLlevar: r.paraLlevar }));
    return ventaLeidaDe(fila, renglones, espejo, sedePorCentro);
  });
  const delArchivo = mes.tablas.fuentes
    .filter((f) => f.modulo === "inventarios" && f.tipo === "ventas" && f.sede_id !== null)
    .flatMap((f) => {
      const leidas = ventasDelArchivo(String(f.contenido), String(f.sede_id));
      return leidas.ok ? leidas.ventas : [];
    });
  return [...delPos, ...delArchivo];
}

// Las fuentes de ventas por plato que deja la lectura de World Office POS en inventarios, una por sede, como las guarda
// ventas_guardar_lectura. Las del otro POS son el archivo que subió la sede, que ya está en las fuentes.
export function fuentesDeVentasLeidas(mes: MesSembrado): FuenteEntrada[] {
  const tarifa = tasa(parametroDelMes(mes, "impoconsumo.tarifa"));
  const ventas = ventasLeidasDelMes(mes).filter((v) => v.origen === "wo_pos");
  return [...new Set(ventas.map((v) => v.sede_id ?? ""))].filter((s) => s !== "").map((sede) => ({
    id: `fuente-ventas-pos-${sede}`, sede_id: sede, modulo: "inventarios", periodo: mes.periodo, tipo: "ventas",
    nombre: "Ventas de World Office POS", formato: "csv", contenido: csvDeVentasPorPlato(ventas.filter((v) => v.sede_id === sede), tarifa), ocurrencia: 1,
  }));
}

// Lo vendido con tarjeta por sede y día, para el cruce con los datáfonos.
export function ventasConTarjetaDelMes(mes: MesSembrado): { sede_id: string; fecha: string; valor: Centavos }[] {
  return tarjetaPorDia(ventasLeidasDelMes(mes), mediosDePago(parametroDelMes(mes, "ventas.medios_de_pago"))).map((x) => ({ ...x, valor: centavos(x.valor) }));
}

// El historial sembrado (compras_wo de septiembre, revisadas por el contador), en la forma que recibe el motor.
export function historialDelMes(mes: MesSembrado): { proveedor: string; producto: string; descripcion: string; sede_id: string; cantidad: string; valor_unitario: string; fecha: string }[] {
  return mes.tablas.compras_wo.flatMap((c) => {
    const datos = c.datos as { renglones?: { producto: string; descripcion: string; cantidad: string; valor_unitario: string }[] };
    return (datos.renglones ?? []).map((r) => ({ proveedor: String(c.proveedor), producto: r.producto, descripcion: r.descripcion, sede_id: String(c.sede_id), cantidad: r.cantidad, valor_unitario: r.valor_unitario, fecha: String(c.fecha) }));
  });
}
