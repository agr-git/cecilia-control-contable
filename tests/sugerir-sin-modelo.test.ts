// R9: con el modelo apagado, un renglón sin regla no llama a nadie: la sugerencia sale del historial de lo aprobado y
// queda marcada como tal. Con el modelo activo, solo se le pregunta cuando el script no tiene candidato, y su
// respuesta pasa por el esquema de B8. Sin base: las aprobaciones llegan escritas aquí.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { modeloDesdeEleccion, type Modelo } from "../lib/modelo";
import { resumenSemanal } from "../lib/resumen";
import { CONFIGURACION_POR_OMISION, elegirModelo } from "../nucleo/modelo-config";
import { lineasDelResumen, type CifrasDelResumen } from "../nucleo/resumen";
import { sugerirConFuentes, type FuentesDeSugerencia } from "../lib/sugerir";
import type { CatalogoEntrada, RenglonPorSugerir, SedeEntrada } from "../motores/tipos";
import { POR_HISTORIAL, VERSION_HISTORIAL, VERSION_PROMPT, type RenglonAprobado } from "../nucleo/sugerencias";

const CATALOGO: CatalogoEntrada[] = [
  { tipo: "cuenta", codigo: "143505", nombre: "Inventario de materias primas", datos: {} },
  { tipo: "cuenta", codigo: "514525", nombre: "Mantenimiento de maquinaria y equipo", datos: {} },
  { tipo: "cuenta", codigo: "519530", nombre: "Útiles de papelería y empaques", datos: {} },
  { tipo: "centro_costo", codigo: "CC-01", nombre: "Sede Centro", datos: {} },
  { tipo: "centro_costo", codigo: "CC-02", nombre: "Sede Cable", datos: {} },
];
const SEDES: SedeEntrada[] = [{ id: "cable", nombre: "Cable", centro_costo_wo: "CC-02", bodega_wo: "BOD-02", codigo_municipio: "17001" }];
const renglon = (item: string): RenglonPorSugerir => ({ fuente_id: "f1", sede_id: "cable", proveedor: "900100014", nombre: "Surtimax Mayorista S.A.S.", item });
const EXTINTOR = "Extintor multipropósito ABC de 10 libras";
const BOTIQUIN = "Botiquín de primeros auxilios tipo A";

const fuentes = (aprobados: RenglonAprobado[], previa: { modelo: string; respuesta: unknown } | null = null): FuentesDeSugerencia => ({
  aprobados: () => Promise.resolve(aprobados),
  previa: () => Promise.resolve(previa),
});
const prohibido: Modelo = {
  nombre: "no-se-puede-llamar",
  pedir: () => {
    throw new Error("Se llamó al modelo con el modelo apagado.");
  },
};
const contando = (respuesta: unknown): Modelo & { llamadas: number } => {
  const m = { nombre: "modelo-falso", llamadas: 0, pedir: () => { m.llamadas += 1; return Promise.resolve(respuesta); } };
  return m;
};
const RECARGA: RenglonAprobado = { proveedor: "900555124", descripcion: "Recarga de extintor multipropósito ABC", cuenta: "514525" };

describe("sugerir sin modelo (R9)", () => {
  it("modelo apagado: el extintor llega sugerido por el historial, con su porqué y su confianza, sin llamar a nadie", async () => {
    const r = await sugerirConFuentes(fuentes([RECARGA]), null, [renglon(EXTINTOR)], CATALOGO, SEDES);
    expect(r.sugerencias).toEqual([{
      proveedor: "900100014", item: EXTINTOR, sede_id: "cable", cuenta: "514525", centro_costo: "CC-02", modelo: POR_HISTORIAL, version_prompt: VERSION_HISTORIAL,
      confianza: "media", confianza_porque: "Así se aprobó 1 vez para un renglón parecido: «Recarga de extintor multipropósito ABC».",
    }]);
    expect(r.registro[0]).toMatchObject({ modelo: POR_HISTORIAL, valida: true, respuesta: { cuenta: "514525", centro_costo: "CC-02" } });
  });

  it("modelo apagado y sin candidato: el renglón queda sin regla; una sugerencia vieja del modelo no se reutiliza", async () => {
    const r = await sugerirConFuentes(fuentes([], { modelo: "claude-haiku-5-5", respuesta: { cuenta: "519530", centro_costo: "CC-02" } }), null, [renglon(BOTIQUIN)], CATALOGO, SEDES);
    expect(r.sugerencias).toEqual([]);
  });

  it("un modelo presente nunca se llama si el script tiene candidato", async () => {
    const r = await sugerirConFuentes(fuentes([RECARGA]), prohibido, [renglon(EXTINTOR)], CATALOGO, SEDES);
    expect(r.sugerencias[0]?.modelo).toBe(POR_HISTORIAL);
  });

  it("modelo activo y sin candidato del script: se le pregunta una vez y su respuesta pasa por el esquema", async () => {
    const bien = contando(JSON.stringify({ cuenta: "519530", centro_costo: "CC-02" }));
    const r = await sugerirConFuentes(fuentes([]), bien, [renglon(BOTIQUIN), renglon(BOTIQUIN)], CATALOGO, SEDES);
    expect(bien.llamadas).toBe(1);
    expect(r.sugerencias).toMatchObject([{ cuenta: "519530", centro_costo: "CC-02", modelo: "modelo-falso", version_prompt: VERSION_PROMPT, confianza: "baja" }]);

    const conMonto = contando(JSON.stringify({ cuenta: "519530", centro_costo: "CC-02", valor: 1000 }));
    const rechazada = await sugerirConFuentes(fuentes([]), conMonto, [renglon(BOTIQUIN)], CATALOGO, SEDES);
    expect(rechazada.sugerencias).toEqual([]);
    expect(rechazada.registro[0]).toMatchObject({ valida: false, razon: "La respuesta del modelo no tiene la forma pedida: solo puede traer una cuenta y un centro de costo." });
  });
});

describe("resumen semanal sin modelo (R9)", () => {
  it("con la configuración por omisión no hay modelo, y el resumen sale sin redactar, con las cifras de las consultas", async () => {
    const modelo = modeloDesdeEleccion(elegirModelo(CONFIGURACION_POR_OMISION, { ANTHROPIC_API_KEY: "llave-de-la-plataforma" }, "resumir"));
    expect(modelo).toBeNull();
    const cifras: CifrasDelResumen = {
      sedes: [{ nombre: "Centro", diasDeAtraso: 0 }], dias: 7, enviados: { documentos: 3, centavos: "150000000" }, aprobadosSolos: { documentos: 0, centavos: "0", politicas: [] },
      atencion: { abiertas: 0, masViejas: [] }, decision: { nominasPorAutorizar: 1, politicasPorActivar: 0 },
    };
    const sinCliente = {} as unknown as SupabaseClient; // con las cifras ya leídas no consulta nada
    const resumen = await resumenSemanal(sinCliente, "2026-10-31", modelo, Promise.resolve(cifras));
    expect(resumen).toEqual({ lineas: lineasDelResumen(cifras), redactado: false, modelo: null, cifras });
  });
});
