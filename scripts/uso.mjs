// Lee las bitácoras .jsonl de Claude Code (stream-json) y dice si el uso del plan pide una pausa.
// Lo usan scripts/uso-lib.sh, scripts/noche.sh y scripts/dia.sh. No usa el modelo ni la red.
//
//   node scripts/uso.mjs sesion <umbral> <archivo.jsonl>
//     Sale con 0 e imprime «porcentaje<TAB>tipo<TAB>resetsAt<TAB>motivo» si la sesión tiene un evento con
//     utilization >= umbral, un evento con status «rejected» o un resultado de límite alcanzado
//     («hit your … limit»). Sale con 1 si no.
//
//   node scripts/uso.mjs reciente <umbral> <horas> <archivo.jsonl>...
//     Toma el último evento de uso de las bitácoras modificadas en las últimas <horas>. Sale con 0 e imprime
//     la misma línea si ese evento tiene utilization >= umbral y su resetsAt todavía no llega. Sale con 1 si no.
//
// Forma real del evento (vista en .noche/ y .dia/ el 20/11/2026):
//   {"type":"rate_limit_event","rate_limit_info":{"status":"allowed_warning","resetsAt":1795146600,
//    "rateLimitType":"five_hour","utilization":0.93,...,"unifiedWindows":{"five_hour":{"utilization":0.93,
//    "resetsAt":1795146600,"status":"allowed_warning"},"seven_day":{"utilization":0.07,...}}}}
// La utilization de arriba solo viene en los avisos; la de cada ventana de unifiedWindows viene siempre.
// Se miran las dos. Un «rejected» sin utilization cuenta como 1.
// Solo cuentan las líneas de primer nivel: el mismo texto puede aparecer escapado dentro de la salida de una
// herramienta (por ejemplo, si el agente leyó una bitácora vieja) y eso no es un evento.
import { readFileSync, statSync } from "node:fs";

const ahora = () => (process.env.USO_AHORA ? Number(process.env.USO_AHORA) : Math.floor(Date.now() / 1000));

function lineas(archivo) {
  let texto = "";
  try {
    texto = readFileSync(archivo, "utf8");
  } catch {
    return [];
  }
  const eventos = [];
  for (const linea of texto.split("\n")) {
    if (!linea.trim()) continue;
    try {
      eventos.push(JSON.parse(linea));
    } catch {
      // Línea a medio escribir: se ignora.
    }
  }
  return eventos;
}

/** Ventanas de un evento de uso: la de arriba y cada una de unifiedWindows. */
function ventanas(evento) {
  const info = evento.rate_limit_info ?? {};
  const lista = [];
  const agregar = (v, tipo) => {
    if (!v || typeof v !== "object") return;
    const rechazado = v.status === "rejected";
    const uso = typeof v.utilization === "number" ? v.utilization : rechazado ? 1 : undefined;
    if (uso === undefined) return;
    lista.push({ uso, tipo: tipo ?? "desconocido", resetsAt: Number(v.resetsAt) || 0, rechazado });
  };
  agregar(info, info.rateLimitType);
  for (const [tipo, v] of Object.entries(info.unifiedWindows ?? {})) agregar(v, tipo);
  return lista;
}

/** De las ventanas que pasan el umbral: el mayor uso y la renovación más tardía (la que hay que esperar). */
function resumir(lista, umbral, motivo) {
  const altas = lista.filter((v) => v.uso >= umbral || v.rechazado);
  if (altas.length === 0) return null;
  const tardia = altas.reduce((a, b) => (b.resetsAt > a.resetsAt ? b : a));
  const uso = Math.max(...altas.map((v) => v.uso));
  return { porcentaje: Math.round(uso * 100), tipo: tardia.tipo, resetsAt: tardia.resetsAt, motivo };
}

const esLimite = (texto) => typeof texto === "string" && /hit your/i.test(texto) && /limit/i.test(texto);

function sesion(umbral, archivo) {
  const eventos = lineas(archivo);
  const todas = [];
  let limite = false;
  for (const e of eventos) {
    if (e.type === "rate_limit_event") {
      todas.push(...ventanas(e));
      if (e.rate_limit_info?.status === "rejected") limite = true;
    }
    if (e.type === "result" && (esLimite(e.result) || e.api_error === "usage_limit_reached")) limite = true;
  }
  const r = resumir(todas, umbral, limite ? "limite" : "umbral");
  if (r) return r;
  if (limite) {
    // Límite alcanzado sin un evento que diga cuándo se renueva: resetsAt 0 y el script decide la espera.
    return { porcentaje: 100, tipo: "desconocido", resetsAt: 0, motivo: "limite" };
  }
  return null;
}

function reciente(umbral, horas, archivos) {
  const desde = ahora() - horas * 3600;
  const vigentes = archivos
    .map((a) => {
      try {
        return { a, t: statSync(a).mtimeMs / 1000 };
      } catch {
        return null;
      }
    })
    .filter((x) => x && x.t >= desde)
    .sort((x, y) => y.t - x.t);
  for (const { a } of vigentes) {
    const eventos = lineas(a).filter((e) => e.type === "rate_limit_event");
    if (eventos.length === 0) continue;
    const r = resumir(ventanas(eventos[eventos.length - 1]), umbral, "previo");
    if (r && r.resetsAt > ahora()) return r;
    return null;
  }
  return null;
}

const [orden, ...args] = process.argv.slice(2);
let r = null;
if (orden === "sesion") r = sesion(Number(args[0]), args[1]);
else if (orden === "reciente") r = reciente(Number(args[0]), Number(args[1]), args.slice(2));
else {
  console.error("Uso: node scripts/uso.mjs sesion <umbral> <archivo> | reciente <umbral> <horas> <archivos...>");
  process.exit(2);
}
if (!r) process.exit(1);
console.log([r.porcentaje, r.tipo, r.resetsAt, r.motivo].join("\t"));
