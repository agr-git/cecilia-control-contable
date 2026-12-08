// R4 · Lector MIME y clasificación del buzón (tasks/r4-buzon-de-correo.md, «Pruebas que se escriben primero»).
// Casos dorados: cinco correos ficticios del repositorio (nucleo/buzon/casos/), con una factura en ZIP, una con el
// XML suelto, una cuenta de cobro en PDF, la foto de un recibo y una publicidad en quoted-printable sin adjuntos.
// Funciones puras: no hay red, ni reloj, ni base.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generarMes } from "../../simulador/index";
import { armarCorreo, OPERADOR_PILA_FICTICIO, quotedPrintable } from "../../simulador/buzon";
import { clasificar } from "./clasificar";
import { avisoDePlanillas, operadoresDeParametros, textoDelHtml } from "./planilla";
import { leerMensaje } from "./mime";
import { armarZip, leerZip } from "./zip";

// R41.5: el operador de PILA ficticio, como lo siembra el parámetro «buzon.operador_pila.aportes».
const OPERADORES = operadoresDeParametros([{ clave: "buzon.operador_pila.aportes", valor: OPERADOR_PILA_FICTICIO, vigente_desde: "2026-01-01" }]);
const caso = (nombre: string): Buffer => readFileSync(new URL(`./casos/${nombre}.eml`, import.meta.url));

describe("ZIP", () => {
  it("lee lo que arma, guardado y comprimido, y no lanza con basura", () => {
    const archivos = [{ nombre: "a.xml", datos: Buffer.from("<a>ñ</a>", "utf8") }, { nombre: "b.pdf", datos: Buffer.from("%PDF-1.4 x", "latin1") }];
    for (const comprimir of [false, true]) {
      const leido = leerZip(armarZip(archivos, comprimir));
      expect(leido.legible).toBe(true);
      if (leido.legible) expect(leido.archivos.map((a) => [a.nombre, a.datos.toString("utf8")])).toEqual(archivos.map((a) => [a.nombre, a.datos.toString("utf8")]));
    }
    expect(leerZip(Buffer.from("no es un zip")).legible).toBe(false);
  });
});

