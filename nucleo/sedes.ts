import { fechaLarga, mesLargo } from "./calendario";

// Lo que pide el formulario de sede nueva, revisado antes de llegar a la base. Función pura.
// La base revisa lo mismo otra vez (supabase/migrations/70_sedes.sql): esto solo da un mensaje más claro.

export interface SedeCruda {
  nombre: string;
  municipio: string;
  codigo_municipio: string;
  centro_costo_wo: string;
  bodega_wo: string;
  cuentas_bancarias: string; // una por renglón
  datafonos: string; // uno por renglón
  hereda_de: string;
  origen_ventas?: string; // R6: wo_pos u otro_pos; sin él, otro punto de venta (la sede sube su archivo)
  tiene_aviso?: string; // R40: «si» o «no» (avisos y tableros, con el ICA); sin él, no
}

export interface SedeNueva {
  nombre: string;
  municipio: string;
  codigo_municipio: string;
  centro_costo_wo: string;
  bodega_wo: string;
  cuentas_bancarias: string[];
  datafonos: string[];
  hereda_de: string;
  origen_ventas: "wo_pos" | "otro_pos";
  tiene_aviso: boolean;
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAXIMO_DE_RENGLONES = 20;

const renglones = (texto: string): string[] => texto.split(/\r?\n/).map((r) => r.replace(/\s+/g, " ").trim()).filter((r) => r !== "");

export function validarSede(cruda: SedeCruda): { ok: true; datos: SedeNueva } | { ok: false; mensaje: string } {
  const limpio = (texto: string): string => texto.replace(/\s+/g, " ").trim();
  const nombre = limpio(cruda.nombre);
  const municipio = limpio(cruda.municipio);
  const codigo = cruda.codigo_municipio.trim();
  const centro = limpio(cruda.centro_costo_wo);
  const bodega = limpio(cruda.bodega_wo);
  const cuentas = renglones(cruda.cuentas_bancarias);
  const datafonos = renglones(cruda.datafonos);

  if (nombre === "") return { ok: false, mensaje: "Escribe el nombre de la sede." };
  if (nombre.length > 60) return { ok: false, mensaje: "El nombre de la sede es demasiado largo: máximo sesenta letras." };
  if (municipio === "" || municipio.length > 60) return { ok: false, mensaje: "Escribe el municipio donde queda la sede." };
  if (!/^\d{5}$/.test(codigo)) return { ok: false, mensaje: "El código del municipio son cinco dígitos, como 63001 para Armenia. Es el que usa la tarifa de ICA." };
  if (centro === "" || centro.length > 30) return { ok: false, mensaje: "Escribe el centro de costo de la sede, tal como está en World Office." };
  if (bodega === "" || bodega.length > 30) return { ok: false, mensaje: "Escribe la bodega de la sede, tal como está en World Office." };
  if (cuentas.length > MAXIMO_DE_RENGLONES || datafonos.length > MAXIMO_DE_RENGLONES) return { ok: false, mensaje: "Una sede admite hasta veinte cuentas bancarias y veinte datáfonos." };
  if ([...cuentas, ...datafonos].some((r) => r.length > 120)) return { ok: false, mensaje: "Cada cuenta bancaria y cada datáfono va en un renglón corto: máximo ciento veinte letras." };
  if (!ES_UUID.test(cruda.hereda_de.trim())) return { ok: false, mensaje: "Elige de qué sede hereda las reglas." };
  const origen = (cruda.origen_ventas ?? "").trim() || "otro_pos";
  if (origen !== "wo_pos" && origen !== "otro_pos") return { ok: false, mensaje: "Elige de dónde salen las ventas de la sede: World Office POS u otro punto de venta." };
  const aviso = (cruda.tiene_aviso ?? "").trim() || "no";
  if (aviso !== "si" && aviso !== "no") return { ok: false, mensaje: "Di si la sede tiene aviso a la vista: sí o no." };

  return { ok: true, datos: { nombre, municipio, codigo_municipio: codigo, centro_costo_wo: centro, bodega_wo: bodega, cuentas_bancarias: cuentas, datafonos, hereda_de: cruda.hereda_de.trim(), origen_ventas: origen, tiene_aviso: aviso === "si" } };
}

// R15 (DR-11): «Abrir una sede» en dos pasos. El paso 1 (la sede) se valida antes de pasar al 2 (lo que hereda y sus
// ventas), con las mismas reglas que al abrirla; la base vuelve a validar todo al final.
export const CAMPOS_DEL_PASO_UNO = ["nombre", "municipio", "codigo_municipio", "centro_costo_wo", "bodega_wo"] as const;
export function validarPasoUno(cruda: Pick<SedeCruda, (typeof CAMPOS_DEL_PASO_UNO)[number]>): string | null {
  const r = validarSede({ ...cruda, cuentas_bancarias: "", datafonos: "", hereda_de: "00000000-0000-4000-8000-000000000000", origen_ventas: "otro_pos" });
  return r.ok ? null : r.mensaje;
}

// R27 (migración 131): el municipio de una sede cambia desde el día 1 de un mes y queda en `sedes_municipios`; cada
// cambio rige desde su `desde` hasta el siguiente. `codigo_municipio` es el de cuando se abrió. Funciones puras: las
// fechas son AAAA-MM-DD y se comparan como texto.
export interface CambioDeMunicipio {
  desde: string;
  codigo_municipio: string;
}

// El código del municipio que rige en `fecha`: el del cambio con mayor `desde <= fecha`, o el de cuando se abrió.
export function municipioEn(sede: { codigo_municipio: string; municipios?: readonly CambioDeMunicipio[] }, fecha: string): string {
  let vigente: CambioDeMunicipio | null = null;
  for (const cambio of sede.municipios ?? []) {
    if (cambio.desde.slice(0, 10) <= fecha && (vigente === null || cambio.desde > vigente.desde)) vigente = cambio;
  }
  return vigente?.codigo_municipio ?? sede.codigo_municipio;
}

// Si la sede opera en `fecha`: deja de operar desde `cerradaDesde`, ese día incluido.
export function operaEl(cerradaDesde: string | null, fecha: string): boolean {
  return cerradaDesde === null || cerradaDesde.slice(0, 10) > fecha;
}

// --- R51 · La limpieza de Sedes (tasks/r51-limpieza-sedes.md): lo que arma la pantalla, puro ------------------------
// Cada dato se cambia en su hoja, con un solo dato a la vista; los demás viajan ocultos con su valor de hoy, así la
// acción `guardarSede` recibe lo mismo que recibía del formulario con todo.

export interface SedeParaEditar {
  nombre: string;
  municipio: string; // el de cuando se abrió
  codigoMunicipio: string;
  tieneAviso: boolean;
  cambiosDeMunicipio: readonly { desde: string; municipio: string; codigo_municipio: string }[]; // por `desde`
}

export interface ValoresDeLaSede {
  nombre: string;
  municipio: string;
  codigo_municipio: string;
  desde: string; // AAAA-MM
  tiene_aviso: "si" | "no";
}

function mesSiguiente(dia: string): string {
  const [a, m] = dia.split("-").map(Number);
  const anio = (m ?? 1) === 12 ? (a ?? 2026) + 1 : (a ?? 2026);
  const mes = (m ?? 1) === 12 ? 1 : (m ?? 1) + 1;
  return `${anio}-${String(mes).padStart(2, "0")}`;
}

// Los valores con que abre cada hoja y los que viajan ocultos. El municipio es el último programado (o el de hoy): guardar
// sin tocarlo no programa ningún cambio. El mes, el del cambio que viene o el siguiente al de hoy (como R27).
export function valoresActuales(sede: SedeParaEditar, dia: string): ValoresDeLaSede {
  const ultimo = sede.cambiosDeMunicipio.at(-1);
  return {
    nombre: sede.nombre,
    municipio: ultimo?.municipio ?? sede.municipio,
    codigo_municipio: ultimo?.codigo_municipio ?? sede.codigoMunicipio,
    desde: ultimo && ultimo.desde.slice(0, 10) > dia ? ultimo.desde.slice(0, 7) : mesSiguiente(dia),
    tiene_aviso: sede.tieneAviso ? "si" : "no",
  };
}

// El municipio que rige hoy y el que viene, si hay un cambio programado.
export function municipioDeHoy(sede: SedeParaEditar, dia: string): { nombre: string; codigo: string; proximo: { desde: string; municipio: string } | null } {
  const vigente = [...sede.cambiosDeMunicipio].reverse().find((c) => c.desde.slice(0, 10) <= dia);
  const proximo = sede.cambiosDeMunicipio.find((c) => c.desde.slice(0, 10) > dia) ?? null;
  return {
    nombre: vigente?.municipio ?? sede.municipio,
    codigo: municipioEn({ codigo_municipio: sede.codigoMunicipio, municipios: sede.cambiosDeMunicipio }, dia),
    proximo: proximo ? { desde: proximo.desde.slice(0, 10), municipio: proximo.municipio } : null,
  };
}

export const HOJAS_DE_SEDE = ["nombre", "municipio", "aviso", "operar"] as const;
export type HojaDeSede = (typeof HOJAS_DE_SEDE)[number];

// Qué hoja abre la dirección. `?panel=<hoja>`; las de antes siguen sirviendo: `?cambiar=operar` abre la de dejar de
// operar y `?cambiar=datos` (también la vuelta de «Guardar» con un error, que trae lo escrito) abre la del dato que se
// cambió, o la del nombre.
export function hojaPedida(busqueda: Record<string, string | undefined>, actuales: ValoresDeLaSede): HojaDeSede | null {
  const panel = busqueda.panel ?? "";
  if ((HOJAS_DE_SEDE as readonly string[]).includes(panel)) return panel as HojaDeSede;
  if (busqueda.cambiar === "operar") return "operar";
  if (busqueda.cambiar !== "datos") return null;
  const cambio = (campo: keyof ValoresDeLaSede, escrito: string | undefined): boolean => (escrito ?? "") !== "" && escrito !== actuales[campo];
  if (cambio("nombre", busqueda.nombre)) return "nombre";
  if (cambio("municipio", busqueda.municipio) || cambio("codigo_municipio", busqueda.codigo_municipio) || cambio("desde", busqueda.desde)) return "municipio";
  if (cambio("tiene_aviso", busqueda.aviso_calle)) return "aviso";
  return "nombre";
}

// El estado de la sede en su tarjeta y bajo su nombre. Nunca dice «cerrar» (choca con el cierre del mes).
export function estadoDeOperacion(cerradaDesde: string | null, dia: string): { opera: boolean; conFecha: boolean; texto: string } {
  if (cerradaDesde === null) return { opera: true, conFecha: false, texto: "Opera" };
  const opera = operaEl(cerradaDesde, dia);
  return { opera, conFecha: true, texto: `${opera ? "Deja de operar el" : "No opera desde el"} ${fechaLarga(cerradaDesde)}` };
}

export interface PendientesParaFilas {
  porEnviar: number;
  mesesSinCerrar: readonly string[]; // AAAA-MM
  soloDeEstaSede: readonly string[];
  ultimoEnviado: string | null;
}

// Lo que queda pendiente antes de dejar de operar, en cuatro filas «nombre, valor» con su detalle (los mismos cuatro
// renglones de R27).
export function filasDePendientes(p: PendientesParaFilas, sede: string): { nombre: string; valor: string; detalle: string | null }[] {
  return [
    {
      nombre: "Documentos por enviar",
      valor: p.porEnviar === 0 ? "Ninguno" : `${p.porEnviar} sin enviar`,
      detalle: p.porEnviar === 0 ? null : `Desde ese día la sede no acepta documentos: ${p.porEnviar === 1 ? "envíalo" : "envíalos"} antes o cambia su fecha.`,
    },
    { nombre: "Meses abiertos", valor: p.mesesSinCerrar.length === 0 ? "Ninguno" : p.mesesSinCerrar.map(mesLargo).join(", "), detalle: p.mesesSinCerrar.length === 0 ? null : "Siguen igual que siempre." },
    {
      nombre: "Pierde el acceso",
      valor: p.soloDeEstaSede.length === 0 ? "Nadie" : p.soloDeEstaSede.join(", "),
      detalle: p.soloDeEstaSede.length === 0 ? "Nadie tiene acceso solo a esta sede." : `Desde ese día, porque solo trabajan en ${sede}.`,
    },
    { nombre: "Su historia", valor: "Se sigue viendo", detalle: "No sale en Inicio ni en la planeación desde ese día." },
  ];
}
