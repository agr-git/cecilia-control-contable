// La entrada del motor de inventarios con el mes sembrado de octubre de 2026, sin base (como en
// motores/inventarios/clases.test.ts). Con `conHistoria`, los conteos de aseo y empaques de los meses anteriores.
import type { CatalogoEntrada, EntradaMotor, FuenteEntrada, ParametroEntrada, SedeEntrada } from "../motores/tipos";
import { generarHistoria } from "../simulador/historia";
import { generarMes } from "../simulador/index";
import { fuentesDeVentasLeidas } from "../simulador/lectura";

export function entradaDelMesSembrado(conHistoria: boolean): EntradaMotor {
  const mes = generarMes();
  const sedes: SedeEntrada[] = mes.tablas.sedes.map((s) => ({ id: String(s.id), nombre: String(s.nombre), centro_costo_wo: String(s.centro_costo_wo), bodega_wo: String(s.bodega_wo), codigo_municipio: String(s.codigo_municipio) }));
  return {
    fuentes: [...mes.tablas.fuentes.filter((f) => f.modulo === "inventarios").map((f): FuenteEntrada => ({
      id: String(f.id), sede_id: f.sede_id === null ? null : String(f.sede_id), modulo: "inventarios", periodo: String(f.periodo), tipo: String(f.tipo), nombre: String(f.nombre), formato: "csv", contenido: String(f.contenido), ocurrencia: Number(f.ocurrencia),
    })), ...fuentesDeVentasLeidas(mes)],
    sedes,
    catalogo: mes.tablas.catalogo_wo.map((c): CatalogoEntrada => ({ tipo: String(c.tipo), codigo: String(c.codigo), nombre: String(c.nombre), datos: c.datos as Record<string, unknown> })),
    reglas: [],
    parametros: mes.tablas.parametros.map((p): ParametroEntrada => ({ clave: String(p.clave), valor: String(p.valor), unidad: String(p.unidad), vigente_desde: String(p.vigente_desde), estado: "supuesto" })),
    existentes: [],
    conteosAnteriores: conHistoria
      ? generarHistoria(mes).tablas.conteos_inventario.map((c) => ({ sede_id: String(c.sede_id), periodo: String(c.periodo), fecha: String(c.fecha), producto: String(c.producto), cantidad_milesimas: String(c.cantidad_milesimas), entradas_milesimas: c.entradas_milesimas === null || c.entradas_milesimas === undefined ? null : String(c.entradas_milesimas) }))
      : [],
  };
}
