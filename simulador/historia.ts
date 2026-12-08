// R11 · Los trece meses anteriores a octubre de 2026, como historia ya trabajada (arquitectura-de-datos.md, sección 6):
// ventas diarias por plato, compras que causó World Office y que la auxiliar ya revisó, egresos que cruzan sus
// facturas, nómina, ICA, datáfonos, caja menor, documentos confirmados con sus líneas, cupo usado, periodos cerrados
// con el ritmo de cada sede y la bitácora de quién hizo qué. Sin el contenido completo de cada archivo.
// Función pura: sin red, sin reloj y sin base. La misma semilla produce la misma salida.
// Volúmenes y ritmos: SUPUESTOS [S] de un restaurante colombiano de tres sedes, hasta que Cecilia los calibre (D89).
// Todo es ficticio: nombres, identificaciones y correos (.test).
import { crearAzar, idDe, type Azar } from "./azar";
import { empleadosDe, MODULOS_CON_PERIODO, PLATOS, PROVEEDORES, SUMINISTROS, type Empleado } from "./catalogo";
import { CREDITO, tablaDelCredito } from "./bancos";
import { FESTIVOS } from "./parametros";
import type { Fila, MesSembrado } from "./index";

export const SEMILLA_HISTORIA = 20250901;
export const MESES_DE_HISTORIA = [
  "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09",
] as const;
// El prefijo de los documentos de la historia: no choca con la numeración PLT que usa el demo de octubre [S].
export const PREFIJO_HISTORIA = "PH";

// Millones de pesos al mes por sede [S]; diciembre +25 %, enero −15 %.
export const RANGO_DE_VENTAS = { Centro: [110, 150], Cable: [130, 170], Circunvalar: [90, 120] } as const;
// Día del mes siguiente en que cada sede cierra [S]: Centro a tiempo, Cable con pendientes, Circunvalar atrasada.
export const RITMO_DE_CIERRE = { Centro: [3, 6], Cable: [7, 12], Circunvalar: [15, 24] } as const;
// Arriendo mensual por sede, en pesos [S].
const ARRIENDO = { Centro: 9_000_000, Cable: 11_000_000, Circunvalar: 7_000_000 } as const;
// Festivos de Colombia: el calendario sembrado como parámetro (R24, simulador/parametros.ts), copiado de la lista publicada.
const SMLV: Record<string, number> = { "2025": 1_423_500, "2026": 1_750_905 };
const AUXILIO: Record<string, number> = { "2025": 200_000, "2026": 249_095 };

// Proveedores que solo aparecen en la historia: servicios públicos, internet y arriendo. Ficticios.
export const PROVEEDORES_DE_SERVICIOS = [
  { clave: "energia", nit: "900300001", dv: "2", nombre: "Energía del Eje S.A. E.S.P.", prefijo: "EE", categoria: "servicios", cuenta: "513525", iva: 0, retencion: 0 },
  { clave: "agua", nit: "900300002", dv: "9", nombre: "Aguas de la Montaña S.A. E.S.P.", prefijo: "AM", categoria: "servicios", cuenta: "513525", iva: 0, retencion: 0 },
  { clave: "internet", nit: "900300003", dv: "7", nombre: "Conecta Eje S.A.S.", prefijo: "CE", categoria: "servicios", cuenta: "513535", iva: 19, retencion: 40 },
  { clave: "arriendo", nit: "900300004", dv: "4", nombre: "Inmobiliaria Los Nevados S.A.S.", prefijo: "IN", categoria: "arriendo", cuenta: "512010", iva: 19, retencion: 35 },
] as const;

type NombreSede = "Centro" | "Cable" | "Circunvalar";
interface SedeDeHistoria { nombre: NombreSede; clave: string; id: string; indice: number; centroCosto: string; bodega: string; origenVentas: string; municipio: string; codigoMunicipio: string }

export interface ResumenDeMes {
  mes: string;
  sede: NombreSede;
  ventasCentavos: bigint;
  compras: number;
  comprasCentavos: bigint;
  documentos: number; // los de ese mes que salieron hacia World Office (en el mes siguiente)
}

export interface Historia {
  tablas: {
    catalogo_wo: Fila[]; ventas_pos: Fila[]; compras_wo: Fila[]; documentos: Fila[]; lineas: Fila[]; cola_salida: Fila[]; tope_wo: Fila[];
    periodos: Fila[]; arqueos_caja: Fila[]; novedades_nomina: Fila[]; bitacora: Fila[];
    // R24: el conteo de aseo y empaques de fin de cada mes, por sede, con lo que entró por compras ese mes [S].
    conteos_inventario: Fila[];
  };
  // Los periodos de septiembre de 2026 ya vienen en la siembra: la historia solo les pone la fecha de su ritmo.
  cierresDeSeptiembre: { sede_id: string; cerrado_en: string }[];
  empleados: Record<NombreSede, Empleado[]>;
  resumen: ResumenDeMes[];
}

const dos = (n: number): string => String(n).padStart(2, "0");
const diasDelMes = (mes: string): number => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
const siguienteMes = (mes: string): string => {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return m === 12 ? `${a + 1}-01` : `${a}-${dos(m + 1)}`;
};
const diaDeLaSemana = (fecha: string): number => new Date(`${fecha}T12:00:00Z`).getUTCDay(); // 0 domingo
// Un instante en Bogotá (UTC−5) como texto ISO en UTC.
const instante = (fecha: string, hora: number, minuto = 0): string => {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCHours(hora + 5, minuto);
  return d.toISOString().replace(".000Z", "Z");
};
const redondear100 = (centavos: bigint): bigint => (centavos / 10_000n) * 10_000n; // a 100 pesos
const porMil = (valor: bigint, milesimas: number): bigint => (valor * BigInt(milesimas)) / 1000n;
// R38: reparte un total en proporción a unos pesos, en centavos enteros; el último se lleva lo que sobra del redondeo.
const repartir = (total: bigint, pesos: readonly bigint[]): bigint[] => {
  const suma = pesos.reduce((a, b) => a + b, 0n);
  if (suma === 0n) return pesos.map(() => 0n);
  const partes = pesos.map((x) => (total * x) / suma);
  partes[partes.length - 1] = (partes[partes.length - 1] ?? 0n) + total - partes.reduce((a, b) => a + b, 0n);
  return partes;
};

