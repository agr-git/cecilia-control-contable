// Fase 3: /salida lee la cola y las preguntas a World Office en grupos a la vez, no uno tras otro. El resultado
// tiene que ser el mismo de antes, en el mismo orden, aunque los grupos respondan en desorden.
import { describe, expect, it } from "vitest";
import { agruparPorMotivo, enGrupos, panelDeBandeja, pestanasDeBandeja, porGrupos, porGruposEnSerie, veredictoDeBandeja, type CasoAbierto } from "./grupos";

const ids = Array.from({ length: 157 }, (_, k) => `doc-${String(k).padStart(3, "0")}`);
// Una «consulta» que tarda distinto según el grupo y devuelve varias filas por documento.
const leer = async (grupo: string[]): Promise<{ documento: string; intento: number }[]> => {
  await new Promise((r) => setTimeout(r, (grupo.length * 7) % 13));
  return grupo.flatMap((documento) => [{ documento, intento: 1 }, { documento, intento: 2 }]);
};

describe("lectura por grupos", () => {
  it("parte la lista en grupos del tamaño pedido", () => {
    expect(enGrupos(ids, 60).map((g) => g.length)).toEqual([60, 60, 37]);
    expect(enGrupos([], 60)).toEqual([]);
  });

  it("en paralelo da lo mismo, en el mismo orden, que en serie", async () => {
    const antes = await porGruposEnSerie(ids, 60, leer);
    const despues = await porGrupos(ids, 60, leer);
    expect(despues).toEqual(antes);
    expect(despues).toHaveLength(314);
  });

  it("pide todos los grupos a la vez", async () => {
    let enVuelo = 0;
    let maximo = 0;
    await porGrupos(ids, 60, async (grupo) => {
      enVuelo += 1;
      maximo = Math.max(maximo, enVuelo);
      await new Promise((r) => setTimeout(r, 5));
      enVuelo -= 1;
      return grupo;
    });
    expect(maximo).toBe(3);
  });
});

// R19 (DR-20): «Necesita atención» del contador, agrupado por motivo y sede, con quién actúa y, dentro de cada grupo,
// primero el de más plata y, a igual plata, el de más días (journeys.md, el contador: «agrupar esconde el caso grave»).

const caso = (id: string, motivo: string, sede: string, creada: string, monto: bigint | null, extra: Partial<CasoAbierto> = {}): CasoAbierto => ({
  id, motivo, modulo: "compras", sedeId: `id-${sede}`, sede, creadaEn: `${creada}T15:00:00.000Z`, montoCentavos: monto, documentoId: null, pasadoPorLaAuxiliar: false, ...extra,
});

