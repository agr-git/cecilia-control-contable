// Criterio de hecho de B3 y B9, con el contrato real desde R1: el conector de World Office contra el servidor
// doble, sin base y sin red. El conector es el cliente HTTP real; su `fetch` se cambia por uno que entrega la
// petición al manejador del doble (el mismo que atiende /api/doble-wo), con un almacén en memoria. Así se prueba
// el código que corre en los dos lados sin levantar la aplicación. Las fallas de red se inyectan en ese `fetch`.
// Lo que cambió con R1 (docs/estado.md): el cuerpo es el de la especificación (por id), el comprobante contable
// no lleva número (lo asigna el doble) y el reenvío se reconoce por la marca del concepto o el número externo.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { atender } from "../app/api/doble-wo/_doble/servidor";
import { crearConector } from "../conector-wo/cliente";
import { aDecimal, armarSalida, terceroParaCrear } from "../conector-wo/cuerpos";
import { fraseDe } from "../conector-wo/frases";
import { RUTAS } from "../conector-wo/rutas";
import { BASE, CATALOGO_DE_PRUEBA, egreso, faltante, IDS, idsDe, montar, SEDE, TOKEN } from "./_doble";

const salida = (cambios: Parameters<typeof egreso>[0] = {}, ids = IDS) => armarSalida(egreso(cambios), SEDE, ids);

describe("salida que va hacia World Office", () => {
  it("lleva la operación, la marca de la llave, el tercero, la cuenta y el centro de costo por id, y los montos con decimales", () => {
    expect(salida()).toEqual({
      operacion: "crearDocContable", codigoDocumento: "CE", marca: "[PLT-CE-1]",
      cuerpo: {
        documentoTipo: "CE", fecha: "2026-10-05", empresaId: 1, terceroId: 101, prefijoId: 601, concepto: "[PLT-CE-1] Pago DT-1 a Frutas y Verduras Don Tulio S.A.S.",
        asientos: [
          { cuentaContableId: 202, valorDebito: 396620, valorCredito: 0, fechaVencimiento: "2026-10-05", formaPago: { formaPagoId: 1, numeroDocumento: "[PLT-CE-1]", fechaVencimiento: "2026-10-05", terceroId: 101 }, terceroId: 101, centroCostosId: 301, concepto: "Proveedor" },
          { cuentaContableId: 201, valorDebito: 0, valorCredito: 396620, fechaVencimiento: "2026-10-05", formaPago: { formaPagoId: 1, numeroDocumento: "[PLT-CE-1]", fechaVencimiento: "2026-10-05", terceroId: 101 }, terceroId: 101, centroCostosId: 301, concepto: "Banco" },
        ],
      },
    });
    // Los centavos se convierten a decimales solo aquí: 1.234,56 pesos.
    expect(aDecimal(123_456n)).toBe(1234.56);
    expect(() => aDecimal(-1n)).toThrow(RangeError);
  });
});

