// Registro del módulo de inventarios: sus fuentes y su motor. Usa como contexto lo que ya procesó antes: el conteo
// se compara contra las ventas, las recetas, las existencias iniciales y las entradas, lleguen en el orden que lleguen.
import type { Modulo } from "../tipos";
import { procesarInventarios } from "./motor";

export const inventarios: Modulo = {
  clave: "inventarios",
  nombre: "Inventarios",
  fuentes: [
    { tipo: "conteo", nombre: "Conteo físico", formato: "csv" },
    { tipo: "ventas", nombre: "Ventas por plato", formato: "csv" },
    { tipo: "entradas", nombre: "Entradas del mes", formato: "csv" },
    { tipo: "existencias_iniciales", nombre: "Existencias iniciales", formato: "csv" },
    { tipo: "recetas", nombre: "Recetas", formato: "csv" },
  ],
  procesar: procesarInventarios,
  usaContexto: true,
};