describe("lector MIME (casos dorados)", () => {
  it("la factura en ZIP: saca el ZIP y, de adentro, el XML y el PDF", async () => {
    const m = await leerMensaje(caso("factura-en-zip"));
    expect(m.messageId).toMatch(/@.+\.test$/);
    expect(m.asunto).toContain("AC-1075");
    expect(m.remitente).toMatch(/facturacion@.+\.test/);
    expect(m.fecha).toBe("2026-10-06T14:00:00.000Z");
    expect(m.adjuntos.map((a) => [a.clase, a.deZip ?? ""])).toEqual([
      ["zip", ""],
      ["xml", m.adjuntos[0]?.nombre],
      ["pdf", m.adjuntos[0]?.nombre],
    ]);
    expect(m.adjuntos[1]?.datos.toString("utf8")).toContain("AttachedDocument");
    for (const a of m.adjuntos) expect(a.huella).toMatch(/^[0-9a-f]{64}$/);
  });

  it("la factura con el XML suelto: el XML y el PDF, sin ZIP", async () => {
    const m = await leerMensaje(caso("factura-xml-suelto"));
    expect(m.adjuntos.map((a) => a.clase)).toEqual(["xml", "pdf"]);
    expect(m.adjuntos[0]?.datos.toString("utf8")).toContain("<Invoice");
  });

  it("la cuenta de cobro en PDF y la foto del recibo", async () => {
    const pdf = await leerMensaje(caso("cuenta-de-cobro-pdf"));
    expect(pdf.adjuntos.map((a) => [a.nombre, a.clase, a.mime])).toEqual([["cuenta-de-cobro.pdf", "pdf", "application/pdf"]]);
    expect(pdf.adjuntos[0]?.datos.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const foto = await leerMensaje(caso("recibo-foto"));
    expect(foto.adjuntos.map((a) => [a.nombre, a.clase])).toEqual([["recibo.jpg", "imagen"]]);
    expect([...(foto.adjuntos[0]?.datos.subarray(0, 2) ?? [])]).toEqual([0xff, 0xd8]);
  });

  it("la publicidad: sin adjuntos y con el texto de quoted-printable bien leído (tildes y el signo igual)", async () => {
    const m = await leerMensaje(caso("publicidad-quoted-printable"));
    expect(m.adjuntos).toEqual([]);
    expect(m.asunto).toBe("¡Promoción de noviembre en menaje!");
    expect(m.texto).toContain("promoción de noviembre: platos, vasos y cubiertos con 20 % de descuento en el menaje");
    expect(m.texto).toContain("Escríbanos");
    // El codificador de los correos ficticios no parte una secuencia =XX y no pasa de 76 caracteres.
    const qp = quotedPrintable(`${"á".repeat(60)} = fin`);
    for (const linea of qp.split("\r\n")) expect(linea.length).toBeLessThanOrEqual(76);
    expect(Buffer.from(qp.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8")).toBe(`${"á".repeat(60)} = fin`);
  });

  it("un correo sin Message-ID igual tiene huella, la misma cada vez", async () => {
    const sin = armarCorreo({ messageId: "x@y.test", de: "a@b.test", para: "c@d.test", asunto: "Hola", fecha: "2026-10-01T12:00:00Z", texto: "hola", adjuntos: [] }).replace(/^Message-ID: .*\r\n/, "");
    const a = clasificar(await leerMensaje(sin));
    const b = clasificar(await leerMensaje(sin));
    expect(a.message_id).toBe("");
    expect(a.huella).toMatch(/^[0-9a-f]{64}$/);
    expect(a.huella).toBe(b.huella);
  });
});

describe("clasificación del buzón", () => {
  it("separa factura electrónica, soporte y otro", async () => {
    const zip = clasificar(await leerMensaje(caso("factura-en-zip")));
    expect(zip.clase).toBe("factura_electronica");
    expect(zip.facturas).toHaveLength(1);
    expect(zip.facturas[0]).toMatchObject({ tipo: "FC", numero: "AC-1075", prefijo: "AC", consecutivo: "1075", fecha: "2026-10-04", total_centavos: "118080000", proveedor: { identificacion: "900100002" } });
    expect(zip.facturas[0]?.cufe).toMatch(/^[0-9a-f]{96}$/);
    // El PDF que viene con la factura es su representación gráfica: no es un soporte aparte.
    expect(zip.soportes).toEqual([]);

    const suelto = clasificar(await leerMensaje(caso("factura-xml-suelto")));
    expect(suelto.clase).toBe("factura_electronica");
    expect(suelto.facturas[0]).toMatchObject({ numero: "LP-1038", prefijo: "LP", consecutivo: "1038", total_centavos: "431220000", proveedor: { identificacion: "900100001" } });

    for (const [nombre, archivo] of [["cuenta-de-cobro-pdf", "cuenta-de-cobro.pdf"], ["recibo-foto", "recibo.jpg"]] as const) {
      const s = clasificar(await leerMensaje(caso(nombre)));
      expect(s.clase, nombre).toBe("soporte");
      expect(s.facturas).toEqual([]);
      expect(s.soportes.map((x) => x.nombre)).toEqual([archivo]);
      expect(Buffer.from(s.soportes[0]?.base64 ?? "", "base64").length).toBeGreaterThan(10);
    }

    const otro = clasificar(await leerMensaje(caso("publicidad-quoted-printable")));
    expect(otro.clase).toBe("otro");
    expect(otro.soportes).toEqual([]);
    expect(otro.motivo).toMatch(/sin adjuntos/i);
  });

  it("un XML que no es factura no la vuelve factura: queda como otro, con el motivo", async () => {
    const eml = armarCorreo({
      messageId: "xml-raro@b.test", de: "a@b.test", para: "c@d.test", asunto: "Pedido", fecha: "2026-10-01T12:00:00Z", texto: "va el pedido",
      adjuntos: [{ nombre: "pedido.xml", mime: "application/xml", datos: Buffer.from("<Pedido><ID>1</ID></Pedido>") }],
    });
    const m = clasificar(await leerMensaje(eml));
    expect(m.clase).toBe("otro");
    expect(m.motivo).toMatch(/XML/);
  });

  it("los correos de octubre del simulador: cada factura y nota crédito sale como factura electrónica, con su número", async () => {
    const mes = generarMes();
    const clases = { factura_electronica: 0, soporte: 0, otro: 0, planilla_pila: 0 };
    for (const correo of mes.buzon) {
      const c = clasificar(await leerMensaje(correo.eml), null, OPERADORES);
      clases[c.clase] += 1;
      expect(c.clase, `uid ${correo.uid}`).toBe(correo.clase);
      if (correo.factura) expect(c.facturas.map((f) => [f.numero, f.proveedor.identificacion])).toEqual([[correo.factura.numero, correo.factura.nit]]);
    }
    expect(clases.soporte).toBe(2);
    expect(clases.otro).toBe(1);
    // R41.5: los dos del operador de PILA ficticio.
    expect(clases.planilla_pila).toBe(2);
    expect(clases.factura_electronica).toBe(mes.buzon.length - 5);
    // Las dos de Circunvalar en «Error al crear» llegaron al correo.
    const enError = mes.doble.comprasDian.filter((c) => c.estado === "error_al_crear");
    expect(enError).toHaveLength(2);
    for (const c of enError) expect(mes.buzon.some((x) => x.factura?.numero === `${c.prefijoExterno}-${c.numeroExterno}`)).toBe(true);
  });
});

// R41.5 · La planilla de seguridad social que llega al correo (tasks/r41.5-planilla-por-correo.md, «Pruebas que se
// escriben primero»). El correo del operador no es un soporte: se reconoce por datos (remitente y asunto), guarda solo
// si es confirmación o pago, el número que trae el cuerpo y la fecha en Bogotá, y ningún contenido de sus adjuntos.
describe("la planilla de seguridad social en el buzón (R41.5)", () => {
  const delOperador = async (uidClase: "confirmacion" | "pago") => {
    const mes = generarMes();
    const correo = mes.buzon.find((c) => c.clase === "planilla_pila" && c.planilla === uidClase);
    if (!correo) throw new Error(`El buzón simulado no trae la ${uidClase} de la planilla`);
    return correo;
  };
  const pdf = Buffer.from("%PDF-1.4\n% relleno\n%%EOF\n", "latin1");
  // Solo HTML, con la «ú» de «número» en latin1 aunque dice UTF-8: como la muestra.
  const html = (cuerpo: string): Buffer => Buffer.concat([Buffer.from(`<html><body><p>Se&ntilde;or aportante:</p><p>${cuerpo}</p><p>Pago exitoso de la planilla n`, "utf8"), Buffer.from([0xfa]), Buffer.from("mero <b>00000007</b>.</p></body></html>", "utf8")]);

  it("el pago del operador queda «planilla_pila», con su número y sin soportes ni contenido de adjuntos", async () => {
    const correo = await delOperador("pago");
    const c = clasificar(await leerMensaje(correo.eml), null, OPERADORES);
    expect(c.clase).toBe("planilla_pila");
    expect(c.planilla).toEqual({ operador: "Operador de Aportes", tipo: "pago", numero: "00000002", fecha: "2026-10-07" });
    expect(c.soportes).toEqual([]);
    expect(c.facturas).toEqual([]);
    expect(c.texto).toBe("");
    // De los adjuntos, solo nombre, tamaño y huella: el ZIP y el PDF que trae adentro.
    expect(c.adjuntos.map((a) => a.clase)).toEqual(["zip", "pdf"]);
    for (const a of c.adjuntos) expect(Object.keys(a).sort()).toEqual(["bytes", "clase", "de_zip", "huella", "mime", "nombre"]);
    expect(JSON.stringify(c)).not.toContain(pdf.toString("base64").slice(0, 12));
    expect(JSON.stringify(c)).not.toMatch(/JVBERi0/); // «%PDF-» en base64
  });

  it("la confirmación queda «planilla_pila» sin número: el número viene en el PDF", async () => {
    const correo = await delOperador("confirmacion");
    const c = clasificar(await leerMensaje(correo.eml), null, OPERADORES);
    expect(c.clase).toBe("planilla_pila");
    expect(c.planilla).toMatchObject({ tipo: "confirmacion", numero: null, fecha: "2026-10-07" });
    expect(c.soportes).toEqual([]);
  });

  it("otro remitente con el mismo asunto queda como hoy (soporte), y sin operadores también", async () => {
    const correo = await delOperador("pago");
    const otro = correo.eml.replace(/aportes@operador-pila\.test/g, "alguien@otro-dominio.test");
    expect(clasificar(await leerMensaje(otro), null, OPERADORES).clase).toBe("soporte");
    expect(clasificar(await leerMensaje(correo.eml)).clase).toBe("soporte");
  });

  it("el HTML con un carácter mal codificado se lee, y la fecha +0200 da el día de Bogotá", async () => {
    const eml = armarCorreo({
      messageId: "pila-rara@operador-pila.test", de: "Operador de Aportes <aportes@operador-pila.test>", para: "recepcion@cecilia.test",
      asunto: "Pago Seguridad Social", fecha: "2026-10-07T00:00:00Z", texto: "", html: html("Gracias por pagar."), adjuntos: [{ nombre: "Comprobante", mime: "application/octet-stream", datos: pdf }],
    }).replace(/^Date: .*$/m, "Date: Wed, 7 Oct 2026 01:30:00 +0200");
    const m = await leerMensaje(eml);
    expect(m.texto).toMatch(/Señor aportante:/);
    expect(m.texto).toMatch(/planilla n.mero 00000007/);
    const c = clasificar(m, null, OPERADORES);
    expect(c.planilla).toEqual({ operador: "Operador de Aportes", tipo: "pago", numero: "00000007", fecha: "2026-10-06" });
    expect(textoDelHtml("<style>p{x:1}</style><p>a&amp;b</p><br>c&#243;")).toBe("a&b\nc\u00f3");
  });

  it("los operadores salen del parámetro; uno mal escrito no se usa", () => {
    expect(OPERADORES).toEqual([expect.objectContaining({ clave: "aportes", nombre: "Operador de Aportes", remitente: "aportes@operador-pila.test" })]);
    expect(operadoresDeParametros([{ clave: "buzon.operador_pila.malo", valor: "{no es json", vigente_desde: "2026-01-01" }, { clave: "otra.cosa", valor: "1", vigente_desde: "2026-01-01" }])).toEqual([]);
  });

  it("el aviso: uno por planilla, el del pago; la confirmación sola dice que el número viene en el PDF; dos el mismo día, la más reciente primero", () => {
    const conf = { tipo: "confirmacion" as const, numero: null, fecha: "2026-10-07", recibido_en: "2026-10-07T15:00:00Z" };
    const pago = { tipo: "pago" as const, numero: "00000002", fecha: "2026-10-07", recibido_en: "2026-10-07T15:05:00Z" };
    expect(avisoDePlanillas([])).toBeNull();
    expect(avisoDePlanillas([conf, pago])).toEqual({
      titulo: "Llegó el pago de la planilla N.º\u00a000000002 el 7 de octubre de 2026.",
      detalle: "El correo no dice de qué mes es: míralo en el operador antes de cargarla. Falta cargar su archivo para cruzarla: bájalo del operador y carga en cada sede las filas de su gente.",
    });
    // El mismo pago dos veces: un solo aviso.
    expect(avisoDePlanillas([pago, { ...pago, recibido_en: "2026-10-07T16:00:00Z" }])?.titulo).toBe("Llegó el pago de la planilla N.º\u00a000000002 el 7 de octubre de 2026.");
    expect(avisoDePlanillas([conf])?.titulo).toBe("Llegó la confirmación de una planilla el 7 de octubre de 2026; el número viene en el PDF del operador, que la plataforma todavía no abre.");
    const otra = { tipo: "pago" as const, numero: "00000003", fecha: "2026-10-07", recibido_en: "2026-10-07T18:00:00Z" };
    expect(avisoDePlanillas([conf, pago, otra])?.titulo).toBe("Llegó el pago de las planillas N.º\u00a000000003 y N.º\u00a000000002 el 7 de octubre de 2026.");
    // Una planilla de un día anterior no sale: el aviso es del último correo.
    expect(avisoDePlanillas([{ ...pago, numero: "00000001", fecha: "2026-09-08", recibido_en: "2026-09-08T15:00:00Z" }, pago])?.titulo).toContain("N.º\u00a000000002 el");
    // Ni periodo ni total: el correo no los trae.
    expect(JSON.stringify(avisoDePlanillas([conf, pago]))).not.toMatch(/\$|total|periodo|septiembre/i);
  });

  it("#62: el aviso solo sale en el mes del correo y el siguiente, dice que el mes no se sabe y pide cargar en cada sede las filas de su gente; «N.º» no se parte del número", () => {
    const pago = { tipo: "pago" as const, numero: "00000002", fecha: "2026-10-07", recibido_en: "2026-10-07T15:05:00Z" };
    const octubre = avisoDePlanillas([pago], "2026-10");
    expect(octubre).toEqual({
      titulo: "Llegó el pago de la planilla N.º\u00a000000002 el 7 de octubre de 2026.",
      detalle: "El correo no dice de qué mes es: míralo en el operador antes de cargarla. Falta cargar su archivo para cruzarla: bájalo del operador y carga en cada sede las filas de su gente.",
    });
    expect(avisoDePlanillas([pago], "2026-09")?.titulo).toContain("N.º\u00a000000002");
    expect(avisoDePlanillas([pago], "2026-11")).toBeNull();
    expect(avisoDePlanillas([pago], "2026-12")).toBeNull();
    expect(avisoDePlanillas([pago], "2026-08")).toBeNull();
    // Un correo de septiembre sale en agosto y en septiembre, no en octubre.
    const septiembre = { ...pago, numero: "00000001", fecha: "2026-09-08", recibido_en: "2026-09-08T15:00:00Z" };
    expect(avisoDePlanillas([septiembre, pago], "2026-08")?.titulo).toContain("N.º\u00a000000001");
    expect(avisoDePlanillas([septiembre], "2026-10")).toBeNull();
    // Dos planillas: plural.
    const otra = { ...pago, numero: "00000003", recibido_en: "2026-10-07T18:00:00Z" };
    expect(avisoDePlanillas([pago, otra], "2026-10")?.detalle).toBe("El correo no dice de qué mes es: míralo en el operador antes de cargarlas. Falta cargar sus archivos para cruzarlas: bájalos del operador y carga en cada sede las filas de su gente.");
    expect(JSON.stringify(avisoDePlanillas([pago], "2026-10"))).not.toContain("cárgalo en cada sede");
  });
});
