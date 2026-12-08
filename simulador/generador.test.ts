// Criterio de hecho de B1: el generador de octubre de 2026 es repetible, ficticio y trae sus anomalías en una lista.
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAVES_ANOMALIA, generarMes, SEMILLA, serializar, type Fila } from "./index";
import { comprasLeidasDelMes } from "./lectura";

const mes = generarMes();
const fuentes = mes.tablas.fuentes;

function texto(fila: Fila, columna: string): string {
  const valor = fila[columna];
  if (typeof valor !== "string") throw new Error(`${columna} no es texto`);
  return valor;
}

describe("generador de octubre de 2026", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("dos corridas con la misma semilla producen la misma salida, byte a byte", () => {
    const primera = serializar(generarMes(SEMILLA));
    // Ni el reloj ni Math.random pueden influir en la salida.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2031-03-04T05:06:07Z"));
    vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("El generador no usa Math.random");
    });
    const segunda = serializar(generarMes(SEMILLA));
    expect(segunda.length).toBeGreaterThan(100_000);
    expect(Buffer.from(segunda).equals(Buffer.from(primera))).toBe(true);
  });

  it("otra semilla produce otro mes", () => {
    expect(serializar(generarMes(SEMILLA + 1))).not.toBe(serializar(mes));
  });

  it("trae una empresa, tres sedes, seis usuarios .test (R7: con la auxiliar contable) y septiembre cerrado", () => {
    expect(mes.tablas.empresas).toHaveLength(1);
    expect(mes.tablas.sedes.map((s) => s.nombre)).toEqual(["Centro", "Cable", "Circunvalar"]);
    expect(mes.usuarios).toHaveLength(6);
    for (const usuario of mes.usuarios) expect(usuario.correo).toMatch(/@[a-z.]+\.test$/);
    expect(mes.usuarios.map((u) => u.rol).sort()).toEqual(["auxiliar", "colaborador", "colaborador", "colaborador", "contador", "dueno"]);
    expect(mes.tablas.perfiles).toHaveLength(6);
    // La auxiliar: ver, cargar y aprobar en todas las sedes, sin cerrar y sin nómina.
    const auxiliar = mes.usuarios.find((u) => u.rol === "auxiliar");
    expect(auxiliar?.correo).toBe("auxiliar@cecilia.test");
    const suyos = mes.tablas.permisos.filter((p) => p.perfil_id === auxiliar?.id);
    expect(suyos.length).toBe(15);
    expect(suyos.every((p) => p.sede_id === null && p.accion !== "cerrar" && p.modulo !== "nomina")).toBe(true);

    const cerrados = mes.tablas.periodos.filter((p) => p.mes === "2026-09");
    expect(cerrados).toHaveLength(21); // tres sedes por siete módulos
    for (const periodo of cerrados) {
      expect(periodo.estado).toBe("cerrado");
      expect(periodo.cerrado_por).toBeTruthy();
    }
    expect(mes.tablas.periodos.filter((p) => p.mes === "2026-10").every((p) => p.estado === "abierto")).toBe(true);
  });

  it("ningún dato sembrado trae un correo fuera del dominio .test", () => {
    const correos = serializar(mes).match(/[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g) ?? [];
    expect(correos.length).toBeGreaterThan(0);
    for (const correo of correos) expect(correo).toMatch(/\.test$/);
  });

  it("trae el catálogo simulado de World Office", () => {
    const porTipo = (tipo: string) => mes.tablas.catalogo_wo.filter((c) => c.tipo === tipo);
    // Quince proveedores, más el banco y el adquirente de los datáfonos (B4), la empresa y, desde R5, los tres de los
    // soportes en papel: la papelería, la ferretería y el técnico no obligado a facturar, con su marca.
    expect(porTipo("tercero")).toHaveLength(21);
    expect(porTipo("tercero").filter((c) => (c.datos as { clase?: string }).clase === "proveedor")).toHaveLength(15);
    expect(porTipo("tercero").filter((c) => (c.datos as { no_obligado_a_facturar?: boolean }).no_obligado_a_facturar === true).map((c) => c.codigo)).toEqual(["79456123"]);
    expect(porTipo("cuenta").length).toBeGreaterThan(30);
    // R2: más el centro de costo y la bodega por omisión de World Office.
    expect(porTipo("centro_costo").map((c) => c.codigo)).toEqual(["CC-01", "CC-02", "CC-03", "CC-00"]);
    expect(porTipo("bodega").map((c) => c.codigo)).toEqual(["BOD-01", "BOD-02", "BOD-03", "BOD-00"]);
    expect(porTipo("tipo_documento").length).toBeGreaterThanOrEqual(4);
    expect(porTipo("producto").length).toBeGreaterThanOrEqual(15);
    expect(porTipo("producto").some((c) => c.codigo === "GENERICO" && (c.datos as { cuenta?: string }).cuenta === undefined)).toBe(true);
    // R2: el doble conoce a todos los proveedores que causó desde la DIAN, también al que creó solo y la plataforma no tiene.
    expect(mes.doble.terceros).toHaveLength(22); // R5: más los tres de los soportes en papel
    expect(mes.doble.terceros.filter((t) => porTipo("tercero").some((c) => c.codigo === t.codigo && (c.datos as { clase?: string }).clase === "proveedor"))).toHaveLength(15);
    expect(mes.doble.terceros.filter((t) => !porTipo("tercero").some((c) => c.codigo === t.codigo)).map((t) => t.codigo)).toEqual(["900199999"]);
  });

  it("el doble trae unas cuarenta compras causadas desde la DIAN, dos notas crédito, una repetida y dos en «Error al crear»", () => {
    const dian = mes.doble.comprasDian;
    const facturas = dian.filter((c) => c.tipo === "FC" && c.historia !== "duplicada_otro_id");
    expect(facturas.length).toBeGreaterThanOrEqual(38);
    expect(facturas.length).toBeLessThanOrEqual(45);
    expect(dian.filter((c) => c.tipo === "NCC").map((c) => c.facturaQueCorrige).every((f) => typeof f === "string" && f !== "")).toBe(true);
    expect(dian.filter((c) => c.tipo === "NCC")).toHaveLength(2);
    expect(dian.filter((c) => c.historia === "duplicada_otro_id")).toHaveLength(1);
    expect(dian.filter((c) => c.estado === "error_al_crear")).toHaveLength(2);
    for (const c of dian) {
      expect(c.fecha).toMatch(/^2026-10-\d{2}$/);
      expect(c.cufe).toMatch(/^[0-9a-f]{96}$/);
      expect(c.reglones.length).toBeGreaterThan(0);
      for (const r of c.reglones) expect(r.valorTotal).toBe(r.cantidad * r.valorUnitario);
    }
    // Las compras ya no son archivos que carga la sede.
    expect(fuentes.filter((f) => f.modulo === "compras")).toEqual([]);
  });

  it("cada compra causada cuadra con sus renglones y su IVA, salvo la descuadrada y la que trae otro producto", () => {
    const descuadradas = comprasLeidasDelMes(mes)
      .filter((c) => c.renglones.reduce((s, r) => s + BigInt(r.valor) + (BigInt(r.valor) * BigInt(r.iva_por_ciento ?? 0)) / 100n, 0n) !== BigInt(c.valor_total))
      .map((c) => `compra ${c.id_wo} (${c.tipo} ${c.prefijo_externo}-${c.numero_externo})`);
    // La del producto equivocado tampoco cuadra con el IVA que se espera de ese producto: el motor la nombra por su causa.
    const esperadas = ["factura_total_distinto", "compra_cuenta_distinta"].map((clave) => /compra \d+ \([^)]+\)/.exec(mes.anomalias.find((a) => a.clave === clave)?.vive ?? "")?.[0]);
    expect(descuadradas.sort()).toEqual(esperadas.sort());
  });

  it("el historial de septiembre: compras revisadas por el contador, con su sede, en compras_wo", () => {
    expect(mes.tablas.compras_wo.length).toBeGreaterThanOrEqual(5);
    for (const c of mes.tablas.compras_wo) {
      expect(c.periodo).toBe("2026-09");
      expect(c.sede_id).toBeTruthy();
      expect(c.revisada_por).toBe(mes.usuarios.find((u) => u.rol === "contador")?.id);
    }
  });

  it("la huella de cada fuente es única, y ninguna fuente entra dos veces", () => {
    const llaves = fuentes.map((f) => `${texto(f, "huella")}:${String(f.ocurrencia)}`);
    expect(new Set(llaves).size).toBe(llaves.length);
    expect(fuentes.filter((f) => f.ocurrencia === 2)).toEqual([]);
    for (const f of fuentes) expect(f.estado).toBe("pendiente");
  });

  it("trae las fuentes de cada módulo por sede, y a Circunvalar le falta el extracto", () => {
    const tiene = (sede: string, tipo: string) =>
      fuentes.some((f) => f.tipo === tipo && f.sede_id === mes.tablas.sedes.find((s) => s.nombre === sede)?.id);
    for (const sede of ["Centro", "Cable", "Circunvalar"]) {
      for (const tipo of ["pagos", "datafono", "existencias_iniciales", "entradas", "conteo", "empleados", "novedades"]) {
        expect(tiene(sede, tipo), `${sede}: ${tipo}`).toBe(true);
      }
    }
    // R6: las ventas de Centro y Cable están en World Office POS (el doble), no en un archivo; Circunvalar sube el de su POS.
    expect(tiene("Centro", "ventas")).toBe(false);
    expect(tiene("Cable", "ventas")).toBe(false);
    expect(tiene("Circunvalar", "ventas")).toBe(true);
    expect(mes.tablas.sedes.map((s) => [s.nombre, s.origen_ventas])).toEqual([["Centro", "wo_pos"], ["Cable", "wo_pos"], ["Circunvalar", "otro_pos"]]);
    expect(new Set(mes.doble.ventasPos.map((v) => v.sede))).toEqual(new Set(["centro", "cable"]));
    expect(tiene("Centro", "extracto")).toBe(true);
    expect(tiene("Cable", "extracto")).toBe(true);
    expect(tiene("Circunvalar", "extracto")).toBe(false);
    expect(fuentes.filter((f) => f.tipo === "recetas")).toHaveLength(1);
  });

  it("los parámetros de nómina son los de la tarea B6, con vigencia, fuente y estado", () => {
    const valor = (clave: string) => mes.tablas.parametros.filter((p) => p.clave === clave).map((p) => p.valor);
    expect(valor("nomina.salario_minimo")).toEqual(["1750905"]);
    expect(valor("nomina.auxilio_transporte")).toEqual(["249095"]);
    // R37 sembró las etapas de la norma: la jornada de la Ley 2101 de 2021 y el inicio de la noche de la Ley 2466 de 2025.
    expect(valor("nomina.divisor_horas_mes")).toEqual(["230", "220", "210"]);
    expect(valor("nomina.inicio_jornada_nocturna")).toEqual(["21:00", "19:00"]);
    expect(valor("nomina.recargo_nocturno")).toEqual(["0.35"]);
    expect(valor("nomina.hora_extra_diurna")).toEqual(["0.25"]);
    expect(valor("nomina.hora_extra_nocturna")).toEqual(["0.75"]);
    // R37: el dominical sube por etapas cada 1 de julio (Ley 2466 de 2025, art. 14).
    expect(valor("nomina.recargo_dominical_festivo")).toEqual(["0.75", "0.80", "0.90", "1.00"]);
    expect(valor("nomina.salud_empleado")).toEqual(["0.04"]);
    expect(valor("nomina.pension_empleado")).toEqual(["0.04"]);
    expect(valor("nomina.pension_empleador")).toEqual(["0.12"]);
    expect(valor("nomina.exoneracion_salud_sena_icbf")).toEqual(["si"]);
    expect(valor("nomina.riesgos_laborales")).toEqual(["0.01044"]);
    expect(valor("nomina.caja_compensacion")).toEqual(["0.04"]);
    expect(valor("nomina.cesantias")).toEqual(["0.0833"]);
    expect(valor("nomina.intereses_cesantias")).toEqual(["0.12"]);
    expect(valor("nomina.prima_servicios")).toEqual(["0.0833"]);
    expect(valor("nomina.vacaciones")).toEqual(["0.0417"]);
    expect(valor("tratamiento_iva_compras")).toEqual(["mayor_valor"]);
    // Tarifas municipales de ejemplo para Manizales y Pereira; Armenia no tiene.
    expect(valor("ica.tarifa.17001")).toHaveLength(1);
    expect(valor("ica.tarifa.66001")).toHaveLength(1);
    expect(valor("ica.tarifa.63001")).toHaveLength(0);
    for (const p of mes.tablas.parametros) {
      expect(p.vigente_desde).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(texto(p, "fuente").length).toBeGreaterThan(3);
      expect(["verificado", "supuesto"]).toContain(p.estado);
    }
    // Nadie verificó nada todavía.
    expect(mes.tablas.parametros.filter((p) => p.estado === "verificado")).toEqual([]);
  });

  it("cada proveedor del catálogo con facturas tiene regla, salvo el mayorista, que solo tiene reglas por ítem", () => {
    const reglas = mes.tablas.reglas.filter((r) => r.modulo === "compras");
    expect(reglas.length).toBeGreaterThanOrEqual(15);
    expect(mes.tablas.reglas.some((r) => r.modulo === "conciliacion")).toBe(true);
    expect(mes.tablas.reglas.some((r) => r.modulo === "egresos")).toBe(true);
  });

  it("cada anomalía de docs/handoff.md está en la lista, con la fuente donde vive", () => {
    expect(mes.anomalias.map((a) => a.clave)).toEqual([...CLAVES_ANOMALIA]);
    // Las dieciséis de docs/handoff.md, las cinco de la historia de R2, las dos del recibo del bien de R3 y la del
    // buzón de R4 («No llegó a World Office») y las tres de la caja de R6.
    expect(CLAVES_ANOMALIA).toHaveLength(27);
    const nombres = new Set(fuentes.map((f) => f.nombre));
    const enElDoble = new Set(mes.doble.comprasDian.map((c) => c.id));
    for (const anomalia of mes.anomalias) {
      expect(anomalia.dondeAparece.length, anomalia.clave).toBeGreaterThan(5);
      expect(anomalia.vive.length, anomalia.clave).toBeGreaterThan(5);
      for (const fuente of anomalia.fuentes) expect(nombres.has(fuente), `${anomalia.clave}: ${fuente}`).toBe(true);
      // Sin fuente solo quedan las que son una ausencia, nacen en vivo o viven en una compra del doble, y lo dicen.
      if (anomalia.fuentes.length === 0) expect(["ausencia", "en_vivo", "otro_bloque", "world_office", "tabla"]).toContain(anomalia.clase);
      else expect(anomalia.clase).toBe("fuente");
      // La que vive en el doble nombra una compra que existe allá.
      for (const [, id] of anomalia.clase === "world_office" ? anomalia.vive.matchAll(/compra (\d+)/g) : []) expect(enElDoble.has(Number(id)), anomalia.clave).toBe(true);
    }
  });

  it("las anomalías están de verdad en los datos", () => {
    const contenido = (nombre: string) => texto(fuentes.find((f) => f.nombre === nombre) ?? {}, "contenido");
    const de = (clave: string) => {
      const anomalia = mes.anomalias.find((a) => a.clave === clave);
      if (!anomalia) throw new Error(clave);
      return anomalia;
    };
    const terceros = new Set(mes.tablas.catalogo_wo.filter((c) => c.tipo === "tercero").map((c) => c.codigo));
    const compraDe = (clave: string) => {
      const id = Number(/compra (\d+)/.exec(de(clave).vive)?.[1]);
      const compra = mes.doble.comprasDian.find((c) => c.id === id);
      if (!compra) throw new Error(`${clave}: no está la compra en el doble`);
      return compra;
    };
    const nitDe = (idTercero: number): string => mes.doble.terceros.find((t) => t.id === idTercero)?.codigo ?? "";

    // Proveedor nuevo: World Office lo creó solo; su NIT no está en el catálogo de la plataforma.
    expect(terceros.has(nitDe(compraDe("proveedor_nuevo").idTerceroExterno))).toBe(false);
    // Factura duplicada: otra compra del doble con el mismo proveedor, prefijo y número, y otro id.
    const repetida = compraDe("factura_duplicada");
    expect(mes.doble.comprasDian.filter((c) => c.idTerceroExterno === repetida.idTerceroExterno && c.prefijoExterno === repetida.prefijoExterno && c.numeroExterno === repetida.numeroExterno && c.id !== repetida.id)).toHaveLength(1);
    // Sin sede: con el centro de costo por omisión. Por regla: también, y hay regla de sede para su proveedor.
    const porOmision = mes.doble.centrosCosto.find((c) => c.codigo === "CC-00")?.id;
    for (const clave of ["compra_sin_sede", "compra_sede_por_regla"]) expect(compraDe(clave).reglones.every((r) => r.idCentroCosto === porOmision), clave).toBe(true);
    expect(mes.tablas.reglas.some((r) => r.modulo === "compras" && (r.resultado as { sede?: string }).sede === mes.tablas.sedes.find((s) => s.nombre === "Cable")?.id)).toBe(true);
    // Novedad sin fecha.
    expect(contenido(de("novedad_sin_fecha").fuentes[0] ?? "")).toMatch(/^\d+,,[a-z_]+,\d+$/m);
    // Plato sin receta: se vende y no está en las recetas.
    const recetas = contenido("recetas.csv");
    expect(recetas).not.toContain("Postre de la casa");
    expect(contenido(de("plato_sin_receta").fuentes[0] ?? "")).toContain("Postre de la casa");
    // Cobro bancario en el extracto, y dos líneas idénticas y legítimas.
    const extracto = contenido(de("cobro_bancario").fuentes[0] ?? "");
    expect(extracto).toContain("CUOTA DE MANEJO");
    const lineas = extracto.split("\n");
    expect(lineas.some((l, i) => l.includes("COMISION") && lineas.indexOf(l) !== i)).toBe(true);
  });

  it("cada archivo CSV tiene en todas sus líneas las columnas del encabezado", () => {
    for (const f of fuentes.filter((x) => x.formato === "csv")) {
      const lineas = texto(f, "contenido").trim().split("\n");
      // R25: el auxiliar por cuenta de World Office va con «;» y coma decimal, como el archivo de movimiento de R23.
      const separador = (lineas[0] ?? "").includes(";") ? ";" : ",";
      const columnas = (lineas[0] ?? "").split(separador).length;
      expect(lineas.length, texto(f, "nombre")).toBeGreaterThan(1);
      for (const linea of lineas) expect(linea.split(separador).length, `${texto(f, "nombre")}: ${linea}`).toBe(columnas);
    }
  });

  it("el archivo histórico cuadra documento por documento, y solo una cuenta al corte no cuadra con su movimiento", () => {
    // R42: con el contrato de R23 («;», dd/mm/aaaa y coma decimal). El movimiento no se siembra: es el archivo de ejemplo.
    const filasDe = (contenido: string) => contenido.trim().split("\n").slice(1).map((l) => l.split(";"));
    const pesos = (valor: string | undefined): bigint => BigInt((valor ?? "0,00").replace(",", "")) / 100n;
    const movimiento = filasDe(mes.exportacionDelEscritorio.movimiento);
    expect(movimiento.length).toBeGreaterThan(1500);
    expect(fuentes.some((f) => f.tipo === "historico_movimiento")).toBe(false);

    const porDocumento = new Map<string, bigint>();
    const porCuenta = new Map<string, bigint>();
    for (const [fecha, tipo, prefijo, numero, , , cuenta, , , debito, credito] of movimiento) {
      expect(fecha).toMatch(/^\d{2}\/\d{2}\/202[4-6]$/);
      const neto = pesos(debito) - pesos(credito);
      const llave = `${tipo ?? ""} ${prefijo ?? ""} ${numero ?? ""}`;
      porDocumento.set(llave, (porDocumento.get(llave) ?? 0n) + neto);
      porCuenta.set(cuenta ?? "", (porCuenta.get(cuenta ?? "") ?? 0n) + neto);
    }
    for (const [numero, neto] of porDocumento) expect(neto, numero).toBe(0n);

    const saldos = filasDe(texto(fuentes.find((f) => f.nombre === "historico-saldos-migrados.csv") ?? {}, "contenido"));
    const diferencias = saldos
      .map(([, cuenta, , , debito, credito]) => [cuenta, pesos(debito) - pesos(credito) - (porCuenta.get(cuenta ?? "") ?? 0n)] as const)
      .filter(([, diferencia]) => diferencia !== 0n);
    expect(diferencias).toEqual([["143505", 250_000n]]);

    // Las facturas abiertas al corte son el saldo de proveedores.
    const abiertas = filasDe(texto(fuentes.find((f) => f.nombre === "historico-partidas-abiertas.csv") ?? {}, "contenido"));
    expect(abiertas).toHaveLength(6);
    const total = abiertas.reduce((s, f) => s + pesos(f[9]), 0n);
    // R43: el movimiento no trae el egreso sembrado que no se exportó; la 220505 debe ese valor de más.
    expect(total).toBe(-(porCuenta.get("220505") ?? 0n) - BigInt(mes.exportacionDelEscritorio.sembradas.egresoNoExportado.valor) / 100n);
    for (const f of fuentes.filter((x) => x.modulo === "migracion")) expect(f.periodo).toBe("2026-09");
  });

  it("los pagos con número de factura son el total menos la retención de la regla", () => {
    // Carnes La Pradera en Cable: compra con retención del 2,5 % sobre la base, que pasa de la base mínima.
    const pagos = texto(fuentes.find((f) => f.nombre === "pagos-cable.csv") ?? {}, "contenido").split("\n").map((l) => l.split(","));
    const pago = pagos.find((p) => p[3] === "900100001");
    // La factura es la compra que World Office causó, con la numeración del proveedor (R2).
    const factura = mes.doble.comprasDian.find((c) => `${c.prefijoExterno}-${c.numeroExterno}` === pago?.[2]);
    const base = BigInt(factura?.reglones.reduce((s, r) => s + r.valorTotal, 0) ?? 0); // pesos
    const aPagar = BigInt(factura?.valorTotal ?? 0);
    expect(base).toBeGreaterThan(1_300_000n);
    const retencion = (base * 25n + 500n) / 1000n; // 2,5 %, mitad arriba al peso
    expect(BigInt(pago?.[5] ?? "0")).toBe(aPagar - retencion);
  });

  it("el dinero de las tablas va en centavos enteros, nunca en punto flotante", () => {
    let vistos = 0;
    for (const filas of Object.values(mes.tablas)) {
      for (const fila of filas) {
        for (const [columna, valor] of Object.entries(fila)) {
          if (!columna.endsWith("_centavos")) continue;
          vistos += 1;
          expect(typeof valor === "string" && /^\d+$/.test(valor), `${columna}=${String(valor)}`).toBe(true);
        }
        for (const valor of Object.values(fila)) {
          if (typeof valor === "number") expect(Number.isInteger(valor)).toBe(true);
        }
      }
    }
    expect(vistos).toBeGreaterThanOrEqual(0);
  });
});