describe("el conector contra el doble", () => {
  it("un documento válido se confirma con el id y el número que devuelve el doble", async () => {
    const { conector, almacen } = montar();
    const resultado = await conector.enviar(salida());
    expect(resultado).toMatchObject({ tipo: "confirmado", numero: 1 });
    if (resultado.tipo !== "confirmado") return;
    expect(resultado.id).toMatch(/^\d+$/);
    expect(almacen.documentos()).toHaveLength(1);
    expect(almacen.documentos()[0]?.cuerpo).toEqual(salida().cuerpo);
  });

  it("enviar dos veces la misma salida de almacén deja una sola fila en el doble; en un reenvío, DUPLICATE_KEY es «ya recibido»", async () => {
    const { conector, almacen } = montar();
    const deAlmacen = armarSalida(faltante(), SEDE, IDS);
    expect((await conector.enviar(deAlmacen)).tipo).toBe("confirmado");
    // Sin saber que es un reenvío, el duplicado es un rechazo con su código.
    expect(await conector.enviar(deAlmacen)).toMatchObject({ tipo: "rechazado", codigo: "DUPLICATE_KEY" });
    // En un reenvío, el mismo código significa que World Office ya lo tiene.
    expect((await conector.enviar(deAlmacen, { reenvio: true })).tipo).toBe("ya_recibido");
    expect(almacen.documentos()).toHaveLength(1);
    // Otro número no es un duplicado: su número externo es otro.
    expect((await conector.enviar(armarSalida(faltante({ numero: 8 }), SEDE, IDS))).tipo).toBe("confirmado");
    expect(almacen.documentos()).toHaveLength(2);
  });

  it("la respuesta se pierde después de que el doble guardó: queda incierto, la búsqueda por la marca lo encuentra y no se reenvía", async () => {
    const { conector, almacen } = montar({ fallo: (n) => (n === 1 ? "perdida" : null) });
    expect(await conector.enviar(salida())).toMatchObject({ tipo: "incierto", causa: "red" });
    expect(almacen.documentos()).toHaveLength(1);
    expect((await conector.buscarEnviado(salida())).tipo).toBe("existe");
    expect(almacen.documentos()).toHaveLength(1);
  });

  it.each([
    ["TERCERO_ERRADO", () => salida({}, idsDe(CATALOGO_DE_PRUEBA, { "900100004": 999 }))],
    ["CENTRO_COSTO_NO_EXISTE", () => salida({}, idsDe(CATALOGO_DE_PRUEBA, { "CC-01": 999 }))],
    ["BODEGA_NO_EXISTE", () => armarSalida(faltante(), SEDE, idsDe(CATALOGO_DE_PRUEBA, { "BOD-01": 999 }))],
    ["CUENTA_CONTABLE_NO_ENCONTRADA", () => salida({ cuenta: "999999" })],
    ["FECHA_ERRADA", () => salida({ fecha: "2026-02-30" })],
  ] as const)("el doble devuelve %s, el conector lo entrega como rechazo y no se guarda nada", async (codigo, armar) => {
    const { conector, almacen } = montar();
    const resultado = await conector.enviar(armar());
    expect(resultado).toMatchObject({ tipo: "rechazado", codigo });
    expect(almacen.documentos()).toHaveLength(0);
    // Cada código tiene su frase en lenguaje llano y su acción sugerida (docs/contrato-wo.md).
    const frase = fraseDe(codigo);
    expect(frase.frase.length).toBeGreaterThan(10);
    expect(frase.accion.length).toBeGreaterThan(10);
    expect(frase.frase).not.toContain(codigo);
  });

  it("un tipo que crearDocContable no admite vuelve con TIPO_DOCUMENTO_NO_ADMITO_API", async () => {
    const { pedir } = montar();
    const cuerpo = { ...salida().cuerpo, documentoTipo: "ZZ" };
    const respuesta = await pedir("POST", RUTAS.crearDocContable.ruta, cuerpo);
    expect(await respuesta.json()).toMatchObject({ errorCode: "TIPO_DOCUMENTO_NO_ADMITO_API" });
  });

  it("un rechazo se corrige y el reenvío se confirma, sin duplicado", async () => {
    const { conector, almacen } = montar();
    const sinTercero = salida({ tercero: "900100015", lineas: egreso().lineas.map((l) => ({ ...l, tercero: null })) });
    expect(await conector.enviar(sinTercero)).toMatchObject({ tipo: "rechazado", codigo: "TERCERO_ERRADO" });
    // La corrección: el proveedor se crea en World Office (en el doble) con los obligatorios de CrearTerceroAPIPojo.
    const creado = await conector.crearTercero(terceroParaCrear({ identificacion: "900100015", nombre: "Huevos Santa Rosa S.A.S." }));
    expect(creado.tipo).toBe("confirmado");
    if (creado.tipo !== "confirmado") return;
    // El espejo guarda el id que dio World Office, y el documento sale otra vez con ese id.
    const corregida = armarSalida(egreso({ tercero: "900100015", lineas: egreso().lineas.map((l) => ({ ...l, tercero: null })) }), SEDE, idsDe(CATALOGO_DE_PRUEBA, { "900100015": Number(creado.id) }));
    expect((await conector.enviar(corregida, { reenvio: true })).tipo).toBe("confirmado");
    expect(almacen.documentos()).toHaveLength(1);
    const terceros = await conector.listarTerceros();
    expect(terceros.tipo === "listado" && terceros.terceros.map((t) => t.identificacion)).toContain("900100015");
    // Crearlo otra vez es un duplicado.
    expect(await conector.crearTercero(terceroParaCrear({ identificacion: "900100015", nombre: "Otra vez" }))).toMatchObject({ tipo: "rechazado", codigo: "DUPLICATE_KEY" });
  });

  it("sin token o con un token distinto el doble responde 401 y no guarda nada", async () => {
    const { conector, almacen } = montar({ token: "otro-token" });
    expect(await conector.enviar(salida())).toMatchObject({ tipo: "sin_autorizacion", http: 401 });
    expect(almacen.documentos()).toHaveLength(0);
    const sinEncabezado = await atender(new Request(`${BASE}${RUTAS.crearDocContable.ruta}`, { method: "POST", body: JSON.stringify(salida().cuerpo), headers: { "content-type": "application/json" } }), almacen, TOKEN);
    expect(sinEncabezado.status).toBe(401);
    // El prefijo es «WO», no «Bearer».
    const conBearer = await atender(new Request(`${BASE}${RUTAS.crearDocContable.ruta}`, { method: "POST", body: JSON.stringify(salida().cuerpo), headers: { authorization: `Bearer ${TOKEN}` } }), almacen, TOKEN);
    expect(conBearer.status).toBe(401);
  });

  it("distingue tiempo agotado, corte de red y respuesta ilegible de un rechazo", async () => {
    expect(await montar({ fallo: () => "tiempo", tiempoMs: 50 }).conector.enviar(salida())).toMatchObject({ tipo: "incierto", causa: "tiempo_agotado" });
    expect(await montar({ fallo: () => "corte" }).conector.enviar(salida())).toMatchObject({ tipo: "incierto", causa: "red" });
    expect(await montar({ fallo: () => "ilegible" }).conector.enviar(salida())).toMatchObject({ tipo: "incierto", causa: "respuesta_ilegible" });
    // Un rechazo es otra cosa: el doble respondió y dijo que no.
    expect((await montar().conector.enviar(salida({ fecha: "2026-13-01" }))).tipo).toBe("rechazado");
  });

  it("el doble valida los obligatorios: un cuerpo incompleto no se guarda y una ruta que no existe da 404", async () => {
    const { almacen, pedir } = montar();
    const incompleto = await pedir("POST", RUTAS.crearSalidaAlmacen.ruta, { idEmpresa: 1, prefijo: 601 });
    expect(incompleto.status).toBe(400);
    expect(await incompleto.json()).toMatchObject({ status: 400, detail: expect.stringContaining("CrearDocumentoEncabezadoPojo") });
    expect(almacen.documentos()).toHaveLength(0);
    expect((await pedir("POST", "/no/existe", {})).status).toBe(404);
  });

  it("cada llamada queda registrada sin el token", async () => {
    const { conector, llamadas } = montar();
    await conector.enviar(salida());
    await conector.enviar(salida({ fecha: "2026-02-30", numero: 2 }));
    expect(llamadas).toHaveLength(2);
    expect(llamadas[0]).toMatchObject({ operacion: "crearDocContable", metodo: "POST", ruta: "/api/v1/contabilidad/crearDocContable", estado: 201, resultado: "confirmado" });
    expect(llamadas[1]).toMatchObject({ estado: 400, resultado: "rechazado", codigo: "FECHA_ERRADA" });
    expect(JSON.stringify(llamadas)).not.toContain(TOKEN);
    expect(JSON.stringify(llamadas)).not.toMatch(/authorization/i);
  });
});

