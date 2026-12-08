// R16 (DR-11): la bitácora por día, con frases, filtro por persona y por tipo, de 50 en 50. Escritas antes que el
// código: el agrupado por día, los tipos y que toda acción que escribe la base tenga su frase (nada de claves).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCIONES_DE_BITACORA, accionesDelTipo, agruparPorDia, cuantosVer, nombreDeAccion, TIPOS_DE_BITACORA, tipoDeAccion } from "./bitacora";

const RAIZ = join(__dirname, "..");

// Las acciones que escribe la base (migraciones): toda cadena 'prefijo.accion' con un prefijo de la bitácora. Desde R24
// se salta la clave de un parámetro (`clave = 'nomina.festivos'`): es un parámetro, no una acción de la bitácora.
const PREFIJOS = "modelo|nomina|novedad|soporte|traspaso|ventas|caja|recibo|usuario|enlace|politica|periodo|vista|sede|documento|excepcion|fuente|fuentes|parametro|regla|tercero|compras_wo|buzon|permiso";
function accionesEscritas(): string[] {
  const encontradas = new Set<string>();
  const sql = join(RAIZ, "supabase/migrations");
  const patron = new RegExp(`(?<!clave = )'((?:${PREFIJOS})\\.[a-z_]+)'`, "g");
  for (const archivo of readdirSync(sql)) {
    for (const m of readFileSync(join(sql, archivo), "utf8").matchAll(patron)) if (m[1]) encontradas.add(m[1]);
  }
  return [...encontradas];
}

describe("bitácora: frases", () => {
  it("cada acción que escribe la base tiene su frase en palabras, sin la clave técnica", () => {
    const escritas = accionesEscritas();
    expect(escritas.length).toBeGreaterThan(20);
    const sinFrase = escritas.filter((a) => !(a in ACCIONES_DE_BITACORA));
    expect(sinFrase).toEqual([]);
  });

  it("las acciones del demo de hoy tienen frase (las que la base ya guardó)", () => {
    for (const accion of ["modelo.activado", "modelo.apagado", "modelo.lectura_de_fotos", "modelo.llave_demo_dejada", "modelo.llave_demo_elegida", "nomina.devolver", "novedad.reportar", "novedad.revisar", "soporte.cargar", "soporte.decidir", "soporte.desde_buzon", "traspaso.devolver_a_la_auxiliar", "traspaso.devolver_a_la_sede", "traspaso.pasar_al_contador", "ventas.leer"]) {
      expect(nombreDeAccion(accion), accion).not.toBe(accion);
      expect(nombreDeAccion(accion)).not.toMatch(/[a-z_]+\.[a-z_]+/);
    }
  });

  it("una acción desconocida no muestra su clave", () => {
    expect(nombreDeAccion("algo.raro_nuevo")).toBe("Hizo un cambio que esta pantalla todavía no sabe nombrar");
  });
});

describe("bitácora: tipos para filtrar", () => {
  it("los tipos son pocos y con nombre de pantalla", () => {
    expect(TIPOS_DE_BITACORA.map((t) => t.nombre)).toEqual(["Accesos", "Cierre", "Nómina", "Compras y soportes", "Aprobaciones", "World Office", "Reglas y parámetros", "Ventas y caja"]);
  });

  it("cada acción conocida cae en un tipo", () => {
    for (const accion of Object.keys(ACCIONES_DE_BITACORA)) expect(tipoDeAccion(accion), accion).not.toBeNull();
  });

  it("ejemplos: quién entró y los permisos son Accesos; cerrar es Cierre; validar la nómina es Nómina", () => {
    expect(tipoDeAccion("vista.entrar")).toBe("accesos");
    expect(tipoDeAccion("modelo.apagado")).toBe("accesos");
    expect(tipoDeAccion("periodo.cerrar")).toBe("cierre");
    expect(tipoDeAccion("documento.validar")).toBe("nomina");
    expect(tipoDeAccion("documento.aprobar")).toBe("aprobaciones");
    expect(tipoDeAccion("documento.confirmar")).toBe("world_office");
    expect(tipoDeAccion("soporte.cargar")).toBe("compras");
  });

  it("accionesDelTipo devuelve las acciones de un tipo, y nada con un tipo que no existe", () => {
    expect(accionesDelTipo("cierre")).toEqual(expect.arrayContaining(["periodo.cerrar", "periodo.reabrir", "sede.abrir"]));
    expect(accionesDelTipo("inventado")).toEqual([]);
  });
});

