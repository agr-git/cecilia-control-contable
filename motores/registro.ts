// Registro de módulos. Cada módulo vive en su carpeta y se registra con su propio archivo `modulo.ts`;
// aquí solo se agrega una línea de importación y una entrada en la lista por módulo.
import type { ClaveModulo } from "../nucleo/permisos";
import { compras } from "./compras/modulo";
import { conciliacion } from "./conciliacion/modulo";
import { egresos } from "./egresos/modulo";
import { impuestos } from "./impuestos/modulo";
import { inventarios } from "./inventarios/modulo";
import { nomina } from "./nomina/modulo";
import { planeacion } from "./planeacion/modulo";
import type { Modulo } from "./tipos";

const REGISTRADOS: readonly Modulo[] = [compras, egresos, conciliacion, inventarios, planeacion, nomina, impuestos];

export function modulos(): readonly Modulo[] {
  return REGISTRADOS;
}

export function moduloDe(clave: string): Modulo | undefined {
  return REGISTRADOS.find((m) => m.clave === (clave as ClaveModulo));
}

// R25 · Fuentes sembradas que todavía no lee ningún motor: el extracto de la tarjeta (R31), la tabla del crédito (R32)
// y el auxiliar por cuenta (R40 y R41). «Procesar» no las toma (lib/procesar.ts pasa solo los tipos que declara cada
// módulo), así que no cuentan como «sin procesar»: si contaran, la pantalla ofrecería procesarlas y no pasaría nada.
// El bloque que construye su lectura quita su tipo de aquí en el mismo commit.
// R31 ya lee el extracto de la tarjeta y R32 la tabla del crédito. R40 lee el auxiliar por cuenta en Impuestos, como
// contexto (lib/procesar.ts), sin cambiarle el estado: por eso sigue aquí, para no contar como «sin procesar». R41
// declara su tipo en Impuestos, para que se cargue en su pantalla, y lo deja aquí por lo mismo.
export const FUENTES_QUE_NINGUN_MOTOR_LEE: readonly string[] = ["auxiliar_cuenta"];
