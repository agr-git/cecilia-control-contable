import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { AYUDA, ESTADOS_EN_PALABRAS, MANUAL, PANTALLAS_HIJAS, PARTES_DEL_MANUAL } from "./ayuda";
import { navegacionDe, puedeAbrir } from "../components/marco/navegacion";
import { modulos } from "../motores/registro";
import { terminosInternosEn } from "./palabras";
import { ROLES } from "./permisos";
import { PLAN_DE_MIGRACION } from "./plan-migracion";

// Los términos internos del PRD no llegan a la pantalla («Palabras en pantalla»).
const INTERNOS = [/documento propuesto/i, /excepci[oó]n/i, /cola de salida/i, /llave de origen/i, /\bmotor(es)?\b/i, /pol[ií]tica de aprobaci[oó]n/i, /servidor doble/i, /\brechazad[oa]s?\b/i, /\bconfirmad[oa]s?\b/i, /en_revision|en_cola/];

const textosDe = (valor: unknown): string[] =>
  typeof valor === "string" ? [valor] : Array.isArray(valor) ? valor.flatMap(textosDe) : typeof valor === "object" && valor !== null ? Object.values(valor).flatMap(textosDe) : [];

describe("ayuda por rol", () => {
  it("cada rol tiene su página: qué hace cada día, cada semana y en cada cierre, y a quién acudir", () => {
    for (const rol of ROLES) {
      const pagina = AYUDA[rol];
      expect(pagina.titulo.length, rol).toBeGreaterThan(5);
      for (const momento of [pagina.cadaDia, pagina.cadaSemana, pagina.enElCierre]) {
        expect(momento.length, rol).toBeGreaterThanOrEqual(2);
        for (const paso of momento) expect(paso.que.length, rol).toBeGreaterThan(15);
      }
      expect(pagina.aQuienAcudir.length, rol).toBeGreaterThanOrEqual(2);
      expect(pagina.primerosPasos.length, rol).toBeGreaterThanOrEqual(3);
    }
    // Cuatro páginas distintas, no una repetida (R7 suma la del auxiliar contable).
    expect(new Set(ROLES.map((rol) => JSON.stringify(AYUDA[rol]))).size).toBe(4);
  });

  // R16 (paso 10 del recorrido; la maqueta, vista «Ayuda»): la dueña lee primero lo suyo en tres momentos.
  it("la dueña tiene sus tres momentos: «Cuando entras», «Al cierre del mes» y «Cuando llega alguien nuevo»", () => {
    const momentos = AYUDA.dueno.momentos ?? [];
    expect(momentos.map((m) => m.titulo)).toEqual(["Cuando entras", "Al cierre del mes", "Cuando llega alguien nuevo"]);
    expect(momentos[0]?.que).toContain("Te toca a ti");
    expect(momentos[0]?.ruta).toBe("/panel");
    expect(momentos[1]?.que).toContain("Autoriza las nóminas");
    expect(momentos[2]?.ruta).toBe("/accesos");
    // Ningún paso de la dueña lleva al inicio llamándolo «Cierre por sede»: el cierre está en /cierre.
    const todos = [...AYUDA.dueno.primerosPasos, ...AYUDA.dueno.cadaDia, ...AYUDA.dueno.cadaSemana, ...AYUDA.dueno.enElCierre, ...momentos];
    for (const paso of todos) if (paso.pantalla === "Cierre por sede") expect(paso.ruta).toBe("/cierre");
  });

  it("R49 · «Por dónde empiezo» de la dueña: tres pasos cortos que llevan a sus pantallas reales", () => {
    const pasos = AYUDA.dueno.porDondeEmpiezo ?? [];
    expect(pasos.map((p) => p.titulo)).toEqual(["Autoriza lo que te toca", "Mira cómo va cada sede", "Revisa quién tiene acceso"]);
    expect(pasos.map((p) => p.ruta)).toEqual(["/panel#te-toca", "/cierre", "/accesos"]);
    for (const p of pasos) expect(p.titulo.split(/\s+/).length, p.titulo).toBeLessThanOrEqual(5);
  });

  it("R59 · «Por dónde empiezo» del contador: tres pasos (M3, A); la auxiliar no lo lleva (M2, A) y conserva sus primeros pasos", () => {
    const pasos = AYUDA.contador.porDondeEmpiezo ?? [];
    expect(pasos.map((p) => p.titulo)).toEqual(["Resuelve lo que te toca", "Mira la bandeja", "Revisa el cierre por sede"]);
    expect(pasos.map((p) => p.ruta)).toEqual(["/inicio#te-toca", "/bandeja", "/cierre"]);
    for (const p of pasos) expect(p.titulo.split(/\s+/).length, p.titulo).toBeLessThanOrEqual(5);
    expect(AYUDA.auxiliar.porDondeEmpiezo).toBeUndefined();
    // Los cinco primeros pasos de hoy siguen en Ayuda («La primera vez») y en el manual.
    expect(AYUDA.contador.primerosPasos.length).toBe(5);
    expect(AYUDA.auxiliar.primerosPasos.length).toBe(5);
  });

  it("R61 · «Por dónde empiezo» de la colaboradora: tres pasos (M3, A) que llevan a Mi sede, Subir y Lo que cargaste", () => {
    const pasos = AYUDA.colaborador.porDondeEmpiezo ?? [];
    expect(pasos.map((p) => p.titulo)).toEqual(["Haz lo que te falta hoy", "Sube un recibo en papel", "Mira lo que cargaste"]);
    expect(pasos.map((p) => p.ruta)).toEqual(["/mi-sede#te-falta", "/mi-sede/subir", "/mi-sede/cargaste"]);
    // Los de la maqueta, tal cual («Haz lo que te falta hoy» tiene seis palabras).
    for (const p of pasos) expect(p.titulo.split(/\s+/).length, p.titulo).toBeLessThanOrEqual(6);
    // Los tres primeros pasos de hoy siguen en Ayuda y en el manual.
    expect(AYUDA.colaborador.primerosPasos.length).toBe(3);
  });

  it("cada paso que nombra una pantalla lleva a una pantalla de ese rol", () => {
    const permitidas: Record<(typeof ROLES)[number], RegExp> = {
      dueno: /^\/(panel|cierre|bandeja|salida|aprobacion|accesos|bitacora|parametros|sedes\/nueva|migracion|modulos\/[a-z]+)$/,
      // R19: su inicio y el cierre por sede.
      contador: /^\/(inicio|cierre|bandeja|salida|aprobacion|bitacora|parametros|migracion|modulos\/[a-z]+)$/,
      // Sin nómina, sin parámetros que agregar y sin «Se aprueba solo» que proponer: los ve, no los cambia.
      auxiliar: /^\/(tu-dia|de-las-sedes|bandeja|salida|aprobacion|bitacora|parametros|modulos\/(compras|egresos|conciliacion|inventarios|impuestos))$/,
      // R17: las pantallas de Mi sede (la caja, novedades, lo que cargaste).
      colaborador: /^\/(mi-sede(\/(caja|novedades|cargaste|subir))?|modulos\/(compras|inventarios|conciliacion))$/,
    };
    for (const rol of ROLES) {
      const pasos = [...AYUDA[rol].primerosPasos, ...AYUDA[rol].cadaDia, ...AYUDA[rol].cadaSemana, ...AYUDA[rol].enElCierre];
      for (const paso of pasos) if (paso.ruta) expect(paso.ruta, `${rol}: ${paso.que}`).toMatch(permitidas[rol]);
    }
  });

  it("explica las palabras de la pantalla, las mismas de la tabla del PRD", () => {
    const palabras = ESTADOS_EN_PALABRAS.map((e) => e.palabra);
    for (const palabra of ["Por revisar", "Necesita atención", "Por enviar a World Office", "En World Office", "Devuelto por World Office", "Al día", "Con pendientes", "Atrasado", "Cerrado"]) expect(palabras).toContain(palabra);
    for (const estado of ESTADOS_EN_PALABRAS) expect(estado.significa.length).toBeGreaterThan(20);
  });

  it("no usa los términos internos", () => {
    for (const texto of [...textosDe(AYUDA), ...textosDe(ESTADOS_EN_PALABRAS), ...textosDe(PLAN_DE_MIGRACION)]) {
      for (const interno of INTERNOS) expect(texto, String(interno)).not.toMatch(interno);
    }
  });

  it("explica lo de B8: la sugerencia marcada, la corrección que se vuelve regla, lo que se aprueba solo, el resumen de la semana y la vista como otra persona", () => {
    const delContador = textosDe(AYUDA.contador).join(" ");
    for (const dato of ["«Sugerido»", "No fija ningún monto", "historial de lo aprobado", "guardarlo como regla", "se apruebe solo"]) expect(delContador).toContain(dato);
    const deLaDuena = textosDe(AYUDA.dueno).join(" ");
    for (const dato of ["resumen de la semana", "se aprueba solo", "Ver como esta persona", "no se puede actuar"]) expect(deLaDuena).toContain(dato);
    const palabras = ESTADOS_EN_PALABRAS.map((e) => e.palabra);
    expect(palabras).toContain("Sugerido");
    expect(palabras).toContain("Se aprobó solo");
  });

  it("R7: el auxiliar trabaja la bandeja cada día y sabe lo que no le toca; el contador supervisa", () => {
    const delAuxiliar = textosDe(AYUDA.auxiliar).join(" ");
    // R18: su primer paso es «Tu día», su inicio.
    expect(AYUDA.auxiliar.primerosPasos[0]?.ruta).toBe("/tu-dia");
    for (const dato of ["en lote", "Deshacer", "No llegó a World Office", "cierre de caja", "datáfono"]) expect(delAuxiliar).toContain(dato);
    // Lo que no hace, dicho en palabras: cerrar, reabrir, validar la nómina, proponer qué se aprueba solo.
    for (const dato of ["No cierras", "no validas la nómina", "no propones"]) expect(delAuxiliar).toContain(dato);
    const delContador = textosDe(AYUDA.contador).join(" ");
    expect(delContador).toContain("auxiliar contable");
    expect(AYUDA.contador.primerosPasos[0]?.que).toContain("Necesita atención");
    // R19: su primer paso es su inicio, y cierra y reabre desde la sede.
    expect(AYUDA.contador.primerosPasos[0]?.ruta).toBe("/inicio");
    expect(delContador).toContain("Fuera de la plataforma");
  });

  // R53: el documento limpio pone arriba la cuenta, el centro de costo, la sede y el total con su origen, y «Cambiar»
  // junto a la cuenta y al centro de costo; el título «Por qué tiene estos valores» queda solo para lector de pantalla y
  // el reverso va en Más («Corregir con un reverso…»). La ayuda dice lo que se ve.
  it("R53: la ayuda del documento dice lo que se ve arriba, «Cambiar» y el reverso en Más", () => {
    const todo = textosDe(AYUDA).join(" ");
    expect(todo).not.toContain("lee «Por qué tiene estos valores»");
    expect(todo).not.toContain("Corrige el renglón");
    expect(todo).not.toContain("usa «Reversar este documento»");
    for (const rol of ["contador", "auxiliar"] as const) {
      const delRol = textosDe(AYUDA[rol]).join(" ");
      expect(delRol, rol).toContain("arriba, la cuenta, el centro de costo, la sede y el total");
      expect(delRol, rol).toContain("con «Cambiar»");
    }
    expect(textosDe(AYUDA.contador).join(" ")).toContain("toca Más y usa «Corregir con un reverso…»");
  });

  it("dice que nómina e impuestos no están validados por un contador", () => {
    expect(textosDe(AYUDA.contador).join(" ")).toContain("sin validar por un contador");
    expect(textosDe(AYUDA.dueno).join(" ")).toContain("sin validar por un contador");
  });
});

