// Exportación ficticia de World Office escritorio para el archivo histórico (módulo 8). R42: con el contrato de R23
// (docs/migracion/formatos-world-office.md, «El contrato del archivo de carga»): CSV con «;», fechas dd/mm/aaaa y coma
// decimal. Movimiento contable de enero de 2024 a septiembre de 2026, saldos al corte y facturas abiertas al corte.
// Trae una anomalía sembrada: el saldo al corte de una cuenta no cuadra con su movimiento.
// Volumen con freno (Martina, 26/11; D94): unos 2.200 renglones, lejos de los 20.000 del tope de la tarea.
// R43: también los saldos iniciales de World Office Cloud al corte (el documento SI, con las columnas del archivo de
// saldos de R23), sacados del balance verdadero del escritorio, y tres diferencias sembradas a propósito
// (`sembradas`): un egreso de 2025 que no vino en la exportación del movimiento, un proveedor que en la nube quedó con
// otro NIT (el suyo con el dígito de verificación pegado) y la cuenta de sueldos reclasificada en la nube. Cada archivo
// dice en su primera línea que es ficticio. `pnpm migracion:exportar` los escribe en docs/pruebas/migracion/.
import { crearAzar, type Azar } from "./azar";
import { PROVEEDORES, type Sede } from "./catalogo";

export const CORTE = "2026-09-30";
export const DESDE = "2024-01-01";
export const CUENTA_DESCUADRADA = "143505";
export const DIFERENCIA_DE_SALDO = 250_000n; // pesos que le sobran al saldo al corte
// R43 · Las tres diferencias sembradas en el cuadre contra la nube.
// 1. El egreso que no se exportó: el pago de junio de 2025 de este proveedor en esta sede. Está en el escritorio (y en
//    la nube, que World Office migró desde allá) y no en el movimiento exportado.
export const EGRESO_QUE_NO_SE_EXPORTO = { anio: 2025, mes: 6, sede: "cable", proveedor: "graneros" } as const;
// 2. El proveedor que en la nube quedó con otro NIT: el suyo con el dígito de verificación pegado al final.
export const TERCERO_CON_OTRO_NIT = "bebidas";
// 3. La cuenta reclasificada en la nube: los sueldos quedaron en horas extra y recargos.
export const CUENTA_RECLASIFICADA = { de: "510506", a: "510515" } as const;
export const COMENTARIO_DE_PRUEBA = "# Exportación de prueba, ficticia: no son datos de ninguna empresa. La escribe pnpm migracion:exportar (R43) con las columnas de R23.";

export interface Historico {
  movimiento: string; // CSV
  saldos: string; // CSV
  partidasAbiertas: string; // CSV
  saldosNube: string; // CSV: los saldos iniciales de World Office Cloud al corte (R43)
  sembradas: {
    egresoNoExportado: { numero: string; fecha: string; nit: string; valor: string }; // valor en centavos, como texto
    terceroConOtroNit: { nit: string; nitEnLaNube: string; nombre: string };
    cuentaReclasificada: { de: string; a: string };
  };
  // Las mismas partidas, para que la operación de octubre pague alguna (B9). `numero` es la factura del proveedor.
  abiertas: { sede: string; clave: string; nit: string; nombre: string; numero: string; valor: bigint }[];
}

// La partida que se paga en octubre: la factura de septiembre de este proveedor en esta sede (B9).
export const PARTIDA_PAGADA_EN_OCTUBRE = { sede: "centro", proveedor: "carnes", dia: 8 } as const;

interface Renglon {
  exportado?: boolean; // R43: falso en el egreso que no vino en la exportación
  fecha: string; tipo: string; prefijo: string; numero: string; nit: string; nombre: string; cuenta: string; centro: string;
  detalle: string; debito: bigint; credito: bigint; cruce: string; externo: string; vence: string;
}

const NOMBRE_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const PROVEEDORES_DEL_HISTORICO = ["carnes", "graneros", "bebidas"] as const;
// Las facturas de septiembre de 2026 de estos proveedores quedan sin pagar al corte.
const QUEDAN_ABIERTAS: readonly string[] = ["carnes", "bebidas"];
const CONSUMIDOR_FINAL = { nit: "222222222222", nombre: "Consumidor final" } as const;

