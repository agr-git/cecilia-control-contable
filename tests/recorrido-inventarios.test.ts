// Criterio de hecho de B5, por las pantallas: en la pantalla genérica de módulo, el faltante sembrado aparece en
// «necesita atención» en su sede y su ingrediente, la sugerencia de compra se ve por sede, y un ajuste de
// inventario recorre la bandeja y la cola hasta quedar en World Office (el servidor doble de la misma aplicación).
// Recorre la aplicación levantada como un navegador sin JavaScript.
//   ENTORNO=pruebas pnpm recorrido http://localhost:3001
// Necesita la base recién sembrada y la deja como la encontró. Sin URL_APP queda saltada.
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirBase, type Base } from "../scripts/_base";
import { generarMes } from "../simulador/index";
import { conteosDeLaEmpresa, limpiarDesde } from "./_limpieza";
import { Navegador, URL_APP, visible } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

describe.skipIf(!activa)("recorrido de inventarios y planeación por la pantalla genérica (hecho cuando 2 a 4)", () => {
  const mes = generarMes();
  const empresa = mes.empresaId;
  const CENTRO = String(mes.tablas.sedes.find((s) => s.nombre === "Centro")?.id ?? "");
  const archivos = mes.tablas.fuentes.filter((f) => f.modulo === "inventarios").map((f) => String(f.nombre));
  const contador = new Navegador();
  let sql: Base;
  let inicio = "";
  let antes: Record<string, number> = {};
  let ajustes = 0;

  const ver = async (navegador: Navegador, ruta: string): Promise<string> => visible((await navegador.pedir(ruta)).html);

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    const [previos] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa}`;
    if ((previos?.n ?? 0) > 0) throw new Error("La base ya tiene documentos. Este recorrido parte del mes recién sembrado: ENTORNO=pruebas pnpm sembrar");
    antes = await conteosDeLaEmpresa(sql, empresa);
    const [reloj] = await sql<{ ahora: string }[]>`select now()::text as ahora`;
    inicio = reloj?.ahora ?? "";
    // R19 (DR-20): el contador entra a su inicio.
    expect((await contador.ingresar("Hernán Ospina")).destino).toBe("/inicio");
  }, 120_000);

  afterAll(async () => {
    if (!sql) return;
    try {
      await limpiarDesde(sql, empresa, inicio);
      if (inicio) expect(await conteosDeLaEmpresa(sql, empresa)).toEqual(antes);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }, 120_000);

  // R6: las ventas de Centro y Cable no son un archivo de la sede: «Procesar» las lee de World Office POS y deja su
  // archivo de ventas por plato. Antes de procesar hay once; después, trece.
  it("inventarios muestra sus once archivos, lee las ventas de World Office POS al procesar, y el faltante de carne de Cable queda en «necesita atención»", async () => {
    expect(archivos).toHaveLength(11);
    const fuentes = await ver(contador, "/modulos/inventarios?pestana=fuentes");
    expect(fuentes).toContain("Inventarios");
    for (const archivo of archivos) expect(fuentes).toContain(archivo);
    expect(fuentes).toContain("Procesar 11 archivos pendientes");

    const procesado = await contador.oprimir("/modulos/inventarios?pestana=fuentes", "Procesar");
    expect(procesado.parametros.get("error")).toBeNull();
    expect(procesado.parametros.get("aviso")).toMatch(/ventas nuevas del punto de venta/);
    const despues = await ver(contador, "/modulos/inventarios?pestana=fuentes");
    for (const sede of ["Centro", "Cable"]) expect(despues).toContain(`Ventas de World Office POS · ${sede}`);
    const [docs] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'inventarios' and tipo_documento = 'AI' and estado = 'en_revision'`;
    ajustes = docs?.n ?? 0;
    // R35: el ajuste va agrupado por sede y conteo: a lo sumo uno de faltantes y uno de sobrantes por sede (tres sedes).
    expect(ajustes).toBeGreaterThanOrEqual(3);
    expect(ajustes).toBeLessThanOrEqual(6);
    const porSede = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'inventarios' and tipo_documento = 'AI' and estado = 'en_revision' group by sede_id`;
    expect(porSede.every((x) => x.n <= 2)).toBe(true);
    expect(procesado.parametros.get("aviso")).toContain(`${ajustes} quedaron por revisar y 4 necesitan atención`);
    // R8: Centro y Cable venden con World Office POS: su conteo se compara contra la existencia que da World Office.
    expect(procesado.parametros.get("aviso")).toContain("Conteo físico contra la existencia de World Office: quedó para 2 sedes");
    expect(procesado.parametros.get("aviso")).toContain("Inventario teórico contra conteo físico: quedó para 1 sede");

    const atencion = await ver(contador, "/modulos/inventarios?pestana=atencion");
    expect(atencion).toContain("4 casos necesitan atención.");
    expect(atencion.match(/Qué sigue:/g)).toHaveLength(4);
    // La tarjeta del faltante: su motivo, su archivo, su sede y su ingrediente, con la cantidad y el valor.
    const desde = atencion.indexOf("Diferencia fuera de tolerancia conteo-cable.csv");
    expect(desde).toBeGreaterThan(-1);
    const faltante = atencion.slice(desde, atencion.indexOf("Qué sigue:", desde));
    expect(faltante).toContain("Sede Cable");
    expect(faltante).toContain("Carne de res (P001)");
    expect(faltante).toMatch(/Faltan 1[78](,\d+)? kg/);
    expect(faltante).toMatch(/\$ 5\d\d\.\d{3}/);
    // R56: el motivo sale en la fila del caso y en el título de su panel.
    expect(atencion.match(/Diferencia fuera de tolerancia/g)).toHaveLength(2);
    // El plato sin receta, una vez por sede.
    expect(atencion.match(/Receta sin ingrediente/g)).toHaveLength(6); // R56: tres casos, cada uno en su fila y en su panel
    expect(atencion).toContain("Postre de la casa");
  }, 300_000);

  it("inventarios: los ajustes quedan por revisar y la comparación completa se ve por sede", async () => {
    const porRevisar = await ver(contador, "/modulos/inventarios?pestana=revisar");
    // R57: con diferencia en alguna clase, el veredicto lo dice («N reportes con diferencia.») en lugar de «3 reportes.».
    expect(porRevisar).toMatch(new RegExp(`${ajustes} ${ajustes === 1 ? "documento" : "documentos"} por revisar\\. (3 reportes|\\d+ reportes? con diferencia)\\.`));
    expect(porRevisar).toContain("Ajuste de inventario");
    for (const sede of ["Cable", "Centro"]) expect(porRevisar).toContain(`Conteo físico contra la existencia de World Office · Sede ${sede}`);
    expect(porRevisar).toContain("Inventario teórico contra conteo físico · Sede Circunvalar");
    for (const columna of ["Existencia inicial", "Existencia en World Office", "Consumo teórico", "Conteo físico", "Diferencia", "Resultado"]) expect(porRevisar).toContain(columna);
    expect(porRevisar.match(/Fuera de tolerancia: necesita atención/g)).toHaveLength(1);
    const fuentes = await ver(contador, "/modulos/inventarios?pestana=fuentes");
    expect(fuentes).toContain("Todo lo cargado ya se procesó.");
  }, 240_000);

  it("planeación: la sugerencia de compra se calcula con los archivos de inventarios y se ve por sede, con la cuenta a la vista", async () => {
    const fuentes = await ver(contador, "/modulos/planeacion?pestana=fuentes");
    expect(fuentes).toContain("Planeación de compras");
    expect(fuentes).toContain("Este módulo no recibe archivos propios");
    expect(fuentes).not.toContain("Cargar un archivo");

    const calculado = await contador.oprimir("/modulos/planeacion?pestana=fuentes", "Calcular con los archivos de Inventarios");
    expect(calculado.parametros.get("error")).toBeNull();
    expect(calculado.parametros.get("aviso")).toContain("Sugerencia de compra de la semana: quedó para 3 sedes");
    expect(calculado.parametros.get("pestana")).toBe("revisar");

    const sugerencia = await ver(contador, "/modulos/planeacion?pestana=revisar");
    // R57: el veredicto de Planeación dice a cuántos proveedores pedir y el total (nucleo/resultado-de-reporte.ts).
    expect(sugerencia).toMatch(/Pedir a \d+ proveedor(es)?\. Total estimado: \$ [\d.]+\./);
    for (const sede of ["Cable", "Centro", "Circunvalar"]) expect(sugerencia).toContain(`Sugerencia de compra de la semana · Sede ${sede}`);
    // R36: agrupada por proveedor; la columna es «Producto» (lleva también aseo y empaques), antes «Ingrediente».
    for (const texto of ["Producto", "Comprar", "Costo estimado", "Carne de res (P001)", "días de cobertura", "más el mínimo de 2 días", "hacia arriba", "No es un asiento ni sale hacia World Office"]) expect(sugerencia).toContain(texto);
    for (const texto of ["Carnes La Pradera S.A.S.", "Empaques Andinos S.A.S.", "Caja para llevar (E001)", "total estimado", "Copiar el pedido"]) expect(sugerencia).toContain(texto);
    expect(sugerencia).not.toContain("Ajuste de inventario");

    const atencion = await ver(contador, "/modulos/planeacion?pestana=atencion");
    expect(atencion).toContain("3 casos necesitan atención.");
    expect(atencion.match(/Receta sin ingrediente/g)).toHaveLength(6); // R56: tres casos, cada uno en su fila y en su panel
    expect(atencion).toContain("Archivos de Inventarios");

    // No es un asiento: nada de planeación llega a la bandeja, y los archivos de inventarios siguen como estaban.
    const [docs] = await sql<{ n: number }[]>`select count(*)::int as n from documentos where empresa_id = ${empresa} and modulo = 'planeacion'`;
    expect(docs?.n).toBe(0);
    const [pendientes] = await sql<{ n: number }[]>`select count(*)::int as n from fuentes where empresa_id = ${empresa} and modulo = 'inventarios' and estado = 'pendiente'`;
    expect(pendientes?.n).toBe(0);
  }, 300_000);

  it("un ajuste de inventario recorre la bandeja y la cola hasta quedar en World Office, y dice por qué quedó así", async () => {
    const bandeja = await ver(contador, "/bandeja");
    expect(bandeja).toContain("Ajuste de inventario → cuentas de los parámetros");

    // Un faltante: sale como salida de almacén (R1). Un sobrante no tiene ruta de entrada en la API.
    // R35: el de faltantes de Centro es un solo documento con un renglón por producto; se exige que traiga materia prima.
    const [doc] = await sql<{ id: string }[]>`select id from documentos where empresa_id = ${empresa} and sede_id = ${CENTRO} and modulo = 'inventarios' and estado = 'en_revision'
      and explicacion -> 'datos' ->> 'ajuste' = 'faltantes' and coalesce(explicacion -> 'datos' ->> 'renglones', '[]')::jsonb @> '[{"clase":"materia_prima"}]'::jsonb order by llave_origen limit 1`;
    if (!doc) throw new Error("No hay faltantes por revisar en Centro");
    const delAjuste = await ver(contador, `/documentos/${doc.id}`);
    // R8: Centro vende con World Office POS: el ajuste dice la existencia de World Office, no la teórica.
    // R35: ya no hay campos «Existencia en World Office», «Conteo físico» ni «Costo promedio» de un producto: cada producto
    // es un campo «<Producto> (<código>)» y su detalle dice la diferencia contra la existencia de World Office y la
    // tolerancia. Se ve, además, cómo llega: un SA con sus renglones.
    for (const dato of ["Ajuste de inventario", "Faltantes del 2026-10-31", "Por qué quedó así", "Existencia en World Office menos conteo físico", "Tolerancia", "Valor del ajuste", "529595", "Cómo llega a World Office", "Salida de almacén (SA) con", "Supuesto sin validar por un contador"]) expect(delAjuste).toContain(dato);
    expect(delAjuste).toMatch(/\([PAE]\d{3}\)\s*Faltan [\d,]+ \S+ · \$ [\d.]+/);

    // Solo se aprueba el de faltantes: sale un documento, un SA (R35: con un renglón por producto).
    const aprobado = await contador.oprimir(`/documentos/${doc.id}`, "Aprobar este documento");
    expect(aprobado.parametros.get("error")).toBeNull();
    const salida = await ver(contador, "/salida");
    expect(salida).toContain("Enviar 1 documento a World Office");
    expect(salida).toContain("Ajuste de inventario");

    const enviado = await contador.oprimir("/salida", "Enviar");
    expect(enviado.parametros.get("error")).toBeNull();
    expect(enviado.parametros.get("aviso")).toContain("1 quedó en World Office");
    const final = await ver(contador, `/documentos/${doc.id}`);
    expect(final).toContain("En World Office");
    expect(final).toContain("Lo aprobó Hernán Ospina");
    const [doble] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos where tipo_documento = 'SA'`;
    expect(doble?.n).toBe(1);
  }, 300_000);

  // D150 (A): en «Por digitar en World Office» de /salida, quien aprueba inventarios oprime «Ya lo digité en World Office»:
  // el sobrante sale de la lista, sin escribir nada en World Office, con quién y cuándo en la bitácora.
  it("D150: el contador marca el sobrante de Centro «Ya lo digité en World Office» y sale de «Por digitar», sin escribir allá", async () => {
    const [sobrante] = await sql<{ id: string; prefijo: string; numero: string }[]>`select id, prefijo, numero::text from documentos where empresa_id = ${empresa} and sede_id = ${CENTRO} and modulo = 'inventarios'
      and estado = 'en_revision' and explicacion -> 'datos' ->> 'ajuste' = 'sobrantes' order by llave_origen limit 1`;
    if (!sobrante) throw new Error("No hay un sobrante por revisar en Centro");
    await contador.oprimir(`/documentos/${sobrante.id}`, "Aprobar este documento");
    const [aprobado] = await sql<{ estado: string }[]>`select estado from documentos where id = ${sobrante.id}`;
    expect(aprobado?.estado).toBe("aprobado");
    const antes = await ver(contador, "/salida");
    expect(antes).toContain("Por digitar en World Office (1)");
    expect(antes).toContain("Ya lo digité en World Office");
    const [doblePrevio] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos`;

    const marcado = await contador.oprimir("/salida", "Ya lo digité en World Office");
    expect(marcado.parametros.get("error")).toBeNull();
    expect(marcado.parametros.get("aviso")).toContain("El sobrante quedó «Digitado» en World Office");
    const despues = await ver(contador, "/salida");
    expect(despues).not.toContain("Por digitar en World Office (");
    const [doble] = await sql<{ n: number }[]>`select count(*)::int as n from doble_wo.documentos`;
    expect(doble?.n).toBe(doblePrevio?.n);
    const rastro = await sql<{ nombre: string }[]>`select p.nombre from bitacora b join perfiles p on p.id = b.quien where b.entidad_id = ${sobrante.id} and b.accion = 'documento.digitado_en_wo'`;
    expect(rastro).toHaveLength(1);
    expect(rastro[0]?.nombre).toMatch(/^Hernán Ospina/);
  }, 240_000);

  // R36: la sede ve su sugerencia de compra (permiso «ver» de Planeación); antes no veía ninguna.
  it("el colaborador de Cable ve el faltante y la comparación de su sede, y la sugerencia de compra de Cable y de ninguna otra", async () => {
    const colaborador = new Navegador();
    expect((await colaborador.ingresar("Brayan Giraldo")).destino).toBe("/mi-sede");
    const atencion = await ver(colaborador, "/modulos/inventarios?pestana=atencion");
    expect(atencion).toContain("Diferencia fuera de tolerancia");
    expect(atencion).toContain("Carne de res (P001)");
    expect(atencion).toContain("Lo resuelve quien tenga permiso de aprobar en esta sede");
    const porRevisar = await ver(colaborador, "/modulos/inventarios?pestana=revisar");
    // R8: Cable vende con World Office POS: su conteo se compara contra la existencia de World Office.
    expect(porRevisar).toContain("Conteo físico contra la existencia de World Office · Sede Cable");
    expect(porRevisar).not.toContain("Sede Centro");
    const planeacion = await ver(colaborador, "/modulos/planeacion?pestana=revisar");
    expect(planeacion).toContain("Sugerencia de compra de la semana · Sede Cable");
    expect(planeacion).toContain("Carne de res (P001)");
    expect(planeacion).not.toContain("Sede Centro");
    expect(planeacion).not.toContain("Sede Circunvalar");
  }, 240_000);
});
