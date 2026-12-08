// Resumen semanal de la dueña, visto desde el servidor. Las cifras salen de consultas hechas con su sesión; el
// modelo de lenguaje, si responde, solo redacta las cinco líneas, y su texto se descarta si cambia un número
// (nucleo/resumen.ts). Si el modelo falla o tarda, se muestra la versión sin redactar. Al modelo no le llega
// nada más que esas cinco líneas: cifras agregadas, sin identificaciones ni salarios.
import type { SupabaseClient } from "@supabase/supabase-js";
import { motivoEnPantalla } from "../nucleo/palabras";
import { estadoDeCajasDeLaPeticion } from "./ventas";
import { armarGrilla } from "../nucleo/panel";
import { esModulo, NOMBRE_MODULO } from "../nucleo/permisos";
import { fraseDePolitica } from "../nucleo/politicas";
import { ESQUEMA_JSON_DE_RESUMEN, lineasDelResumen, peticionDeResumen, redaccionValida, type CifrasDelResumen } from "../nucleo/resumen";
import { fechaEnBogota } from "../nucleo/tiempo";
import { operaEl } from "../nucleo/sedes";
import { pedirSinFallar, type Modelo } from "./modelo";
import { aprobadoSolo } from "./politicas";

const DIAS = 7;
const UN_DIA = 24 * 60 * 60 * 1000;
const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));

// `fecha` es el «hoy» de la plataforma (puede venir fijo por FECHA_DEMO): con él se cuentan los días de atraso.
// La semana de lo enviado y lo aprobado solo se cuenta con el reloj: son hechos con su hora real.
export async function cifrasDelResumen(cliente: SupabaseClient, fecha: string, ahora: Date = new Date()): Promise<CifrasDelResumen> {
  const desde = new Date(ahora.getTime() - DIAS * UN_DIA).toISOString();
  // R46: lo aprobado solo en la semana no depende de nada: sale con la primera vuelta. Antes iba al final, después de
  // las ventas del mes y de lo enviado (docs/velocidad.md).
  const losSolos = aprobadoSolo(cliente, { desde });
  const [{ data: sedesLeidas }, { data: periodos }, { data: cola }, { data: abiertas, count: cuantasAbiertas }, { count: nominas }, { count: porActivar }, { data: activas }] = await Promise.all([
    cliente.from("sedes").select("id, nombre, creada_en, cerrada_desde").eq("activa", true).order("nombre"),
    cliente.from("periodos").select("sede_id, modulo, mes, estado"),
    cliente.from("cola_salida").select("documento_id").eq("estado", "confirmado").gte("respondido_en", desde).limit(5000),
    cliente.from("excepciones").select("motivo, sede_id, modulo, creada_en", { count: "exact" }).eq("estado", "abierta").order("creada_en").order("id").limit(2),
    cliente.from("documentos").select("id", { count: "exact", head: true }).eq("modulo", "nomina").eq("estado", "en_revision").not("validado_en", "is", null),
    cliente.from("politicas_aprobacion").select("id", { count: "exact", head: true }).eq("activa", false).is("activada_en", null),
    cliente.from("politicas_aprobacion").select("modulo, confirmaciones_minimas, tope_centavos").eq("activa", true).order("modulo"),
  ]);

  // Sedes al día: la misma cuenta de la grilla, sobre el mes más reciente.
  const mes = [...new Set((periodos ?? []).map((p) => texto(p.mes)))].sort().reverse()[0];
  // R27: la sede que no opera desde hoy (o antes) no sale en el inicio; su historia sigue en Cierre por sede.
  const sedes = (sedesLeidas ?? []).filter((s) => operaEl(s.cerrada_desde ? texto(s.cerrada_desde).slice(0, 10) : null, fecha));
  let atrasos: { nombre: string; diasDeAtraso: number }[] = sedes.map((s) => ({ nombre: texto(s.nombre), diasDeAtraso: 0 }));
  // Enviado: lo que World Office recibió en la semana, con su total. R46: los grupos de cien salen todos a la vez, junto
  // con lo del mes (antes, uno detrás de otro y después de las ventas).
  const enviados = [...new Set((cola ?? []).map((c) => texto(c.documento_id)))];
  const grupos = Array.from({ length: Math.ceil(enviados.length / 100) }, (_, k) => enviados.slice(k * 100, k * 100 + 100));
  const losTotales = Promise.all(grupos.map((grupo) => Promise.resolve(cliente.from("documentos").select("total_centavos").in("id", grupo)).then(({ data }) => data ?? [])));
  if (mes) {
    const [{ data: fuentes }, { data: documentos }, { data: excepciones }, cajas] = await Promise.all([
      cliente.from("fuentes").select("sede_id, modulo, tipo, estado").eq("periodo", mes).limit(5000),
      cliente.from("documentos").select("sede_id, modulo, estado").eq("periodo", mes).limit(5000),
      cliente.from("excepciones").select("sede_id, modulo").eq("periodo", mes).eq("estado", "abierta").limit(5000),
      // La caja del mes: la misma lectura que hace el cierre de la grilla en esta petición, una sola vez (lib/ventas.ts).
      estadoDeCajasDeLaPeticion(cliente, mes, fecha),
    ]);
    const grilla = armarGrilla({
      ...cajas,
      sedes: sedes.map((s) => ({ id: texto(s.id), nombre: texto(s.nombre), abierta_el: fechaEnBogota(texto(s.creada_en)) })),
      periodo: mes, hoy: fecha, periodos: (periodos ?? []).filter((p) => p.mes === mes), fuentes: fuentes ?? [], documentos: documentos ?? [], excepciones: excepciones ?? [],
    });
    atrasos = grilla.filas.map((fila) => ({ nombre: fila.sede.nombre, diasDeAtraso: Math.max(0, ...grilla.modulos.map((m) => fila.celdas[m]?.diasDeAtraso ?? 0)) }));
  }

  let enviado = 0n;
  for (const d of (await losTotales).flat()) enviado += BigInt(texto(d.total_centavos) || "0");

  const solos = await losSolos;
  const queRigen = (activas ?? []).map((p) => fraseDePolitica({ modulo: texto(p.modulo), confirmaciones_minimas: Number(p.confirmaciones_minimas), tope_centavos: texto(p.tope_centavos) }));
  const nombreDeSede = new Map(sedes.map((s) => [texto(s.id), texto(s.nombre)]));

  return {
    sedes: atrasos,
    dias: DIAS,
    enviados: { documentos: enviados.length, centavos: enviado.toString() },
    aprobadosSolos: { documentos: solos.documentos, centavos: solos.centavos, politicas: solos.documentos > 0 ? solos.politicas : queRigen },
    atencion: {
      abiertas: cuantasAbiertas ?? (abiertas ?? []).length,
      masViejas: (abiertas ?? []).map((x) => ({
        motivo: motivoEnPantalla(texto(x.motivo)),
        sede: x.sede_id === null ? "toda la empresa" : (nombreDeSede.get(texto(x.sede_id)) ?? "una sede"),
        modulo: esModulo(x.modulo) ? NOMBRE_MODULO[x.modulo] : texto(x.modulo),
        dias: Math.max(0, Math.floor((ahora.getTime() - new Date(texto(x.creada_en)).getTime()) / UN_DIA)),
      })),
    },
    decision: { nominasPorAutorizar: nominas ?? 0, politicasPorActivar: porActivar ?? 0 },
  };
}

