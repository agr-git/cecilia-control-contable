// Lo que comparten las pruebas del conector contra el doble sin base (R1): un catálogo pequeño con id de World
// Office, los id que saldrían del espejo, y el conector real con su `fetch` entregado al manejador del doble.
import { almacenEnMemoria, type CatalogoDelDoble } from "../app/api/doble-wo/_doble/almacen-memoria";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector, type Llamada } from "../conector-wo/cliente";
import type { DocumentoParaCuerpo, IdsDeWo } from "../conector-wo/cuerpos";
import { dePesos } from "../nucleo/dinero";

export const TOKEN = "token-de-prueba-que-no-abre-nada";
export const BASE = "http://doble.test/api/doble-wo";

export const CATALOGO_DE_PRUEBA: CatalogoDelDoble = {
  empresas: [1],
  terceros: [
    { id: 100, identificacion: "900999999", nombre: "Restaurantes de Prueba S.A.S." },
    { id: 101, identificacion: "900100004", nombre: "Frutas y Verduras Don Tulio S.A.S." },
    { id: 102, identificacion: "900100001", nombre: "Carnes La Pradera S.A.S." },
  ],
  cuentas: [{ id: 201, codigo: "143505" }, { id: 202, codigo: "220505" }, { id: 203, codigo: "236540" }, { id: 204, codigo: "510506" }, { id: 205, codigo: "250505" }],
  // CC-00 y BOD-00: los de por omisión con que World Office causa lo que no sabe de qué sede es (supuesto, R2).
  centrosCosto: [{ id: 300, codigo: "CC-00" }, { id: 301, codigo: "CC-01" }],
  bodegas: [{ id: 400, codigo: "BOD-00" }, { id: 401, codigo: "BOD-01" }],
  productos: [{ id: 501, codigo: "CTA-143505", unidad: "UND" }, { id: 502, codigo: "P-PAPA", unidad: "KG" }],
  prefijos: [{ id: 601, codigo: "PLT" }],
  formasPago: [{ id: 1, codigo: "CREDITO" }],
  comprasDian: [
    compraDePrueba(7001, "causada", "2026-10-03", "LP", 1042, 102, 1200000, "Carne de res", [[8001, 501, 1, 1200000, 300, 400]]),
    compraDePrueba(7002, "causada", "2026-10-07", "DT", 88, 101, 396620, "Papa y cebolla", [[8002, 502, 100, 2800, 301, 401], [8003, 501, 1, 116620, 301, 401]]),
    compraDePrueba(7003, "causada", "2026-10-12", "LP", 1077, 102, 850000, "Cerdo", [[8004, 501, 1, 850000, 301, 401]]),
    compraDePrueba(7004, "error_al_crear", "2026-10-15", "DT", 91, 101, 210000, "Tomate", [[8005, 502, 50, 4200, 301, 401]]),
    compraDePrueba(7005, "error_al_crear", "2026-10-20", "LP", 1101, 102, 640000, "Pollo", [[8006, 501, 1, 640000, 301, 401]]),
  ],
};

// Una compra causada desde la DIAN, con sus renglones: [id, producto, cantidad, valor unitario, centro de costo, bodega].
function compraDePrueba(id: number, estado: "causada" | "error_al_crear", fecha: string, prefijo: string, numero: number, tercero: number, valorTotal: number, concepto: string, renglones: [number, number, number, number, number, number][]): CatalogoDelDoble["comprasDian"][number] {
  return {
    id, estado, fecha, numero, prefijo, idTerceroExterno: tercero, valorTotal, concepto, cufe: `cufe-de-prueba-${id}`, tipo: "FC", prefijoExterno: prefijo, numeroExterno: String(numero),
    reglones: renglones.map(([rid, producto, cantidad, valorUnitario, centro, bodega]) => ({ id: rid, idInventario: producto, unidadMedida: "UND", cantidad, valorUnitario, valorTotal: cantidad * valorUnitario, idBodega: bodega, idCentroCosto: centro, concepto })),
  };
}

// Los id de World Office que saldrían del espejo catalogo_wo. Un código que no está da 0.
export function idsDe(catalogo: CatalogoDelDoble, extra: Record<string, number> = {}): IdsDeWo {
  const de = (lista: { id: number; codigo: string }[]) => (codigo: string): number => extra[codigo] ?? lista.find((x) => x.codigo === codigo)?.id ?? 0;
  return {
    empresa: 1, moneda: 1, formaPago: 1, prefijo: 601, terceroInterno: 100,
    tercero: (codigo) => extra[codigo] ?? catalogo.terceros.find((t) => t.identificacion === codigo)?.id ?? 0,
    cuenta: de(catalogo.cuentas), centroCosto: de(catalogo.centrosCosto), bodega: de(catalogo.bodegas),
    producto: (codigo) => {
      const p = catalogo.productos.find((x) => x.codigo === codigo);
      return { id: p?.id ?? 0, unidad: p?.unidad ?? "UND" };
    },
  };
}
export const IDS = idsDe(CATALOGO_DE_PRUEBA);
export const SEDE = { centro_costo_wo: "CC-01", bodega_wo: "BOD-01" };

