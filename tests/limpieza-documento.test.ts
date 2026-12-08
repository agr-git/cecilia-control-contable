// R53 · «Documento» en la limpieza visual (tasks/r53-limpieza-documento.md), prueba A221: una comprobación (al menos) por
// cada una de las 10 filas de «Documento (dueña, contador y auxiliar)» en docs/diseno/limpieza/04-nada-se-perdio.md,
// por rol donde aplica. Cada una dice si la fila queda a la vista, en el «?», plegada o en una hoja, y que se alcanza en
// dos toques como máximo (regla 14). El marcado que se busca es el contrato de R53 (docs/diseno/limpieza/contrato-r53.md:
// data-*, ids de las hojas, nombres de campo), fijado por Sara antes de construir.
// Lo que se puede, sin JavaScript: el HTML del servidor, leído con tests/_navegador.ts (entra con el formulario,
// ensambla los segmentos de React) y cargado en una página con JavaScript apagado, solo para buscar con selectores.
// «Corregir desde la hoja da lo mismo que desde Líneas» se mira sin escribir en la base: el formulario de la hoja
// «Cambiar» lleva la misma acción de servidor que form#correccion, y cada desplegable de la hoja tiene el mismo nombre
// y las mismas opciones que el de su renglón en «Líneas».
// Lo que es de toque, con Playwright: en 390 px «Cambiar» abre su hoja como modal, Escape la cierra y el foco vuelve
// al botón; «Más» igual; /documentos/<id>#devolver abre «Más» con «Devolver a la sede…» abierto; axe en 0 (serias y
// críticas) en 390 y 1360 px con la página, con la hoja de «Cambiar» abierta y con «Más» abierto; sin desborde en 320 px.
// No depende de las cifras del demo: lo que espera lo calcula de la base (el documento sugerido por revisar, sus
// renglones, sus alertas, sus comentarios, los traspasos abiertos) con las mismas funciones de la página
// (datosDeArriba, leerExplicacion, salidasDelDocumento, ofertasDeRegla), y lo que la base no trae hace que esa parte se
// salte diciendo por qué. Sirve con la base del demo (`pnpm demo`) o con la recién sembrada.
// NO ESCRIBE EN LA BASE: no corrige, no aprueba, no devuelve, no pasa, no descarta ni comenta; solo mira y abre hojas.
// Corre con la aplicación levantada (`pnpm dev:doble 3001`):
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/limpieza-documento.test.ts
// Sin URL_APP queda saltada.
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
import { abrirBase, type Base } from "../scripts/_base";
import { ofertasDeRegla } from "../lib/correccion";
import { leerExplicacion, pesos } from "../nucleo/palabras";
import { MODULOS_DEL_AUXILIAR, NOMBRE_MODULO, esModulo } from "../nucleo/permisos";
import { datosDeArriba, type RenglonDeArriba } from "../nucleo/tu-dia";
import { salidasDelDocumento, type TipoDeTraspaso } from "../nucleo/traspasos";
import { Navegador, URL_APP } from "./_navegador";
import { EMPRESA, entrar } from "./_sesion";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1360, height: 900 };
const ESTRECHO = { width: 320, height: 720 };
const NAVEGACION = 60_000;
const PRUEBA = 300_000;

const CECILIA = "Cecilia Marulanda";
const HERNAN = "Hernán Ospina";
const NATALIA = "Natalia Restrepo";
const ROL_DE: Record<string, "dueno" | "contador" | "auxiliar"> = { [CECILIA]: "dueno", [HERNAN]: "contador", [NATALIA]: "auxiliar" };
const CLAVE_DE: Record<string, "duena" | "contador" | "auxiliar"> = { [CECILIA]: "duena", [HERNAN]: "contador", [NATALIA]: "auxiliar" };
const TRES = [CECILIA, HERNAN, NATALIA] as const;

const AYUDA = 'details:has(> summary[aria-label^="Qué es esto"])';
const ayuda = (titulo: string): string => `details:has(> summary[aria-label="Qué es esto: ${titulo}"])`;
const FRASE_HISTORIAL = "Sugerido: trae una cuenta del historial de lo aprobado";
const FRASE_MODELO = "Sugerido: trae una cuenta que eligió un modelo de lenguaje";
const PARRAFO_SUGERIDO = "Ninguna regla cubría algún renglón de este documento";
const NOTA_DE_APROBAR = "Al aprobar, el documento recibe su número";
const DATOS = [
  { clave: "cuenta", dt: "Cuenta" },
  { clave: "centro", dt: "Centro de costo" },
  { clave: "sede", dt: "Sede" },
  { clave: "total", dt: "Total" },
] as const;
// Los bloques plegados, en el orden del contrato; `llego` y `recibo` solo cuando aplican.
const ORDEN_DE_BLOQUES = ["lineas", "porque", "llego", "recibo", "historia", "comentarios"] as const;

// ---------- Sin JavaScript: el HTML del servidor ----------

// Cuántos toques hacen falta para llegar a un elemento desde la página recién abierta: uno por cada <details> cerrado
// que lo envuelve (salvo si está en su propio <summary>) y uno por cada <dialog> cerrado. Corre en el navegador.
function toquesHasta(el: Element | null): number {
  if (!el) return 99;
  let n = 0;
  for (let p: Element | null = el; p; p = p.parentElement) {
    const padre = p.parentElement;
    if (padre && padre.tagName === "DETAILS" && !(padre as HTMLDetailsElement).open && p.tagName !== "SUMMARY") n += 1;
    if (p.tagName === "DIALOG" && !(p as HTMLDialogElement).open) n += 1;
  }
  return n;
}

const enUnaLinea = (t: string | null | undefined): string => (t ?? "").replace(/\s+/g, " ").trim();
const sinRol = (nombre: string): string => nombre.replace(/\s*\([^)]*\)\s*$/, "").trim();

interface DocEnLaBase {
  id: string;
  modulo: string;
  estado: string;
  tipo_documento: string;
  llave_origen: string | null;
  explicacion: unknown;
  sugerido: boolean;
  total_centavos: string;
  sede: string;
  autor_id: string | null;
  autor_rol: string | null;
  autor_activo: boolean | null;
}

interface Abierto {
  id: string;
  tipo: string;
  objeto: string;
  objeto_id: string;
  de_perfil: string | null;
  para_perfil: string | null;
  para_rol: string | null;
  nota: string;
  de_nombre: string;
}

// Lo que el HTML de un formulario lleva: su acción de servidor (el campo oculto $ACTION_… o el atributo action) y los
// nombres de sus campos.
interface Formulario {
  accion: string;
  campos: string[];
}