export interface Resumen {
  lineas: string[];
  redactado: boolean; // verdadero: el texto es del modelo, con las mismas cifras; falso: es la versión sin redactar
  modelo: string | null;
  cifras: CifrasDelResumen;
}

// Una redacción aceptada se guarda en memoria mientras las cifras no cambien: no se llama al modelo en cada visita.
const redacciones = new Map<string, string[]>();

// `yaLeidas`: las cifras que ya leyó la misma solicitud (el cierre las comparte con «Te toca a ti»): así la
// consulta corre una sola vez por solicitud.
export async function resumenSemanal(cliente: SupabaseClient, fecha: string, modelo: Modelo | null, yaLeidas?: Promise<CifrasDelResumen>): Promise<Resumen> {
  const cifras = await (yaLeidas ?? cifrasDelResumen(cliente, fecha));
  const lineas = lineasDelResumen(cifras);
  const sinRedactar: Resumen = { lineas, redactado: false, modelo: null, cifras };
  if (!modelo) return sinRedactar;
  const clave = `${modelo.nombre}\n${lineas.join("\n")}`;
  const guardada = redacciones.get(clave);
  if (guardada) return { lineas: guardada, redactado: true, modelo: modelo.nombre, cifras };
  const pedido = await pedirSinFallar(modelo, peticionDeResumen(lineas), ESQUEMA_JSON_DE_RESUMEN);
  const redactadas = pedido ? redaccionValida(lineas, pedido.respuesta) : null;
  if (!redactadas) return sinRedactar;
  if (redacciones.size > 50) redacciones.clear();
  redacciones.set(clave, redactadas);
  return { lineas: redactadas, redactado: true, modelo: modelo.nombre, cifras };
}
