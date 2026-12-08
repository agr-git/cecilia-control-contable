// Almacén en memoria del servidor doble. Lo usan las pruebas que no tocan la base.
// `armarFalla` y `fijarEscrituras` existen solo aquí: son la manera de inyectar una falla de red (B9) o de dejar
// el tope del mes casi lleno (R1) desde una prueba.
import { TOPE_DEL_DOBLE, type Almacen, type CatalogoDelDoble, type CompraDian, type ContableCausado, type Falla, type Familia, type Registro } from "./servidor";

export type { CatalogoDelDoble } from "./servidor";

export interface AlmacenEnMemoria extends Almacen {
  documentos(): Registro[]; // lo que llegó por la API, sin las compras de la DIAN
  armarFalla(falla: Falla): void;
  fijarEscrituras(n: number): void;
}

function compraCausada(c: CompraDian): Registro {
  return {
    id: c.id, familia: "compra", tipo: c.tipo, numero: c.numero, prefijo: c.prefijo, fecha: c.fecha, concepto: c.concepto, idTercero: c.idTerceroExterno,
    prefijoExterno: c.prefijoExterno, numeroExterno: c.numeroExterno, valorTotal: c.valorTotal, modo: "AUTOMATICO", creado: `${c.fecha}T08:00:00`, modificado: `${c.fecha}T08:00:00`, cufe: c.cufe,
    cuerpo: { tipo: c.tipo, prefijoExterno: c.prefijoExterno, numeroExterno: c.numeroExterno, reglones: c.reglones, facturaQueCorrige: c.facturaQueCorrige ?? null, ...(c.idFormaPago !== undefined ? { idFormaPago: c.idFormaPago } : {}) },
  };
}

// R25: un gasto bancario que causó la conciliación de World Office, como registro contable generado por él.
function contableCausado(c: ContableCausado): Registro {
  return {
    id: c.id, familia: "contable", tipo: c.tipo, numero: c.numero, prefijo: c.prefijo, fecha: c.fecha, concepto: c.concepto, idTercero: c.idTercero,
    prefijoExterno: null, numeroExterno: null, valorTotal: c.valorTotal, modo: c.modo ?? "AUTOMATICO", creado: `${c.fecha}T23:00:00`, modificado: `${c.fecha}T23:00:00`, cufe: null,
    cuerpo: { documentoTipo: c.tipo, asientos: c.asientos, ...(c.modo ? { modo: c.modo } : {}) },
  };
}

export function almacenEnMemoria(inicial: CatalogoDelDoble): AlmacenEnMemoria {
  const { comprasDian, ventasPos = [], contablesCausados = [], ...resto } = structuredClone(inicial);
  const catalogo = resto;
  const registros: Registro[] = [...comprasDian.filter((c) => c.estado === "causada").map(compraCausada), ...contablesCausados.map(contableCausado)];
  const pendientes = comprasDian.filter((c) => c.estado === "error_al_crear");
  const fallas: Falla[] = [];
  let siguiente = 98001;
  let siguienteTercero = 50001;
  let escrituras = 0;
  let reloj = 0;
  const ahora = (): string => {
    reloj += 1;
    return new Date(Date.parse("2026-11-21T12:00:00Z") + reloj * 1000).toISOString();
  };

  return {
    catalogo: () => Promise.resolve(catalogo),
    ventas: () => Promise.resolve(ventasPos),
    venta: (id: number) => Promise.resolve(ventasPos.find((v) => v.id === id) ?? null),
    registros: (familia: Familia) => Promise.resolve(registros.filter((r) => r.familia === familia)),
    guardar(nuevo) {
      if (nuevo.familia !== "contable" && nuevo.prefijoExterno && nuevo.numeroExterno && registros.some((r) => r.familia === nuevo.familia && r.idTercero === nuevo.idTercero && r.prefijoExterno === nuevo.prefijoExterno && r.numeroExterno === nuevo.numeroExterno)) {
        return Promise.resolve(null);
      }
      const numero = nuevo.numero ?? 1 + Math.max(0, ...registros.filter((r) => r.familia === nuevo.familia && r.tipo === nuevo.tipo && r.modo === "API").map((r) => r.numero));
      const momento = ahora();
      const registro: Registro = { ...nuevo, id: siguiente, numero, creado: momento, modificado: momento };
      siguiente += 1;
      registros.push(registro);
      return Promise.resolve(structuredClone(registro));
    },
    editar(familia, id, cambios) {
      const r = registros.find((x) => x.familia === familia && x.id === id);
      if (!r) return Promise.resolve(false);
      if (cambios.concepto !== undefined) r.concepto = cambios.concepto;
      if (cambios.fecha !== undefined) r.fecha = cambios.fecha;
      // Como en la base: lo editado se suma a lo que ya traía (la numeración del proveedor no se pierde).
      if (cambios.cuerpo !== undefined) r.cuerpo = { ...((r.cuerpo ?? {}) as object), ...((cambios.cuerpo ?? {}) as object) };
      r.modificado = ahora();
      return Promise.resolve(true);
    },
    borrar(familia, id) {
      const indice = registros.findIndex((x) => x.familia === familia && x.id === id);
      if (indice < 0) return Promise.resolve(false);
      registros.splice(indice, 1);
      return Promise.resolve(true);
    },
    reprocesarDian(id) {
      const indice = pendientes.findIndex((c) => c.id === id);
      const compra = pendientes[indice];
      if (!compra) return Promise.resolve(false);
      pendientes.splice(indice, 1);
      registros.push({ ...compraCausada(compra), creado: ahora() });
      return Promise.resolve(true);
    },
    conciliacionBancaria: () =>
      Promise.resolve(contablesCausados.flatMap((c) => (registros.some((r) => r.familia === "contable" && r.id === c.id) ? c.conciliado.map((l) => ({ documentoId: c.id, ...l })) : []))),
    crearTercero(tercero) {
      if (catalogo.terceros.some((t) => t.identificacion === tercero.identificacion)) return Promise.resolve(null);
      const id = siguienteTercero;
      siguienteTercero += 1;
      catalogo.terceros.push({ id, identificacion: tercero.identificacion, nombre: tercero.nombre });
      return Promise.resolve(id);
    },
    tomarFalla(en) {
      const indice = fallas.findIndex((f) => (f.en ?? "crear") === en);
      if (indice < 0) return Promise.resolve(null);
      const [falla] = fallas.splice(indice, 1);
      return Promise.resolve(falla ?? null);
    },
    escribir() {
      if (escrituras >= TOPE_DEL_DOBLE) return Promise.resolve(false);
      escrituras += 1;
      return Promise.resolve(true);
    },
    armarFalla(falla) {
      fallas.push(falla);
    },
    fijarEscrituras(n) {
      escrituras = n;
    },
    documentos: () => registros.filter((r) => r.modo === "API"),
  };
}