describe("necesita atención, por motivo", () => {
  const casos: CasoAbierto[] = [
    caso("a", "compra_fuera_de_tolerancia", "Cable", "2026-11-08", 50_000_00n),
    caso("b", "compra_fuera_de_tolerancia", "Cable", "2026-11-01", 820_000_00n),
    caso("c", "compra_fuera_de_tolerancia", "Cable", "2026-10-20", 50_000_00n),
    caso("d", "compra_fuera_de_tolerancia", "Cable", "2026-11-09", null),
    caso("e", "caja_sin_cuadrar", "Circunvalar", "2026-11-06", null, { modulo: "conciliacion" }),
    caso("f", "caja_sin_cuadrar", "Circunvalar", "2026-11-02", null, { modulo: "conciliacion" }),
    caso("g", "compra_fuera_de_tolerancia", "Centro", "2026-11-05", 10_000_00n),
    caso("h", "recibido_distinto", "Cable", "2026-11-07", 27_000_00n, { pasadoPorLaAuxiliar: true }),
    caso("i", "municipio_sin_tarifa", "Circunvalar", "2026-11-03", null, { modulo: "impuestos" }),
  ];
  const grupos = agruparPorMotivo(casos, "2026-11-10");

  it("junta los casos del mismo motivo y la misma sede, con cuántos son", () => {
    const cable = grupos.find((g) => g.motivo === "compra_fuera_de_tolerancia" && g.sede === "Cable");
    expect(cable?.n).toBe(4);
    expect(grupos.find((g) => g.motivo === "compra_fuera_de_tolerancia" && g.sede === "Centro")?.n).toBe(1);
    expect(grupos.reduce((a, g) => a + g.n, 0)).toBe(casos.length);
  });

  it("dentro de cada grupo, primero el de más plata; a igual plata, el de más días; sin monto, al final por días", () => {
    const cable = grupos.find((g) => g.motivo === "compra_fuera_de_tolerancia" && g.sede === "Cable");
    expect(cable?.casos.map((c) => c.id)).toEqual(["b", "c", "a", "d"]);
    const caja = grupos.find((g) => g.motivo === "caja_sin_cuadrar");
    expect(caja?.casos.map((c) => c.id)).toEqual(["f", "e"]);
  });

  it("dice el motivo en palabras y el caso más grave del grupo", () => {
    const cable = grupos.find((g) => g.motivo === "compra_fuera_de_tolerancia" && g.sede === "Cable");
    expect(cable?.texto).toBe("Precio o cantidad fuera de tolerancia");
    expect(cable?.masGrave).toBe("El mayor: $ 820.000 · 9 días");
  });

  it("dice quién actúa: lo de la sede espera a la sede; lo que hace el contador, «Te toca a ti»; lo diario, la auxiliar", () => {
    expect(grupos.find((g) => g.motivo === "caja_sin_cuadrar")?.quien).toEqual({ texto: "Espera a la sede", teToca: false, espera: true });
    expect(grupos.find((g) => g.motivo === "municipio_sin_tarifa")?.quien).toEqual({ texto: "Te toca a ti", teToca: true, espera: false });
    expect(grupos.find((g) => g.motivo === "compra_fuera_de_tolerancia" && g.sede === "Cable")?.quien).toEqual({ texto: "Lo revisa la auxiliar", teToca: false, espera: false });
  });

  it("lo que le pasó la auxiliar va en su propio grupo, primero, y le toca al contador", () => {
    expect(grupos[0]?.motivo).toBe("recibido_distinto");
    expect(grupos[0]?.pasado).toBe(true);
    expect(grupos[0]?.quien.teToca).toBe(true);
  });

  it("ordena: lo pasado, lo tuyo, lo de la auxiliar y lo que espera a la sede; a igual, más casos primero", () => {
    expect(grupos.map((g) => `${g.motivo}|${g.sede}`)).toEqual([
      "recibido_distinto|Cable",
      "municipio_sin_tarifa|Circunvalar",
      "compra_fuera_de_tolerancia|Cable",
      "compra_fuera_de_tolerancia|Centro",
      "caja_sin_cuadrar|Circunvalar",
    ]);
  });

  it("sin casos, sin grupos", () => {
    expect(agruparPorMotivo([], "2026-11-10")).toEqual([]);
  });
});

