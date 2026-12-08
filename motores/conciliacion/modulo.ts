// Registro del módulo de conciliación bancaria: sus fuentes y su motor. Cruza contra los documentos de egresos,
// y usa como contexto lo que ya procesó antes (el extracto y las liquidaciones pueden llegar en cualquier orden).
// R6: el extracto, si se carga, sirve para ubicar el depósito de cada datáfono. R33: y para la vista del extracto entero.
import type { Modulo } from "../tipos";
import { procesarConciliacion, resumenDeConciliacion } from "./motor";

export const conciliacion: Modulo = {
  clave: "conciliacion",
  nombre: "Conciliación bancaria",
  fuentes: [
    { tipo: "extracto", nombre: "Extracto bancario", formato: "csv" },
    { tipo: "datafono", nombre: "Liquidaciones de datáfono", formato: "csv" },
    // R31: el extracto de la tarjeta de crédito de la empresa, de toda la empresa (D117 [S]).
    { tipo: "extracto_tarjeta", nombre: "Extracto de la tarjeta de crédito (toda la empresa)", formato: "csv", deLaEmpresa: true },
    // R32: la tabla de amortización de un crédito bancario, de toda la empresa (D117 [S]); el crédito se da de alta aparte.
    { tipo: "tabla_credito", nombre: "Tabla de amortización de un crédito (toda la empresa)", formato: "csv", deLaEmpresa: true },
  ],
  procesar: procesarConciliacion,
  // R31: las facturas de compra para cruzar la tarjeta no van aquí (pedirían Compras procesado para todo, también el
  // datáfono): lib/procesar.ts las lee solo cuando hay un extracto de la tarjeta por procesar.
  lee: ["egresos"],
  usaContexto: true,
  resumenDeReporte: resumenDeConciliacion,
  // R6: el cierre de caja diario lo arma lib/procesar.ts con motores/caja (función pura) al procesar este módulo.
  descripcion: "Cierre de caja diario por sede, liquidación de los datáfonos, la tarjeta de crédito de la empresa y sus créditos bancarios. El extracto entero y sus gastos bancarios: World Office causa y concilia; la plataforma controla que esté bien.",
};
