// Arranque común de los scripts. Orden obligatorio:
// 1. exigir ENTORNO desde quien lanza el comando (nunca desde .env.local);
// 2. solo entonces cargar .env.local.
// Ningún script imprime un valor de .env.local: los errores salen por su código, no por su mensaje.
import { config } from "dotenv";
import { ErrorDeEntorno, exigirEntorno, type Entorno } from "../nucleo/entorno";

export function arrancar(): Entorno {
  const entorno = exigirEntorno(process.env);
  config({ path: ".env.local", quiet: true });
  return entorno;
}

export function exigirVariable(nombre: string): string {
  const valor = process.env[nombre];
  if (valor === undefined || valor === "") {
    throw new ErrorDeConfiguracion(`Falta ${nombre} en .env.local (ver .env.example)`);
  }
  return valor;
}

export class ErrorDeConfiguracion extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorDeConfiguracion";
  }
}

// Un error de red o de base puede traer el host o la cadena de conexión en su mensaje.
// Se reduce a un código corto que no revela ningún valor.
export function codigoDe(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const e = error as { code?: unknown; name?: unknown; cause?: { code?: unknown } };
    for (const candidato of [e.code, e.cause?.code, e.name]) {
      if (typeof candidato === "string" && /^[A-Za-z0-9_]{1,40}$/.test(candidato)) return candidato;
    }
  }
  return "ERROR_DESCONOCIDO";
}

export function principal(tarea: (entorno: Entorno) => Promise<void> | void): void {
  Promise.resolve()
    .then(() => tarea(arrancar()))
    .catch((error: unknown) => {
      if (error instanceof ErrorDeEntorno || error instanceof ErrorDeConfiguracion) {
        console.error(error.message);
      } else {
        console.error(`Falló: ${codigoDe(error)}`);
      }
      process.exitCode = 1;
    });
}
