// El modelo de lenguaje, visto desde el servidor. Solo corre aquí: nunca dentro de un motor ni en el navegador.
// Hace dos cosas y nada más: sugerir una cuenta y un centro de costo del catálogo para un renglón sin regla, y
// redactar el resumen semanal con cifras ya calculadas. Lo que responde es texto sin confianza: lo validan
// nucleo/sugerencias.ts y nucleo/resumen.ts antes de que toque un documento o la pantalla.
// R9 (decisión 0005, j): viene apagado. Qué modelo se usa lo decide la configuración de cada empresa
// (nucleo/modelo-config.ts, lib/modelo-empresa.ts): su propia llave, de Anthropic o de un proveedor compatible con la
// API de OpenAI, o, solo con su marca, la llave de demostración de la plataforma. MODELO_DE_LENGUAJE solo cambia
// cómo se llama cuando la empresa lo activó: «grabado» usa las respuestas fijas de abajo (recorridos: no gasta) y
// «apagado» lo apaga todo. Sin configuración activa no se llama a nadie.
// Desde R5 también lee la foto de un soporte en papel (lib/soportes/lectura.ts): la imagen va con la petición y lo
// que responde lo valida esa lectura campo por campo.
import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlockParam, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import type { EleccionDelModelo } from "../nucleo/modelo-config";
import { huellaDeImagen, LECTURAS_GRABADAS } from "./soportes/lectura-grabada";