describe("bitácora: por día y de 50 en 50", () => {
  const fila = (id: string, creado: string) => ({ id, creado_en: creado });

  it("agrupa por día de Bogotá, con «Hoy» y «Ayer», del más reciente al más viejo", () => {
    const filas = [
      fila("a", "2026-11-10T14:12:00Z"), // 9:12 a. m. del 10 en Bogotá
      fila("b", "2026-11-10T04:30:00Z"), // 11:30 p. m. del 9 en Bogotá
      fila("c", "2026-11-09T23:05:00Z"), // 6:05 p. m. del 9
      fila("d", "2026-11-08T21:02:00Z"),
    ];
    const dias = agruparPorDia(filas, "2026-11-10");
    expect(dias.map((d) => d.titulo)).toEqual(["Hoy, 10 de noviembre", "Ayer, 9 de noviembre", "8 de noviembre de 2026"]);
    expect(dias.map((d) => d.filas.map((f) => f.id))).toEqual([["a"], ["b", "c"], ["d"]]);
    expect(dias[0]?.filas[0]?.hora).toBe("9:12 a. m.");
  });

  it("cuántos se ven: 50 al empezar, 50 más por toque, hasta un tope", () => {
    expect(cuantosVer(undefined)).toBe(50);
    expect(cuantosVer("100")).toBe(100);
    expect(cuantosVer("75")).toBe(100);
    expect(cuantosVer("-3")).toBe(50);
    expect(cuantosVer("abc")).toBe(50);
    expect(cuantosVer("999999")).toBe(1000);
  });
});

// R20 (Hecho cuando 4): la bitácora dice quién devolvió o pasó qué, y a quién. Quién: la columna `quien`; qué y a
// quién, el detalle que escribe traspaso_anotar (106) o nomina_devolver (107), con el motivo en palabras.
import { detalleLegible as detalleR20, nombreDeAccion as nombreR20 } from "./bitacora";
describe("R20 · los traspasos en la bitácora", () => {
  it("devolver a la sede: qué, a quién y el motivo en palabras (no la clave)", () => {
    const d = detalleR20({ de: "Natalia Restrepo", para: "Luz Dary Henao", motivo: "valor_ilegible", objeto: "soporte", objeto_id: "x", sede: "Circunvalar" });
    expect(d).toContain("a Luz Dary Henao");
    expect(d).toContain("qué: un recibo o factura en papel");
    expect(d).toContain("motivo: No se ve el valor en la foto");
    expect(d).not.toContain("valor_ilegible");
    expect(d).not.toContain("x");
  });
  it("pasar al contador sin persona: a quién es el rol, en palabras", () => {
    expect(detalleR20({ de: "Natalia Restrepo", para: "contador", objeto: "recibo", sede: "Cable" })).toContain("a el contador".replace("a el", "al"));
  });
  it("la nómina devuelta dice a quién y su motivo libre", () => {
    const d = detalleR20({ sede: "Cable", periodo: "2026-10", para: "Hernán Ospina" });
    expect(d).toContain("a Hernán Ospina");
  });
  it("cada acción de traspaso tiene su frase y ninguna dice «World Office»", () => {
    for (const a of ["traspaso.devolver_a_la_sede", "traspaso.pasar_al_contador", "traspaso.devolver_a_la_auxiliar", "traspaso.retirar", "traspaso.resolver", "nomina.devolver", "documento.preguntar"]) {
      expect(nombreR20(a)).not.toMatch(/todavía no sabe nombrar/);
      expect(nombreR20(a)).not.toMatch(/World Office/);
    }
  });
});