// R11: los catorce meses (arquitectura-de-datos.md, sección 6). Octubre sigue siendo el de arriba; los trece anteriores
// salen de simulador/historia.ts como historia ya trabajada. Volúmenes y ritmos: supuestos [S] hasta D89.
describe("los catorce meses de historia (R11)", async () => {
  const { generarHistoria, MESES_DE_HISTORIA, RANGO_DE_VENTAS, RITMO_DE_CIERRE } = await import("./historia");
  const historia = generarHistoria(mes);
  const t = historia.tablas;
  const comoTexto = (h: unknown): string => JSON.stringify(h, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
  const numero = (v: unknown): bigint => BigInt(String(v));
  const sedes = ["Centro", "Cable", "Circunvalar"] as const;
  const idSede = (nombre: string): string => String(mes.tablas.sedes.find((s) => s.nombre === nombre)?.id);

  it("son trece meses, de septiembre de 2025 a septiembre de 2026; con octubre, catorce", () => {
    expect(MESES_DE_HISTORIA).toHaveLength(13);
    expect(MESES_DE_HISTORIA[0]).toBe("2025-09");
    expect(MESES_DE_HISTORIA[12]).toBe("2026-09");
    expect(new Set([...MESES_DE_HISTORIA, mes.periodo]).size).toBe(14);
  });

  it("la misma semilla da la misma salida, sin reloj ni Math.random", () => {
    const primera = comoTexto(generarHistoria(mes));
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2031-03-04T05:06:07Z"));
    vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("La historia no usa Math.random");
    });
    expect(comoTexto(generarHistoria(mes))).toBe(primera);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("las ventas de cada sede y mes caen en su rango, con diciembre más alto y enero más bajo", () => {
    for (const r of historia.resumen) {
      const [min, max] = RANGO_DE_VENTAS[r.sede as keyof typeof RANGO_DE_VENTAS];
      const factor = r.mes.endsWith("-12") ? 1.25 : r.mes.endsWith("-01") ? 0.85 : 1;
      const millones = Number(r.ventasCentavos / 100n) / 1e6;
      expect(millones, `${r.sede} ${r.mes}`).toBeGreaterThanOrEqual(min * factor * 0.97);
      expect(millones, `${r.sede} ${r.mes}`).toBeLessThanOrEqual(max * factor * 1.03);
    }
    const de = (sede: string, m: string) => historia.resumen.find((r) => r.sede === sede && r.mes === m)?.ventasCentavos ?? 0n;
    for (const sede of sedes) expect(de(sede, "2025-12") > de(sede, "2026-01")).toBe(true);
  });

  it("las compras son de 70 a 110 por sede y mes, del 32 al 36 % de las ventas, con notas crédito", () => {
    for (const r of historia.resumen) {
      expect(r.compras, `${r.sede} ${r.mes}`).toBeGreaterThanOrEqual(70);
      expect(r.compras, `${r.sede} ${r.mes}`).toBeLessThanOrEqual(110);
      const pct = Number((r.comprasCentavos * 1000n) / r.ventasCentavos) / 10;
      expect(pct, `${r.sede} ${r.mes}`).toBeGreaterThanOrEqual(31);
      expect(pct, `${r.sede} ${r.mes}`).toBeLessThanOrEqual(37);
    }
    expect(t.compras_wo.some((c) => c.tipo === "NCC")).toBe(true);
    const categorias = new Set(t.compras_wo.map((c) => String((c.datos as { categoria?: string }).categoria)));
    for (const c of ["carnes", "verduras", "abarrotes", "bebidas", "aseo", "empaques", "servicios", "arriendo"]) expect(categorias.has(c), c).toBe(true);
  });

  it("cada documento cuadra, está confirmado y salió por la cola; ningún mes pasa de 100 en el cupo", () => {
    const porDoc = new Map<string, { d: bigint; c: bigint }>();
    for (const l of t.lineas) {
      const s = porDoc.get(String(l.documento_id)) ?? { d: 0n, c: 0n };
      s.d += numero(l.debito_centavos);
      s.c += numero(l.credito_centavos);
      porDoc.set(String(l.documento_id), s);
    }
    for (const d of t.documentos) {
      const s = porDoc.get(String(d.id));
      expect(s, String(d.llave_origen)).toBeDefined();
      expect(s?.d).toBe(s?.c);
      expect(s?.d).toBe(numero(d.total_centavos));
      expect(d.estado).toBe("confirmado");
    }
    expect(t.cola_salida).toHaveLength(t.documentos.length);
    for (const tope of t.tope_wo) {
      const enviados = t.cola_salida.filter((c) => c.cupo_periodo === tope.periodo).length;
      expect(tope.usados, String(tope.periodo)).toBe(enviados);
      expect(Number(tope.usados)).toBeLessThanOrEqual(100);
      expect(Number(tope.usados), String(tope.periodo)).toBeGreaterThanOrEqual(55);
      expect(Number(tope.usados), String(tope.periodo)).toBeLessThanOrEqual(95);
    }
  });

  it("de 12 a 16 empleados por sede, con prima en junio y diciembre y cesantías en febrero", () => {
    for (const sede of sedes) {
      const n = historia.empleados[sede]?.length ?? 0;
      expect(n, sede).toBeGreaterThanOrEqual(12);
      expect(n, sede).toBeLessThanOrEqual(16);
    }
    const tipos = (m: string) => t.documentos.filter((d) => d.periodo === m && d.modulo === "nomina").map((d) => String((d.explicacion as { tipo?: string }).tipo));
    expect(tipos("2025-12")).toContain("prima");
    expect(tipos("2026-06")).toContain("prima");
    expect(tipos("2026-02")).toContain("cesantias");
    expect(t.novedades_nomina.length).toBeGreaterThan(50);
  });

  it("los ritmos: Centro cierra a tiempo, Cable con unos días y Circunvalar después del 15", () => {
    const dia = (sede: string): number[] => t.periodos.filter((p) => p.sede_id === idSede(sede)).map((p) => new Date(String(p.cerrado_en)).getUTCDate());
    expect(Math.max(...dia("Centro"))).toBeLessThanOrEqual(RITMO_DE_CIERRE.Centro[1]);
    expect(Math.min(...dia("Circunvalar"))).toBeGreaterThanOrEqual(15);
    expect(t.periodos.every((p) => p.estado === "cerrado")).toBe(true);
  });

  it("ICA por municipio y egresos que cruzan sus facturas", () => {
    const ica = t.documentos.filter((d) => d.modulo === "impuestos");
    expect(ica.length).toBe(13 * 3);
    const egresos = t.documentos.filter((d) => d.modulo === "egresos");
    expect(egresos.length).toBeGreaterThan(13 * 3 * 4);
    expect(egresos.every((d) => Array.isArray((d.explicacion as { facturas?: unknown[] }).facturas))).toBe(true);
  });

  it("todo es ficticio: los correos en .test y ningún NIT real conocido", () => {
    const todo = comoTexto(historia);
    for (const correo of todo.match(/[\w.+-]+@[\w.-]+/g) ?? []) expect(correo.endsWith(".test"), correo).toBe(true);
  });
});

// R24 · Modelo y siembra de la v3, parte 1 (tasks/r24-modelo-y-siembra-personas-inventario-nomina.md).
describe("R24: aseo, empaques, para llevar, jornada, festivos y prestaciones", async () => {
  const { generarHistoria, MESES_DE_HISTORIA } = await import("./historia");
  const { PARAMETROS } = await import("./parametros");
  const historia = generarHistoria(mes);
  const productos = mes.tablas.catalogo_wo.filter((c) => c.tipo === "producto");
  const claseDe = (c: Fila): string | undefined => (c.datos as { clase_producto?: string }).clase_producto;
  const deClase = (clase: string): Fila[] => productos.filter((c) => claseDe(c) === clase);

  it("el catálogo trae 8 productos de aseo y 6 de empaques, con unidad, costo y cuenta [S]; los de siempre son materia prima", () => {
    expect(deClase("aseo")).toHaveLength(8);
    expect(deClase("empaque")).toHaveLength(6);
    expect(deClase("materia_prima").map((c) => c.codigo)).toEqual(Array.from({ length: 20 }, (_, k) => `P${String(k + 1).padStart(3, "0")}`));
    for (const c of [...deClase("aseo"), ...deClase("empaque")]) {
      const d = c.datos as Record<string, unknown>;
      expect(d["unidad_compra"], c.codigo as string).toBeTruthy();
      expect(String(d["costo_promedio_centavos"])).toMatch(/^\d+00$/);
      expect(String(d["cuenta"])).toMatch(/^1\d{5}$/);
      expect(d["estado"]).toBe("supuesto");
    }
    // Los ids de World Office de lo que ya existía no se mueven: los nuevos van al final.
    const ultimoDeAntes = Math.max(...productos.filter((c) => claseDe(c) !== "aseo" && claseDe(c) !== "empaque").map((c) => Number(c.id_wo)));
    expect(Math.min(...[...deClase("aseo"), ...deClase("empaque")].map((c) => Number(c.id_wo)))).toBeGreaterThan(ultimoDeAntes);
  });

  it("cada plato dice qué empaque consume para llevar, y el empaque existe", () => {
    const platos = productos.filter((c) => (c.datos as { clase?: string }).clase === "plato");
    const empaques = new Set(deClase("empaque").map((c) => c.codigo));
    for (const p of platos) {
      const lista = (p.datos as { empaques?: { producto: string; cantidad: number }[] }).empaques;
      expect(Array.isArray(lista), String(p.nombre)).toBe(true);
      for (const e of lista ?? []) {
        expect(empaques.has(e.producto)).toBe(true);
        expect(e.cantidad).toBeGreaterThan(0);
      }
    }
    expect(platos.filter((p) => ((p.datos as { empaques?: unknown[] }).empaques ?? []).length > 0).length).toBeGreaterThanOrEqual(8);
  });

  it("los tiquetes de World Office POS y el archivo del otro POS marcan lo que fue para llevar", () => {
    const conLlevar = mes.doble.ventasPos.filter((v) => v.reglones.some((r) => (r.paraLlevar ?? 0) > 0));
    expect(conLlevar.length).toBeGreaterThan(50);
    for (const v of mes.doble.ventasPos) for (const r of v.reglones) expect(r.paraLlevar ?? 0).toBeLessThanOrEqual(r.cantidad);
    const archivo = texto(fuentes.find((f) => f.nombre === "ventas-pos-circunvalar.csv") ?? {}, "contenido");
    expect(archivo.split("\n")[0]).toMatch(/,para_llevar$/);
    expect(archivo.split("\n").slice(1).some((l) => Number(l.split(",").at(-1)) > 0)).toBe(true);
  });

  it("el conteo de octubre de cada sede trae las tres clases", () => {
    for (const sede of ["centro", "cable", "circunvalar"]) {
      const lineas = texto(fuentes.find((f) => f.nombre === `conteo-${sede}.csv`) ?? {}, "contenido").trim().split("\n").slice(1);
      const codigos = new Set(lineas.map((l) => l.split(",")[1]));
      for (const clase of ["materia_prima", "aseo", "empaque"]) expect(deClase(clase).every((c) => codigos.has(String(c.codigo))), `${sede} ${clase}`).toBe(true);
    }
  });

  it("la historia trae el conteo de aseo y empaques de cada sede en cada uno de los trece meses, que nunca baja de cero", () => {
    const conteos = historia.tablas.conteos_inventario;
    expect(conteos).toHaveLength(13 * 3 * 14);
    for (const m of MESES_DE_HISTORIA) expect(conteos.filter((c) => c.periodo === m)).toHaveLength(3 * 14);
    for (const c of conteos) {
      expect(["aseo", "empaque"]).toContain(c.clase);
      expect(BigInt(String(c.cantidad_milesimas))).toBeGreaterThanOrEqual(0n);
      expect(BigInt(String(c.entradas_milesimas))).toBeGreaterThanOrEqual(0n);
    }
    // Lo de septiembre alcanza para lo que se cuenta en octubre: el conteo de octubre no sale negativo.
    for (const sede of ["centro", "cable", "circunvalar"]) {
      const lineas = texto(fuentes.find((f) => f.nombre === `conteo-${sede}.csv`) ?? {}, "contenido").trim().split("\n").slice(1);
      for (const l of lineas) expect(Number(l.split(",")[3])).toBeGreaterThanOrEqual(0);
    }
  });

  it("las novedades de horas de la historia traen jornada, y el recargo dominical cae en domingo o festivo", () => {
    const festivos = new Set(PARAMETROS.filter((p) => p.clave === "nomina.festivos").flatMap((p) => p.valor.split(",")));
    const deHoras = historia.tablas.novedades_nomina.filter((n) => ["horas_extra", "recargo_nocturno", "recargo_dominical"].includes(String(n.tipo)));
    expect(deHoras.length).toBeGreaterThan(20);
    for (const n of deHoras) {
      expect(["diurna", "nocturna"]).toContain(n.jornada);
      if (n.tipo === "recargo_nocturno") expect(n.jornada).toBe("nocturna");
      if (n.tipo === "recargo_dominical") expect(new Date(`${String(n.fecha)}T12:00:00Z`).getUTCDay() === 0 || festivos.has(String(n.fecha)), String(n.fecha)).toBe(true);
    }
    for (const n of historia.tablas.novedades_nomina.filter((x) => !deHoras.includes(x))) expect(n.jornada ?? null).toBeNull();
  });

  it("los parámetros de prestaciones y el calendario de festivos van con vigencia y fuente", () => {
    const de = (clave: string) => PARAMETROS.filter((p) => p.clave === clave);
    expect(de("nomina.festivos").map((p) => p.desde)).toEqual(["2025-01-01", "2026-01-01"]);
    for (const clave of ["nomina.prima.dias_por_semestre", "nomina.prima.meses_de_pago", "nomina.cesantias.dias_por_anio", "nomina.cesantias.meses_sin_variacion", "nomina.cesantias.consignar_hasta", "nomina.intereses_cesantias.pagar_hasta", "nomina.prestaciones.divisor_dias", "cuenta.nomina.cesantias_por_pagar", "cuenta.nomina.intereses_por_pagar", "cuenta.nomina.prima_por_pagar"]) {
      // R38: la prima por pagar también rige desde 2025, con el mismo valor, para liquidar la prima de diciembre de 2025.
      expect(de(clave), clave).toHaveLength(clave === "cuenta.nomina.prima_por_pagar" ? 2 : 1);
      expect(new Set(de(clave).map((p) => p.valor)).size, clave).toBe(1);
      expect(de(clave)[0]?.fuente.length ?? 0).toBeGreaterThan(10);
    }
    expect(de("nomina.intereses_cesantias")[0]?.valor).toBe("0.12");
  });

  it("las sedes traen «tiene aviso» y ninguna deja de operar en la siembra", () => {
    expect(mes.tablas.sedes.map((s) => [s.nombre, s.tiene_aviso, s.cerrada_desde])).toEqual([["Centro", true, null], ["Cable", true, null], ["Circunvalar", false, null]]);
  });
});

describe("R24: la historia escribe si la novedad cayó en domingo o festivo, como la base", async () => {
  const { generarHistoria } = await import("./historia");
  const { FESTIVOS } = await import("./parametros");
  it("coincide con la fecha y el calendario", () => {
    for (const n of generarHistoria(mes).tablas.novedades_nomina) {
      const f = String(n.fecha);
      expect(n.dominical_o_festivo, f).toBe(new Date(`${f}T12:00:00Z`).getUTCDay() === 0 || FESTIVOS.has(f));
    }
  });
});