const NOMBRES_DE_EMPLEADOS = [
  "Yesenia Ocampo", "Hernando Quintero", "Luz Marina Cárdenas", "Jhonatan Ríos", "Paola Andrea Henao", "Cristian Camilo Giraldo", "Beatriz Elena Arango",
  "Sebastián Marín", "Adriana Lucía Gómez", "Jorge Iván Toro", "Maritza Valencia", "Andrés Felipe Osorio", "Claudia Patricia Mejía", "Edwin Alonso Duque",
  "Natalia Andrea Ruiz", "Fernando Cifuentes", "Viviana Londoño", "Alexander Cardona", "Liliana Marcela Pérez", "Diego Alejandro Franco",
  "Carolina Ramírez", "John Jairo Agudelo", "Erika Johana Muñoz", "Mauricio Hoyos", "Sandra Milena Echeverri", "Robinson Patiño", "Lorena Ospina",
  "Iván Darío Salazar", "Ángela María Restrepo", "Julián Andrés Gaviria", "Diana Carolina Montoya", "Wilson Arley Correa", "Marcela Zapata",
  "Óscar Iván Bedoya",
];
const CARGOS_DE_REFUERZO = ["Cocinero", "Auxiliar de cocina", "Auxiliar de cocina", "Mesero", "Mesero", "Cajero", "Oficios varios", "Auxiliar de cocina", "Mesero", "Bartender", "Mesero"];

// Categorías de lo que se compra, con su peso en el gasto de alimentos y bebidas, cuántas facturas al mes [S] y el IVA.
const COMPRAS_DE_INSUMOS: readonly { proveedor: string; categoria: string; peso: number; veces: readonly [number, number]; iva: number }[] = [
  { proveedor: "carnes", categoria: "carnes", peso: 30, veces: [8, 9], iva: 0 },
  { proveedor: "avicola", categoria: "carnes", peso: 14, veces: [8, 9], iva: 0 },
  { proveedor: "verduras", categoria: "verduras", peso: 14, veces: [12, 13], iva: 0 },
  { proveedor: "lacteos", categoria: "abarrotes", peso: 7, veces: [8, 9], iva: 0 },
  { proveedor: "arepas", categoria: "abarrotes", peso: 5, veces: [12, 13], iva: 0 },
  { proveedor: "bebidas", categoria: "bebidas", peso: 13, veces: [4, 5], iva: 19 },
  { proveedor: "graneros", categoria: "abarrotes", peso: 8, veces: [4, 5], iva: 5 },
  { proveedor: "mayorista", categoria: "abarrotes", peso: 4, veces: [3, 4], iva: 19 },
  { proveedor: "aceites", categoria: "abarrotes", peso: 3, veces: [2, 2], iva: 19 },
  { proveedor: "cafe", categoria: "abarrotes", peso: 2, veces: [2, 2], iva: 5 },
];
// Lo que no depende de las ventas: aseo, empaques, gas, mantenimiento, servicios públicos, internet y arriendo, en pesos [S].
const COMPRAS_FIJAS: readonly { proveedor: string; categoria: string; pesos: readonly [number, number]; veces: number; iva: number; cuenta: string; retencion: number }[] = [
  { proveedor: "aseo", categoria: "aseo", pesos: [550_000, 750_000], veces: 2, iva: 19, cuenta: "519525", retencion: 25 },
  { proveedor: "empaques", categoria: "empaques", pesos: [700_000, 950_000], veces: 2, iva: 19, cuenta: "519530", retencion: 25 },
  { proveedor: "gas", categoria: "servicios", pesos: [1_000_000, 1_500_000], veces: 1, iva: 0, cuenta: "513550", retencion: 0 },
  { proveedor: "frio", categoria: "servicios", pesos: [420_000, 560_000], veces: 1, iva: 19, cuenta: "514525", retencion: 40 },
  { proveedor: "energia", categoria: "servicios", pesos: [2_500_000, 3_500_000], veces: 1, iva: 0, cuenta: "513525", retencion: 0 },
  { proveedor: "agua", categoria: "servicios", pesos: [600_000, 900_000], veces: 1, iva: 0, cuenta: "513525", retencion: 0 },
  { proveedor: "internet", categoria: "servicios", pesos: [190_000, 190_000], veces: 1, iva: 19, cuenta: "513535", retencion: 40 },
];

interface Compra { idWo: number; tipo: "FC" | "NCC"; fecha: string; proveedor: string; nit: string; nombre: string; prefijo: string; numero: string; categoria: string; base: bigint; iva: bigint; cuenta: string; retencionMil: number; contado: boolean; corrige: string | null }

interface Linea { cuenta: string; tercero?: string; descripcion: string; debito: bigint; credito: bigint }