describe("pasar del doble a la API real es cambiar la configuración", () => {
  it("cambiar WO_API_BASE_URL cambia el destino; la ruta es la de la especificación", async () => {
    const uno = montar({ base: "http://doble.test/api/doble-wo" });
    await uno.conector.enviar(salida());
    expect(uno.destinos).toEqual(["http://doble.test/api/doble-wo/api/v1/contabilidad/crearDocContable"]);
    const otro = montar({ base: "https://otra-direccion.test/api/doble-wo/" });
    await otro.conector.enviar(salida());
    expect(otro.destinos).toEqual(["https://otra-direccion.test/api/doble-wo/api/v1/contabilidad/crearDocContable"]);
  });

  it("sin WO_API_BASE_URL o sin WO_API_TOKEN el conector no arranca, y el mensaje no trae valores", () => {
    expect(() => crearConector({ variables: { WO_API_TOKEN: TOKEN } })).toThrow(/WO_API_BASE_URL/);
    expect(() => crearConector({ variables: { WO_API_BASE_URL: BASE } })).toThrow(/WO_API_TOKEN/);
    try {
      crearConector({ variables: { WO_API_BASE_URL: "no es una dirección", WO_API_TOKEN: TOKEN } });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(TOKEN);
    }
  });

  it("todas las rutas viven en un solo archivo, con /api/v1/ y su método", () => {
    for (const { metodo, ruta } of Object.values(RUTAS)) {
      expect(ruta).toMatch(/^\/api\/v1\/[A-Za-z]+\/[A-Za-z{}/]+$/);
      expect(["GET", "POST", "PUT"]).toContain(metodo);
    }
  });

  const archivosDe = (carpeta: string): string[] =>
    readdirSync(carpeta).flatMap((nombre) => {
      const ruta = path.join(carpeta, nombre);
      return statSync(ruta).isDirectory() ? archivosDe(ruta) : /\.(ts|tsx)$/.test(nombre) ? [ruta] : [];
    });

  it("el conector no contiene ninguna URL fija", () => {
    const archivos = archivosDe("conector-wo");
    expect(archivos.length).toBeGreaterThanOrEqual(4);
    for (const archivo of archivos) {
      const codigo = readFileSync(archivo, "utf8");
      expect(codigo, archivo).not.toMatch(/https?:\/\//);
      expect(codigo, archivo).not.toMatch(/localhost|worldoffice\.cloud|api\/doble-wo/);
    }
  });

  it("ningún archivo de app/api/doble-wo/ importa de conector-wo/, ni al revés", () => {
    const importa = (archivo: string, patron: RegExp): boolean =>
      [...readFileSync(archivo, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].some((m) => patron.test(m[1] ?? ""));
    const delDoble = archivosDe(path.join("app", "api", "doble-wo"));
    expect(delDoble.length).toBeGreaterThanOrEqual(3);
    for (const archivo of delDoble) expect(importa(archivo, /conector-wo/), archivo).toBe(false);
    for (const archivo of archivosDe("conector-wo")) expect(importa(archivo, /doble-wo|_doble|app\/api/), archivo).toBe(false);
    // El doble tampoco lee las tablas de la plataforma: solo llama a sus propias funciones.
    for (const archivo of delDoble) expect(readFileSync(archivo, "utf8"), archivo).not.toMatch(/\.from\(\s*["'](documentos|catalogo_wo|lineas|cola_salida|fuentes|tope_wo)["']/);
  });
});

// B9: el doble acepta fallas inyectadas desde las pruebas (en su almacén, nunca por una ruta), el conector busca un
// envío por su marca o lo consulta por id, y una ruta solo para el demo simula una edición a mano.
describe("fallas inyectadas, búsqueda por la marca y edición simulada (B9)", () => {
  const archivosDe = (carpeta: string): string[] =>
    readdirSync(carpeta).flatMap((nombre) => {
      const ruta = path.join(carpeta, nombre);
      return statSync(ruta).isDirectory() ? archivosDe(ruta) : /\.(ts|tsx)$/.test(nombre) ? [ruta] : [];
    });

  it("búsqueda por la marca: existe con su id y su concepto, o no existe", async () => {
    const { conector } = montar();
    expect(await conector.buscarEnviado(salida())).toEqual({ tipo: "no_existe" });
    const enviado = await conector.enviar(salida());
    expect(enviado.tipo).toBe("confirmado");
    const busqueda = await conector.buscarEnviado(salida());
    expect(busqueda).toMatchObject({ tipo: "existe", documento: { id: enviado.tipo === "confirmado" ? enviado.id : "" } });
    expect(busqueda.tipo === "existe" && busqueda.documento.concepto).toBe(salida().cuerpo.concepto);
    expect(await conector.buscarEnviado(salida({ numero: 2 }))).toEqual({ tipo: "no_existe" });
    expect(await conector.buscarEnviado(salida({ tipo_documento: "CC", modulo: "conciliacion" }))).toEqual({ tipo: "no_existe" });
  });

  it("tiempo agotado cuando el doble sí guardó: el conector queda incierto y la búsqueda lo encuentra", async () => {
    const { conector, almacen } = montar({ tiempoMs: 80 });
    almacen.armarFalla({ tipo: "tiempo_agotado", guardar: true, demora_ms: 400 });
    expect(await conector.enviar(salida())).toMatchObject({ tipo: "incierto", causa: "tiempo_agotado" });
    expect(almacen.documentos()).toHaveLength(1);
    expect((await conector.buscarEnviado(salida())).tipo).toBe("existe");
  });

  it("tiempo agotado cuando el doble no guardó: la búsqueda dice que no existe y el reintento se confirma", async () => {
    const { conector, almacen } = montar({ tiempoMs: 80 });
    almacen.armarFalla({ tipo: "tiempo_agotado", guardar: false, demora_ms: 400 });
    expect(await conector.enviar(salida())).toMatchObject({ tipo: "incierto", causa: "tiempo_agotado" });
    expect(almacen.documentos()).toHaveLength(0);
    expect(await conector.buscarEnviado(salida())).toEqual({ tipo: "no_existe" });
    expect((await conector.enviar(salida(), { reenvio: true })).tipo).toBe("confirmado");
    expect(almacen.documentos()).toHaveLength(1);
  });

  it("corte a mitad de respuesta y respuesta ilegible quedan inciertos; cada falla se usa una sola vez", async () => {
    const { conector, almacen } = montar();
    almacen.armarFalla({ tipo: "corte", guardar: true, demora_ms: 0 });
    almacen.armarFalla({ tipo: "ilegible", guardar: false, demora_ms: 0 });
    expect(await conector.enviar(salida())).toMatchObject({ tipo: "incierto", causa: "red" });
    expect(await conector.enviar(salida({ numero: 2 }))).toMatchObject({ tipo: "incierto", causa: "respuesta_ilegible" });
    expect(almacen.documentos().map((d) => d.concepto.slice(0, 10))).toEqual(["[PLT-CE-1]"]);
    expect((await conector.enviar(salida({ numero: 3 }))).tipo).toBe("confirmado");
  });

  it("una falla armada para la consulta deja la búsqueda incierta, no «no existe»", async () => {
    const { conector, almacen } = montar();
    await conector.enviar(salida());
    almacen.armarFalla({ tipo: "ilegible", guardar: false, demora_ms: 0, en: "consultar" });
    expect(await conector.buscarEnviado(salida())).toMatchObject({ tipo: "incierto", causa: "respuesta_ilegible" });
    expect((await conector.buscarEnviado(salida())).tipo).toBe("existe");
  });

  it("la ruta del demo simula una edición a mano y un borrado en World Office; la consulta por id lo ve; sin token no hace nada", async () => {
    const { conector, pedir } = montar();
    const enviado = await conector.enviar(salida());
    const id = enviado.tipo === "confirmado" ? Number(enviado.id) : 0;
    const editar = (accion: string, token = TOKEN) => pedir("POST", "/demo/editarDocumento", { id, codigoDocumento: "CE", accion }, token);
    expect((await editar("editar", "otro")).status).toBe(401);
    expect((await editar("editar")).status).toBe(200);
    const editado = await conector.consultarPorId("contable", String(id));
    expect(editado.tipo === "existe" && editado.documento.concepto).not.toBe(salida().cuerpo.concepto);
    expect((await editar("borrar")).status).toBe(200);
    expect(await conector.consultarPorId("contable", String(id))).toEqual({ tipo: "no_existe" });
    expect((await editar("borrar")).status).toBe(404);
  });

  it("las fallas no se arman por ninguna ruta: solo desde el almacén de las pruebas, y la aplicación no tiene con qué", async () => {
    const { pedir } = montar();
    for (const ruta of ["/fallas", "/demo/armarFalla", "/demo/fallas"]) {
      expect((await pedir("POST", ruta, { tipo: "corte" })).status, ruta).toBe(404);
    }
    // El almacén de la aplicación solo sabe tomar una falla armada; armarla es de la conexión de pruebas.
    const { almacenDeSupabase } = await import("../app/api/doble-wo/_doble/almacen-supabase");
    expect(Object.keys(almacenDeSupabase())).not.toContain("armarFalla");
    expect(Object.keys(almacenDeSupabase())).not.toContain("fijarEscrituras");
    // El almacén en memoria (el de las pruebas) es el único que sabe armar una falla, y nada de la aplicación lo importa.
    const enMemoria = path.join("app", "api", "doble-wo", "_doble", "almacen-memoria.ts");
    for (const archivo of [...archivosDe("app"), ...archivosDe("components"), ...archivosDe("lib"), ...archivosDe("nucleo")]) {
      if (archivo.endsWith(".test.ts") || archivo === enMemoria) continue;
      const codigo = readFileSync(archivo, "utf8");
      expect(codigo, archivo).not.toMatch(/armarFalla|fijarEscrituras|doble_wo\.fallas|doble_wo_armar/);
      expect(codigo, archivo).not.toMatch(/almacen-memoria/);
    }
  });
});