export type Fallo = "tiempo" | "corte" | "ilegible" | "perdida" | null;

// El conector real contra el doble en memoria. `fallo` inyecta una falla de red en el `fetch` de la llamada n.
export function montar(opciones: { catalogo?: CatalogoDelDoble; tiempoMs?: number; token?: string; base?: string; fallo?: (n: number) => Fallo } = {}) {
  const almacen = almacenEnMemoria(opciones.catalogo ?? CATALOGO_DE_PRUEBA);
  const llamadas: Llamada[] = [];
  const destinos: string[] = [];
  let n = 0;
  // Como un navegador: si el conector aborta, la petición se corta aunque el doble siga trabajando.
  const fetchAlDoble: typeof fetch = (entrada, init) => {
    n += 1;
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.toString() : entrada.url;
    destinos.push(url);
    const fallo = opciones.fallo?.(n) ?? null;
    return new Promise<Response>((resolver, rechazar) => {
      init?.signal?.addEventListener("abort", () => rechazar(new DOMException("La petición se abortó", "AbortError")));
      if (fallo === "tiempo") return; // el servidor nunca responde
      if (fallo === "corte") return rechazar(new TypeError("fetch failed"));
      if (fallo === "ilegible") return resolver(new Response("<html>502 Bad Gateway</html>", { status: 502 }));
      atender(new Request(url, { ...init, signal: null }), almacen, TOKEN).then((r) => (fallo === "perdida" ? rechazar(new TypeError("fetch failed")) : resolver(r)), rechazar);
    });
  };
  const conector = crearConector({
    variables: { WO_API_BASE_URL: opciones.base ?? BASE, WO_API_TOKEN: opciones.token ?? TOKEN },
    fetch: fetchAlDoble, registrar: (l) => llamadas.push(l), tiempoMs: opciones.tiempoMs ?? 200,
  });
  const pedir = (metodo: string, ruta: string, cuerpo?: unknown, token = TOKEN) =>
    atender(new Request(`${BASE}${ruta}`, { method: metodo, headers: { authorization: `WO ${token}`, "content-type": "application/json" }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) }), almacen, TOKEN);
  return { almacen, conector, pedir, llamadas, destinos };
}

// Un comprobante de egreso de 396.620 pesos, cuadrado.
export function egreso(cambios: Partial<DocumentoParaCuerpo> & { debito?: bigint; cuenta?: string; centro?: string } = {}): DocumentoParaCuerpo {
  const { debito, cuenta, centro, ...resto } = cambios;
  return {
    modulo: "egresos", prefijo: "PLT", numero: 1, tipo_documento: "CE", fecha: "2026-10-05", tercero: "900100004", concepto: "Pago DT-1 a Frutas y Verduras Don Tulio S.A.S.",
    lineas: [
      { cuenta: "220505", tercero: "900100004", centro_costo: centro ?? "CC-01", descripcion: "Proveedor", debito: debito ?? dePesos(396_620n), credito: 0n },
      { cuenta: cuenta ?? "143505", tercero: null, centro_costo: centro ?? "CC-01", descripcion: "Banco", debito: 0n, credito: dePesos(396_620n) },
    ],
    ...resto,
  };
}

// Un faltante de inventario (salida de almacén) de 12.500 pesos, cuadrado. Desde R2 es lo que la plataforma crea
// con CrearDocumentoEncabezadoPojo y prefijo y número externos: ya no crea compras (prohibición 10).
export function faltante(cambios: Partial<DocumentoParaCuerpo> = {}): DocumentoParaCuerpo {
  return {
    modulo: "inventarios", prefijo: "PLT", numero: 7, tipo_documento: "AI", fecha: "2026-10-31", tercero: "900999999", concepto: "Ajuste de papa",
    lineas: [
      { cuenta: "510506", tercero: null, centro_costo: "CC-01", descripcion: "Merma", debito: dePesos(12_500n), credito: 0n },
      { cuenta: "143505", tercero: null, centro_costo: "CC-01", descripcion: "Inventario", debito: 0n, credito: dePesos(12_500n) },
    ],
    datos: { producto: "P-PAPA", diferencia_milesimas: "2500" },
    ...cambios,
  };
}
