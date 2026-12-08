// R9: la sugerencia de cuenta sale de un script, no de un modelo. Busca en lo que personas aprobaron: el mismo
// proveedor con el mismo renglón, o un renglón parecido por sus palabras. Sin candidato, no sugiere nada.
import { describe, expect, it } from "vitest";
import { candidatosDe, POR_HISTORIAL, sugerirPorHistorial, validarSugerencia, type RenglonAprobado } from "./sugerencias";

const CATALOGO = [
  { tipo: "cuenta", codigo: "110510", nombre: "Caja menor" },
  { tipo: "cuenta", codigo: "143505", nombre: "Inventario de materias primas" },
  { tipo: "cuenta", codigo: "220505", nombre: "Proveedores nacionales" },
  { tipo: "cuenta", codigo: "514525", nombre: "Mantenimiento de maquinaria y equipo" },
  { tipo: "cuenta", codigo: "519525", nombre: "Elementos de aseo" },
  { tipo: "cuenta", codigo: "519530", nombre: "Útiles de papelería y empaques" },
  { tipo: "centro_costo", codigo: "CC-01", nombre: "Sede Centro" },
  { tipo: "centro_costo", codigo: "CC-02", nombre: "Sede Cable" },
];
const candidatos = candidatosDe(CATALOGO, "CC-02");
const MAYORISTA = "900100014";
const EXTINTOR = "Extintor multipropósito ABC de 10 libras";

describe("sugerencia por historial (R9)", () => {
  it("el mismo proveedor con el mismo renglón: la cuenta con más aprobaciones, el centro de la sede y su porqué", () => {
    const aprobados: RenglonAprobado[] = [
      ...Array.from({ length: 4 }, () => ({ proveedor: MAYORISTA, descripcion: "Extintor multiproposito abc de 10 LIBRAS", cuenta: "514525" })),
      { proveedor: MAYORISTA, descripcion: EXTINTOR, cuenta: "519525" },
    ];
    const s = sugerirPorHistorial({ proveedor: MAYORISTA, item: EXTINTOR }, candidatos, aprobados);
    expect(s).toEqual({ cuenta: "514525", centro_costo: "CC-02", veces: 4, porque: "Así se aprobó 4 veces para este proveedor y este renglón." });
    // Lo que sugiere el script pasa por la misma validación que lo del modelo.
    expect(validarSugerencia(JSON.stringify({ cuenta: s?.cuenta, centro_costo: s?.centro_costo }), candidatos, CATALOGO).ok).toBe(true);
  });

  it("sin el mismo renglón, uno parecido por sus palabras, de cualquier proveedor, y dice cuál", () => {
    const aprobados: RenglonAprobado[] = [
      { proveedor: "900555124", descripcion: "Recarga de extintor multipropósito ABC", cuenta: "514525" },
      { proveedor: "900555124", descripcion: "Caja menor", cuenta: "110510" },
      { proveedor: MAYORISTA, descripcion: "Arroz blanco por bulto", cuenta: "143505" },
    ];
    const s = sugerirPorHistorial({ proveedor: MAYORISTA, item: EXTINTOR }, candidatos, aprobados);
    expect(s).toEqual({ cuenta: "514525", centro_costo: "CC-02", veces: 1, porque: "Así se aprobó 1 vez para un renglón parecido: «Recarga de extintor multipropósito ABC»." });
  });

  it("gana el parecido con más palabras en común; a igual parecido, la cuenta con más aprobaciones", () => {
    const aprobados: RenglonAprobado[] = [
      { proveedor: "1", descripcion: "Extintor para la cocina", cuenta: "519525" },
      { proveedor: "2", descripcion: "Recarga extintor multipropósito", cuenta: "514525" },
    ];
    expect(sugerirPorHistorial({ proveedor: MAYORISTA, item: EXTINTOR }, candidatos, aprobados)?.cuenta).toBe("514525");
    const empate: RenglonAprobado[] = [
      { proveedor: "1", descripcion: "Extintor de la cocina", cuenta: "519525" },
      { proveedor: "2", descripcion: "Extintor del salón", cuenta: "514525" },
      { proveedor: "3", descripcion: "Extintor de la bodega", cuenta: "514525" },
    ];
    expect(sugerirPorHistorial({ proveedor: MAYORISTA, item: EXTINTOR }, candidatos, empate)).toMatchObject({ cuenta: "514525", veces: 2 });
    // La decisión no depende del orden en que llegan las aprobaciones.
    expect(sugerirPorHistorial({ proveedor: MAYORISTA, item: EXTINTOR }, candidatos, [...empate].reverse())).toMatchObject({ cuenta: "514525", veces: 2 });
  });

  it("sin candidato no sugiere: nada parecido, solo palabras sin peso, o una cuenta que no está entre los candidatos", () => {
    expect(sugerirPorHistorial({ proveedor: MAYORISTA, item: EXTINTOR }, candidatos, [])).toBeNull();
    expect(sugerirPorHistorial({ proveedor: MAYORISTA, item: EXTINTOR }, candidatos, [{ proveedor: MAYORISTA, descripcion: "Arroz de 10 libras", cuenta: "143505" }])).toBeNull();
    expect(sugerirPorHistorial({ proveedor: MAYORISTA, item: EXTINTOR }, candidatos, [{ proveedor: MAYORISTA, descripcion: EXTINTOR, cuenta: "220505" }])).toBeNull();
  });

  it("el nombre con que queda guardada dice que no la dio un modelo", () => {
    expect(POR_HISTORIAL).toBe("historial de lo aprobado");
  });
});
