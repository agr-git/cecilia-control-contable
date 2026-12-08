// Encargo del 24/11/2026 (D93): dentro de una corrida de `pnpm demo`, el doble atiende en el mismo proceso y cada
// petición le pedía a la base su catálogo entero (doble_wo_catalogo), si había una falla armada y, para buscar un
// documento, la lista entera de su familia o de las ventas del POS. Este envoltorio guarda lo leído mientras el doble
// no escriba:
//   · el catálogo, hasta que se crea un tercero;
//   · los registros de cada familia, hasta cualquier escritura del doble (guardar, editar, borrar, reprocesar, tercero);
//   · las ventas del POS, toda la corrida: el doble no las escribe (solo la siembra);
//   · las fallas: las arman las pruebas, nunca el demo (la siembra las vacía); si al empezar no había, no se piden más.
// Lo que el demo escribe en doble_wo por SQL (las compras de noviembre) va antes de crear el conector que las lee.
// Solo lo usa el demo: la aplicación sigue leyendo su almacén en cada petición.
import type { Almacen, Familia, Registro, VentaDelDoble } from "../app/api/doble-wo/_doble/servidor";

export function almacenConMemoria(almacen: Almacen): Almacen {
  let catalogo: ReturnType<Almacen["catalogo"]> | null = null;
  let ventas: Promise<VentaDelDoble[]> | null = null;
  const registros = new Map<Familia, Promise<Registro[]>>();
  const sinFallas = new Set<"crear" | "consultar">();
  // Si una lectura falla, no se guarda la promesa fallida.
  const recordar = <T>(leer: () => Promise<T>, olvidar: () => void): Promise<T> =>
    leer().catch((error: unknown) => {
      olvidar();
      throw error;
    });
  const despuesDeEscribir = async <T>(escribir: () => Promise<T>): Promise<T> => {
    try {
      return await escribir();
    } finally {
      registros.clear();
    }
  };
  const leerVentas = (): Promise<VentaDelDoble[]> => {
    ventas ??= recordar(() => almacen.ventas(), () => (ventas = null));
    return ventas;
  };
  return {
    ...almacen,
    catalogo() {
      catalogo ??= recordar(() => almacen.catalogo(), () => (catalogo = null));
      return catalogo;
    },
    ventas: leerVentas,
    async venta(id) {
      return (await leerVentas()).find((v) => v.id === id) ?? null;
    },
    registros(familia) {
      let lista = registros.get(familia);
      if (!lista) {
        lista = recordar(() => almacen.registros(familia), () => registros.delete(familia));
        registros.set(familia, lista);
      }
      return lista;
    },
    guardar: (nuevo) => despuesDeEscribir(() => almacen.guardar(nuevo)),
    editar: (familia, id, cambios) => despuesDeEscribir(() => almacen.editar(familia, id, cambios)),
    borrar: (familia, id) => despuesDeEscribir(() => almacen.borrar(familia, id)),
    reprocesarDian: (id) => despuesDeEscribir(() => almacen.reprocesarDian(id)),
    conciliacionBancaria: () => almacen.conciliacionBancaria(),
    async crearTercero(tercero) {
      try {
        return await almacen.crearTercero(tercero);
      } finally {
        catalogo = null;
        registros.clear();
      }
    },
    async tomarFalla(en) {
      if (sinFallas.has(en)) return null;
      const falla = await almacen.tomarFalla(en);
      if (falla === null) sinFallas.add(en);
      return falla;
    },
  };
}