// Las pruebas del plan de migración pasaron a nucleo/plan-migracion.test.ts (R23), con el orden y las semanas nuevas.

// R44 · El manual de uso por rol (dueña, contador, auxiliar y sede): cinco partes, en palabras de la pantalla, y
// cada paso en una pantalla que existe en el menú del rol o en el registro de módulos. Una sola fuente: nucleo/ayuda.ts.
describe("R44: el manual de cada rol", () => {
  // Lo que no llega a la persona: los términos internos de nucleo/palabras.ts y del PRD, lo técnico y los códigos.
  const TECNICOS = [/\bdoble\b/i, /\bmotor(es)?\b/i, /\b[RDBCS]\d{1,3}(\.\d)?\b/, /\bDR-\d+/, /decisi[oó]n \d{4}/i, /#\d+/, /\bsupuesto\b/i, /\[S\]/, /\bAPI\b/, /\bendpoint/i, /\bscript\b/i];

  it("cada rol tiene las cinco partes: qué hace, su primer día, cada semana, cada mes y si algo no cuadra", () => {
    expect(PARTES_DEL_MANUAL).toEqual(["Qué haces", "Tu primer día", "Cada semana", "Cada mes", "Si algo no cuadra"]);
    for (const rol of ROLES) {
      const m = MANUAL[rol];
      expect(m.titulo, rol).toMatch(/^Manual (de la dueña|del contador|del auxiliar contable|de la sede)$/);
      expect(m.queHace.resumen.length, rol).toBeGreaterThan(80);
      expect(m.queHace.puntos.length, rol).toBeGreaterThanOrEqual(3);
      expect(m.primerDia.length, rol).toBeGreaterThanOrEqual(4);
      for (const parte of [m.cadaSemana, m.cadaMes]) {
        expect(parte.length, rol).toBeGreaterThanOrEqual(2);
        for (const tarea of parte) {
          expect(tarea.titulo.length, `${rol}: ${tarea.titulo}`).toBeGreaterThan(5);
          expect(tarea.cuando.length, `${rol}: ${tarea.titulo}`).toBeGreaterThan(3);
          // Paso a paso: dos pasos o más, cada uno una frase completa.
          expect(tarea.pasos.length, `${rol}: ${tarea.titulo}`).toBeGreaterThanOrEqual(2);
          for (const paso of tarea.pasos) expect(paso.que.length, `${rol}: ${paso.que}`).toBeGreaterThan(15);
        }
      }
      expect(m.siAlgoNoCuadra.length, rol).toBeGreaterThanOrEqual(3);
      for (const caso of m.siAlgoNoCuadra) for (const campo of [caso.si, caso.haz, caso.pregunta]) expect(campo.length, `${rol}: ${caso.si}`).toBeGreaterThan(10);
    }
    expect(new Set(ROLES.map((rol) => JSON.stringify(MANUAL[rol]))).size).toBe(4);
    // El aviso de que nómina e impuestos no los revisó un contador va arriba, a la vista, en quien los ve.
    expect(MANUAL.dueno.avisos.join(" ")).toContain("sin validar por un contador");
    for (const rol of ["contador", "auxiliar"] as const) expect(MANUAL[rol].avisos.join(" "), rol).toContain("revisado por un contador");
  });

  it("ningún texto del manual trae términos internos, palabras técnicas ni códigos", () => {
    for (const rol of ROLES) {
      for (const texto of textosDe(MANUAL[rol])) {
        expect(terminosInternosEn(texto), `${rol}: ${texto}`).toEqual([]);
        for (const interno of [...INTERNOS, ...TECNICOS]) expect(texto, `${rol}: ${String(interno)}`).not.toMatch(interno);
      }
    }
    // La ayuda de siempre tampoco cita códigos (antes decía «decisión 0007»).
    for (const texto of textosDe(AYUDA)) for (const interno of TECNICOS) expect(texto, String(interno)).not.toMatch(interno);
  });

  it("cada paso nombra una pantalla que existe en el menú del rol o en el registro de módulos, o dice que es en World Office", () => {
    for (const rol of ROLES) {
      const nav = navegacionDe(rol);
      const m = MANUAL[rol];
      const pasos = [...m.primerDia, ...m.cadaSemana.flatMap((t) => t.pasos), ...m.cadaMes.flatMap((t) => t.pasos)];
      for (const paso of pasos) {
        if (paso.enWorldOffice) {
          expect(paso.ruta, `${rol}: ${paso.que}`).toBeUndefined();
          continue;
        }
        expect(paso.ruta, `${rol}: ${paso.que}`).toBeTruthy();
        expect(paso.pantalla, `${rol}: ${paso.que}`).toBeTruthy();
        const ruta = paso.ruta ?? "";
        expect(puedeAbrir(rol, ruta), `${rol}: ${ruta}`).toBe(true);
        const entrada = nav.todas.find((e) => e.ruta === ruta) ?? (ruta.startsWith("/modulos/") ? { nombre: modulos().find((x) => `/modulos/${x.clave}` === ruta)?.nombre } : undefined);
        // Una pantalla del menú o un módulo se llama como en el menú; una pantalla hija (la caja, novedades, subir,
        // abrir una sede) lleva el nombre de la lista de pantallas hijas.
        const nombre = entrada?.nombre ?? PANTALLAS_HIJAS[ruta];
        expect(nombre, `${rol}: ${ruta} no está en el menú ni en las pantallas hijas`).toBeTruthy();
        expect(paso.pantalla, `${rol}: ${ruta}`).toBe(nombre);
      }
    }
  });

  it("cubre los módulos y las funciones de la versión 3 en el manual de cada rol", () => {
    const de = (rol: (typeof ROLES)[number]) => textosDe(MANUAL[rol]).join(" ");
    const esperado: Record<(typeof ROLES)[number], string[]> = {
      dueno: ["Personas y accesos", "Sedes", "Dejar de operar", "Impuestos de la empresa", "por sede", "Migración", "contraseña"],
      contador: ["tarjeta de crédito", "crédito bancario", "anticipo", "prestaciones", "planilla", "Leer el buzón", "avisos y tableros", "auxiliar por cuenta", "Impuestos de la empresa", "Cargar al histórico", "Cuadre", "sobrante"],
      auxiliar: ["anticipo", "tarjeta de crédito", "gastos bancarios", "Leer el buzón", "De las sedes", "Inventarios", "aseo"],
      colaborador: ["Cuadrar", "recibo", "Llegó distinto", "horas extra", "dominical", "pedido", "Novedades de nómina"],
    };
    for (const rol of ROLES) for (const dato of esperado[rol]) expect(de(rol), `${rol}: ${dato}`).toContain(dato);
  });
});

// R62 (A241) · Cada botón o título que un paso cita entre comillas angulares existe, con esas palabras, en el código de
// la pantalla que nombra: la carpeta de su ruta en app/ y lo que importa, hasta cuatro saltos (sin components/ui). Antes
// solo se comprobaba que la pantalla existiera. «N» y «…» son lo que cambia («Aprobar las N», «Cerrar …»): se busca lo
// demás. Lo que un paso cita de otra pantalla, porque se llega desde la suya, va en CITAS_DE_OTRA_PANTALLA con esa otra.
describe("R62: lo que cita la ayuda existe en su pantalla", () => {
  const RAIZ = resolve(__dirname, "..");
  const SALTOS = 4;
  // Cita → la pantalla donde está. Cada una, con su porqué.
  const CITAS_DE_OTRA_PANTALLA: Record<string, string> = {
    // Está en el documento, que se abre desde «Por enviar a World Office» (R53: «Más» del documento).
    "Corregir con un reverso…": "/documentos/x",
    // Lo dice el manual del contador para contar dónde ve la sede su pedido, y el de la sede para llegar al conteo.
    "Lo que te toca pedir esta semana": "/mi-sede",
    "Con plazo": "/mi-sede",
  };

  const carpetaDe = (ruta: string): string | null => {
    const partes = ruta.split(/[?#]/)[0]!.replace(/^\//, "").split("/");
    if (partes[0] === "modulos" && partes.length > 1) partes[1] = "[clave]";
    if (partes[0] === "documentos" && partes.length > 1) partes[1] = "[id]";
    for (const base of ["app/(privado)", "app"]) {
      const d = join(RAIZ, base, ...partes);
      if (existsSync(join(d, "page.tsx"))) return d;
    }
    return null;
  };
  const archivosDe = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? archivosDe(p) : /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [p] : [];
    });
  const resolver = (desde: string, esp: string): string | null => {
    const base = esp.startsWith("@/") ? join(RAIZ, esp.slice(2)) : esp.startsWith(".") ? resolve(dirname(desde), esp) : null;
    if (!base) return null;
    for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx"), base]) if (existsSync(c) && statSync(c).isFile()) return c;
    return null;
  };
  const codigos = new Map<string, string>();
  const codigoDe = (ruta: string): string => {
    const d = carpetaDe(ruta);
    expect(d, `${ruta}: no hay carpeta en app/`).toBeTruthy();
    const ya = codigos.get(d!);
    if (ya !== undefined) return ya;
    const vistos = new Set(archivosDe(d!));
    let frontera = [...vistos];
    for (let i = 0; i < SALTOS; i++) {
      const nuevos: string[] = [];
      for (const f of frontera)
        for (const m of readFileSync(f, "utf8").matchAll(/from\s+"([^"]+)"/g)) {
          const r = resolver(f, m[1]!);
          if (r && !vistos.has(r) && !r.includes(`${sep}components${sep}ui${sep}`)) {
            vistos.add(r);
            nuevos.push(r);
          }
        }
      frontera = nuevos;
    }
    const codigo = [...vistos].map((f) => readFileSync(f, "utf8")).join("\n");
    codigos.set(d!, codigo);
    return codigo;
  };
  const piezasDe = (cita: string): string[] =>
    cita
      .split(/…|\bN\b/)
      .map((p) => p.trim())
      .filter(Boolean);
  // Las palabras de una pieza, en orden y en la misma línea, con lo que el código ponga entre ellas (JSX y plantillas
  // parten el texto: `Aprobar {n === 1 ? … : `las ${n}`}`, `Llegó el pago de ${… "la planilla"}`).
  const escapar = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const estaEn = (codigo: string, pieza: string): boolean => new RegExp(pieza.split(/\s+/).map(escapar).join("[^\\n]{1,60}?")).test(codigo);

  it("cada cita de la ayuda y del manual está en el código de la pantalla del paso", () => {
    const pasos: [string, { que: string; ruta?: string; enWorldOffice?: boolean }][] = [];
    for (const rol of ROLES) {
      const a = AYUDA[rol];
      for (const p of [...a.primerosPasos, ...a.cadaDia, ...a.cadaSemana, ...a.enElCierre, ...(a.momentos ?? [])]) pasos.push([`ayuda de ${rol}`, p]);
      const m = MANUAL[rol];
      for (const p of [...m.primerDia, ...m.cadaSemana.flatMap((t) => t.pasos), ...m.cadaMes.flatMap((t) => t.pasos)]) pasos.push([`manual de ${rol}`, p]);
    }
    let citas = 0;
    const faltan: string[] = [];
    for (const [de, paso] of pasos) {
      if (!paso.ruta || paso.enWorldOffice) continue;
      for (const m of paso.que.matchAll(/«([^»]+)»/g)) {
        const cita = m[1]!;
        citas += 1;
        const codigo = codigoDe(CITAS_DE_OTRA_PANTALLA[cita] ?? paso.ruta);
        if (!piezasDe(cita).every((p) => estaEn(codigo, p))) faltan.push(`${de} · ${paso.ruta} · «${cita}»`);
      }
    }
    expect(faltan).toEqual([]);
    // Que la prueba mire algo: hoy son más de doscientas citas.
    expect(citas).toBeGreaterThan(200);
  });

  it("la prueba se da cuenta de una cita que no existe", () => {
    expect(estaEn(codigoDe("/ayuda"), "Un botón que nadie escribió")).toBe(false);
    expect(estaEn('Aprobar {n === 1 ? "este documento" : `las ${n}`}', "Aprobar las")).toBe(true);
    expect(estaEn("Aprobar los marcados", "Aprobar las")).toBe(false);
    expect(piezasDe("Aprobar las N")).toEqual(["Aprobar las"]);
    expect(piezasDe("Cerrar …")).toEqual(["Cerrar"]);
  });
});
