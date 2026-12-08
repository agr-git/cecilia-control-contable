// Almacén del servidor doble en la base de pruebas: el esquema `doble_wo`, con tablas propias.
// El doble no lee ninguna tabla de la plataforma: solo llama a sus funciones (supabase/migrations/30_columna.sql,
// 90_robustez.sql y 95_contrato_real_y_tope.sql), que únicamente puede ejecutar la llave de servicio.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Almacen, CatalogoDelDoble, Familia, Registro, VentaDelDoble } from "./servidor";

function exigir(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre} en .env.local (ver .env.example)`);
  return valor;
}

type Entrada = { id?: unknown; codigo?: unknown; nombre?: unknown; datos?: unknown };
const filas = (valor: unknown): Entrada[] => (Array.isArray(valor) ? (valor as Entrada[]) : []);
const conId = (valor: unknown): { id: number; codigo: string }[] =>
  filas(valor).filter((f) => f.id !== null && f.id !== undefined).map((f) => ({ id: Number(f.id), codigo: String(f.codigo ?? "") }));

const texto = (valor: unknown): string => (valor === null || valor === undefined ? "" : String(valor));
const textoONulo = (valor: unknown): string | null => (valor === null || valor === undefined ? null : String(valor));

function registroDe(fila: Record<string, unknown>): Registro {
  return {
    id: Number(fila.id), familia: texto(fila.familia) as Familia, tipo: texto(fila.tipo), numero: Number(fila.numero), prefijo: texto(fila.prefijo),
    fecha: texto(fila.fecha).slice(0, 10), concepto: texto(fila.concepto), idTercero: Number(fila.idTercero ?? 0),
    prefijoExterno: textoONulo(fila.prefijoExterno), numeroExterno: textoONulo(fila.numeroExterno), valorTotal: Number(fila.valorTotal ?? 0),
    modo: fila.modo === "AUTOMATICO" || fila.modo === "MANUAL" ? fila.modo : "API", creado: texto(fila.creado), modificado: texto(fila.modificado), cufe: textoONulo(fila.cufe), cuerpo: fila.cuerpo ?? null,
  };
}

// R6: una venta de World Office POS como la devuelven doble_wo_venta y doble_wo_ventas.
function ventaDe(v: Record<string, unknown>): VentaDelDoble {
  return {
    id: Number(v.id), tipo: texto(v.tipo), fecha: texto(v.fecha).slice(0, 10), numero: Number(v.numero), prefijo: texto(v.prefijo), terminal: texto(v.terminal),
    idFormaPago: v.idFormaPago === null || v.idFormaPago === undefined ? null : Number(v.idFormaPago), valorTotal: Number(v.valorTotal ?? 0),
    reglones: Array.isArray(v.reglones) ? (v.reglones as VentaDelDoble["reglones"]) : [],
  };
}

export function almacenDeSupabase(): Almacen {
  let cliente: SupabaseClient | null = null;
  const base = (): SupabaseClient => {
    cliente ??= createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    return cliente;
  };
  // Un error de la base no se le cuenta a quien llama al doble: solo su código.
  const fallar = (donde: string, error: { code?: string }): never => {
    throw new Error(`El doble no pudo ${donde} (${error.code ?? "sin código"})`);
  };
  async function llamar<T>(funcion: string, argumentos: Record<string, unknown>, donde: string): Promise<T> {
    const { data, error } = await base().rpc(funcion, argumentos);
    if (error) fallar(donde, error);
    return data as T;
  }

  return {
    async catalogo(): Promise<Omit<CatalogoDelDoble, "comprasDian" | "ventasPos">> {
      const c = (await llamar<Record<string, unknown> | null>("doble_wo_catalogo", {}, "leer su catálogo")) ?? {};
      return {
        empresas: conId(c.empresa).map((e) => e.id),
        terceros: filas(c.tercero).filter((f) => f.id !== null && f.id !== undefined).map((f) => ({ id: Number(f.id), identificacion: texto(f.codigo), nombre: texto(f.nombre) })),
        cuentas: conId(c.cuenta), centrosCosto: conId(c.centro_costo), bodegas: conId(c.bodega), prefijos: conId(c.prefijo), formasPago: conId(c.forma_pago),
        productos: filas(c.producto).filter((f) => f.id !== null && f.id !== undefined).map((f) => {
          const datos = (f.datos ?? {}) as Record<string, unknown>;
          // R8: la existencia por bodega que sembró el simulador (Centro y Cable).
          const existencias = Array.isArray(datos.existencias) ? (datos.existencias as { bodega?: unknown; cantidad?: unknown }[]).map((e) => ({ bodega: texto(e.bodega), cantidad: texto(e.cantidad) })) : [];
          return { id: Number(f.id), codigo: texto(f.codigo), unidad: texto(datos.unidad_compra ?? datos.unidad) || "UND", existencias };
        }),
      };
    },
    // R6: las ventas de World Office POS (doble_wo.ventas_pos, migración 100).
    async venta(id) {
      const v = await llamar<Record<string, unknown> | null>("doble_wo_venta", { p_id: id }, "leer una venta");
      return v ? ventaDe(v) : null;
    },
    async ventas() {
      const lista = await llamar<unknown>("doble_wo_ventas", {}, "listar sus ventas");
      return (Array.isArray(lista) ? (lista as Record<string, unknown>[]) : []).map(ventaDe);
    },
    async registros(familia) {
      const lista = await llamar<unknown>("doble_wo_registros", { p_familia: familia }, "listar sus documentos");
      return (Array.isArray(lista) ? (lista as Record<string, unknown>[]) : []).map(registroDe);
    },
    async guardar(nuevo) {
      const fila = await llamar<Record<string, unknown> | null>("doble_wo_guardar", { p_registro: nuevo }, "guardar el documento");
      return fila ? registroDe(fila) : null;
    },
    async editar(familia, id, cambios) {
      return (await llamar<boolean>("doble_wo_editar", { p_familia: familia, p_id: id, p_concepto: cambios.concepto ?? null, p_fecha: cambios.fecha ?? null, p_cuerpo: cambios.cuerpo ?? null }, "editar el documento")) === true;
    },
    async borrar(familia, id) {
      return (await llamar<boolean>("doble_wo_borrar", { p_familia: familia, p_id: id }, "borrar el documento")) === true;
    },
    async reprocesarDian(id) {
      return (await llamar<boolean>("doble_wo_reprocesar_dian", { p_id: id }, "reprocesar la factura")) === true;
    },
    // R25: solo /demo/conciliacionBancaria (doble_wo.contables_causados, migración 126).
    async conciliacionBancaria() {
      const lista = await llamar<unknown>("doble_wo_conciliacion_bancaria", {}, "leer lo que concilió");
      return (Array.isArray(lista) ? (lista as Record<string, unknown>[]) : []).map((l) => ({ documentoId: Number(l.documentoId), fecha: texto(l.fecha), descripcion: texto(l.descripcion), valor: Number(l.valor) }));
    },
    async crearTercero(tercero) {
      const id = await llamar<number | string | null>("doble_wo_nuevo_tercero", { p_identificacion: tercero.identificacion, p_nombre: tercero.nombre }, "crear el tercero");
      return id === null ? null : Number(id);
    },
    // Solo toma una falla que ya armó una prueba. Armarla no se puede desde aquí.
    async tomarFalla(en) {
      const f = await llamar<{ tipo?: unknown; guardar?: unknown; demora_ms?: unknown } | null>("doble_wo_tomar_falla", { p_en: en }, "leer sus fallas");
      if (!f || (f.tipo !== "tiempo_agotado" && f.tipo !== "corte" && f.tipo !== "ilegible")) return null;
      return { tipo: f.tipo, guardar: f.guardar === true, demora_ms: Number(f.demora_ms ?? 0), en };
    },
    async escribir(idEmpresa) {
      return (await llamar<boolean>("doble_wo_escribir", { p_id_empresa: idEmpresa }, "contar la escritura")) === true;
    },
  };
}