export interface ImagenParaElModelo {
  mime: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

export interface PeticionAlModelo {
  sistema: string;
  usuario: string;
  imagenes?: ImagenParaElModelo[]; // R5: la foto del soporte; van antes del texto
  maxTokens?: number; // si no, 1024
  tiempoMs?: number; // tope de la llamada a la API; si no, el del cliente (12 s)
}

export interface Modelo {
  nombre: string; // queda guardado con cada sugerencia
  // Devuelve lo que respondió el modelo, tal cual (casi siempre texto JSON). Puede fallar o tardar: quien llama lo atrapa.
  pedir(peticion: PeticionAlModelo, esquema: Record<string, unknown>): Promise<unknown>;
}

// El modelo que se usa si ANTHROPIC_MODEL no dice otro. Es el más pequeño de la familia vigente (lista de
// modelos del SDK @anthropic-ai/sdk 1.10, noviembre de 2026): la tarea es elegir un código entre unos pocos.
export const MODELO_POR_DEFECTO = "claude-haiku-5-5";
const TIEMPO_MS = 12_000;

// El cuerpo de la llamada a la API, sin red: función pura para poder probar su forma. Sin imágenes, el mensaje del
// usuario es el texto tal cual, como siempre; con imágenes, un bloque «image» por cada una y luego el texto.
export function armarMensajeDeClaude(nombre: string, peticion: PeticionAlModelo, esquema: Record<string, unknown>): MessageCreateParamsNonStreaming {
  const imagenes = peticion.imagenes ?? [];
  const contenido: string | ContentBlockParam[] =
    imagenes.length === 0
      ? peticion.usuario
      : [
          ...imagenes.map((imagen): ContentBlockParam => ({ type: "image", source: { type: "base64", media_type: imagen.mime, data: imagen.base64 } })),
          { type: "text", text: peticion.usuario },
        ];
  return {
    model: nombre,
    max_tokens: peticion.maxTokens ?? 1024,
    system: peticion.sistema,
    messages: [{ role: "user", content: contenido }],
    // Salida estructurada: el modelo solo puede devolver los campos del esquema. Igual se valida al llegar.
    output_config: { format: { type: "json_schema", schema: esquema } },
  };
}

export function modeloDeClaude(llave: string, nombre: string): Modelo {
  const cliente = new Anthropic({ apiKey: llave, maxRetries: 1, timeout: TIEMPO_MS });
  return {
    nombre,
    pedir: async (peticion, esquema) => {
      const opciones = peticion.tiempoMs ? { timeout: peticion.tiempoMs } : undefined;
      const mensaje = await cliente.messages.create(armarMensajeDeClaude(nombre, peticion, esquema), opciones);
      return mensaje.content.map((bloque) => (bloque.type === "text" ? bloque.text : "")).join("");
    },
  };
}

// Respuestas grabadas, para recorrer la aplicación sin llamar a nadie. Solo conoce los renglones de esta lista;
// para cualquier otro no responde, igual que un modelo caído. No redacta el resumen.
const GRABADAS: Record<string, string> = {
  "botiquín de primeros auxilios tipo a": "519530",
};
export const NOMBRE_DEL_GRABADO = "respuestas-grabadas-de-prueba";

// Las del demo. Desde R9 el extintor sembrado de Cable no lo responde ningún modelo: llega «Sugerido» por el historial
// de lo aprobado (lib/sugerir.ts), después de que el contador aprobó la recarga de extintor de la caja menor de Centro.
const GRABADAS_DEL_DEMO: Record<string, string> = { ...GRABADAS };

export function modeloGrabado(respuestas: Record<string, string> = GRABADAS): Modelo {
  return {
    nombre: NOMBRE_DEL_GRABADO,
    pedir: (peticion) => {
      // R5: una foto se responde por la huella de la primera imagen (lib/soportes/lectura-grabada.ts).
      const primera = peticion.imagenes?.[0];
      if (primera) {
        const lectura = LECTURAS_GRABADAS[huellaDeImagen(primera.base64)];
        return lectura ? Promise.resolve(lectura) : Promise.reject(new Error("Sin lectura grabada para esa foto."));
      }
      const item = /^Renglón de la factura: (.+)$/m.exec(peticion.usuario)?.[1]?.trim().toLowerCase() ?? "";
      const centro = /Centros de costo posibles:\n- ([^:\n]+):/.exec(peticion.usuario)?.[1]?.trim() ?? "";
      const cuenta = respuestas[item];
      if (!cuenta || !centro) return Promise.reject(new Error("Sin respuesta grabada para esa petición."));
      return Promise.resolve(JSON.stringify({ cuenta, centro_costo: centro }));
    },
  };
}

export const modeloGrabadoDelDemo = (): Modelo => modeloGrabado(GRABADAS_DEL_DEMO);

// ---------------------------------------------------------------------------------------------
// R9: cualquier proveedor compatible con la API de OpenAI (chat completions)
// ---------------------------------------------------------------------------------------------
// POST <dirección>/chat/completions con «Authorization: Bearer <llave>»; la imagen va como «image_url» con una
// dirección data: en base64, antes del texto; la salida se pide con «response_format» de tipo «json_schema». Si el
// proveedor no acepta el esquema (responde 400), se pide «json_object» con el esquema escrito en el sistema, y lo
// que llegue se valida igual con Zod (nucleo/sugerencias.ts, lib/soportes/lectura.ts, nucleo/resumen.ts).
// Formato según la documentación pública de OpenAI; lo verificado y lo supuesto está en docs/tecnico.md, «R9».
type MensajeCompatible = { role: "system"; content: string } | { role: "user"; content: string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[] };
export interface CuerpoCompatible {
  model: string;
  max_tokens: number;
  messages: MensajeCompatible[];
  response_format: { type: "json_schema"; json_schema: { name: string; schema: Record<string, unknown>; strict: true } } | { type: "json_object" };
}

export function armarCuerpoCompatible(nombre: string, peticion: PeticionAlModelo, esquema: Record<string, unknown>, conEsquema: boolean): CuerpoCompatible {
  const imagenes = peticion.imagenes ?? [];
  const contenido: MensajeCompatible["content"] =
    imagenes.length === 0
      ? peticion.usuario
      : [...imagenes.map((i) => ({ type: "image_url" as const, image_url: { url: `data:${i.mime};base64,${i.base64}` } })), { type: "text" as const, text: peticion.usuario }];
  const sistema = conEsquema ? peticion.sistema : `${peticion.sistema} Responde solo con un objeto JSON que cumpla este esquema: ${JSON.stringify(esquema)}`;
  return {
    model: nombre,
    max_tokens: peticion.maxTokens ?? 1024,
    messages: [{ role: "system", content: sistema }, { role: "user", content: contenido } as MensajeCompatible],
    response_format: conEsquema ? { type: "json_schema", json_schema: { name: "respuesta", schema: esquema, strict: true } } : { type: "json_object" },
  };
}

class ErrorDelProveedor extends Error {
  constructor(readonly estado: number) {
    super(`El proveedor respondió ${estado}.`);
  }
}

async function llamarCompatible(opciones: { llave: string; direccion: string; fetch?: typeof fetch }, cuerpo: unknown, tiempoMs: number): Promise<unknown> {
  const pedir = opciones.fetch ?? fetch;
  const respuesta = await pedir(`${opciones.direccion.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${opciones.llave}` },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(tiempoMs),
  });
  if (!respuesta.ok) throw new ErrorDelProveedor(respuesta.status);
  const datos = (await respuesta.json()) as { choices?: { message?: { content?: unknown } }[] };
  return datos.choices?.[0]?.message?.content ?? "";
}

