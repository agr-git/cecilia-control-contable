// R42 · El archivo histórico con el contrato de R23 (docs/migracion/formatos-world-office.md, «El contrato del archivo
// de carga»): CSV con «;», fechas dd/mm/aaaa y coma decimal. Lectura determinista: lo que no cumple se rechaza diciendo
// por qué; un documento descuadrado no se guarda (prohibición 3). Función pura sobre archivos pequeños escritos aquí y
// sobre la exportación ficticia que siembra el simulador.
import { describe, expect, it } from "vitest";
import { generarMes } from "../simulador/index";
import { CUENTA_DESCUADRADA, CUENTA_RECLASIFICADA } from "../simulador/historico";
import { centavos, dePesos } from "./dinero";
import {
  busquedaDe, controlDeSaldos, cuadreContraLaNube, numeracionDe, saldosPorCuentaYTercero, documentosParaGuardar, leerMovimiento, leerPartidas, leerSaldos, partidasParaMotor,
  resumenDeCarga, sumaPorCuenta, COLUMNAS_OBLIGATORIAS_MOVIMIENTO,
} from "./historico";

const ENCABEZADO = "fecha;tipo_documento;prefijo;numero;tercero_nit;tercero_nombre;cuenta;centro_costo;detalle;debito;credito;documento_cruce;documento_externo;vencimiento;anulado";
const archivo = (...filas: string[]): string => [ENCABEZADO, ...filas].join("\n") + "\n";
const COMPRA = [
  "10/05/2024;FC;;1001;900100001;Carnes La Pradera S.A.S.;143505;CC-01;Compra de carne;150000,50;0;;LP-91;09/06/2024;0",
  "10/05/2024;FC;;1001;900100001;Carnes La Pradera S.A.S.;220505;CC-01;Compra de carne;0;150000,50;;LP-91;09/06/2024;0",
];
const PAGO = [
  "28/05/2024;CE;;501;900100001;Carnes La Pradera S.A.S.;220505;CC-01;Pago de LP-91;150000,50;0;FC 1001;;;0",
  "28/05/2024;CE;;501;;;111005;CC-01;Pago de LP-91;0;150000,50;;;;0",
];

const mes = generarMes();
const contenido = (tipo: string): string => String(mes.tablas.fuentes.find((f) => f.modulo === "migracion" && f.tipo === tipo)?.contenido ?? "");
const sedes = mes.tablas.sedes.map((s) => ({ id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo) }));