export function generarHistoria(mes: MesSembrado, semilla: number = SEMILLA_HISTORIA): Historia {
  const azar: Azar = crearAzar(semilla);
  const empresa = mes.empresaId;
  const usuario = (rol: string, sede?: string): string => {
    const u = mes.usuarios.find((x) => x.rol === rol && (sede === undefined || x.sede === sede));
    if (!u) throw new Error(`historia: falta el usuario ${rol} ${sede ?? ""}`);
    return u.id;
  };
  const DUENA = usuario("dueno");
  const CONTADOR = usuario("contador");
  const AUXILIAR = usuario("auxiliar");
  const sedes: SedeDeHistoria[] = mes.tablas.sedes.map((s, indice) => ({
    nombre: String(s.nombre) as NombreSede, clave: String(s.nombre).toLowerCase(), id: String(s.id), indice, centroCosto: String(s.centro_costo_wo),
    bodega: String(s.bodega_wo), origenVentas: String(s.origen_ventas), municipio: String(s.municipio), codigoMunicipio: String(s.codigo_municipio),
  }));
  const tarifaIca = (codigo: string): number => {
    const p = mes.tablas.parametros.find((x) => x.clave === `ica.tarifa.${codigo}`);
    return Math.round(Number(p?.valor ?? "0.007") * 1000); // por mil
  };

  const t: Historia["tablas"] = { catalogo_wo: [], ventas_pos: [], compras_wo: [], documentos: [], lineas: [], cola_salida: [], tope_wo: [], periodos: [], arqueos_caja: [], novedades_nomina: [], bitacora: [], conteos_inventario: [] };
  const resumen: ResumenDeMes[] = [];
  const empleados = {} as Record<NombreSede, Empleado[]>;
  const cierresDeSeptiembre: Historia["cierresDeSeptiembre"] = [];

  for (const [k, x] of PROVEEDORES_DE_SERVICIOS.entries()) {
    t.catalogo_wo.push({ id: idDe("catalogo", "tercero", x.nit), empresa_id: empresa, tipo: "tercero", codigo: x.nit, nombre: x.nombre, datos: { dv: x.dv, clase: "proveedor" }, id_wo: 11900 + k, sincronizado_en: "2025-09-01T05:00:00Z" });
  }
  const proveedor = (clave: string): { nit: string; nombre: string; prefijo: string; cuenta: string; retencionMil: number } => {
    const p = PROVEEDORES.find((x) => x.clave === clave);
    if (p) return { nit: p.nit, nombre: p.nombre, prefijo: p.prefijo, cuenta: p.cuenta ?? "143505", retencionMil: p.retencion === "compras" ? 25 : p.retencion === "servicios" ? 40 : 0 };
    const s = PROVEEDORES_DE_SERVICIOS.find((x) => x.clave === clave);
    if (!s) throw new Error(`historia: falta el proveedor ${clave}`);
    return { nit: s.nit, nombre: s.nombre, prefijo: s.prefijo, cuenta: s.cuenta, retencionMil: s.retencion };
  };

  // Los empleados: los cinco de la lista de octubre y de 7 a 11 más [S].
  for (const s of sedes) {
    const base = empleadosDe(s.indice);
    const mas = azar.entero(7, 11);
    const otros: Empleado[] = Array.from({ length: mas }, (_, k) => {
      const n = s.indice * 12 + k;
      const cargo = CARGOS_DE_REFUERZO[k % CARGOS_DE_REFUERZO.length] ?? "Mesero";
      return { identificacion: String(1000000101 + n), nombre: NOMBRES_DE_EMPLEADOS[n] ?? `Empleado ${n + 1}`, cargo, contrato: k % 3 === 0 ? "fijo" : "indefinido", salario: cargo === "Cocinero" ? 2_300_000 : 1_750_905, ingreso: "2024-03-01" };
    });
    empleados[s.nombre] = [...base, ...otros];
  }

  let idWo = 300000;
  let bitacoraN = 0;
  const numeros = new Map<string, number>();
  const anotar = (quien: string, accion: string, entidad: string, entidadId: string, detalle: Record<string, string | number | boolean>, cuando: string): void => {
    bitacoraN += 1;
    t.bitacora.push({ id: idDe("historia", "bitacora", String(bitacoraN)), empresa_id: empresa, quien, accion, entidad, entidad_id: entidadId, detalle: { ...detalle, origen: "historia" }, creado_en: cuando });
  };
  const enviadosPorMes = new Map<string, number>();
  const empacadoPorMes = new Map<string, Map<string, number>>(); // R24: «sede:mes» → empaques que salieron para llevar

  // Un documento que la plataforma ya mandó a World Office: confirmado, con sus líneas y su fila en la cola. Sale el
  // mes siguiente (del 1 al 10), y descuenta el cupo de ese mes.
  const documento = (s: SedeDeHistoria, m: string, modulo: string, tipo: string, fecha: string, tercero: string | null, lineas: Linea[], explicacion: Record<string, unknown>, aprobadoPor: string, validadoPor: string | null = null, llave?: string): number => {
    const total = lineas.reduce((a, l) => a + l.debito, 0n);
    const creditos = lineas.reduce((a, l) => a + l.credito, 0n);
    if (total !== creditos || total <= 0n) throw new Error(`historia: un documento de ${modulo} no cuadra (${m})`);
    const numero = (numeros.get(tipo) ?? 0) + 1;
    numeros.set(tipo, numero);
    const id = idDe("historia", "documento", tipo, String(numero));
    const salida = siguienteMes(m);
    const diaDeEnvio = Math.min(10, 1 + ((numero * 7) % 10));
    const enviado = instante(`${salida}-${dos(diaDeEnvio)}`, 9, numero % 60);
    const creado = instante(fecha, 18, numero % 60);
    t.documentos.push({
      id, empresa_id: empresa, sede_id: s.id, modulo, periodo: m, fecha, clase: "contable", tipo_documento: tipo, prefijo: PREFIJO_HISTORIA, numero, tercero,
      estado: "confirmado", version: 1, llave_origen: llave ?? `historia:${tipo}:${numero}`, explicacion: { origen: "historia", ...explicacion } as Fila[string],
      total_centavos: total.toString(), aprobado_por: aprobadoPor, aprobado_en: enviado, validado_por: validadoPor, validado_en: validadoPor ? creado : null,
      id_wo: String(5_000_000 + numero + (tipo.charCodeAt(0) * 10_000)), creado_por: CONTADOR, creado_en: creado, actualizado_en: enviado,
    });
    lineas.forEach((l, k) => {
      t.lineas.push({
        id: idDe("historia", "linea", id, String(k)), empresa_id: empresa, documento_id: id, orden: k + 1, cuenta: l.cuenta, tercero: l.tercero ?? tercero,
        centro_costo: s.centroCosto, descripcion: l.descripcion, debito_centavos: l.debito.toString(), credito_centavos: l.credito.toString(), explicacion: { origen: "historia" },
      });
    });
    // El cuerpo de la historia no trae operación: «Revisar en World Office» no la vuelve a preguntar.
    t.cola_salida.push({
      id: idDe("historia", "cola", id), empresa_id: empresa, documento_id: id, version: 1, intento: 1, cuerpo: { historia: true, tipo, numero }, respuesta: { historia: true },
      estado: "confirmado", creado_en: enviado, enviado_en: enviado, respondido_en: enviado, cupo_periodo: salida, cupo_devuelto: false,
    });
    enviadosPorMes.set(salida, (enviadosPorMes.get(salida) ?? 0) + 1);
    anotar(aprobadoPor, "documento.aprobar", "documentos", id, { modulo, sede: s.nombre, periodo: m }, enviado);
    anotar(aprobadoPor === DUENA ? CONTADOR : aprobadoPor, "documento.confirmar", "documentos", id, { modulo, sede: s.nombre, periodo: m }, instante(`${salida}-${dos(diaDeEnvio)}`, 9, (numero % 60) + 1 > 59 ? 59 : (numero % 60) + 1));
    return numero;
  };

  for (const m of MESES_DE_HISTORIA) {
    const anio = m.slice(0, 4);
    const dias = diasDelMes(m);
    const fechas = Array.from({ length: dias }, (_, k) => `${m}-${dos(k + 1)}`);
    const temporada = m.endsWith("-12") ? 125 : m.endsWith("-01") ? 85 : 100;

    for (const s of sedes) {
      // --- Ventas por día y por plato ---------------------------------------------------------------
      const [min, max] = RANGO_DE_VENTAS[s.nombre];
      const objetivo = (BigInt(azar.entero(min * 10 + 2, max * 10 - 2)) * 100_000n * BigInt(temporada)) / 100n; // pesos
      const pesos = fechas.map((f) => {
        const d = diaDeLaSemana(f);
        let w = d === 5 || d === 6 ? 140 : d === 0 ? 120 : 100;
        const dia = Number(f.slice(8));
        if (dia === 15 || dia === 16 || dia >= 30 || dia === 1) w = (w * 115) / 100;
        if (FESTIVOS.has(f)) w = (w * 130) / 100;
        return Math.round(w);
      });
      const sumaPesos = pesos.reduce((a, b) => a + b, 0);
      const valorDiaBase = PLATOS.reduce((a, p) => a + p.precio * p.ventaDiaria, 0);
      let ventasMes = 0n;
      let tarjetaSemana = 0n;
      const empacado = new Map<string, number>();
      empacadoPorMes.set(`${s.clave}:${m}`, empacado);
      const semanas: { fecha: string; tarjeta: bigint }[] = [];
      fechas.forEach((f, k) => {
        const objetivoDia = (objetivo * BigInt(pesos[k] ?? 100)) / BigInt(sumaPesos);
        const factor = Number(objetivoDia) / valorDiaBase;
        const renglones = PLATOS.map((p) => ({ plato: p.nombre, cantidad: Math.max(0, Math.round(p.ventaDiaria * factor * (0.9 + azar.entero(0, 20) / 100))), precio_centavos: String(p.precio * 100) }))
          .filter((r) => r.cantidad > 0)
          .map((r) => {
            // R24 [S]: la parte fija de cada plato que fue para llevar (Plato.paraLlevar), sin usar el azar.
            const plato = PLATOS.find((p) => p.nombre === r.plato);
            const llevar = Math.floor((r.cantidad * (plato?.paraLlevar ?? 0)) / 100);
            for (const e of plato?.empaques ?? []) empacado.set(e.producto, (empacado.get(e.producto) ?? 0) + llevar * e.cantidad);
            return { ...r, total_centavos: String(BigInt(r.cantidad) * BigInt(r.precio_centavos)), ...(llevar > 0 ? { para_llevar: llevar } : {}) };
          });
        const base = renglones.reduce((a, r) => a + BigInt(r.total_centavos), 0n);
        const impoconsumo = (base * 8n) / 100n;
        ventasMes += base;
        t.ventas_pos.push({
          empresa_id: empresa, llave: `historia:${s.clave}:${f}`, origen: s.origenVentas, id_wo: null, sede_id: s.id, periodo: m, fecha: f, numero: `Cierre ${f}`, terminal: "",
          forma_pago: "VARIAS", base_centavos: base.toString(), impoconsumo_centavos: impoconsumo.toString(), propina_centavos: "0", total_centavos: (base + impoconsumo).toString(),
          renglones, fuente_id: null, leida_en: instante(f, 23, 30),
        });
        // El 45 % en efectivo, que la sede cuadró al otro día; el 55 % con tarjeta, que liquida el datáfono [S].
        const total = base + impoconsumo;
        const efectivo = (total * 45n) / 100n;
        tarjetaSemana += total - efectivo;
        const quien = usuario("colaborador", s.clave);
        const siguiente = instante(f, 23, 0);
        t.arqueos_caja.push({ id: idDe("historia", "arqueo", s.clave, f), empresa_id: empresa, sede_id: s.id, fecha: f, contado_centavos: efectivo.toString(), nota: "", registrado_por: quien, registrado_en: siguiente, reemplaza: null });
        if (diaDeLaSemana(f) === 0 || k === fechas.length - 1) {
          semanas.push({ fecha: f, tarjeta: tarjetaSemana });
          tarjetaSemana = 0n;
        }
      });

      // --- Compras que causó World Office ------------------------------------------------------------
      const compras: Compra[] = [];
      const objetivoCompras = (ventasMes * BigInt(azar.entero(330, 350))) / 1000n;
      const fijas: Compra[] = [];
      const nueva = (clave: string, categoria: string, fecha: string, base: bigint, ivaPct: number, cuenta?: string, retencionMil?: number): Compra => {
        const p = proveedor(clave);
        idWo += 1;
        return {
          idWo, tipo: "FC", fecha, proveedor: clave, nit: p.nit, nombre: p.nombre, prefijo: p.prefijo, numero: String(10_000 + idWo - 300000), categoria,
          base: redondear100(base), iva: redondear100((base * BigInt(ivaPct)) / 100n), cuenta: cuenta ?? p.cuenta, retencionMil: retencionMil ?? p.retencionMil, contado: clave === "arepas", corrige: null,
        };
      };
      for (const f of COMPRAS_FIJAS) {
        for (let v = 0; v < f.veces; v += 1) {
          const dia = f.veces === 1 ? azar.entero(3, 12) : v === 0 ? azar.entero(2, 8) : azar.entero(16, 22);
          fijas.push(nueva(f.proveedor, f.categoria, `${m}-${dos(dia)}`, BigInt(azar.entero(f.pesos[0], f.pesos[1])) * 100n, f.iva, f.cuenta, f.retencion));
        }
      }
      fijas.push(nueva("arriendo", "arriendo", `${m}-01`, BigInt(ARRIENDO[s.nombre]) * 100n, 19, "512010", 35));
      const totalFijas = fijas.reduce((a, c) => a + c.base + c.iva, 0n);
      const paraInsumos = objetivoCompras - totalFijas;
      const pesoTotal = COMPRAS_DE_INSUMOS.reduce((a, c) => a + c.peso, 0);
      for (const c of COMPRAS_DE_INSUMOS) {
        const veces = azar.entero(c.veces[0], c.veces[1]);
        const deLaCategoria = (paraInsumos * BigInt(c.peso)) / BigInt(pesoTotal);
        const porFactura = (deLaCategoria * 100n) / BigInt(100 + c.iva) / BigInt(veces);
        for (let v = 0; v < veces; v += 1) {
          const dia = Math.min(dias, 1 + Math.floor((v * dias) / veces) + azar.entero(0, 1));
          const variacion = BigInt(azar.entero(90, 110));
          compras.push(nueva(c.proveedor, c.categoria, `${m}-${dos(dia)}`, (porFactura * variacion) / 100n, c.iva));
        }
      }
      compras.push(...fijas);
      // Notas crédito: devoluciones de carnes y verduras, en el 2 al 4 % de las facturas.
      const devolvibles = compras.filter((c) => c.categoria === "carnes" || c.categoria === "verduras");
      const notas = Math.max(2, Math.round((compras.length * azar.entero(2, 4)) / 100));
      for (let v = 0; v < notas; v += 1) {
        const original = devolvibles[(v * 7 + azar.entero(0, 3)) % devolvibles.length];
        if (!original) continue;
        idWo += 1;
        const dia = Math.min(dias, Number(original.fecha.slice(8)) + 1);
        compras.push({ ...original, idWo, tipo: "NCC", fecha: `${m}-${dos(dia)}`, numero: `NC${10_000 + idWo - 300000}`, base: redondear100((original.base * BigInt(azar.entero(3, 8))) / 100n), iva: 0n, corrige: `${original.prefijo}-${original.numero}` });
      }
      compras.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.idWo - b.idWo);
      let comprasMes = 0n;
      for (const c of compras) {
        const valor = c.base + c.iva;
        comprasMes += c.tipo === "NCC" ? -valor : valor;
        t.compras_wo.push({
          empresa_id: empresa, id_wo: c.idWo, tipo: c.tipo, periodo: m, fecha: c.fecha, proveedor: c.nit, prefijo_externo: c.prefijo, numero_externo: c.numero, valor_total_centavos: valor.toString(),
          modo: "AUTOMATICO", fecha_modificacion: `${c.fecha}T08:00:00`, fuente_id: null, sede_id: s.id, revisada_por: AUXILIAR, revisada_en: instante(c.fecha, 15), leida_en: instante(c.fecha, 9),
          datos: {
            id_wo: c.idWo, tipo: c.tipo, fecha: c.fecha, categoria: c.categoria, proveedor: { identificacion: c.nit, nombre: c.nombre }, prefijo_externo: c.prefijo, numero_externo: c.numero,
            valor_total: valor.toString(), factura_que_corrige: c.corrige, forma_pago: c.contado ? "CONTADO" : "CREDITO",
            renglones: [{ descripcion: `Compra de ${c.categoria}`, valor: c.base.toString(), iva_por_ciento: c.base > 0n ? Number((c.iva * 100n) / c.base) : 0, cuenta: c.cuenta, centro_costo: s.centroCosto, bodega: s.bodega }],
          },
        });
      }
      anotar(AUXILIAR, "compras_wo.leer", "compras_wo", m, { periodo: m, nuevas: compras.length }, instante(`${m}-${dos(Math.min(dias, 28))}`, 9));

      // --- Egresos: los viernes, uno para insumos y otro para servicios, cruzados contra sus facturas -----------
      const viernes = fechas.filter((f) => diaDeLaSemana(f) === 5);
      const pagadas = new Set<number>();
      const notasCredito = compras.filter((c) => c.tipo === "NCC");
      for (const v of viernes) {
        for (const grupo of ["insumos", "servicios"] as const) {
          const porPagar = compras.filter((c) => c.tipo === "FC" && !c.contado && !pagadas.has(c.idWo) && c.fecha <= v
            && (grupo === "insumos" ? !["servicios", "arriendo", "aseo", "empaques"].includes(c.categoria) : ["servicios", "arriendo", "aseo", "empaques"].includes(c.categoria)));
          if (porPagar.length === 0) continue;
          const lineas: Linea[] = [];
          let neto = 0n;
          const retenciones = new Map<string, bigint>();
          const porProveedor = new Map<string, Compra[]>();
          for (const c of porPagar) porProveedor.set(c.nit, [...(porProveedor.get(c.nit) ?? []), c]);
          for (const [nit, facturas] of porProveedor) {
            const total = facturas.reduce((a, c) => a + c.base + c.iva, 0n);
            const descuento = notasCredito.filter((n) => n.nit === nit && n.fecha <= v && facturas.some((f) => `${f.prefijo}-${f.numero}` === n.corrige)).reduce((a, n) => a + n.base, 0n);
            const base = facturas.reduce((a, c) => a + c.base, 0n);
            const retencion = redondear100(porMil(base, facturas[0]?.retencionMil ?? 0));
            const cuentaRet = (facturas[0]?.retencionMil ?? 0) >= 35 ? "236525" : "236540";
            if (retencion > 0n) retenciones.set(cuentaRet, (retenciones.get(cuentaRet) ?? 0n) + retencion);
            lineas.push({ cuenta: "220505", tercero: nit, descripcion: `Pago de ${facturas.length} factura(s)`, debito: total - descuento, credito: 0n });
            neto += total - descuento - retencion;
            for (const f of facturas) pagadas.add(f.idWo);
          }
          for (const [cuenta, valor] of retenciones) lineas.push({ cuenta, descripcion: "Retención en la fuente", debito: 0n, credito: valor });
          lineas.push({ cuenta: "111005", descripcion: "Pago desde la cuenta corriente", debito: 0n, credito: neto });
          documento(s, m, "egresos", "CE", v, null, lineas, { tipo: grupo, facturas: porPagar.map((c) => c.idWo) }, AUXILIAR);
        }
      }

      // --- Datáfono: una liquidación por semana, con comisión y retenciones de la adquirencia [S] -------------
      for (const w of semanas) {
        if (w.tarjeta <= 0n) continue;
        const comision = redondear100(porMil(w.tarjeta, 25));
        const rete = redondear100(porMil(w.tarjeta, 15));
        const reteIca = redondear100(porMil(w.tarjeta, 4));
        documento(s, m, "conciliacion", "CC", w.fecha, "900200002", [
          { cuenta: "111005", descripcion: "Abono del datáfono", debito: w.tarjeta - comision - rete - reteIca, credito: 0n },
          { cuenta: "530515", descripcion: "Comisión de la adquirencia", debito: comision, credito: 0n },
          { cuenta: "135515", descripcion: "Retención en la fuente de la adquirencia", debito: rete, credito: 0n },
          { cuenta: "135518", descripcion: "Retención de ICA de la adquirencia", debito: reteIca, credito: 0n },
          { cuenta: "138095", descripcion: "Liquidación de la semana", debito: 0n, credito: w.tarjeta },
        ], { tipo: "datafono", semana: w.fecha }, AUXILIAR);
      }

      // --- Caja menor y documento soporte -----------------------------------------------------------------
      const cajas = azar.entero(3, 5);
      for (let v = 0; v < cajas; v += 1) {
        const valor = BigInt(azar.entero(150, 900)) * 100_00n;
        const cuenta = v % 2 === 0 ? "519530" : "519525";
        documento(s, m, "compras", "CC", `${m}-${dos(Math.min(dias, 5 + v * 7))}`, null, [
          { cuenta, descripcion: "Gasto de caja menor", debito: valor, credito: 0n },
          { cuenta: "110510", descripcion: "Caja menor", debito: 0n, credito: valor },
        ], { tipo: "caja_menor" }, AUXILIAR);
      }
      if (azar.entero(0, 2) > 0) {
        const valor = BigInt(azar.entero(800, 2400)) * 100_00n;
        documento(s, m, "compras", "CC", `${m}-${dos(Math.min(dias, 18))}`, "79456123", [
          { cuenta: "514525", descripcion: "Mantenimiento con cuenta de cobro", debito: valor, credito: 0n },
          { cuenta: "233595", descripcion: "Por pagar al técnico", debito: 0n, credito: valor },
        ], { tipo: "documento_soporte" }, AUXILIAR);
      }

      // --- Nómina: el contador la valida y la dueña la autoriza --------------------------------------------
      const lista = empleados[s.nombre];
      const smlv = SMLV[anio] ?? 1_750_905;
      const sueldos = BigInt(lista.reduce((a, e) => a + (e.salario === 1_750_905 ? smlv : e.salario), 0)) * 100n;
      const conAuxilio = lista.filter((e) => e.salario <= 2 * smlv).length;
      const extras = redondear100(porMil(sueldos, azar.entero(40, 70)));
      const auxilio = BigInt(conAuxilio * (AUXILIO[anio] ?? 249_095)) * 100n;
      const devengado = sueldos + extras;
      const lineasNomina: Linea[] = [
        { cuenta: "510506", descripcion: "Sueldos", debito: sueldos, credito: 0n },
        { cuenta: "510515", descripcion: "Horas extra y recargos", debito: extras, credito: 0n },
        { cuenta: "510527", descripcion: "Auxilio de transporte", debito: auxilio, credito: 0n },
        { cuenta: "510570", descripcion: "Aporte a pensión de la empresa", debito: porMil(devengado, 120), credito: 0n },
        { cuenta: "510568", descripcion: "Aporte a riesgos laborales", debito: porMil(devengado, 5), credito: 0n },
        { cuenta: "510572", descripcion: "Aporte a caja de compensación", debito: porMil(devengado, 40), credito: 0n },
        { cuenta: "510530", descripcion: "Provisión de cesantías", debito: porMil(devengado + auxilio, 83), credito: 0n },
        { cuenta: "510536", descripcion: "Provisión de prima", debito: porMil(devengado + auxilio, 83), credito: 0n },
        { cuenta: "237005", descripcion: "Salud del empleado", debito: 0n, credito: porMil(devengado, 40) },
        { cuenta: "238030", descripcion: "Pensión", debito: 0n, credito: porMil(devengado, 40) + porMil(devengado, 120) },
        { cuenta: "237006", descripcion: "Riesgos laborales", debito: 0n, credito: porMil(devengado, 5) },
        { cuenta: "237010", descripcion: "Caja de compensación", debito: 0n, credito: porMil(devengado, 40) },
        { cuenta: "261005", descripcion: "Cesantías", debito: 0n, credito: porMil(devengado + auxilio, 83) },
        { cuenta: "261020", descripcion: "Prima", debito: 0n, credito: porMil(devengado + auxilio, 83) },
      ];
      const debitos = lineasNomina.reduce((a, l) => a + l.debito, 0n);
      const creditos = lineasNomina.reduce((a, l) => a + l.credito, 0n);
      lineasNomina.push({ cuenta: "250505", descripcion: "Neto a pagar", debito: 0n, credito: debitos - creditos });
      // R38: lo de cada persona en el comprobante (datos.personas, como lo guarda el motor), sin cambiar ningún monto:
      // las extras y la provisión del mes se reparten según lo que ganó cada quien [S]. Sin provisión de intereses: el
      // comprobante de la historia no la trae.
      const sueldoDe = lista.map((e) => BigInt(e.salario === 1_750_905 ? smlv : e.salario) * 100n);
      const auxilioDe = lista.map((e) => (e.salario <= 2 * smlv ? BigInt(AUXILIO[anio] ?? 249_095) * 100n : 0n));
      const extrasDe = repartir(extras, sueldoDe);
      const baseDe = lista.map((_, k) => (sueldoDe[k] ?? 0n) + (extrasDe[k] ?? 0n) + (auxilioDe[k] ?? 0n));
      const provisionDe = repartir(porMil(devengado + auxilio, 83), baseDe);
      const personas = lista.map((e, k) => ({
        identificacion: e.identificacion, nombre: e.nombre, ingreso: e.ingreso, dias: "3000", sueldo: String(sueldoDe[k]), extras: String(extrasDe[k]), auxilio: String(auxilioDe[k]),
        prov_prima: String(provisionDe[k]), prov_cesantias: String(provisionDe[k]), prov_intereses: "0",
      }));
      documento(s, m, "nomina", "CC", `${m}-${dos(dias)}`, null, lineasNomina, { tipo: "nomina", empleados: lista.length, datos: { liquidacion: "mensual", periodo: m, personas: JSON.stringify(personas) } }, DUENA, CONTADOR);
      const provision = porMil(devengado + auxilio, 83) * 6n; // seis meses de provisión [S]
      if (m.endsWith("-06") || m.endsWith("-12")) {
        documento(s, m, "nomina", "CC", `${m}-${m.endsWith("-12") ? "20" : "30"}`, null, [
          { cuenta: "261020", descripcion: "Pago de la prima de servicios", debito: provision, credito: 0n },
          { cuenta: "111005", descripcion: "Pago desde la cuenta corriente", debito: 0n, credito: provision },
        ], { tipo: "prima" }, DUENA, CONTADOR);
      }
      if (m.endsWith("-02")) {
        documento(s, m, "nomina", "CC", `${m}-13`, null, [
          { cuenta: "261005", descripcion: "Consignación de cesantías al fondo", debito: provision * 2n, credito: 0n },
          { cuenta: "111005", descripcion: "Pago desde la cuenta corriente", debito: 0n, credito: provision * 2n },
        ], { tipo: "cesantias" }, DUENA, CONTADOR);
      }
      // Las novedades que reportó la sede y el contador incluyó [S].
      const quienReporta = usuario("colaborador", s.clave);
      const cuantas = azar.entero(3, 6);
      for (let v = 0; v < cuantas; v += 1) {
        const e = lista[1 + ((v * 5 + azar.entero(0, 3)) % (lista.length - 1))];
        const tipo = (["horas_extra", "recargo_nocturno", "recargo_dominical", "incapacidad", "vacaciones", "ausencia"] as const)[(v + azar.entero(0, 5)) % 6] ?? "horas_extra";
        const porHoras = tipo === "horas_extra" || tipo === "recargo_nocturno" || tipo === "recargo_dominical";
        let fecha = `${m}-${dos(Math.min(dias, 3 + v * 5))}`;
        // R24: el recargo dominical cae en el primer domingo o festivo desde ese día (o el último antes, al final del mes).
        if (tipo === "recargo_dominical") {
          const candidatos = fechas.filter((f) => diaDeLaSemana(f) === 0 || FESTIVOS.has(f));
          fecha = candidatos.find((f) => f >= fecha) ?? candidatos.at(-1) ?? fecha;
        }
        // R24 [S]: la jornada de las horas. El recargo nocturno es de noche; las horas extra, una de cada dos.
        const jornada = !porHoras ? null : tipo === "recargo_nocturno" || (tipo === "horas_extra" && v % 2 === 1) ? "nocturna" : "diurna";
        t.novedades_nomina.push({
          id: idDe("historia", "novedad", s.clave, m, String(v)), empresa_id: empresa, sede_id: s.id, periodo: m, empleado: e?.identificacion ?? "1000000001", tipo, fecha,
          minutos: porHoras ? azar.entero(2, 8) * 30 : null, dias: porHoras ? null : azar.entero(1, 3), jornada,
          // La base lo deduce sola (migración 121), pero la historia se carga sin disparadores: va escrito igual.
          dominical_o_festivo: diaDeLaSemana(fecha) === 0 || FESTIVOS.has(fecha), nota: "", estado: "incluida", pregunta: null, respuesta: null,
          reportada_por: quienReporta, reportada_en: instante(fecha, 20), revisada_por: CONTADOR, revisada_en: instante(`${m}-${dos(dias)}`, 10), documento_id: null,
        });
        anotar(quienReporta, "novedad.reportar", "novedades_nomina", String(t.novedades_nomina.at(-1)?.id), { sede: s.nombre, periodo: m }, instante(fecha, 20));
      }

      // --- ICA del mes, por municipio ---------------------------------------------------------------------
      const ica = redondear100(porMil(ventasMes, tarifaIca(s.codigoMunicipio)));
      documento(s, m, "impuestos", "CC", `${m}-${dos(dias)}`, null, [
        { cuenta: "511505", descripcion: `ICA de ${s.municipio}`, debito: ica, credito: 0n },
        { cuenta: "241205", descripcion: "ICA por pagar", debito: 0n, credito: ica },
      ], { tipo: "ica", municipio: s.codigoMunicipio }, CONTADOR);

      // --- El cierre del mes, con el ritmo de la sede ------------------------------------------------------
      const [desde, hasta] = RITMO_DE_CIERRE[s.nombre];
      const diaDeCierre = azar.entero(desde, hasta);
      const cerradoEn = instante(`${siguienteMes(m)}-${dos(diaDeCierre)}`, 17);
      if (m === "2026-09") {
        cierresDeSeptiembre.push({ sede_id: s.id, cerrado_en: cerradoEn });
      } else {
        for (const modulo of MODULOS_CON_PERIODO) {
          const id = idDe("historia", "periodo", s.clave, modulo, m);
          t.periodos.push({ id, empresa_id: empresa, sede_id: s.id, modulo, mes: m, estado: "cerrado", cerrado_por: CONTADOR, cerrado_en: cerradoEn, reabierto_por: null, reabierto_en: null, motivo_reapertura: null });
          anotar(CONTADOR, "periodo.cerrar", "periodos", id, { sede: s.nombre, modulo, mes: m }, cerradoEn);
        }
      }

      resumen.push({ mes: m, sede: s.nombre, ventasCentavos: ventasMes, compras: compras.length, comprasCentavos: comprasMes, documentos: 0 });
    }
  }

  // --- R24 · Aseo y empaques: el conteo de fin de cada mes, de septiembre de 2026 hacia atrás --------------------
  // Arranca de lo que había al empezar octubre (mes.suministrosAlCorte) y retrocede: lo del mes anterior es lo de este
  // más lo que se gastó menos lo que entró. Se compra cuando lo que quedaría pasa de dos meses de consumo [S]. El
  // empaque se gasta por los platos para llevar del mes; el aseo, lo de un mes en la sede, con diciembre más alto.
  // Azar propio: el resto de la historia no se mueve.
  const azarSuministros = crearAzar(semilla + 24);
  for (const s of sedes) {
    const afluencia = s.nombre === "Centro" ? 100 : s.nombre === "Cable" ? 120 : 85;
    for (const x of SUMINISTROS) {
      let alFinal = mes.suministrosAlCorte[s.clave]?.find((c) => c.producto === x.codigo)?.milesimas ?? 0;
      for (const m of [...MESES_DE_HISTORIA].reverse()) {
        const temporada = m.endsWith("-12") ? 125 : m.endsWith("-01") ? 85 : 100;
        const gastado = x.clase === "empaque"
          ? (empacadoPorMes.get(`${s.clave}:${m}`)?.get(x.codigo) ?? 0) * 1000
          : Math.round((x.consumoMensual * afluencia * temporada * azarSuministros.entero(90, 110)) / 1_000_000) * 1000;
        const lote = (x.enFactura?.factor ?? 1) * 1000;
        const tope = Math.max(2 * gastado, lote);
        // Lo que entró: lo justo para que al empezar el mes quedara cerca de un mes de consumo, por lotes.
        const exceso = alFinal + gastado - Math.max(gastado, lote);
        const entradas = alFinal + gastado > tope ? Math.max(0, Math.ceil(exceso / lote) * lote) : 0;
        const fecha = `${m}-${dos(diasDelMes(m))}`;
        t.conteos_inventario.push({
          id: idDe("historia", "conteo", s.clave, m, x.codigo), empresa_id: empresa, sede_id: s.id, periodo: m, fecha, producto: x.codigo, clase: x.clase,
          cantidad_milesimas: String(alFinal), entradas_milesimas: String(Math.min(entradas, alFinal + gastado)), unidad: x.unidadCompra,
          contado_por: usuario("colaborador", s.clave), contado_en: instante(fecha, 21),
        });
        alFinal = alFinal + gastado - Math.min(entradas, alFinal + gastado);
      }
    }
  }

  // --- R25 · Tres anticipos a proveedores, girados en septiembre de 2026 (D127 [S]) -------------------------------
  // Un CE por anticipo: débito a anticipos (133005) con el tercero, crédito a bancos. Ya salió a World Office (sale en
  // octubre, del cupo de octubre). Su factura llega en octubre y queda abierta hasta que R30 la cruce. Van al final de
  // la historia para no mover la numeración de lo anterior.
  for (const a of mes.anticipos) {
    const s = sedes.find((x) => x.clave === a.sede);
    if (!s) throw new Error(`historia: el anticipo es de una sede que no está (${a.sede})`);
    const valor = BigInt(a.valor) * 100n;
    documento(s, "2026-09", "egresos", "CE", a.fecha, a.nit, [
      { cuenta: "133005", tercero: a.nit, descripcion: `Anticipo a ${a.nombre}, pago ${a.referencia}`, debito: valor, credito: 0n },
      { cuenta: "111005", descripcion: "Pago desde la cuenta corriente", debito: 0n, credito: valor },
    ], { tipo: "anticipo", facturas: [], referencia: a.referencia, anticipo_pendiente: valor.toString(), factura_esperada: a.factura.numero }, AUXILIAR);
  }

  // --- R32 · El crédito bancario de marzo de 2026: el desembolso y las cuotas 1 a 6, ya en World Office -----------
  // Las propuso conciliación en su mes, cruzadas con el extracto de Centro (la historia no guarda archivos), con las
  // mismas llaves que usa el motor (motores/conciliacion/credito.ts): la de octubre no repite ninguna. Al final, para
  // no mover la numeración de lo anterior.
  const centroDelCredito = sedes.find((x) => x.clave === "centro");
  if (!centroDelCredito) throw new Error("historia: falta Centro, la sede del crédito");
  const credito = tablaDelCredito().cuotas.filter((c) => c.fecha < "2026-10-01");
  const valorDelCredito = CREDITO.valor * 100n;
  documento(centroDelCredito, CREDITO.desembolso.slice(0, 7), "conciliacion", "CC", CREDITO.desembolso, CREDITO.banco, [
    { cuenta: "111005", descripcion: `Desembolso del crédito ${CREDITO.numero}`, debito: valorDelCredito, credito: 0n },
    { cuenta: "210505", descripcion: `Desembolso del crédito ${CREDITO.numero}`, debito: 0n, credito: valorDelCredito },
  ], { datos: { tipo: "credito_bancario", credito: CREDITO.numero, evento: "desembolso" } }, CONTADOR, null, `credito:${CREDITO.numero}:desembolso`);
  for (const c of credito.filter((x) => x.cuota > 0)) {
    const [capital, interes] = [c.capital * 100n, c.interes * 100n];
    documento(centroDelCredito, c.fecha.slice(0, 7), "conciliacion", "CC", c.fecha, CREDITO.banco, [
      { cuenta: "210505", descripcion: `Crédito ${CREDITO.numero}, cuota ${c.cuota}: capital`, debito: capital, credito: 0n },
      { cuenta: "530520", descripcion: `Crédito ${CREDITO.numero}, cuota ${c.cuota}: intereses`, debito: interes, credito: 0n },
      { cuenta: "111005", descripcion: `Crédito ${CREDITO.numero}, cuota ${c.cuota}`, debito: 0n, credito: capital + interes },
    ], { datos: { tipo: "credito_bancario", credito: CREDITO.numero, evento: "cuota", cuota: String(c.cuota) } }, CONTADOR, null, `credito:${CREDITO.numero}:cuota:${c.cuota}`);
  }

  for (const r of resumen) r.documentos = t.documentos.filter((d) => d.periodo === r.mes && d.sede_id === sedes.find((s) => s.nombre === r.sede)?.id).length;
  // El cupo: cada mes usa lo que salió por la cola ese mes (septiembre de 2025 no tiene envíos de la historia).
  for (const [periodo, usados] of [...enviadosPorMes].sort(([a], [b]) => a.localeCompare(b))) {
    t.tope_wo.push({ empresa_id: empresa, periodo, usados, limite: 100, actualizado_en: instante(`${periodo}-10`, 18) });
  }
  return { tablas: t, cierresDeSeptiembre, empleados, resumen };
}