// R52 · La bandeja limpia (tasks/r52-limpieza-bandeja.md): la frase de veredicto por rol y los conteos de las pestañas.
describe("R52 · veredicto y pestañas de la bandeja", () => {
  it("la dueña: lo que espera su decisión, con uno, con varios y con cero", () => {
    expect(veredictoDeBandeja({ rol: "dueno", teToca: 2, coinciden: 39, distintos: 6, esperanDuena: 0 })).toEqual({ tono: "revisar", frase: "2 esperan tu decisión.", complemento: "Lo demás lo lleva tu equipo." });
    expect(veredictoDeBandeja({ rol: "dueno", teToca: 1, coinciden: 0, distintos: 0, esperanDuena: 0 })).toEqual({ tono: "revisar", frase: "1 espera tu decisión.", complemento: "Lo demás lo lleva tu equipo." });
    expect(veredictoDeBandeja({ rol: "dueno", teToca: 0, coinciden: 39, distintos: 2, esperanDuena: 0 })).toEqual({ tono: "bien", frase: "Nada espera tu decisión.", complemento: "Lo demás lo lleva tu equipo." });
  });

  it("el contador y la auxiliar: cuántos por revisar, cuántos coinciden y cuántos traen algo distinto", () => {
    expect(veredictoDeBandeja({ rol: "auxiliar", teToca: 0, coinciden: 39, distintos: 2, esperanDuena: 0 })).toEqual({ tono: "transito", frase: "41 por revisar.", complemento: "39 coinciden con su regla y 2 traen algo distinto." });
    expect(veredictoDeBandeja({ rol: "contador", teToca: 0, coinciden: 1, distintos: 1, esperanDuena: 0 })).toEqual({ tono: "transito", frase: "2 por revisar.", complemento: "1 coincide con su regla y 1 trae algo distinto." });
    expect(veredictoDeBandeja({ rol: "contador", teToca: 0, coinciden: 0, distintos: 3, esperanDuena: 0 })).toEqual({ tono: "transito", frase: "3 por revisar.", complemento: "3 traen algo distinto." });
    expect(veredictoDeBandeja({ rol: "auxiliar", teToca: 0, coinciden: 1, distintos: 0, esperanDuena: 0 })).toEqual({ tono: "transito", frase: "1 por revisar.", complemento: "1 coincide con su regla." });
  });

  it("lo que espera a la dueña cuenta en lo por revisar del contador, y lo dice", () => {
    expect(veredictoDeBandeja({ rol: "contador", teToca: 0, coinciden: 39, distintos: 2, esperanDuena: 2 })).toEqual({ tono: "transito", frase: "43 por revisar.", complemento: "39 coinciden con su regla, 2 traen algo distinto y 2 esperan a la dueña." });
    expect(veredictoDeBandeja({ rol: "contador", teToca: 0, coinciden: 0, distintos: 0, esperanDuena: 1 })).toEqual({ tono: "transito", frase: "1 por revisar.", complemento: "1 espera a la dueña." });
  });

  it("sin nada por revisar", () => {
    expect(veredictoDeBandeja({ rol: "auxiliar", teToca: 0, coinciden: 0, distintos: 0, esperanDuena: 0 })).toEqual({ tono: "bien", frase: "Nada por revisar." });
    expect(veredictoDeBandeja({ rol: "contador", teToca: 0, coinciden: 0, distintos: 0, esperanDuena: 0 })).toEqual({ tono: "bien", frase: "Nada por revisar." });
  });

  it("las cinco pestañas, en su orden, con su número (con cero y con uno) y su dirección", () => {
    const p = pestanasDeBandeja({ porRevisar: 1, atencion: 0, devueltos: 2, sinConfirmar: 1 });
    expect(p).toEqual([
      { clave: "todo", nombre: "Todo", n: null, href: "/bandeja" },
      { clave: "revisar", nombre: "Por revisar", n: 1, href: "/bandeja?vista=revisar" },
      { clave: "atencion", nombre: "Necesita atención", n: 0, href: "/bandeja?vista=atencion" },
      { clave: "devueltos", nombre: "Devueltos", n: 2, href: "/bandeja?vista=devueltos" },
      { clave: "sin-confirmar", nombre: "Sin confirmar", n: 1, href: "/bandeja?vista=sin-confirmar" },
    ]);
    expect(pestanasDeBandeja({ porRevisar: 0, atencion: 0, devueltos: 0, sinConfirmar: 0 }).map((x) => x.n)).toEqual([null, 0, 0, 0, 0]);
  });

  it("el panel pedido: un documento, un grupo, un traspaso o los casos de un módulo; la dirección vieja ?doc= abre el documento", () => {
    expect(panelDeBandeja({ panel: "doc-3f1c" })).toEqual({ tipo: "doc", clave: "3f1c" });
    expect(panelDeBandeja({ panel: "grupo-compras-wo-12" })).toEqual({ tipo: "grupo", clave: "compras-wo-12" });
    expect(panelDeBandeja({ panel: "traspaso-9a" })).toEqual({ tipo: "traspaso", clave: "9a" });
    expect(panelDeBandeja({ panel: "casos-nomina" })).toEqual({ tipo: "casos", clave: "nomina" });
    expect(panelDeBandeja({ doc: "3f1c" })).toEqual({ tipo: "doc", clave: "3f1c" });
    expect(panelDeBandeja({ panel: "grupo-x", doc: "3f1c" })).toEqual({ tipo: "grupo", clave: "x" });
    expect(panelDeBandeja({})).toBeNull();
    expect(panelDeBandeja({ panel: "otra-cosa" })).toBeNull();
    expect(panelDeBandeja({ panel: "doc-" })).toBeNull();
  });
});
