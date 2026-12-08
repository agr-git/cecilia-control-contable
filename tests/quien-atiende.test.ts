// R17 · quien_atiende(rol) (migración 115): la colaboradora sabe el nombre de quien recibe lo que manda («Lo tiene
// Natalia») sin leer perfiles ajenos. Solo el nombre; nada de la sede ni de otros colaboradores.
//   ENTORNO=pruebas pnpm vitest run tests/quien-atiende.test.ts
import { config } from "dotenv";
import { beforeAll, describe, expect, it } from "vitest";
import { entrar, idDe, rpc } from "./_sesion";

const conBase = process.env.ENTORNO === "pruebas";

describe.skipIf(!conBase)("quién atiende cada rol, visto por la sede (R17)", { timeout: 120_000 }, () => {
  beforeAll(() => {
    config({ path: ".env.local", quiet: true });
  });

  it("Luz Dary lee el nombre de la auxiliar y del contador, sin poder leer sus perfiles", async () => {
    const luz = await entrar("circunvalar");
    expect(await rpc<string>(luz, "quien_atiende", { p_rol: "auxiliar" })).toBe("Natalia Restrepo");
    expect(await rpc<string>(luz, "quien_atiende", { p_rol: "contador" })).toBe("Hernán Ospina");
    const { data } = await luz.from("perfiles").select("nombre").eq("rol", "auxiliar");
    expect(data ?? []).toEqual([]);
  });

  it("no da el nombre de otro colaborador ni de un rol que no existe", async () => {
    const brayan = await entrar("cable");
    expect(await rpc<string | null>(brayan, "quien_atiende", { p_rol: "colaborador" })).toBeNull();
    expect(await rpc<string | null>(brayan, "quien_atiende", { p_rol: "cualquiera" })).toBeNull();
  });

  // R21: «Devolver a la sede…» se ofrece solo si quien lo subió es de la sede. La auxiliar no lee perfiles ajenos
  // (política perfiles_leer), así que la revisión de R20 nunca lo ofrecía. La migración 117 lo responde sin abrir
  // los perfiles: de una lista de personas, cuáles son colaboradores activos de la empresa.
  it("R21: la auxiliar sabe quiénes de una lista son colaboradores activos, sin leer sus perfiles", async () => {
    const natalia = await entrar("auxiliar");
    const lista = [idDe("circunvalar"), idDe("cable"), idDe("contador"), idDe("auxiliar"), "00000000-0000-0000-0000-000000000000"];
    const deLaSede = await rpc<string[]>(natalia, "son_de_la_sede", { p_perfiles: lista });
    expect([...(deLaSede ?? [])].sort()).toEqual([idDe("circunvalar"), idDe("cable")].sort());
    const { data } = await natalia.from("perfiles").select("id").eq("id", idDe("circunvalar"));
    expect(data ?? []).toEqual([]);
  });

  it("R21: a una colaboradora no le dice nada de otras personas", async () => {
    const luz = await entrar("circunvalar");
    expect(await rpc<string[]>(luz, "son_de_la_sede", { p_perfiles: [idDe("cable"), idDe("circunvalar")] })).toEqual([]);
  });
});
