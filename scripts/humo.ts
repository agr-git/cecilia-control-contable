// Consulta de humo: comprueba que desde aquí se alcanza la base por las dos vías.
// Imprime solo «base: responde» y «API: responde»; nunca un valor de .env.local.
// Con --doble comprueba además que el conector alcanza al servidor doble de World Office en WO_API_BASE_URL
// (necesita `pnpm dev` levantado): ENTORNO=pruebas pnpm humo --doble
// R29 (#5): con la dirección de la aplicación, esa manda: ENTORNO=pruebas pnpm humo --doble http://localhost:3001
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { crearConector } from "../conector-wo/cliente";
import { codigoDe, ErrorDeConfiguracion, exigirVariable, principal } from "./_arranque";
import { direccionDelDoble } from "./_humo";

const TOPE_SEGUNDOS = 20;

async function probarBase(): Promise<void> {
  const sql = postgres(exigirVariable("SUPABASE_DB_URL"), {
    max: 1,
    connect_timeout: TOPE_SEGUNDOS,
    idle_timeout: 5,
    prepare: false, // sirve igual por conexión directa o por el agrupador en modo transacción
    onnotice: () => {},
  });
  try {
    const filas = await sql<{ uno: number }[]>`select 1 as uno`;
    if (filas[0]?.uno !== 1) throw Object.assign(new Error("respuesta inesperada"), { code: "RESPUESTA_INESPERADA" });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function probarApi(): Promise<void> {
  const url = exigirVariable("NEXT_PUBLIC_SUPABASE_URL");
  const llavePublica = exigirVariable("NEXT_PUBLIC_SUPABASE_ANON_KEY");

  // 1. El servicio de acceso reconoce la llave pública.
  const acceso = await fetch(new URL("/auth/v1/settings", url), {
    headers: { apikey: llavePublica },
    signal: AbortSignal.timeout(TOPE_SEGUNDOS * 1000),
  });
  if (!acceso.ok) throw Object.assign(new Error("acceso"), { code: `ACCESO_HTTP_${acceso.status}` });

  // 2. La API de datos atiende una consulta con el cliente y la llave pública.
  // El esquema aún puede estar vacío: «la tabla no existe» (PGRST205) también es una respuesta de la API.
  const cliente = createClient(url, llavePublica, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error, status } = await cliente
    .from("humo_tabla_que_no_existe")
    .select("*")
    .limit(1)
    .abortSignal(AbortSignal.timeout(TOPE_SEGUNDOS * 1000));
  const tablaNoExiste = error?.code === "PGRST205" || status === 404;
  if (error && !tablaNoExiste) {
    throw Object.assign(new Error("datos"), { code: status ? `DATOS_HTTP_${status}` : codigoDe(error) });
  }
}

// El conector lista los terceros del doble: prueba la dirección, el token y la base del doble de una vez.
async function probarDoble(): Promise<void> {
  let conector;
  try {
    const variables = { ...process.env, WO_API_BASE_URL: direccionDelDoble(process.argv.slice(2), process.env) };
    conector = crearConector({ variables, registrar: () => {}, tiempoMs: TOPE_SEGUNDOS * 1000 });
  } catch (error) {
    throw new ErrorDeConfiguracion(error instanceof Error ? error.message : "falta la configuración del conector");
  }
  const resultado = await conector.listarTerceros();
  if (resultado.tipo === "listado") return;
  const codigo =
    resultado.tipo === "sin_autorizacion" ? "DOBLE_SIN_AUTORIZACION"
    : resultado.tipo === "rechazado" ? `DOBLE_ERROR_${resultado.codigo.replace(/[^A-Z_]/g, "")}`.slice(0, 40)
    : resultado.tipo === "sin_cupo" ? "DOBLE_SIN_CUPO"
    : `DOBLE_${resultado.causa.toUpperCase()}${resultado.http ? `_HTTP_${resultado.http}` : ""}`;
  throw Object.assign(new Error("doble"), { code: codigo });
}

// Pistas genéricas por código. Ninguna revela un valor: solo dicen qué variable revisar.
const PISTAS: Record<string, string> = {
  "28P01":
    "la base rechazó el usuario o la contraseña de SUPABASE_DB_URL. Revisar que la contraseña sea la vigente, " +
    "que no quede el marcador [YOUR-PASSWORD], que los caracteres especiales vayan codificados (%40 por @, etc.) " +
    "y que, por el agrupador, el usuario sea postgres.<referencia del proyecto>",
  "3D000": "la base de datos nombrada en SUPABASE_DB_URL no existe",
  ENOTFOUND: "no se resolvió el servidor: revisar el host de la variable o la salida a internet",
  ECONNREFUSED: "el servidor rechazó la conexión: revisar host y puerto",
  ENETUNREACH: "no hay ruta al servidor (¿host solo IPv6?): usar la cadena del agrupador de sesiones",
  CONNECT_TIMEOUT: "se agotó el tiempo de conexión: revisar host, puerto y red",
  ERR_INVALID_URL: "la variable no es una dirección válida",
  ACCESO_HTTP_401: "la API no reconoció NEXT_PUBLIC_SUPABASE_ANON_KEY",
  DATOS_HTTP_401: "la API de datos no reconoció NEXT_PUBLIC_SUPABASE_ANON_KEY",
  DOBLE_SIN_AUTORIZACION: "el doble no aceptó WO_API_TOKEN: debe ser el mismo valor con que arrancó `pnpm dev`",
  DOBLE_RED: "nadie responde en la dirección del doble (la del argumento o, sin ella, WO_API_BASE_URL): revisar que la aplicación esté levantada; con `pnpm dev:doble 3001`, `pnpm humo --doble http://localhost:3001`",
  DOBLE_TIEMPO_AGOTADO: "WO_API_BASE_URL no respondió a tiempo",
  DOBLE_RESPUESTA_ILEGIBLE_HTTP_404: "en la dirección del doble responde otra cosa, no el doble: revisar el puerto (con `pnpm dev:doble 3001`, `pnpm humo --doble http://localhost:3001`) y que la ruta termine en /api/doble-wo",
  DOBLE_ERROR_ERROR_INTERNO: "el doble respondió pero no pudo leer su base: revisar SUPABASE_SERVICE_ROLE_KEY y que la migración 30 esté aplicada",
};

async function via(nombre: string, prueba: () => Promise<void>): Promise<boolean> {
  try {
    await prueba();
    console.log(`${nombre}: responde`);
    return true;
  } catch (error) {
    if (error instanceof ErrorDeConfiguracion) {
      console.error(`${nombre}: no responde (${error.message})`);
    } else {
      const codigo = codigoDe(error);
      const pista = PISTAS[codigo];
      console.error(`${nombre}: no responde (${codigo}${pista ? `: ${pista}` : ""})`);
    }
    return false;
  }
}

principal(async () => {
  const base = await via("base", probarBase);
  const api = await via("API", probarApi);
  const doble = process.argv.includes("--doble") ? await via("doble de World Office", probarDoble) : true;
  if (!base || !api || !doble) process.exitCode = 1;
});