const ultimoDia = (anio: number, mes: number): number => new Date(Date.UTC(anio, mes, 0)).getUTCDate();
const iso = (anio: number, mes: number, dia: number): string => `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
const fechaWo = (fecha: string): string => (fecha === "" ? "" : `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`);
const pesosWo = (valor: bigint): string => `${valor},00`;

// `azar` es el de siempre (B9) y da los valores de 2026: así las partidas abiertas, que paga octubre, no cambian. Los
// años anteriores salen de su propio azar.
export function generarHistorico(azar: Azar, sedes: readonly Sede[], semillaDeAntes = 19): Historico {
  const renglones: Renglon[] = [];
  const abiertas: string[] = [];
  const abiertasPorSede: Historico["abiertas"] = [];
  const antes = crearAzar(semillaDeAntes);
  let egresoNoExportado: Historico["sembradas"]["egresoNoExportado"] | null = null;
  const numeros = new Map<string, number>([["FC", 1000], ["CE", 500], ["NO", 300], ["NC", 0]]);
  const siguiente = (tipo: string): string => {
    const n = (numeros.get(tipo) ?? 0) + 1;
    numeros.set(tipo, n);
    return String(n);
  };

  // Cada documento entra con su débito y su crédito por el mismo valor: el movimiento cuadra.
  const asiento = (
    d: { fecha: string; tipo: string; prefijo: string; numero: string; centro: string; detalle: string; externo?: string },
    valor: bigint, debe: { cuenta: string; tercero?: { nit: string; nombre: string }; cruce?: string },
    haber: { cuenta: string; tercero?: { nit: string; nombre: string }; vence?: string },
  ): void => {
    const comun = { fecha: d.fecha, tipo: d.tipo, prefijo: d.prefijo, numero: d.numero, centro: d.centro, detalle: d.detalle, externo: d.externo ?? "" };
    renglones.push({ ...comun, cuenta: debe.cuenta, nit: debe.tercero?.nit ?? "", nombre: debe.tercero?.nombre ?? "", debito: valor, credito: 0n, cruce: debe.cruce ?? "", vence: "" });
    renglones.push({ ...comun, cuenta: haber.cuenta, nit: haber.tercero?.nit ?? "", nombre: haber.tercero?.nombre ?? "", debito: 0n, credito: valor, cruce: "", vence: haber.vence ?? "" });
  };

  asiento({ fecha: DESDE, tipo: "NC", prefijo: "SI", numero: "1", centro: "", detalle: "Saldo inicial de bancos" }, 80_000_000n, { cuenta: "111005" }, { cuenta: "311505" });
  asiento({ fecha: DESDE, tipo: "NC", prefijo: "SI", numero: "2", centro: "", detalle: "Saldo inicial de inventario" }, 24_000_000n, { cuenta: "143505" }, { cuenta: "311505" });

  for (let anio = 2024; anio <= 2026; anio += 1) {
    const ultimoMes = anio === 2026 ? 9 : 12;
    const suerte = anio === 2026 ? azar : antes;
    const miles = (minimo: number, maximo: number): bigint => BigInt(suerte.entero(minimo, maximo)) * 1000n;
    for (let mes = 1; mes <= ultimoMes; mes += 1) {
      const fin = iso(anio, mes, ultimoDia(anio, mes));
      const nombreMes = `${NOMBRE_MES[mes - 1] ?? ""} de ${anio}`;
      for (const sede of sedes) {
        const marca = `${anio}${String(mes).padStart(2, "0")}`;
        const ventas = (miles(140_000, 180_000) * BigInt(sede.afluencia)) / 100n;
        asiento({ fecha: fin, tipo: "FV", prefijo: sede.prefijo, numero: `Z${marca}`, centro: sede.centroCosto, detalle: `Ventas de ${nombreMes}` }, ventas, { cuenta: "111005", tercero: CONSUMIDOR_FINAL }, { cuenta: "414005", tercero: CONSUMIDOR_FINAL });

        PROVEEDORES_DEL_HISTORICO.forEach((clave, k) => {
          const proveedor = PROVEEDORES.find((x) => x.clave === clave);
          if (!proveedor) throw new Error(`Proveedor desconocido: ${clave}`);
          const tercero = { nit: proveedor.nit, nombre: proveedor.nombre };
          const valor = (miles(8_000, 20_000) * BigInt(sede.afluencia)) / 100n;
          // La factura del proveedor: la de 2026 con la numeración de siempre (la cita el pago de octubre).
          const factura = `${proveedor.prefijo}-${anio === 2026 ? "" : String(anio).slice(2)}${mes}${sede.prefijo.charCodeAt(1) % 10}${k}`;
          const emitida = iso(anio, mes, 10 + 5 * k);
          const vence = mes === 12 ? iso(anio + 1, 1, 10 + 5 * k) : iso(anio, mes + 1, 10 + 5 * k);
          const inventario = clave === "bebidas" ? "143510" : "143505";
          const fc = siguiente("FC");
          asiento({ fecha: emitida, tipo: "FC", prefijo: "", numero: fc, centro: sede.centroCosto, detalle: `Compra a ${proveedor.nombre}`, externo: factura }, valor, { cuenta: inventario, tercero }, { cuenta: "220505", tercero, vence });
          asiento({ fecha: fin, tipo: "NC", prefijo: "CO", numero: siguiente("NC"), centro: sede.centroCosto, detalle: `Costo de ventas de ${nombreMes}` }, (valor * 9n) / 10n, { cuenta: clave === "bebidas" ? "614010" : "614005" }, { cuenta: inventario });
          if (anio === 2026 && mes === 9 && QUEDAN_ABIERTAS.includes(clave)) {
            abiertas.push([proveedor.nit, proveedor.nombre, "FC", "", fc, factura, fechaWo(emitida), fechaWo(vence), sede.centroCosto, pesosWo(valor)].join(";"));
            abiertasPorSede.push({ sede: sede.clave, clave, nit: proveedor.nit, nombre: proveedor.nombre, numero: factura, valor });
          } else {
            const ce = siguiente("CE");
            const desde = renglones.length;
            asiento({ fecha: iso(anio, mes, 28), tipo: "CE", prefijo: "", numero: ce, centro: sede.centroCosto, detalle: `Pago de ${factura}` }, valor, { cuenta: "220505", tercero, cruce: `FC ${fc}` }, { cuenta: "111005" });
            const q = EGRESO_QUE_NO_SE_EXPORTO;
            if (anio === q.anio && mes === q.mes && sede.clave === q.sede && clave === q.proveedor) {
              for (const r of renglones.slice(desde)) r.exportado = false;
              egresoNoExportado = { numero: ce, fecha: iso(anio, mes, 28), nit: proveedor.nit, valor: (valor * 100n).toString() };
            }
          }
        });
        asiento({ fecha: fin, tipo: "NO", prefijo: "", numero: siguiente("NO"), centro: sede.centroCosto, detalle: `Nómina de ${nombreMes}` }, miles(14_000, 16_000), { cuenta: "510506" }, { cuenta: "111005" });
      }
    }
  }

  if (!egresoNoExportado) throw new Error("La exportación de prueba no encontró el egreso que no se exporta.");
  const otro = PROVEEDORES.find((x) => x.clave === TERCERO_CON_OTRO_NIT);
  if (!otro) throw new Error(`Proveedor desconocido: ${TERCERO_CON_OTRO_NIT}`);
  const exportados = renglones.filter((r) => r.exportado !== false);

  const movimiento = [
    "fecha;tipo_documento;prefijo;numero;tercero_nit;tercero_nombre;cuenta;centro_costo;detalle;debito;credito;documento_cruce;documento_externo;vencimiento;anulado",
    ...exportados.map((r) => [fechaWo(r.fecha), r.tipo, r.prefijo, r.numero, r.nit, r.nombre, r.cuenta, r.centro, r.detalle, pesosWo(r.debito), pesosWo(r.credito), r.cruce, r.externo, fechaWo(r.vence), "0"].join(";")),
  ].join("\n") + "\n";

  // Saldos al corte por cuenta: los del movimiento exportado, salvo la cuenta de la anomalía (el control de B9 y R42).
  const saldo = new Map<string, bigint>();
  for (const r of exportados) saldo.set(r.cuenta, (saldo.get(r.cuenta) ?? 0n) + r.debito - r.credito);
  const saldos = [
    "fecha_corte;cuenta;tercero_nit;centro_costo;saldo_debito;saldo_credito",
    ...[...saldo.keys()].sort().map((cuenta) => {
      const real = saldo.get(cuenta) ?? 0n;
      const migrado = cuenta === CUENTA_DESCUADRADA ? real + DIFERENCIA_DE_SALDO : real;
      return [fechaWo(CORTE), cuenta, "", "", pesosWo(migrado > 0n ? migrado : 0n), pesosWo(migrado < 0n ? -migrado : 0n)].join(";");
    }),
  ].join("\n") + "\n";

  const partidasAbiertas = ["tercero_nit;tercero_nombre;tipo_documento;prefijo;numero;documento_externo;fecha;vencimiento;centro_costo;saldo", ...abiertas].join("\n") + "\n";
  // R43 · Los saldos iniciales de la nube: el balance verdadero del escritorio (con el egreso que no se exportó) por
  // cuenta, tercero y centro de costo, como lo trae el documento SI; con el NIT y la cuenta de las diferencias sembradas.
  // Los saldos en cero no van.
  const nitEnLaNube = `${otro.nit}${otro.dv}`;
  const enLaNube = new Map<string, { cuenta: string; nit: string; centro: string; saldo: bigint }>();
  for (const r of renglones) {
    const cuenta = r.cuenta === CUENTA_RECLASIFICADA.de ? CUENTA_RECLASIFICADA.a : r.cuenta;
    const nit = r.nit === otro.nit ? nitEnLaNube : r.nit;
    const llave = `${cuenta};${nit};${r.centro}`;
    const actual = enLaNube.get(llave) ?? { cuenta, nit, centro: r.centro, saldo: 0n };
    actual.saldo += r.debito - r.credito;
    enLaNube.set(llave, actual);
  }
  const saldosNube = [
    "fecha_corte;cuenta;tercero_nit;centro_costo;saldo_debito;saldo_credito",
    ...[...enLaNube.keys()].sort().flatMap((llave) => {
      const s = enLaNube.get(llave);
      if (!s || s.saldo === 0n) return [];
      return [[fechaWo(CORTE), s.cuenta, s.nit, s.centro, pesosWo(s.saldo > 0n ? s.saldo : 0n), pesosWo(s.saldo < 0n ? -s.saldo : 0n)].join(";")];
    }),
  ].join("\n") + "\n";

  return {
    movimiento, saldos, partidasAbiertas, saldosNube, abiertas: abiertasPorSede,
    sembradas: { egresoNoExportado, terceroConOtroNit: { nit: otro.nit, nitEnLaNube, nombre: otro.nombre }, cuentaReclasificada: { ...CUENTA_RECLASIFICADA } },
  };
}

// R43 · Los cuatro archivos de la exportación de prueba, con el nombre con que los escribe `pnpm migracion:exportar` y
// la primera línea que dice que son ficticios (la lectura salta los comentarios antes del encabezado). El movimiento y
// los saldos iniciales de la nube son también los ejemplos que se descargan en /migracion (`pnpm ejemplos`).
export function archivosDeLaExportacion(h: Pick<Historico, "movimiento" | "saldos" | "partidasAbiertas" | "saldosNube">): { nombre: string; contenido: string }[] {
  const conComentario = (csv: string): string => `${COMENTARIO_DE_PRUEBA}\n${csv}`;
  return [
    { nombre: "movimiento.csv", contenido: conComentario(h.movimiento) },
    { nombre: "saldos-al-corte.csv", contenido: conComentario(h.saldos) },
    { nombre: "partidas-abiertas.csv", contenido: conComentario(h.partidasAbiertas) },
    { nombre: "saldos-iniciales-nube.csv", contenido: conComentario(h.saldosNube) },
  ];
}