describe("la lectura del movimiento con el contrato de R23", () => {
  it("lee documentos enteros con sus renglones, en centavos, con la fecha en AAAA-MM-DD", () => {
    const leido = leerMovimiento(archivo(...COMPRA, ...PAGO));
    if (!leido.legible) throw new Error(leido.motivo);
    expect(leido.rechazados).toEqual([]);
    expect(leido.renglones).toBe(4);
    expect(leido.documentos).toHaveLength(2);
    const [compra, pago] = leido.documentos;
    expect(compra).toMatchObject({ tipo_documento: "FC", prefijo: "", numero: "1001", fecha: "2024-05-10", tercero_nit: "900100001", tercero_nombre: "Carnes La Pradera S.A.S.", centro_costo: "CC-01", documento_externo: "LP-91", anulado: false });
    expect(compra?.renglones[0]).toMatchObject({ orden: 1, cuenta: "143505", debito: dePesos(150_000n) + 50n, credito: 0n, vencimiento: "2024-06-09" });
    expect(pago?.renglones[0]?.documento_cruce).toBe("FC 1001");
    // El renglón sin tercero no le quita el tercero al documento.
    expect(pago?.tercero_nit).toBe("900100001");
    expect(pago?.renglones[1]?.tercero_nit).toBe("");
  });

  it("un archivo al que le falta una columna obligatoria se rechaza entero, diciendo cuál", () => {
    const sinCuenta = ENCABEZADO.replace(";cuenta;", ";");
    const leido = leerMovimiento([sinCuenta, "10/05/2024;FC;;1001;900100001;Carnes;CC-01;x;1;0;;;;0"].join("\n"));
    expect(leido.legible).toBe(false);
    if (leido.legible) return;
    expect(leido.motivo).toContain("falta la columna cuenta");
    // Las columnas de B9 tampoco son el contrato: dice todas las que faltan.
    const deB9 = leerMovimiento("fecha,tipo_documento,numero,sede,cuenta,tercero,descripcion,debito,credito\n2026-01-01,CC,SI-1,,111005,,x,1,0\n");
    expect(deB9.legible).toBe(false);
    if (!deB9.legible) expect(deB9.motivo).toMatch(/faltan las columnas/);
    expect(COLUMNAS_OBLIGATORIAS_MOVIMIENTO).toEqual(["fecha", "tipo_documento", "numero", "cuenta", "debito", "credito"]);
  });

  it("las columnas que el contrato dice opcionales pueden faltar; las que sobran se dicen y no se leen", () => {
    const corto = ["fecha;tipo_documento;numero;cuenta;debito;credito;sucursal", "01/02/2025;NC;7;111005;10;0;x", "01/02/2025;NC;7;311505;0;10;x"].join("\n");
    const leido = leerMovimiento(corto);
    if (!leido.legible) throw new Error(leido.motivo);
    expect(leido.documentos).toHaveLength(1);
    expect(leido.ignoradas).toEqual(["sucursal"]);
  });

  it("un documento descuadrado se rechaza entero, con sus débitos y créditos; los demás entran (prohibición 3)", () => {
    const descuadrado = ["15/05/2024;NC;;77;;;111005;;Ajuste;100,00;0;;;;0", "15/05/2024;NC;;77;;;311505;;Ajuste;0;90,00;;;;0"];
    const leido = leerMovimiento(archivo(...COMPRA, ...descuadrado));
    if (!leido.legible) throw new Error(leido.motivo);
    expect(leido.documentos.map((d) => d.numero)).toEqual(["1001"]);
    expect(leido.rechazados).toEqual([{ documento: "NC 77", filas: [4, 5], motivo: "débitos $ 100 y créditos $ 90 no son iguales" }]);
  });

  it("rechaza el documento con una fecha que no es dd/mm/aaaa, un valor con más de dos decimales, un NIT con dígito de verificación o una cuenta que no es del PUC", () => {
    const casos: [string, RegExp][] = [
      ["2024-05-10;NC;;1;;;111005;;x;1;0;;;;0", /fecha .*dd\/mm\/aaaa/],
      ["31/02/2024;NC;;1;;;111005;;x;1;0;;;;0", /fecha/],
      ["10/05/2024;NC;;1;;;111005;;x;1,005;0;;;;0", /más de dos decimales/],
      ["10/05/2024;NC;;1;900100001-7;;111005;;x;1;0;;;;0", /NIT .*sin dígito de verificación/],
      ["10/05/2024;NC;;1;;;Caja;;x;1;0;;;;0", /cuenta/],
      ["10/05/2024;NC;;1;;;111005;;x;1;1;;;;0", /débito y crédito a la vez/],
      ["10/05/2024;NC;;1;;;111005;;x;-1;0;;;;0", /débito/],
      ["10/05/2024;NC;;1;;;111005;;x;1;0;;;;si", /anulado/],
    ];
    for (const [fila, motivo] of casos) {
      const leido = leerMovimiento(archivo(fila, "10/05/2024;NC;;1;;;311505;;x;0;1;;;;0"));
      if (!leido.legible) throw new Error(leido.motivo);
      expect(leido.documentos, fila).toEqual([]);
      expect(leido.rechazados[0]?.motivo, fila).toMatch(motivo);
      expect(leido.rechazados[0]?.filas, fila).toContain(2);
    }
    // Sin número de documento no hay llave: se rechaza la fila.
    const sinNumero = leerMovimiento(archivo("10/05/2024;NC;;;;;111005;;x;1;0;;;;0"));
    if (sinNumero.legible) expect(sinNumero.rechazados).toEqual([{ documento: "fila 2", filas: [2], motivo: "no trae tipo_documento o numero" }]);
  });

  it("el mismo documento con dos fechas se rechaza; con prefijo distinto son dos documentos", () => {
    const dosFechas = leerMovimiento(archivo("10/05/2024;NC;;5;;;111005;;x;1;0;;;;0", "11/05/2024;NC;;5;;;311505;;x;0;1;;;;0"));
    if (dosFechas.legible) expect(dosFechas.rechazados[0]?.motivo).toMatch(/dos fechas/);
    const dosPrefijos = leerMovimiento(archivo("10/05/2024;NC;A;5;;;111005;;x;1;0;;;;0", "10/05/2024;NC;A;5;;;311505;;x;0;1;;;;0", "10/05/2024;NC;B;5;;;111005;;x;2;0;;;;0", "10/05/2024;NC;B;5;;;311505;;x;0;2;;;;0"));
    if (dosPrefijos.legible) expect(dosPrefijos.documentos.map((d) => `${d.prefijo} ${d.numero}`)).toEqual(["A 5", "B 5"]);
  });

  it("lee el separador de miles con punto, las comillas y el anulado", () => {
    const leido = leerMovimiento(archivo('10/05/2024;NC;;9;;;111005;;"Ajuste; con punto y coma";1.250.000,00;0;;;;-1', "10/05/2024;NC;;9;;;311505;;x;0;1250000;;;;-1"));
    if (!leido.legible) throw new Error(leido.motivo);
    expect(leido.documentos[0]?.anulado).toBe(true);
    expect(leido.documentos[0]?.renglones[0]?.detalle).toBe("Ajuste; con punto y coma");
    expect(leido.documentos[0]?.renglones[0]?.debito).toBe(dePesos(1_250_000n));
  });

  it("el resumen dice cuántos documentos, de qué años y cuáles se rechazaron", () => {
    const descuadrado = ["15/05/2026;NC;;77;;;111005;;Ajuste;100;0;;;;0", "15/05/2026;NC;;77;;;311505;;Ajuste;0;90;;;;0"];
    const leido = leerMovimiento(archivo(...COMPRA, ...PAGO, ...descuadrado));
    expect(resumenDeCarga(leido)).toBe("2 documentos de 2024; 1 con problemas no entra: NC 77 (filas 6 y 7), débitos $ 100 y créditos $ 90 no son iguales.");
    expect(resumenDeCarga(leerMovimiento(archivo(...COMPRA, "10/01/2026;NC;;1;;;111005;;x;1;0;;;;0", "10/01/2026;NC;;1;;;311505;;x;0;1;;;;0")))).toBe("2 documentos de 2024 a 2026, ninguno con problemas.");
  });
});