// Cada prueba pide páginas al servidor de desarrollo, que compila la primera vez: el tiempo de 5 s de vitest no alcanza.
describe.skipIf(!activa)("Documento: las 10 filas de «nada se perdió», por rol (R53, A221)", { timeout: PRUEBA }, () => {
  let navegador: Browser;
  let sql: Base;
  const sesiones = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
  const contextos: BrowserContext[] = [];
  const navs = new Map<string, Navegador>();
  const cargadas = new Map<string, Page>();

  // Lo que la base trae.
  let porRevisar: DocEnLaBase[] = [];
  let abiertos: Abierto[] = [];
  // El documento de casi todo: uno por revisar con cuenta sugerida, de un módulo que también ve la auxiliar (en el
  // demo, la compra del botiquín del mayorista de Cable); si no hay, cualquiera por revisar que no sea nómina.
  let doc: DocEnLaBase | undefined;
  let renglones: RenglonDeArriba[] = [];
  let lineasDelDoc = 0;
  let arriba: ReturnType<typeof datosDeArriba> | undefined;
  let comentariosDelDoc = 0;
  let reciboDelDoc: "falta" | "recibido" | null = null; // null: no pide recibo
  // Uno que la auxiliar puede devolver a la sede (lo subió alguien de la sede y nadie lo tiene).
  let docDevolver: DocEnLaBase | undefined;
  // Uno por revisar con correcciones (para «Guardar la corrección como regla»).
  let docCorregido: DocEnLaBase | undefined;
  // El caso que la auxiliar le pasó al contador: el traspaso y su documento.
  let caso: { traspaso: Abierto; documento: string } | undefined;
  let motivoSinCaso = "";

  const delAuxiliar = (d: DocEnLaBase): boolean => (MODULOS_DEL_AUXILIAR as readonly string[]).includes(d.modulo);
  const explicacionDe = (d: DocEnLaBase) => leerExplicacion(typeof d.explicacion === "string" ? (JSON.parse(d.explicacion) as unknown) : d.explicacion);
  // Si el autor es de la sede, como lo ve cada persona: la página lo lee con la sesión de quien mira (la seguridad por
  // fila decide si ve el perfil del autor), así que aquí también (solo lee).
  const autorVisto = new Map<string, boolean>();
  const autorEsDeLaSede = (d: DocEnLaBase, quien: string): boolean => autorVisto.get(`${quien}|${d.autor_id ?? ""}`) ?? false;
  const abiertoDe = (d: DocEnLaBase): Abierto | undefined => abiertos.find((t) => t.objeto === "documento" && t.objeto_id === d.id);
  const rutaDe = (d: { id: string }): string => `/documentos/${d.id}`;

  // Las salidas de «Más» que la página debe ofrecer a cada rol, con la función de la página (nucleo/traspasos.ts).
  function salidasPara(quien: string, d: DocEnLaBase): string[] {
    const rol = ROL_DE[quien] ?? "dueno";
    const t = abiertoDe(d);
    const s = salidasDelDocumento({
      rol, estado: d.estado, modulo: d.modulo, aprueba: rol !== "auxiliar" || delAuxiliar(d), autorEsDeLaSede: autorEsDeLaSede(d, quien),
      abierto: t ? { tipo: t.tipo as TipoDeTraspaso, paraMi: rol === "contador" && t.tipo === "pasar_al_contador" && !t.para_perfil, deMi: false } : null,
      validada: false, puedeAutorizar: false, objeto: "documento",
    });
    return [
      ...(s.devolverALaSede ? ["devolver"] : []),
      ...(s.preguntarALaSede ? ["preguntar"] : []),
      ...(s.pasarAlContador ? ["pasar"] : []),
      ...(s.devolverALaAuxiliar ? ["devolver-auxiliar"] : []),
      ...(d.estado === "en_revision" ? ["descartar"] : []),
    ];
  }

  function nav(quien: string): Navegador {
    const n = navs.get(quien);
    if (!n) throw new Error(`${quien} no entró`);
    return n;
  }

  // El HTML del servidor de una ruta, como una persona, cargado en una página sin JavaScript (una vez por ruta).
  async function html(quien: string, ruta: string): Promise<Page> {
    const llave = `${quien}|${ruta}`;
    const guardada = cargadas.get(llave);
    if (guardada) return guardada;
    const { estado, html: cuerpo } = await nav(quien).pedir(ruta);
    expect(estado, `${ruta} responde (${quien})`).toBe(200);
    const contexto = await navegador.newContext({ javaScriptEnabled: false });
    contextos.push(contexto);
    const pagina = await contexto.newPage();
    // Sin hojas de estilo ni guiones: solo la estructura que manda el servidor.
    await pagina.setContent(cuerpo.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<link[^>]*>/g, ""), { waitUntil: "domcontentloaded" });
    cargadas.set(llave, pagina);
    return pagina;
  }

  async function esperarContenido(pagina: Page): Promise<void> {
    await pagina.waitForLoadState("load", { timeout: NAVEGACION });
    await pagina
      .waitForFunction(() => !/Cargando…/.test(document.body.innerText), undefined, { timeout: NAVEGACION })
      .catch(() => undefined);
    await pagina.waitForTimeout(300);
  }

  async function ir(pagina: Page, ruta: string): Promise<void> {
    await pagina.goto(new URL(ruta, URL_APP).toString(), { timeout: NAVEGACION });
    await esperarContenido(pagina);
  }

  // Entra una vez por persona con su correo y la contraseña de prueba; cada vista reutiliza la sesión.
  async function como(quien: string, vista: { width: number; height: number }): Promise<Page> {
    if (!sesiones.has(quien)) {
      const c = await navegador.newContext({ viewport: ESCRITORIO, locale: "es-CO" });
      contextos.push(c);
      const p = await c.newPage();
      await ir(p, "/ingreso");
      await p.getByLabel("Correo").fill(correoDe(quien));
      await p.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
      await p.getByRole("button", { name: "Ingresar", exact: true }).click();
      await p.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: NAVEGACION });
      await esperarContenido(p);
      sesiones.set(quien, await c.storageState());
      await c.close();
    }
    const contexto = await navegador.newContext({ viewport: vista, locale: "es-CO", storageState: sesiones.get(quien), hasTouch: vista.width < 800 });
    contextos.push(contexto);
    // El indicador de Next en desarrollo flota encima de la página; no existe en producción.
    await contexto.addInitScript(() => {
      const estilo = (): void => {
        const s = document.createElement("style");
        s.textContent = "nextjs-portal{display:none!important}";
        document.head.appendChild(s);
      };
      if (document.head) estilo();
      else document.addEventListener("DOMContentLoaded", estilo);
    });
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(NAVEGACION);
    return pagina;
  }

  const toques = async (p: Page | Locator, selector: string): Promise<number> => {
    const el = p.locator(selector).first();
    return (await el.count()) === 0 ? 99 : el.evaluate(toquesHasta);
  };
  const texto = async (p: Page | Locator, selector: string): Promise<string> => enUnaLinea(await p.locator(selector).first().textContent().catch(() => ""));
  const cuenta = (p: Page | Locator, selector: string): Promise<number> => p.locator(selector).count();
  const abierto = (l: Locator): Promise<boolean> => l.evaluate((d) => (d as HTMLDetailsElement | HTMLDialogElement).open);
  // El texto de `dentro` sin lo que va en los «?», en las hojas cerradas ni en los bloques plegados (lo que se ve sin
  // tocar nada).
  const aLaVista = (p: Page, dentro = "main"): Promise<string> =>
    p.locator(dentro).first().evaluate((m, sel) => {
      const copia = m.cloneNode(true) as HTMLElement;
      copia.querySelectorAll(sel).forEach((d) => d.remove());
      copia.querySelectorAll("details:not([open])").forEach((d) => {
        for (const hijo of [...d.children]) if (hijo.tagName !== "SUMMARY") hijo.remove();
      });
      return (copia.textContent ?? "").replace(/\s+/g, " ");
    }, `${AYUDA}, dialog:not([open])`);
  // La acción y los campos de un formulario.
  const formulario = (f: Locator): Promise<Formulario> =>
    f.evaluate((form) => {
      const accionOculta = [...form.querySelectorAll<HTMLInputElement>('input[type="hidden"]')].map((i) => i.name).find((n) => n.startsWith("$ACTION_")) ?? "";
      const atributo = form.getAttribute("action") ?? "";
      const id = form.id;
      // Los campos del formulario, también los de fuera que lo nombran con form="<id>".
      const fuera = id ? [...document.querySelectorAll(`[form="${CSS.escape(id)}"]`)] : [];
      const campos = [...form.querySelectorAll("input, select, textarea"), ...fuera]
        .map((c) => (c as HTMLInputElement).name)
        .filter((n) => n && !n.startsWith("$ACTION_"));
      return { accion: accionOculta || atributo, campos: [...new Set(campos)].sort() };
    });

  beforeAll(async () => {
    config({ path: ".env.local", quiet: true });
    sql = abrirBase();
    navegador = await chromium.launch();

    porRevisar = await sql<DocEnLaBase[]>`
      select d.id::text as id, d.modulo::text as modulo, d.estado, d.tipo_documento, d.llave_origen, d.explicacion, d.sugerido,
        d.total_centavos::text as total_centavos, s.nombre as sede, p.id::text as autor_id, p.rol::text as autor_rol, p.activo as autor_activo
      from documentos d
      join sedes s on s.id = d.sede_id
      left join fuentes f on f.id = d.fuente_id
      left join perfiles p on p.id = coalesce(f.cargada_por, d.creado_por)
      where d.empresa_id = ${EMPRESA} and d.estado = 'en_revision'
      order by d.fecha, d.id`;
    abiertos = await sql<Abierto[]>`
      select t.id::text as id, t.tipo, t.objeto, t.objeto_id::text as objeto_id, t.de_perfil::text as de_perfil, t.para_perfil::text as para_perfil,
        t.para_rol::text as para_rol, coalesce(t.nota, '') as nota, coalesce(p.nombre, '') as de_nombre
      from traspasos t left join perfiles p on p.id = t.de_perfil
      where t.empresa_id = ${EMPRESA} and t.estado = 'abierto'
      order by t.creado_en`;

    const noNomina = porRevisar.filter((d) => d.modulo !== "nomina");
    doc =
      noNomina.find((d) => d.sugerido && delAuxiliar(d) && !abiertoDe(d)) ??
      noNomina.find((d) => d.sugerido && delAuxiliar(d)) ??
      noNomina.find((d) => delAuxiliar(d) && !abiertoDe(d)) ??
      noNomina[0];
    docDevolver = noNomina.find((d) => delAuxiliar(d) && d.autor_rol === "colaborador" && d.autor_activo === true && !abiertos.some((t) => t.objeto_id === d.id));
    for (const quien of TRES) {
      const cliente = await entrar(CLAVE_DE[quien] ?? "duena");
      for (const d of [doc, docDevolver]) {
        if (!d?.autor_id) continue;
        const { data } = await cliente.from("perfiles").select("rol, activo").eq("id", d.autor_id).maybeSingle();
        autorVisto.set(`${quien}|${d.autor_id}`, data?.rol === "colaborador" && data.activo === true);
      }
    }
    docCorregido = noNomina.find((d) => explicacionDe(d).correcciones.length > 0);

    if (doc) {
      const lineas = await sql<{ id: string; orden: number; cuenta: string; centro_costo: string | null; descripcion: string | null; explicacion: unknown }[]>`
        select id::text as id, orden, cuenta, centro_costo, descripcion, explicacion from lineas where documento_id = ${doc.id} order by orden`;
      lineasDelDoc = lineas.length;
      const catalogo = await sql<{ codigo: string; nombre: string }[]>`
        select codigo, nombre from catalogo_wo where empresa_id = ${EMPRESA} and tipo = 'cuenta'`;
      const nombreDeCuenta = new Map(catalogo.map((c) => [c.codigo, c.nombre]));
      const e = explicacionDe(doc);
      arriba = datosDeArriba({
        campos: e.campos,
        correcciones: e.correcciones,
        sede: doc.sede,
        total: pesos(doc.total_centavos),
        nombreDeCuenta: (codigo) => nombreDeCuenta.get(codigo) ?? "",
        lineas: lineas.map((l) => {
          const x = (l.explicacion ?? {}) as { origen?: unknown; antes?: { origen?: unknown } | null };
          return { id: l.id, orden: Number(l.orden), cuenta: l.cuenta ?? "", centro: l.centro_costo ?? "", descripcion: l.descripcion ?? "", origen: String(x.origen ?? ""), origenAntes: String(x.antes?.origen ?? "") };
        }),
      });
      renglones = arriba.renglones;
      const [c] = await sql<{ n: number }[]>`select count(*)::int as n from comentarios where documento_id = ${doc.id}`;
      comentariosDelDoc = c?.n ?? 0;
      const llave = doc.llave_origen ?? "";
      if (doc.modulo === "compras" && doc.tipo_documento === "FC" && llave.startsWith("wo:")) {
        const [r] = await sql<{ n: number }[]>`
          select count(*)::int as n from recibos_bien
          where empresa_id = ${EMPRESA} and id_wo = ${Number(llave.slice(3))} and deshecho_en is null and reemplazado_por is null`;
        reciboDelDoc = (r?.n ?? 0) > 0 ? "recibido" : "falta";
      }
    }

    // El caso que la auxiliar le pasó al contador: sobre un documento, o sobre el recibo de una compra (su documento es
    // la compra que causó World Office con ese número).
    const pasado = abiertos.find((t) => t.tipo === "pasar_al_contador");
    if (!pasado) {
      motivoSinCaso = "Nada que la auxiliar le haya pasado al contador sigue abierto en esta base (el demo deja uno sobre el recibo de las frutas).";
    } else if (pasado.objeto === "documento") {
      caso = { traspaso: pasado, documento: pasado.objeto_id };
    } else if (pasado.objeto === "recibo") {
      const [d] = await sql<{ id: string }[]>`
        select d.id::text as id from recibos_bien r join documentos d on d.empresa_id = r.empresa_id and d.llave_origen = 'wo:' || r.id_wo
        where r.id = ${pasado.objeto_id} limit 1`;
      if (d) caso = { traspaso: pasado, documento: d.id };
      else motivoSinCaso = "El caso pasado al contador es de un recibo cuya compra no está en la base.";
    } else {
      motivoSinCaso = `El caso pasado al contador es de un ${pasado.objeto}, que no tiene página de documento.`;
    }

    for (const quien of TRES) {
      const n = new Navegador();
      expect((await n.ingresar(quien)).destino, `${quien} entra`).not.toMatch(/^\/ingreso/);
      navs.set(quien, n);
    }
  }, 240_000);

  afterAll(async () => {
    for (const c of contextos) await c.close().catch(() => undefined);
    await navegador?.close();
    await sql?.end({ timeout: 5 });
  }, 120_000);

  const exigirDoc = (contexto: { skip: (nota?: string) => void }): DocEnLaBase | undefined => {
    if (!doc) contexto.skip("Nada por revisar en esta base (fuera de la nómina): no hay documento que abrir.");
    return doc;
  };

  // ---------- Una comprobación por fila de «Documento» (sobre el HTML del servidor) ----------

  it("fila 1 · Título y línea de datos: a la vista (0 toques), para los tres roles", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d) return;
    for (const quien of TRES) {
      const p = await html(quien, rutaDe(d));
      expect(await texto(p, "main h1"), `${quien}: el título`).not.toBe("");
      expect(await toques(p, "main h1"), `${quien}: el título, a la vista`).toBe(0);
      const linea = p.locator("p[data-linea-de-datos]");
      expect(await linea.count(), `${quien}: la línea de datos`).toBe(1);
      const t = enUnaLinea(await linea.textContent());
      if (esModulo(d.modulo)) expect(t, `${quien}: el módulo`).toContain(NOMBRE_MODULO[d.modulo]);
      // Como la maqueta («después»): «{proveedor} · {módulo} · {fecha}». La sede y el total ya no se repiten en la
      // línea: están arriba y grandes en la tarjeta de cuatro datos (fila 2), también a la vista.
      expect(t, `${quien}: la fecha`).toMatch(/\d{1,2} de [a-z]+ de \d{4}/);
      expect(await linea.evaluate(toquesHasta), `${quien}: a la vista`).toBe(0);
      const sede = p.locator('div[data-dato="sede"] dd[data-valor]');
      expect(enUnaLinea(await sede.textContent()), `${quien}: la sede, en la tarjeta`).toContain(d.sede);
      expect(await sede.evaluate(toquesHasta), `${quien}: la sede, a la vista`).toBe(0);
      const total = p.locator('div[data-dato="total"] dd[data-valor]');
      expect(enUnaLinea(await total.textContent()), `${quien}: el total, en la tarjeta`).toContain(pesos(d.total_centavos));
    }
  });

  it("fila 2 · «Por qué tiene estos valores»: tarjeta de cuatro datos (cuenta, centro de costo, sede, total) con su origen, a la vista, para los tres roles", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d || !arriba) return;
    for (const quien of TRES) {
      const p = await html(quien, rutaDe(d));
      const sec = p.locator('section[aria-labelledby="valores"]');
      expect(await sec.count(), `${quien}: la tarjeta`).toBe(1);
      expect(await texto(sec, "h2#valores"), `${quien}: su título, para lector de pantalla`).toBe("Por qué tiene estos valores");
      expect(((await sec.locator("h2#valores").getAttribute("class")) ?? "").split(/\s+/), `${quien}: el título, sr-only`).toContain("sr-only");
      const datos = sec.locator("dl div[data-dato]");
      expect(await datos.count(), `${quien}: cuatro datos`).toBe(4);
      for (const [i, esperado] of DATOS.entries()) {
        const div = datos.nth(i);
        expect(await div.getAttribute("data-dato"), `${quien}: el dato ${i + 1}, en orden`).toBe(esperado.clave);
        expect(await texto(div, "dt"), `${quien}: ${esperado.clave}, su nombre`).toBe(esperado.dt);
        const valor = await texto(div, "dd[data-valor]");
        const origen = await texto(div, "dd[data-origen]");
        expect(valor, `${quien}: ${esperado.clave}, su valor`).not.toBe("");
        expect(origen, `${quien}: ${esperado.clave}, su origen (nunca vacío)`).not.toBe("");
        const calculado = arriba.datos[i];
        if (calculado) {
          expect(valor, `${quien}: ${esperado.clave}, el valor de datosDeArriba`).toContain(calculado.valor);
          expect(origen, `${quien}: ${esperado.clave}, el origen de datosDeArriba`).toContain(calculado.origen);
        }
        expect(await toques(div, "dd[data-valor]"), `${quien}: ${esperado.clave}, a la vista`).toBe(0);
        expect(await toques(div, "dd[data-origen]"), `${quien}: ${esperado.clave}, su origen a la vista`).toBe(0);
      }
    }
  });

  it("fila 3 · Corregir cuenta y centro de costo: «Cambiar» junto a cada dato abre su hoja (1 toque), con la misma acción y las mismas opciones que «Líneas»", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d) return;
    if (renglones.length === 0) {
      contexto.skip("El documento no tiene renglones: no hay «Cambiar».");
      return;
    }
    for (const quien of TRES) {
      const p = await html(quien, rutaDe(d));
      const correccion = p.locator("form#correccion");
      expect(await correccion.count(), `${quien}: form#correccion, en «Líneas»`).toBe(1);
      const deLineas = await formulario(correccion);
      expect(deLineas.accion, `${quien}: form#correccion lleva su acción`).not.toBe("");
      const hayCentros = (await cuenta(correccion, 'select[name^="centro:"]')) > 0;
      for (const [clave, prefijo, titulo] of [
        ["cuenta", "cuenta:", "Cambiar la cuenta"],
        ["centro", "centro:", "Cambiar el centro de costo"],
      ] as const) {
        if (clave === "centro" && !hayCentros) continue; // sin centros de costo en el catálogo, «Líneas» no tiene ese desplegable
        const boton = p.locator(`div[data-dato="${clave}"] button[data-panel-abre="cambiar-${clave}"]`);
        expect(await boton.count(), `${quien}: «Cambiar» junto a ${clave}`).toBe(1);
        expect(enUnaLinea(await boton.textContent()), `${quien}: dice «Cambiar»`).toMatch(/^Cambiar\b/);
        expect(await boton.evaluate(toquesHasta), `${quien}: «Cambiar» ${clave}, a la vista`).toBe(0);
        const hoja = p.locator(`dialog#cambiar-${clave}`);
        expect(await hoja.count(), `${quien}: la hoja de ${clave}`).toBe(1);
        expect(await abierto(hoja), `${quien}: la hoja, cerrada al llegar`).toBe(false);
        expect(enUnaLinea(await hoja.locator("h2").first().textContent()), `${quien}: su título`).toContain(titulo);
        const form = hoja.locator(`form#form-cambiar-${clave}`);
        expect(await form.count(), `${quien}: el formulario de la hoja`).toBe(1);
        const deHoja = await formulario(form);
        expect(deHoja.accion, `${quien}: la hoja de ${clave} usa la acción de form#correccion (corregirDocumento)`).toBe(deLineas.accion);
        expect(await form.locator('input[name="documento"]').getAttribute("value"), `${quien}: el documento`).toBe(d.id);
        // Un desplegable por renglón de la cuenta (datosDeArriba().renglones), con el nombre y las opciones de «Líneas».
        const nombres = await form.locator(`select[name^="${prefijo}"]`).evaluateAll((xs) => xs.map((x) => (x as HTMLSelectElement).name));
        expect(nombres.sort(), `${quien}: un desplegable por renglón de la cuenta`).toEqual(renglones.map((r) => `${prefijo}${r.id}`).sort());
        const diferencias = await form.evaluate((f) => {
          const malas: string[] = [];
          const opciones = (s: HTMLSelectElement): string => [...s.options].map((o) => `${o.value}=${(o.textContent ?? "").replace(/\s+/g, " ").trim()}${o.selected || o.hasAttribute("selected") ? "*" : ""}`).join("|");
          for (const s of f.querySelectorAll<HTMLSelectElement>("select")) {
            const igual = document.querySelector<HTMLSelectElement>(`form#correccion select[name="${CSS.escape(s.name)}"]`);
            if (!igual) malas.push(`${s.name}: no está en «Líneas»`);
            else if (opciones(igual) !== opciones(s)) malas.push(`${s.name}: otras opciones o otra elegida`);
          }
          return malas;
        });
        expect(diferencias, `${quien}: los desplegables de la hoja de ${clave} son los de «Líneas»`).toEqual([]);
        expect(await toques(form, "select"), `${quien}: el desplegable, a un toque`).toBe(1);
        const guardar = p.locator(`button[type="submit"][form="form-cambiar-${clave}"]`);
        expect(await guardar.count(), `${quien}: «Guardar la corrección» al pie`).toBe(1);
        expect(enUnaLinea(await guardar.textContent()), `${quien}: su texto`).toContain("Guardar la corrección");
      }
      if (!hayCentros) expect(await cuenta(p, 'button[data-panel-abre="cambiar-centro"]'), `${quien}: sin centros en «Líneas», sin «Cambiar» el centro`).toBe(0);
    }
  });

  it("fila 4 · «Guardar la corrección como regla»: sin corrección no está; después de corregir, «Solo para {sede}» y «Para todas las sedes» a la vista", async (contexto) => {
    const d = exigirDoc(contexto);
    if (d && explicacionDe(d).correcciones.length === 0) {
      for (const quien of TRES) expect(await cuenta(await html(quien, rutaDe(d)), "section[data-regla]"), `${quien}: sin corrección, sin «Guardar como regla»`).toBe(0);
    }
    if (!docCorregido) {
      contexto.skip("Ningún documento por revisar tiene correcciones en esta base (la prueba no corrige: no escribe en la base); la oferta no se puede mirar.");
      return;
    }
    const ofertas = await ofertasDeRegla(await entrar("duena"), docCorregido.id);
    const p = await html(CECILIA, rutaDe(docCorregido));
    if (ofertas.length === 0) {
      expect(await cuenta(p, "section[data-regla]"), "sin ofertas, sin la sección").toBe(0);
      contexto.skip("El documento corregido no tiene renglones que se puedan guardar como regla (ya existe la regla o no es de compras).");
      return;
    }
    const sec = p.locator("section[data-regla]");
    expect(await sec.count(), "la sección").toBe(1);
    expect(enUnaLinea(await sec.textContent()), "su pregunta").toContain("¿Guardar la corrección como regla?");
    expect(await sec.locator(AYUDA).count(), "su «?»").toBeGreaterThanOrEqual(1);
    for (const oferta of ofertas) {
      for (const [alcance, boton] of [
        ["sede", `Solo para ${docCorregido.sede}`],
        ["todas", "Para todas las sedes"],
      ] as const) {
        const f = sec.locator("form").filter({ has: p.locator(`input[name="linea"][value="${oferta.linea}"]`) }).filter({ has: p.locator(`input[name="alcance"][value="${alcance}"]`) });
        expect(await f.count(), `${oferta.item}: el formulario «${alcance}»`).toBe(1);
        expect((await formulario(f)).campos, `${oferta.item}: los campos de hoy`).toEqual(expect.arrayContaining(["alcance", "documento", "linea"]));
        expect(enUnaLinea(await f.locator('button[type="submit"]').textContent()), `${oferta.item}: «${boton}»`).toContain(boton);
        expect(await toques(f, 'button[type="submit"]'), `${oferta.item}: a la vista`).toBe(0);
      }
    }
  });

  it("fila 5 · «Lo que trae de distinto»: a la vista, en una línea ámbar, con las alertas del documento", async (contexto) => {
    const conAlertas = porRevisar.filter((d) => d.modulo !== "nomina" && explicacionDe(d).alertas.length > 0);
    const d = doc && explicacionDe(doc).alertas.length > 0 ? doc : conAlertas[0];
    if (!d) {
      contexto.skip("Ningún documento por revisar trae alertas en esta base: la línea no se puede mirar.");
      return;
    }
    for (const quien of TRES) {
      if (quien === NATALIA && !delAuxiliar(d)) continue;
      const p = await html(quien, rutaDe(d));
      const linea = p.locator("p[data-distinto]");
      expect(await linea.count(), `${quien}: la línea`).toBe(1);
      const t = enUnaLinea(await linea.textContent());
      expect(t, `${quien}: empieza por «Lo que trae de distinto»`).toMatch(/^Lo que trae de distinto/);
      for (const a of explicacionDe(d).alertas) expect(t, `${quien}: la alerta`).toContain(enUnaLinea(a).slice(0, 60));
      expect(await linea.evaluate(toquesHasta), `${quien}: a la vista`).toBe(0);
    }
    // Uno sin alertas no la lleva.
    const sin = porRevisar.find((x) => x.modulo !== "nomina" && explicacionDe(x).alertas.length === 0);
    if (sin) expect(await cuenta(await html(CECILIA, rutaDe(sin)), "p[data-distinto]"), "sin alertas, sin la línea").toBe(0);
  });

  it("fila 6 · Caja «Sugerido»: «Sugerido» y la confianza junto a la cuenta (a la vista); la explicación de hoy, en el «?» (1 toque)", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d) return;
    if (!d.sugerido) {
      contexto.skip("Ningún documento por revisar tiene cuenta sugerida en esta base (el demo deja la compra del botiquín del mayorista de Cable).");
      return;
    }
    const e = explicacionDe(d);
    const porHistorial = e.sugerencias.length > 0 && e.sugerencias.every((s) => s.porHistorial);
    const frase = porHistorial ? FRASE_HISTORIAL : FRASE_MODELO;
    const orden = { baja: 0, media: 1, alta: 2 } as const;
    const peor = e.sugerencias.filter((s) => s.confianza !== null).sort((a, b) => orden[a.confianza ?? "alta"] - orden[b.confianza ?? "alta"])[0];
    for (const quien of TRES) {
      const p = await html(quien, rutaDe(d));
      const dato = p.locator('div[data-dato="cuenta"]');
      const marca = dato.locator("[data-sugerido]");
      expect(await marca.count(), `${quien}: «Sugerido» junto a la cuenta`).toBe(1);
      expect(enUnaLinea(await marca.textContent()), `${quien}: dice «Sugerido»`).toContain("Sugerido");
      expect(await marca.evaluate(toquesHasta), `${quien}: «Sugerido», a la vista`).toBe(0);
      if (peor?.confianza) {
        const insignia = dato.locator("[data-confianza]");
        expect(await insignia.count(), `${quien}: la confianza junto a la cuenta`).toBe(1);
        expect(enUnaLinea(await insignia.textContent()), `${quien}: la de menos confianza`).toContain(`Confianza ${peor.confianza}`);
        expect(await insignia.evaluate(toquesHasta), `${quien}: la confianza, a la vista`).toBe(0);
      }
      const q = dato.locator(ayuda("Sugerido"));
      expect(await q.count(), `${quien}: el «?» «Sugerido»`).toBe(1);
      expect(await abierto(q), `${quien}: cerrado al llegar`).toBe(false);
      const negrita = q.locator("b, strong").filter({ hasText: frase });
      expect(await negrita.count(), `${quien}: la frase de hoy, en negrita`).toBeGreaterThanOrEqual(1);
      const t = enUnaLinea(await q.locator('[role="note"]').textContent());
      expect(t.indexOf(frase), `${quien}: el texto empieza por la frase (después del título)`).toBeGreaterThanOrEqual(0);
      expect(t.indexOf(frase), `${quien}: la frase antes del párrafo`).toBeLessThan(t.indexOf(PARRAFO_SUGERIDO));
      expect(t, `${quien}: el párrafo de hoy`).toContain("Es una sugerencia, no una regla: revísala.");
      if (peor?.porque) expect(t, `${quien}: el porqué de la confianza`).toContain(enUnaLinea(peor.porque).slice(0, 50));
      expect(await negrita.first().evaluate(toquesHasta), `${quien}: a un toque`).toBe(1);
      expect(await aLaVista(p), `${quien}: la explicación no queda a la vista`).not.toContain(PARRAFO_SUGERIDO);
    }
    // Uno sin sugerencia no lleva la marca.
    const sin = porRevisar.find((x) => !x.sugerido && x.modulo !== "nomina");
    if (sin) expect(await cuenta(await html(CECILIA, rutaDe(sin)), "[data-sugerido]"), "sin sugerencia, sin «Sugerido»").toBe(0);
  });

  it("fila 7 · «Aprobar este documento»: a la vista; su nota, en el «?» «Qué pasa al aprobar» (1 toque), para los tres roles", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d) return;
    for (const quien of TRES) {
      const p = await html(quien, rutaDe(d));
      const acciones = p.locator("div[data-acciones]");
      expect(await acciones.count(), `${quien}: las acciones`).toBe(1);
      const boton = acciones.locator("#aprobar-documento");
      expect(await boton.count(), `${quien}: «Aprobar este documento»`).toBe(1);
      expect(enUnaLinea(await boton.textContent()), `${quien}: su texto`).toBe("Aprobar este documento");
      expect(await boton.evaluate(toquesHasta), `${quien}: a la vista`).toBe(0);
      // El mismo formulario de hoy (aprobarSeleccion): el documento y a dónde volver.
      const f = acciones.locator("form").filter({ has: p.locator("#aprobar-documento") });
      const campos = await formulario(f);
      expect(campos.accion, `${quien}: con su acción`).not.toBe("");
      expect(campos.campos, `${quien}: los campos de hoy`).toEqual(expect.arrayContaining(["doc", "volver"]));
      expect(await f.locator('input[name="doc"]').getAttribute("value"), `${quien}: este documento`).toBe(d.id);
      const q = acciones.locator(ayuda("Qué pasa al aprobar"));
      expect(await q.count(), `${quien}: el «?» «Qué pasa al aprobar»`).toBe(1);
      expect(enUnaLinea(await q.textContent()), `${quien}: la nota de hoy`).toContain(NOTA_DE_APROBAR);
      expect(await q.getByText(NOTA_DE_APROBAR).first().evaluate(toquesHasta), `${quien}: a un toque`).toBe(1);
      expect(await aLaVista(p), `${quien}: la nota no queda a la vista`).not.toContain(NOTA_DE_APROBAR);
      // Un solo botón principal: lo demás va en «Más».
      expect(await cuenta(p, 'main button[data-panel-abre="mas"]'), `${quien}: «Más»`).toBe(1);
    }
  });

  it("fila 8 · «Devolver a la sede…», «Preguntarle a…», «Pasar al contador…», «Descartar…»: en «Más», cada uno con su campo (2 toques como máximo)", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d) return;
    // Los campos que cada salida envía hoy (components/traspasos.tsx y el formulario de descartar).
    const CAMPOS: Record<string, { titulo: RegExp; campos: string[]; campo: string }> = {
      devolver: { titulo: /^Devolver a la sede…/, campos: ["id", "motivo", "nota", "objeto", "volver"], campo: 'select[name="motivo"]' },
      preguntar: { titulo: /^Preguntarle a .+…/, campos: ["documento", "para", "texto", "volver"], campo: 'input[name="texto"]' },
      pasar: { titulo: /^Pasar al contador…/, campos: ["id", "nota", "objeto", "volver"], campo: 'input[name="nota"]' },
      "devolver-auxiliar": { titulo: /^Devolvérselo a .+…/, campos: ["nota", "traspaso", "volver"], campo: 'input[name="nota"]' },
      descartar: { titulo: /^Descartar este documento…/, campos: ["documento", "motivo"], campo: 'input[name="motivo"]' },
    };
    const casos: [string, DocEnLaBase][] = TRES.map((q) => [q, d]);
    if (docDevolver) for (const q of [HERNAN, NATALIA]) casos.push([q, docDevolver]);
    let vioDevolver = false;
    for (const [quien, documento] of casos) {
      const esperadas = salidasPara(quien, documento);
      const p = await html(quien, rutaDe(documento));
      const mas = p.locator("dialog#mas");
      const boton = p.locator('div[data-acciones] button[data-panel-abre="mas"]');
      expect(await boton.count(), `${quien}: «Más»`).toBe(1);
      expect(enUnaLinea(await boton.textContent()), `${quien}: dice «Más»`).toMatch(/^Más\b/);
      expect(await boton.evaluate(toquesHasta), `${quien}: «Más», a la vista`).toBe(0);
      expect(await mas.count(), `${quien}: la hoja «Más»`).toBe(1);
      expect(await abierto(mas), `${quien}: cerrada al llegar`).toBe(false);
      expect(enUnaLinea(await mas.locator("h2").first().textContent()), `${quien}: su título`).toContain("Más acciones");
      for (const [ancla, e] of Object.entries(CAMPOS)) {
        const plegado = p.locator(`details#${ancla}`);
        if (!esperadas.includes(ancla)) {
          expect(await plegado.count(), `${quien}: sin «${ancla}» (no le toca)`).toBe(0);
          continue;
        }
        if (ancla === "devolver") vioDevolver = true;
        expect(await plegado.count(), `${quien}: «${ancla}»`).toBe(1);
        expect(await plegado.evaluate((x) => x.closest("dialog")?.id ?? ""), `${quien}: «${ancla}», dentro de «Más»`).toBe("mas");
        expect(enUnaLinea(await plegado.locator(":scope > summary").textContent()), `${quien}: «${ancla}», su título`).toMatch(e.titulo);
        expect(await plegado.locator(":scope > summary").evaluate(toquesHasta), `${quien}: «${ancla}», a un toque (la hoja)`).toBe(1);
        const f = plegado.locator("form");
        expect(await f.count(), `${quien}: «${ancla}», su formulario`).toBe(1);
        const campos = await formulario(f);
        expect(campos.accion, `${quien}: «${ancla}», con su acción`).not.toBe("");
        expect(campos.campos, `${quien}: «${ancla}», los campos de hoy`).toEqual(expect.arrayContaining(e.campos));
        expect(await toques(f, e.campo), `${quien}: «${ancla}», su campo a dos toques (hoja y plegable)`).toBe(2);
      }
    }
    // Con un documento de la sede sin traspaso abierto, «Devolver a la sede…» se miró (si no, la base no lo trae).
    const alguienDevuelve = docDevolver !== undefined && [HERNAN, NATALIA].some((q) => salidasPara(q, docDevolver as DocEnLaBase).includes("devolver"));
    expect(vioDevolver, "«Devolver a la sede…» se miró sobre un documento de la sede").toBe(alguienDevuelve);
  });

  it("fila 9 · «Cómo llegó hasta ti» (contador): la nota de la auxiliar a la vista; el recorrido, plegado; «Devolvérselo a …», en «Más»", async (contexto) => {
    if (!caso) {
      contexto.skip(motivoSinCaso);
      return;
    }
    const p = await html(HERNAN, rutaDe({ id: caso.documento }));
    const linea = p.locator("p[data-te-lo-paso]");
    expect(await linea.count(), "la línea «Te lo pasó»").toBe(1);
    const t = enUnaLinea(await linea.textContent());
    expect(t, "quién").toContain(`Te lo pasó ${sinRol(caso.traspaso.de_nombre).split(" ")[0] ?? ""}`);
    if (caso.traspaso.nota) expect(t, "con la nota").toContain(enUnaLinea(caso.traspaso.nota));
    expect(await linea.evaluate(toquesHasta), "a la vista").toBe(0);
    const llego = p.locator('details[data-bloque="llego"]');
    expect(await llego.count(), "«Cómo llegó hasta ti», plegado").toBe(1);
    expect(await abierto(llego), "cerrado al llegar").toBe(false);
    expect(enUnaLinea(await llego.locator(":scope > summary").textContent()), "su título").toContain("Cómo llegó hasta ti");
    expect(enUnaLinea(await llego.locator(":scope > summary").textContent()), "quién pasó por él").toContain("Auxiliar");
    expect(await llego.locator("ol > li").count(), "el recorrido completo").toBeGreaterThanOrEqual(2);
    expect(await toques(llego, "ol > li"), "a un toque").toBe(1);
    const devolver = p.locator("dialog#mas details#devolver-auxiliar");
    expect(await devolver.count(), "«Devolvérselo a …», en «Más»").toBe(1);
    expect(await devolver.locator('input[name="traspaso"]').getAttribute("value"), "sobre este traspaso").toBe(caso.traspaso.id);
    expect(await toques(devolver, 'input[name="nota"]'), "su nota, a dos toques").toBe(2);
    // El caso de un recibo pasado: «Decide cómo queda», a la vista.
    if (caso.traspaso.objeto === "recibo") {
      const decide = p.locator("section[data-caso]");
      expect(await decide.count(), "el caso del contador").toBe(1);
      const td = enUnaLinea(await decide.textContent());
      expect(td).toContain("Pedirle la nota crédito al proveedor");
      expect(td).toContain("Dejarlo como llegó");
      expect(await toques(decide, 'button[type="submit"]'), "a la vista").toBe(0);
    }
  });

  it("fila 10 · «Recibo del bien», «Por qué quedó así», «Líneas», «Historia», «Comentarios»: bloques plegados con su resumen, en orden, para los tres roles", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d) return;
    for (const quien of TRES) {
      const p = await html(quien, rutaDe(d));
      const bloques = await p.locator("main details[data-bloque]").evaluateAll((xs) =>
        xs.map((x) => ({
          clave: x.getAttribute("data-bloque") ?? "",
          abierto: (x as HTMLDetailsElement).open,
          resumen: (x.querySelector(":scope > summary")?.textContent ?? "").replace(/\s+/g, " ").trim(),
        })),
      );
      const claves = bloques.map((b) => b.clave);
      const esperadas = ORDEN_DE_BLOQUES.filter((c) => c !== "llego" && (c !== "recibo" || reciboDelDoc !== null));
      if (quien === HERNAN && claves.includes("llego")) esperadas.splice(2, 0, "llego");
      expect(claves, `${quien}: los bloques, en el orden del contrato`).toEqual(esperadas);
      for (const b of bloques) {
        expect(b.abierto, `${quien}: «${b.clave}», cerrado al llegar`).toBe(false);
        expect(b.resumen, `${quien}: «${b.clave}», con su resumen`).not.toBe("");
      }
      const resumen = (clave: string): string => bloques.find((b) => b.clave === clave)?.resumen ?? "";
      expect(resumen("lineas"), `${quien}: «Líneas», su título`).toContain("Líneas");
      expect(resumen("lineas"), `${quien}: «Líneas», cuántos renglones`).toContain(lineasDelDoc === 1 ? "1 renglón" : `${lineasDelDoc} renglones`);
      expect(resumen("porque"), `${quien}: «Por qué quedó así»`).toContain("Por qué quedó así");
      expect(resumen("porque"), `${quien}: su resumen`).toContain("De dónde salió cada valor");
      expect(resumen("historia"), `${quien}: «Historia»`).toMatch(/^Historia\s*\S/);
      expect(resumen("comentarios"), `${quien}: «Comentarios», con su número`).toMatch(new RegExp(`^Comentarios\\s*${comentariosDelDoc}\\b`));
      if (reciboDelDoc) {
        expect(resumen("recibo"), `${quien}: «Recibo del bien»`).toContain("Recibo del bien");
        expect(resumen("recibo"), `${quien}: su estado`).toContain(reciboDelDoc === "falta" ? "Falta que la sede confirme" : "Recibido en la sede");
      }
      // «Líneas» trae form#correccion con sus desplegables y «Guardar la corrección…».
      const lineas = p.locator('details[data-bloque="lineas"]');
      expect(await lineas.locator("form#correccion").count(), `${quien}: form#correccion, en «Líneas»`).toBe(1);
      expect(await lineas.locator('form#correccion select[name^="cuenta:"]').count(), `${quien}: un desplegable de cuenta por renglón`).toBe(lineasDelDoc);
      expect(await lineas.locator('form#correccion select[name="tercero"]').count(), `${quien}: «Proveedor»`).toBe(1);
      expect(enUnaLinea(await lineas.locator("form#correccion").textContent()), `${quien}: «Guardar la corrección…»`).toContain("Guardar la corrección de cuenta, centro de costo o proveedor");
      expect(await toques(lineas, 'form#correccion select[name^="cuenta:"]'), `${quien}: a un toque`).toBe(1);
      // «Por qué quedó así» trae los pares de hoy.
      const porque = p.locator('details[data-bloque="porque"]');
      const campos = explicacionDe(d).campos;
      expect(await porque.locator("dl").count(), `${quien}: los pares`).toBeGreaterThanOrEqual(1);
      const tp = enUnaLinea(await porque.textContent());
      for (const c of campos.slice(0, 6)) expect(tp, `${quien}: el par «${c.campo}»`).toContain(c.campo);
      // «Comentarios» con id="comentarios" (#comentarios lo abre) y el formulario de hoy.
      const comentarios = p.locator('details[data-bloque="comentarios"]');
      expect(await comentarios.evaluate((x) => x.id === "comentarios" || x.querySelector('[id="comentarios"]') !== null), `${quien}: id="comentarios"`).toBe(true);
      const f = comentarios.locator("form").filter({ has: p.locator('input[name="texto"]') });
      expect(await f.count(), `${quien}: el formulario de comentar`).toBe(1);
      expect((await formulario(f)).campos, `${quien}: sus campos de hoy`).toEqual(expect.arrayContaining(["documento", "texto", "volver"]));
      expect(await toques(f, 'input[name="texto"]'), `${quien}: a un toque`).toBe(1);
      // Lo de dentro no queda a la vista.
      expect(await aLaVista(p), `${quien}: el texto de «Comentarios» no queda a la vista`).not.toContain("Para preguntar o aclarar algo de este documento");
    }
  });

  // ---------- De toque, con Playwright ----------

  it("390 px: «Cambiar» la cuenta abre su hoja como modal; Escape la cierra y el foco vuelve a «Cambiar»; «Más», igual", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d) return;
    const p = await como(CECILIA, TELEFONO);
    try {
      await ir(p, rutaDe(d));
      for (const clave of ["cambiar-cuenta", "mas"]) {
        const boton = p.locator(`main button[data-panel-abre="${clave}"]`);
        expect(await boton.count(), `«${clave}»`).toBe(1);
        await boton.tap();
        await p.waitForFunction((id) => document.querySelector(`dialog#${id}`)?.matches(":modal") ?? false, clave, { timeout: 10_000 });
        await p.waitForTimeout(300);
        expect(await p.locator(`dialog#${clave}`).isVisible(), `«${clave}», visible`).toBe(true);
        await p.keyboard.press("Escape");
        await p.waitForFunction((id) => !document.querySelector(`dialog#${id}[open]`), clave, { timeout: 10_000 });
        await p.waitForTimeout(200);
        const foco = await p.evaluate(() => document.activeElement?.closest("[data-panel-abre]")?.getAttribute("data-panel-abre") ?? "");
        expect(foco, `«${clave}»: el foco vuelve al botón`).toBe(clave);
      }
    } finally {
      await p.close();
    }
  }, PRUEBA);

  it("/documentos/<id>#devolver abre «Más» con «Devolver a la sede…» abierto (teclas D y P de la bandeja)", async (contexto) => {
    const quien = docDevolver ? TRES.find((q) => salidasPara(q, docDevolver as DocEnLaBase).includes("devolver")) : undefined;
    if (!docDevolver || !quien) {
      contexto.skip("Ningún documento por revisar de la sede sin traspaso abierto que alguien pueda devolver a la sede: no hay «Devolver a la sede…» que abrir.");
      return;
    }
    const p = await como(quien, TELEFONO);
    try {
      await ir(p, `${rutaDe(docDevolver)}#devolver`);
      await p.waitForFunction(() => document.querySelector("dialog#mas")?.matches(":modal") ?? false, undefined, { timeout: 10_000 });
      expect(await p.locator("dialog#mas details#devolver").evaluate((x) => (x as HTMLDetailsElement).open), "«Devolver a la sede…», abierto").toBe(true);
      expect(await p.locator('dialog#mas details#devolver select[name="motivo"]').isVisible(), "su motivo, a la vista").toBe(true);
    } finally {
      await p.close();
    }
  }, PRUEBA);

  // axe en 0 (serias y críticas): la página, con la hoja de «Cambiar» abierta y con «Más» abierto, para los tres roles.
  it.each([TELEFONO, ESCRITORIO])("axe en 0 a $width px: la página, la hoja de «Cambiar» y «Más» (dueña, contador y auxiliar)", async (vista) => {
    if (!doc) return;
    const hallazgos: string[] = [];
    const revisar = async (p: Page, quien: string, nombre: string): Promise<void> => {
      await p.waitForTimeout(250);
      const r = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      hallazgos.push(...r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${quien} · ${nombre}: ${v.id} (${v.nodes.length})`));
    };
    for (const quien of TRES) {
      const p = await como(quien, vista);
      try {
        await ir(p, rutaDe(doc));
        await revisar(p, quien, "página");
        for (const clave of ["cambiar-cuenta", "mas"]) {
          const boton = p.locator(`main button[data-panel-abre="${clave}"]`);
          if ((await boton.count()) === 0) {
            hallazgos.push(`${quien} · ${clave}: no está el botón`);
            continue;
          }
          await boton.click();
          try {
            await p.waitForFunction((id) => document.querySelector(`dialog#${id}`)?.matches(":modal") ?? false, clave, { timeout: 10_000 });
          } catch (error) {
            hallazgos.push(`${quien} · ${clave}: no se abrió (${(error as Error).message.split("\n")[0]})`);
            continue;
          }
          await revisar(p, quien, clave);
          await p.keyboard.press("Escape");
          await p.waitForFunction((id) => !document.querySelector(`dialog#${id}[open]`), clave, { timeout: 10_000 }).catch(() => undefined);
        }
      } finally {
        await p.close();
      }
    }
    expect(hallazgos).toEqual([]);
  }, 600_000);

  it("sin desborde de lado en 320 px: la página, la hoja de «Cambiar» y «Más» (dueña, contador y auxiliar)", async (contexto) => {
    const d = exigirDoc(contexto);
    if (!d) return;
    const desbordes: string[] = [];
    for (const quien of TRES) {
      const p = await como(quien, ESTRECHO);
      try {
        await ir(p, rutaDe(d));
        const ancho = async (nombre: string): Promise<void> => {
          await p.waitForTimeout(150);
          const a = await p.evaluate(() => document.documentElement.scrollWidth);
          if (a > 320) desbordes.push(`${quien} · ${nombre}: ${a} px`);
        };
        await ancho("página");
        for (const clave of ["cambiar-cuenta", "mas"]) {
          const boton = p.locator(`main button[data-panel-abre="${clave}"]`);
          if ((await boton.count()) === 0) {
            desbordes.push(`${quien} · ${clave}: no está el botón`);
            continue;
          }
          await boton.click();
          await p.waitForSelector(`dialog#${clave}[open]`, { timeout: 10_000 }).catch(() => undefined);
          await ancho(clave);
          await p.keyboard.press("Escape");
          await p.waitForFunction((id) => !document.querySelector(`dialog#${id}[open]`), clave, { timeout: 10_000 }).catch(() => undefined);
        }
      } finally {
        await p.close();
      }
    }
    expect(desbordes).toEqual([]);
  }, PRUEBA);
});
