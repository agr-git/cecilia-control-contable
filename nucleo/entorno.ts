// Entorno de ejecución. En la versión 1 solo existe «pruebas»: no hay producción.
// Todo script que toca la base llama a exigirEntorno() antes de cargar .env.local,
// para que el valor venga de quien lanza el comando y no de un archivo.

export const ENTORNOS = ["pruebas"] as const;
export type Entorno = (typeof ENTORNOS)[number];

export class ErrorDeEntorno extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorDeEntorno";
  }
}

type Variables = Record<string, string | undefined>;

export function exigirEntorno(variables: Variables = process.env): Entorno {
  const valor = variables.ENTORNO;
  if (valor === undefined || valor === "") {
    throw new ErrorDeEntorno(
      "Falta ENTORNO. Este comando solo corre con ENTORNO=pruebas, por ejemplo: ENTORNO=pruebas pnpm humo",
    );
  }
  if (!(ENTORNOS as readonly string[]).includes(valor)) {
    throw new ErrorDeEntorno(
      `ENTORNO=${valor} no existe. En la versión 1 el único entorno es pruebas: ENTORNO=pruebas`,
    );
  }
  return valor as Entorno;
}