describe("la exportación ficticia del simulador, con el contrato de R23", () => {
  const leido = leerMovimiento(mes.exportacionDelEscritorio.movimiento);
  if (!leido.legible) throw new Error(leido.motivo);

  it("trae de enero de 2024 a septiembre de 2026, sin rechazos y sin pasar de 20.000 renglones", () => {
    expect(leido.rechazados).toEqual([]);
    expect(leido.renglones).toBeGreaterThan(1500);
    expect(leido.renglones).toBeLessThanOrEqual(20_000);
    const fechas = leido.documentos.map((d) => d.fecha).sort();
    expect(fechas[0]).toBe("2024-01-01");
    expect(fechas.at(-1)).toBe("2026-09-30");
    // Un proveedor tiene compras y pagos en 2024 (B122).
    const carnes2024 = leido.documentos.filter((d) => d.tercero_nit === "900100001" && d.fecha.startsWith("2024"));
    expect(new Set(carnes2024.map((d) => d.tipo_documento))).toEqual(new Set(["FC", "CE"]));
    // La compra lleva la factura del proveedor; el pago, lo que cruza.
    const compra = carnes2024.find((d) => d.tipo_documento === "FC");
    expect(compra?.documento_externo).toMatch(/^LP-/);
    expect(carnes2024.find((d) => d.tipo_documento === "CE")?.renglones.some((r) => /^FC /.test(r.documento_cruce))).toBe(true);
  });

  it("cada documento va a su sede por el centro de costo; el que no tiene, a ninguna", () => {
    const filas = documentosParaGuardar(leido.documentos, sedes);
    const centro = sedes.find((s) => s.nombre === "Centro")?.id;
    expect(filas.find((d) => d.centro_costo === "CC-01")?.sede_id).toBe(centro);
    expect(filas.find((d) => d.centro_costo === null)?.sede_id).toBeNull();
    expect(filas.every((d) => d.renglones.every((r) => r.debito_centavos === "0" || r.credito_centavos === "0"))).toBe(true);
  });

  it("el control de saldos encuentra la diferencia sembrada, y solo esa", () => {
    const saldos = leerSaldos(contenido("historico_saldos"));
    if (!saldos.legible) throw new Error(saldos.motivo);
    const control = controlDeSaldos(sumaPorCuenta(leido.documentos), saldos.saldos);
    expect(control.filter((c) => !c.cuadra).map((c) => [c.cuenta, c.diferencia])).toEqual([[CUENTA_DESCUADRADA, dePesos(250_000n)]]);
    expect(control.length).toBe(new Set(leido.documentos.flatMap((d) => d.renglones.map((r) => r.cuenta))).size);
    // Una cuenta con movimiento y sin saldo migrado también es diferencia.
    const sinNomina = controlDeSaldos(sumaPorCuenta(leido.documentos), saldos.saldos.filter((s) => s.cuenta !== "510506"));
    expect(sinNomina.find((c) => c.cuenta === "510506")).toMatchObject({ cuadra: false, migrado: 0n });
  });

  it("un anulado se ve pero no suma en el control", () => {
    const anulado = leerMovimiento(archivo("10/05/2024;NC;;9;;;111005;;x;5;0;;;;-1", "10/05/2024;NC;;9;;;311505;;x;0;5;;;;-1"));
    if (anulado.legible) expect(sumaPorCuenta(anulado.documentos)).toEqual(new Map());
  });

  it("las partidas abiertas llegan al motor con la sede de su centro de costo y la factura del proveedor", () => {
    const partidas = leerPartidas(contenido("historico_partidas_abiertas"));
    if (!partidas.legible) throw new Error(partidas.motivo);
    expect(partidas.partidas).toHaveLength(6);
    const paraMotor = partidasParaMotor(partidas.partidas, sedes);
    expect(paraMotor).toHaveLength(6);
    const centro = sedes.find((s) => s.nombre === "Centro")?.id;
    const carnes = paraMotor.find((p) => p.sede_id === centro && p.nit === "900100001");
    expect(carnes).toMatchObject({ fecha: expect.stringMatching(/^2026-09-/), numero: expect.stringMatching(/^LP-/), llave: `partida:900100001:${carnes?.numero ?? ""}` });
    expect((carnes?.valor ?? 0n) > 0n).toBe(true);
    // Una partida de un centro de costo que la plataforma no conoce no se inventa una sede.
    expect(partidasParaMotor(partidas.partidas, sedes.filter((s) => s.nombre !== "Cable"))).toHaveLength(4);
    // Las partidas suman lo que se le debe a proveedores en el movimiento, más el egreso que no se exportó (R43: el
    // movimiento no trae ese pago, así que la 220505 debe ese valor de más).
    const total = partidas.partidas.reduce((s, p) => s + p.saldo, 0n);
    expect(total).toBe(-(sumaPorCuenta(leido.documentos).get("220505") ?? 0n) - BigInt(mes.exportacionDelEscritorio.sembradas.egresoNoExportado.valor));
  });

  it("un archivo de saldos o de partidas con otras columnas se rechaza diciendo cuál falta", () => {
    const saldos = leerSaldos("esto;no;es\n1;2;3\n");
    expect(saldos.legible).toBe(false);
    if (!saldos.legible) expect(saldos.motivo).toMatch(/fecha_corte/);
    const partidas = leerPartidas("tercero_nit;numero\n1;2\n");
    if (!partidas.legible) expect(partidas.motivo).toMatch(/faltan las columnas tipo_documento, fecha, vencimiento, saldo/);
    expect(partidas.legible).toBe(false);
  });
});