export function modeloCompatible(opciones: { llave: string; direccion: string; nombre: string; fetch?: typeof fetch }): Modelo {
  return {
    nombre: opciones.nombre,
    pedir: async (peticion, esquema) => {
      const tiempo = peticion.tiempoMs ?? TIEMPO_MS;
      try {
        return await llamarCompatible(opciones, armarCuerpoCompatible(opciones.nombre, peticion, esquema, true), tiempo);
      } catch (error) {
        if (!(error instanceof ErrorDelProveedor) || error.estado !== 400) throw error;
        return llamarCompatible(opciones, armarCuerpoCompatible(opciones.nombre, peticion, esquema, false), tiempo);
      }
    },
  };
}

// El cliente que corresponde a lo que eligió la empresa (nucleo/modelo-config.ts), o nulo. No imprime la llave.
export function modeloDesdeEleccion(eleccion: EleccionDelModelo): Modelo | null {
  switch (eleccion.tipo) {
    case "ninguno":
      return null;
    case "grabado":
      return modeloGrabado();
    case "anthropic":
      return modeloDeClaude(eleccion.llave, eleccion.nombre);
    case "compatible":
      return modeloCompatible({ llave: eleccion.llave, direccion: eleccion.direccion, nombre: eleccion.nombre });
  }
}

// Probar la llave al guardarla: una llamada mínima (un token) al proveedor elegido. El mensaje de error nunca repite
// la llave ni lo que respondió el proveedor: solo el código.
export async function probarLlave(eleccion: Exclude<EleccionDelModelo, { tipo: "ninguno" } | { tipo: "grabado" }>, opciones: { fetch?: typeof fetch } = {}): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const peticion = { sistema: "Responde con la palabra ok.", usuario: "ok" };
  try {
    if (eleccion.tipo === "compatible") {
      await llamarCompatible({ llave: eleccion.llave, direccion: eleccion.direccion, ...(opciones.fetch ? { fetch: opciones.fetch } : {}) }, { model: eleccion.nombre, max_tokens: 1, messages: [{ role: "system", content: peticion.sistema }, { role: "user", content: peticion.usuario }] }, TIEMPO_MS);
    } else {
      const cliente = new Anthropic({ apiKey: eleccion.llave, maxRetries: 0, timeout: TIEMPO_MS });
      await cliente.messages.create({ model: eleccion.nombre, max_tokens: 1, system: peticion.sistema, messages: [{ role: "user", content: peticion.usuario }] });
    }
    return { ok: true };
  } catch (error) {
    const estado = error instanceof ErrorDelProveedor ? error.estado : typeof (error as { status?: unknown })?.status === "number" ? Number((error as { status: number }).status) : 0;
    if (estado === 401 || estado === 403) return { ok: false, mensaje: `El proveedor no aceptó la llave (${estado}). Revisa que esté completa y vigente.` };
    if (estado === 404) return { ok: false, mensaje: "El proveedor no reconoce ese modelo o esa dirección (404). Revisa el nombre del modelo y la dirección." };
    if (estado === 429) return { ok: false, mensaje: "El proveedor dijo que la cuenta no tiene saldo o pasó su límite (429)." };
    if (estado > 0) return { ok: false, mensaje: `El proveedor respondió con un error (${estado}). La llave no se guardó.` };
    return { ok: false, mensaje: "No se pudo llegar al proveedor: revisa la dirección o inténtalo más tarde. La llave no se guardó." };
  }
}

// Una petición con tope de tiempo: si el modelo tarda o falla, devuelve nulo y quien llama sigue sin él.
export async function pedirSinFallar(modelo: Modelo, peticion: PeticionAlModelo, esquema: Record<string, unknown>, tiempoMs = TIEMPO_MS + 3_000): Promise<{ respuesta: unknown } | null> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const tope = new Promise<never>((_, rechazar) => {
      reloj = setTimeout(() => rechazar(new Error("El modelo tardó demasiado.")), tiempoMs);
    });
    return { respuesta: await Promise.race([modelo.pedir(peticion, esquema), tope]) };
  } catch {
    return null;
  } finally {
    if (reloj) clearTimeout(reloj);
  }
}