describe("la búsqueda", () => {
  it("lee tercero (NIT o nombre), documento (tipo y número), fechas y sede de la dirección, y descarta lo que no sirve", () => {
    expect(busquedaDe({ tercero: " 900100001 ", desde: "2024-01-01", hasta: "2024-12-31" })).toEqual({ nit: "900100001", desde: "2024-01-01", hasta: "2024-12-31" });
    expect(busquedaDe({ tercero: "Pradera" })).toEqual({ nombre: "Pradera" });
    expect(busquedaDe({ documento: "fc 1001" })).toEqual({ tipo: "FC", numero: "1001" });
    expect(busquedaDe({ documento: "1001" })).toEqual({ numero: "1001" });
    expect(busquedaDe({ documento: "CE CE 12" })).toEqual({ tipo: "CE", prefijo: "CE", numero: "12" });
    expect(busquedaDe({ sede: "00000000-0000-4000-8000-000000000001" })).toEqual({ sede: "00000000-0000-4000-8000-000000000001" });
    expect(busquedaDe({ sede: "Centro", desde: "ayer", tercero: "%" })).toEqual({});
    expect(busquedaDe({})).toEqual({});
  });
});

// R43 · El cuadre contra los saldos iniciales de la nube: por cuenta y tercero, el saldo del histórico contra el saldo
// inicial de World Office Cloud; por tipo y mes, el número de documentos y los huecos de la numeración. Cada diferencia
// con su razón probable. La exportación de prueba trae tres sembradas (simulador/historico.ts) y ninguna más.
describe("el cuadre contra los saldos iniciales de la nube (R43)", () => {
  const leido = leerMovimiento(mes.exportacionDelEscritorio.movimiento);
  if (!leido.legible) throw new Error(leido.motivo);
  const h = mes.exportacionDelEscritorio;
  const nube = leerSaldos(h.saldosNube);
  if (!nube.legible) throw new Error(nube.motivo);
  const nombres = new Map(leido.documentos.flatMap((d) => d.renglones.map((r) => [r.tercero_nit, r.tercero_nombre] as const)));
  const cuadre = cuadreContraLaNube(saldosPorCuentaYTercero(leido.documentos), nube.saldos, numeracionDe(leido.documentos), nombres);

  it("encuentra las tres diferencias sembradas y ninguna más", () => {
    expect(cuadre.corte).toBe("2026-09-30");
    expect(cuadre.cuadra).toBe(false);
    expect(cuadre.diferencias.map((d) => d.clase).sort()).toEqual(["cuenta_reclasificada", "documento_que_falta", "tercero_con_otro_nit"]);
  });

  it("el documento que falta: el hueco en la numeración de los egresos, y las dos cuentas que mueve", () => {
    const { egresoNoExportado } = h.sembradas;
    const d = cuadre.diferencias.find((x) => x.clase === "documento_que_falta");
    expect(d?.huecos).toEqual([expect.objectContaining({ tipo_documento: "CE", prefijo: "", numero: egresoNoExportado.numero })]);
    expect(d?.titulo).toContain(`CE ${egresoNoExportado.numero}`);
    expect(d?.razon).toMatch(/no vino en la exportación/);
    expect(d?.filas.map((f) => [f.cuenta, f.tercero_nit, f.diferencia]).sort()).toEqual([
      ["111005", "", -BigInt(egresoNoExportado.valor)],
      ["220505", egresoNoExportado.nit, BigInt(egresoNoExportado.valor)],
    ].sort());
  });

  it("el tercero con otro NIT: los mismos saldos, con el dígito de verificación pegado al NIT", () => {
    const { terceroConOtroNit } = h.sembradas;
    const d = cuadre.diferencias.find((x) => x.clase === "tercero_con_otro_nit");
    expect(d?.titulo).toContain(terceroConOtroNit.nombre);
    expect(d?.titulo).toContain(terceroConOtroNit.nitEnLaNube);
    expect(d?.razon).toMatch(/dígito de verificación/);
    expect(new Set(d?.filas.map((f) => f.cuenta))).toEqual(new Set(["143510", "220505"]));
    expect(d?.filas.reduce((s, f) => s + f.diferencia, 0n)).toBe(0n);
  });

  it("la cuenta reclasificada: el mismo saldo en otra cuenta", () => {
    const d = cuadre.diferencias.find((x) => x.clase === "cuenta_reclasificada");
    expect(d?.titulo).toContain(`${CUENTA_RECLASIFICADA.de}`);
    expect(d?.titulo).toContain(`${CUENTA_RECLASIFICADA.a}`);
    expect(d?.filas.map((f) => f.cuenta).sort()).toEqual([CUENTA_RECLASIFICADA.de, CUENTA_RECLASIFICADA.a].sort());
  });

  it("cuenta los documentos por tipo y mes; solo los egresos tienen un hueco", () => {
    const ce = cuadre.conteo.find((c) => c.tipo_documento === "CE");
    expect(ce?.huecos).toHaveLength(1);
    expect(cuadre.conteo.filter((c) => c.huecos.length > 0).map((c) => c.tipo_documento)).toEqual(["CE"]);
    expect(cuadre.conteo.reduce((s, c) => s + c.total, 0)).toBe(leido.documentos.length);
    const fc = cuadre.conteo.find((c) => c.tipo_documento === "FC");
    expect(fc?.meses).toHaveLength(33); // de enero de 2024 a septiembre de 2026
    expect(fc?.meses[0]).toEqual({ mes: "2024-01", documentos: 9 }); // tres proveedores en tres sedes
    // Cada tipo dice si su numeración se revisó: las ventas llevan letras en el número y no se revisan.
    expect(Object.fromEntries(cuadre.conteo.map((c) => [`${c.tipo_documento} ${c.prefijo}`.trim(), c.numeracion]))).toMatchObject({ CE: "con_huecos", FC: "seguida", "FV CEN": "no_numerica", "NC SI": "seguida" });
    const n = (numeros: string[]) => cuadreContraLaNube([], [], [{ tipo_documento: "RC", prefijo: "", mes: "2025-01", numeros }]).conteo[0];
    expect(n(["7"])?.numeracion).toBe("un_documento");
    const muchos = n(["1", "100"]);
    expect(muchos).toMatchObject({ numeracion: "muchos_huecos", huecos: [] });
  });

  it("un par con saldo cero en un lado no se confunde con uno que no está", () => {
    const r = cuadreContraLaNube([{ cuenta: "220505", tercero_nit: "1", saldo: centavos(0n) }, { cuenta: "111005", tercero_nit: "", saldo: centavos(5n) }], [{ corte: "2026-09-30", cuenta: "111005", tercero_nit: "", centro_costo: "", saldo: centavos(5n) }], []);
    expect(r).toMatchObject({ comparadas: 1, cuadra: true });
    const d = cuadreContraLaNube([{ cuenta: "111005", tercero_nit: "", saldo: centavos(0n) }], [{ corte: "2026-09-30", cuenta: "111005", tercero_nit: "", centro_costo: "", saldo: centavos(5n) }], []).diferencias[0]?.filas[0];
    expect(d).toMatchObject({ enHistorico: true, enNube: true, historico: 0n });
  });

  it("con la nube igual al histórico, cuadra; sin la nube, no hay cuadre que hacer", () => {
    const iguales = saldosPorCuentaYTercero(leido.documentos).map((s) => ({ corte: "2026-09-30", cuenta: s.cuenta, tercero_nit: s.tercero_nit, centro_costo: "", saldo: s.saldo }));
    const numeracion = numeracionDe(leido.documentos).filter((n) => n.tipo_documento !== "CE");
    const limpio = cuadreContraLaNube(saldosPorCuentaYTercero(leido.documentos), iguales, numeracion);
    expect(limpio).toMatchObject({ cuadra: true, diferencias: [] });
    expect(cuadreContraLaNube(saldosPorCuentaYTercero(leido.documentos), [], numeracion).corte).toBeNull();
  });

  it("una diferencia que no se parece a ninguna de las tres queda sin explicar, a la vista", () => {
    const historico = [{ cuenta: "111005", tercero_nit: "", saldo: centavos(1000n) }, { cuenta: "311505", tercero_nit: "", saldo: centavos(-1000n) }];
    const nubeRara = [{ corte: "2026-09-30", cuenta: "111005", tercero_nit: "", centro_costo: "", saldo: centavos(900n) }, { corte: "2026-09-30", cuenta: "311505", tercero_nit: "", centro_costo: "", saldo: centavos(-900n) }];
    const r = cuadreContraLaNube(historico, nubeRara, []);
    expect(r.diferencias.map((d) => d.clase)).toEqual(["sin_explicar"]);
    expect(r.diferencias[0]?.filas).toHaveLength(2);
  });

  it("la lectura salta las líneas de comentario antes del encabezado", () => {
    const conComentario = `# Exportación de prueba, ficticia\n${archivo(...COMPRA)}`;
    const r = leerMovimiento(conComentario);
    expect(r.legible && r.documentos.length).toBe(1);
  });
});
