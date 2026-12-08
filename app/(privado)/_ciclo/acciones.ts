"use server";

// Acciones del servidor de la columna vertebral: cargar, procesar, aprobar, corregir, descartar, enviar,
// resolver lo que necesita atención y cerrar el mes. Ninguna cambia un estado por su cuenta: todas llaman
// a nucleo/ciclo.ts con la sesión de quien oprime el botón, y la base decide si puede.
import { redirect } from "next/navigation";
import { crearConector, type Conector } from "@/conector-wo/cliente";
import { terceroParaCrear } from "@/conector-wo/cuerpos";
import { cerrarSede } from "@/lib/cierre";
import { comentar } from "@/lib/comentarios";
import { leerMesesAbiertos } from "@/lib/compras-wo";
import { cuadrarCaja, leerVentasDeMesesAbiertos } from "@/lib/ventas";
import { buzonDelEntorno } from "@/lib/buzon/imap";
import { leerElBuzon, reclasificarMensaje, resumenDelBuzon } from "@/lib/buzon/leer";
import { cargarFuente, estadoDeCarga, retirarCarga, TAMANO_MAXIMO } from "@/lib/fuentes";
import { guardarComoRegla } from "@/lib/correccion";
import { modeloDeLaEmpresa } from "@/lib/modelo-empresa";
import { activarPolitica, desactivarPolitica, proponerPolitica } from "@/lib/politicas";
import { marcarPrimerUso, repetirPrimerUso } from "@/lib/primer-uso";
import { marcarDigitado } from "@/lib/por-digitar";
import { procesarModulo, type ResultadoDeProcesar } from "@/lib/procesar";
import { deshacerRecibo, porQueYaNoSeDeshace, registrarRecibo, revisarRecibos } from "@/lib/recibos";
import { sesion } from "@/lib/sesion";
import { moduloDe } from "@/motores/registro";
import {
  aprobar, cerrarPeriodo, corregir, deshacerAprobacion, descartar, descartarExcepcion, enviarPendientes, reabrir, reabrirPeriodo, resolverExcepcion, reversar, revisarConfirmados, validar, verificarInciertos,
  type ResultadoDeEnvio,
} from "@/nucleo/ciclo";
import { leerAltaDeCredito } from "@/nucleo/creditos";
import { msHasta, VENTANA_EN_LA_BASE_S } from "@/nucleo/deshacer";
import { avisoDeReglaGuardada } from "@/nucleo/correccion";
import { pesos } from "@/nucleo/palabras";
import { conParametro, esModulo, inicioDe, NOMBRE_MODULO } from "@/nucleo/permisos";
import { condicionDePolitica } from "@/nucleo/politicas";
import { hoy } from "@/nucleo/tiempo";
import { AVISO_NOTAS_CREDITO } from "@/nucleo/compras-wo";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ES_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

const campo = (formulario: FormData, nombre: string): string => {
  const valor = formulario.get(nombre);
  return typeof valor === "string" ? valor.trim() : "";
};
const lista = (formulario: FormData, nombre: string): string[] => formulario.getAll(nombre).filter((v): v is string => typeof v === "string");
const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

// Vuelve a la pantalla de donde salió el formulario (campo oculto «volver», siempre una ruta local), con el aviso.
// `extra`: parámetros de la acción que siguen (el lote que se puede deshacer, a dónde va el foco).
const DE_LA_ACCION = ["aviso", "error", "deshacer", "hasta", "carga", "foco", "recibo", "apagada"];
function volver(formulario: FormData, porDefecto: string, mensajes: { aviso?: string; error?: string }, extra: Record<string, string> = {}): never {
  const pedido = campo(formulario, "volver");
  const destino = new URL(/^\/[a-z]/.test(pedido) && !pedido.includes("//") ? pedido : porDefecto, "http://local");
  for (const nombre of DE_LA_ACCION) destino.searchParams.delete(nombre);
  // R33: Conciliación da hasta cinco reportes y cada uno dice dónde quedó; 800 caracteres caben en la dirección.
  if (mensajes.aviso) destino.searchParams.set("aviso", mensajes.aviso.slice(0, 800));
  if (mensajes.error) destino.searchParams.set("error", mensajes.error.slice(0, 500));
  for (const [nombre, valor] of Object.entries(extra)) destino.searchParams.set(nombre, valor);
  redirect(`${destino.pathname}${destino.search}`);
}

// El conector lee WO_API_BASE_URL y WO_API_TOKEN del servidor. Si falta alguno, se dice cuál, sin su valor.
function conectorODisculpa(): { conector: Conector } | { disculpa: string } {
  try {
    return { conector: crearConector() };
  } catch (error) {
    return { disculpa: `No se puede enviar a World Office: ${error instanceof Error ? error.message : "falta la configuración del conector"}.` };
  }
}

// Lo que hizo la plataforma por su cuenta al procesar, dicho en una frase: sugerencias del modelo y aprobaciones automáticas.
function loQuePasoSolo(resultado: Extract<ResultadoDeProcesar, { ok: true }>): string[] {
  return [
    (resultado.sugeridasPorHistorial ?? 0) > 0 ? `${plural(resultado.sugeridasPorHistorial ?? 0, "trae", "traen")} una cuenta sugerida por el historial de lo aprobado, marcada como «Sugerido»: revísala antes de aprobar.` : "",
    resultado.sugeridas - (resultado.sugeridasPorHistorial ?? 0) > 0 ? `${plural(resultado.sugeridas - (resultado.sugeridasPorHistorial ?? 0), "trae", "traen")} una cuenta sugerida por el modelo, marcada como «Sugerido»: revísala antes de aprobar.` : "",
    resultado.aprobadosSolos > 0 ? `${plural(resultado.aprobadosSolos, "se aprobó solo", "se aprobaron solos")}, porque ${resultado.aprobadosSolos === 1 ? "cumple" : "cumplen"} lo que la dueña activó en «Se aprueba solo».` : "",
  ].filter((frase) => frase !== "");
}

// ---------------------------------------------------------------------------------------------
// Comentarios de un documento
// ---------------------------------------------------------------------------------------------

// Escribe en el hilo quien puede ver el documento: lo decide la base.
export async function comentarDocumento(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const documento = campo(formulario, "documento");
  if (!ES_UUID.test(documento)) volver(formulario, "/bandeja", { error: "No se reconoció el documento." });
  const resultado = await comentar(cliente, perfil, documento, campo(formulario, "texto"));
  if (!resultado.ok) volver(formulario, `/documentos/${documento}`, { error: resultado.mensaje });
  volver(formulario, `/documentos/${documento}`, { aviso: "Comentario guardado. Lo ve quien puede ver este documento." });
}

// ---------------------------------------------------------------------------------------------
// Fuentes
// ---------------------------------------------------------------------------------------------

export async function cargarSoporte(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const modulo = campo(formulario, "modulo");
  const sede = campo(formulario, "sede");
  const tipo = campo(formulario, "tipo");
  const archivo = formulario.get("archivo");
  const destino = `/modulos/${esModulo(modulo) ? modulo : "compras"}?pestana=fuentes`;
  // R31: lo que es de toda la empresa (el extracto de la tarjeta) no pide sede.
  const deLaEmpresa = moduloDe(modulo)?.fuentes.find((f) => f.tipo === tipo)?.deLaEmpresa === true;
  if (!esModulo(modulo) || (!deLaEmpresa && !ES_UUID.test(sede))) volver(formulario, destino, { error: "Elige la sede y el tipo de archivo." });
  if (!(archivo instanceof File) || archivo.size === 0) volver(formulario, destino, { error: "Elige un archivo para cargar." });
  if (archivo.size > TAMANO_MAXIMO) volver(formulario, destino, { error: "El archivo es demasiado grande para un soporte." });

  // El mes del archivo es el más reciente que la sede tiene abierto en este módulo. Lo de toda la empresa, el de hoy: el
  // motor toma el mes de las fechas que trae el archivo.
  const { data: abiertos } = deLaEmpresa ? { data: [] } : await cliente.from("periodos").select("mes").eq("sede_id", sede).eq("modulo", modulo).eq("estado", "abierto").order("mes", { ascending: false }).limit(1);
  const periodo = abiertos?.[0]?.mes ? String(abiertos[0].mes) : hoy().slice(0, 7);

  const carga = await cargarFuente(cliente, perfil, { sede_id: deLaEmpresa ? null : sede, modulo, tipo, nombre: archivo.name, contenido: await archivo.text(), periodo });
  if (!carga.ok) volver(formulario, destino, { error: carga.mensaje });
  // «Deshacer» durante la ventana (decisión 0004): la carga se retira si todavía nadie la procesó.
  const hasta = new Date(Date.parse(carga.cargadaEn) + VENTANA_EN_LA_BASE_S * 1000).toISOString();
  volver(formulario, destino, {
    aviso: `${archivo.name} quedó cargado: recibido, sin procesar.${carga.ocurrencia > 1 ? " Ojo: ese mismo archivo ya se había cargado antes." : ""} Oprime «Procesar» para proponer su documento.`,
  }, { carga: carga.id, hasta });
}

// «Deshacer» de una carga: la retira si nadie la procesó todavía y no pasó la ventana. La base decide.
export async function retirarCargaReciente(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const fuente = campo(formulario, "fuente");
  const destino = "/mi-sede";
  if (!ES_UUID.test(fuente)) volver(formulario, destino, { error: "No se reconoció el archivo." });
  const { data: antes } = await cliente.from("fuentes").select("nombre").eq("id", fuente).maybeSingle();
  const resultado = await retirarCarga(cliente, fuente);
  if (!resultado.ok) volver(formulario, destino, { error: resultado.mensaje });
  const enMiSede = campo(formulario, "volver").startsWith("/mi-sede");
  volver(formulario, destino, { aviso: `Se retiró ${antes?.nombre ? String(antes.nombre) : "el archivo"}: no quedó cargado.${enMiSede ? " Lo que faltaba sigue pendiente." : ""}` }, { foco: enMiSede ? "pendiente-principal" : "contenido" });
}

// Lo pregunta «Deshacer» cada segundo: si alguien ya procesó la carga, el botón sobra. Devuelve por qué, o nada.
export async function porQueYaNoSeRetira(fuente: string): Promise<string | null> {
  if (!ES_UUID.test(fuente)) return null;
  const { cliente } = await sesion();
  const estado = await estadoDeCarga(cliente, fuente);
  return estado === "procesada" ? "Ya se procesó: el archivo no se retira. Si tenía un error, avísale al contador." : null;
}

// ---------------------------------------------------------------------------------------------
// Recibo del bien (R3): la sede confirma en «Mi sede» lo que llegó de una compra
// ---------------------------------------------------------------------------------------------

// «Llegó todo» o «Llegó distinto» (con la cantidad de cada renglón, campos «cantidad-<id del renglón>»). La base
// decide si quien oprime puede: la sede de la compra. Vuelve con «Deshacer» de 5 s.
export async function confirmarRecibo(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const documento = campo(formulario, "documento");
  const como = campo(formulario, "como") === "distinto" ? "distinto" : "todo";
  const proveedor = campo(formulario, "proveedor").slice(0, 120);
  if (!ES_UUID.test(documento)) volver(formulario, "/mi-sede", { error: "No se reconoció la compra." });
  const cantidades: Record<string, string> = {};
  for (const [nombre, valor] of formulario.entries()) {
    const id = /^cantidad-(\d{1,18})$/.exec(nombre)?.[1];
    if (id && typeof valor === "string") cantidades[id] = valor.trim();
  }
  const hecho = await registrarRecibo(cliente, { documento, como, cantidades, nota: campo(formulario, "nota").slice(0, 280) });
  if (!hecho.ok) volver(formulario, "/mi-sede", { error: hecho.mensaje });
  const de = proveedor ? ` de ${proveedor}` : "";
  const aviso = como === "todo"
    ? `Listo: quedó que llegó todo lo de la compra${de}.`
    : hecho.diferencias > 0
      ? `Listo: quedó lo que llegó de la compra${de}, con ${plural(hecho.diferencias, "renglón distinto", "renglones distintos")} a lo facturado. El contador lo ve en Compras.`
      : `Listo: quedó lo que llegó de la compra${de}. Coincide con lo facturado.`;
  volver(formulario, "/mi-sede", { aviso }, { recibo: hecho.id, hasta: hecho.hasta, foco: "confirmado" });
}

// «Deshacer» del recibo recién registrado, dentro de su ventana. La base decide.
export async function deshacerReciboReciente(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const recibo = campo(formulario, "recibo");
  if (!ES_UUID.test(recibo)) volver(formulario, "/mi-sede", { error: "No se reconoció el recibo." });
  const hecho = await deshacerRecibo(cliente, recibo);
  if (!hecho.ok) volver(formulario, "/mi-sede", { error: hecho.mensaje });
  volver(formulario, "/mi-sede", { aviso: "Se deshizo: la compra sigue por confirmar." }, { foco: "por-confirmar" });
}

export async function porQueYaNoSeDeshaceElRecibo(recibo: string): Promise<string | null> {
  if (!ES_UUID.test(recibo)) return null;
  const { cliente } = await sesion();
  return porQueYaNoSeDeshace(cliente, recibo);
}

// ---------------------------------------------------------------------------------------------
// Cuadrar la caja (R6): la sede registra el efectivo que contó de un día
// ---------------------------------------------------------------------------------------------

// «84.760», «$ 84.760» o «84760,50» → centavos. Nulo si no es un monto en pesos.
function centavosEscritos(escrito: string): bigint | null {
  const limpio = escrito.replace(/[$\s.]/g, "").replace(",", ".");
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(limpio);
  if (!m) return null;
  return BigInt(m[1] ?? "0") * 100n + BigInt((m[2] ?? "").padEnd(2, "0"));
}

// La base decide si quien registra puede (la sede de la caja) y si el día y el mes lo admiten. Lo que se registra no
// se edita: si el conteo era otro, se registra otra vez y el nuevo manda.
export async function cuadrarLaCaja(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const sede = campo(formulario, "sede");
  const fecha = campo(formulario, "fecha");
  const contado = centavosEscritos(campo(formulario, "contado"));
  if (!ES_UUID.test(sede) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) volver(formulario, "/mi-sede", { error: "No se reconoció la caja." });
  if (contado === null) volver(formulario, "/mi-sede", { error: "Escribe el efectivo contado en pesos, por ejemplo 84.760." }, { foco: "caja" });
  const hecho = await cuadrarCaja(cliente, sede, fecha, contado, campo(formulario, "nota").slice(0, 280));
  if (!hecho.ok) volver(formulario, "/mi-sede", { error: hecho.mensaje }, { foco: "caja" });
  volver(formulario, "/mi-sede", {
    aviso: `Listo: quedó la caja del ${fecha} con ${pesos(contado)} contados.${hecho.corrige ? " Reemplaza el conteo anterior de ese día, que sigue en la bitácora." : ""} El contador ve la diferencia, si la hay, en Conciliación bancaria.`,
  }, { foco: "caja" });
}

// R32: dar de alta un crédito bancario. La base decide quién puede (credito_alta: quien aprueba Conciliación en toda la
// empresa) y lo deja en la bitácora. La tabla del banco se carga después, como un archivo de toda la empresa.
export async function darDeAltaUnCredito(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const destino = "/modulos/conciliacion?pestana=revisar";
  const leido = leerAltaDeCredito({
    numero: campo(formulario, "numero"), banco: campo(formulario, "banco"), sede: campo(formulario, "sede"), valor: campo(formulario, "valor"),
    tasa: campo(formulario, "tasa"), plazo: campo(formulario, "plazo"), desembolso: campo(formulario, "desembolso"),
  });
  if (!leido.ok) volver(formulario, destino, { error: leido.error });
  const { alta } = leido;
  const { error } = await cliente.rpc("credito_alta", {
    p_numero: alta.numero, p_banco: alta.banco, p_sede: alta.sede, p_valor_centavos: alta.valorCentavos.toString(), p_tasa_mensual: alta.tasaMensual, p_plazo: alta.plazo, p_desembolso: alta.desembolso,
  });
  if (error) {
    const porQue = error.code === "42501" ? "Solo da de alta un crédito quien aprueba Conciliación bancaria en todas las sedes: el contador o la dueña."
      : error.code === "23505" ? `Ya hay un crédito ${alta.numero}.` : "No se pudo dar de alta el crédito. Intenta otra vez.";
    volver(formulario, destino, { error: porQue });
  }
  volver(formulario, destino, { aviso: `Crédito ${alta.numero} dado de alta. Carga su tabla de amortización en «Fuentes», con el número del crédito en el nombre del archivo, y procesa Conciliación bancaria.` });
}

export async function procesar(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const modulo = campo(formulario, "modulo");
  const destino = `/modulos/${esModulo(modulo) ? modulo : "compras"}`;
  if (!esModulo(modulo)) volver(formulario, destino, { error: "No se reconoció el módulo." });
  // Compras (R2): primero se leen de World Office las compras que ya causó desde la DIAN en los meses abiertos.
  let leidas = "";
  if (modulo === "compras") {
    const conexion = conectorODisculpa();
    if ("disculpa" in conexion) volver(formulario, destino, { error: conexion.disculpa });
    const lectura = "conector" in conexion ? await leerMesesAbiertos(cliente, conexion.conector) : { ok: false as const, mensaje: "" };
    if (!lectura.ok) volver(formulario, destino, { error: lectura.mensaje });
    if (lectura.ok) leidas = `Se ${lectura.leidas === 1 ? "leyó" : "leyeron"} ${plural(lectura.leidas, "compra causada", "compras causadas")} por World Office: ${plural(lectura.nuevas, "nueva", "nuevas")}.${lectura.notasCredito > 0 ? ` ${lectura.notasCredito === 1 ? "Una es nota crédito" : `${lectura.notasCredito} son notas crédito`}. ${AVISO_NOTAS_CREDITO}` : ""}`;
  }
  // R6: conciliación, inventarios, planeación e impuestos leen antes las ventas del mes: de World Office POS en las sedes que lo
  // usan, y del archivo del punto de venta en las demás. Sin conector, solo los archivos.
  const { data: leeVentas } = ["conciliacion", "inventarios", "planeacion", "impuestos"].includes(modulo) ? await cliente.rpc("tiene_permiso", { modulo: modulo === "conciliacion" ? "conciliacion" : "inventarios", sede: null, accion: "aprobar" }) : { data: false };
  if (leeVentas === true) {
    const conexion = conectorODisculpa();
    const ventas = await leerVentasDeMesesAbiertos(cliente, "conector" in conexion ? conexion.conector : null);
    if (!ventas.ok) volver(formulario, destino, { error: ventas.mensaje });
    if (ventas.ok && ventas.nuevas > 0) leidas = `Se ${ventas.nuevas === 1 ? "leyó" : "leyeron"} ${plural(ventas.nuevas, "venta nueva", "ventas nuevas")} del punto de venta.`;
  }
  // Un renglón sin regla recibe una sugerencia del modelo, si hay modelo; lo que cumple la política se aprueba solo.
  // R8: inventarios lee con el conector la existencia de World Office de las sedes con World Office POS.
  // R30: egresos lee los CE que World Office ya tiene, para no proponer otra vez un pago que alguien registró allá.
  // R33: conciliación lee lo que causó la conciliación de World Office (gastos bancarios) para la vista del extracto.
  const conexionDeInventarios = modulo === "inventarios" || modulo === "egresos" || modulo === "conciliacion" ? conectorODisculpa() : null;
  const resultado = await procesarModulo(cliente, modulo, {}, { modelo: await modeloDeLaEmpresa(cliente, "sugerir"), conector: conexionDeInventarios && "conector" in conexionDeInventarios ? conexionDeInventarios.conector : null });
  if (!resultado.ok) volver(formulario, destino, { error: resultado.mensaje });
  if (resultado.fuentes === 0) {
    // R30: sin pagos nuevos, egresos igual cruza los anticipos cuya factura llegó.
    const cruces = modulo === "egresos" ? resultado.propuestas : 0;
    volver(formulario, destino, {
      aviso: [
        leidas,
        cruces > 0
          ? `${cruces === 1 ? "Quedó 1 cruce de anticipo" : `Quedaron ${cruces} cruces de anticipos`} por revisar: ${cruces === 1 ? "está" : "están"} en «Por revisar», con la factura y el saldo que queda.`
          : modulo === "compras" ? "No había compras nuevas por revisar." : modulo === "egresos" && resultado.excepciones === 0 ? "No había pagos nuevos ni anticipos por cruzar." : "No había fuentes sin procesar.",
        ...(modulo === "egresos" && resultado.excepciones > 0 ? [`${plural(resultado.excepciones, "anticipo necesita", "anticipos necesitan")} atención.`] : []),
        ...resultado.notas,
      ].filter((t) => t !== "").join(" "),
      ...(resultado.avisos.length > 0 ? { error: resultado.avisos.join(" ") } : {}),
    });
  }
  volver(formulario, destino, {
    aviso: [leidas, `Se ${resultado.fuentes === 1 ? "procesó" : "procesaron"} ${plural(resultado.fuentes, "fuente", "fuentes")}: ${plural(resultado.propuestas, "quedó", "quedaron")} por revisar y ${plural(resultado.excepciones, "necesita", "necesitan")} atención.`, ...loQuePasoSolo(resultado), ...resultado.notas].filter((t) => t !== "").join(" "),
    ...(resultado.avisos.length > 0 ? { error: resultado.avisos.join(" ") } : {}),
  });
}

// ---------------------------------------------------------------------------------------------
// Buzón de recepción (R4)
// ---------------------------------------------------------------------------------------------

// Lee el buzón una vez, con las credenciales del servidor (BUZON_IMAP_*), y revisa «No llegó a World Office».
// Nunca muestra ninguna credencial: si falta una, se dice cuál variable, sin su valor.
export async function leerElBuzonDeRecepcion(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const destino = "/modulos/compras?pestana=fuentes";
  const datos = buzonDelEntorno();
  if (!datos) volver(formulario, destino, { error: "El buzón de recepción no está configurado: faltan BUZON_IMAP_HOST, BUZON_IMAP_USUARIO o BUZON_IMAP_CLAVE en el servidor." });
  const resultado = await leerElBuzon(cliente, datos as NonNullable<typeof datos>, { hoy: hoy() });
  if (!resultado.ok) volver(formulario, destino, { error: resultado.mensaje });
  volver(formulario, destino, { aviso: resumenDelBuzon(resultado as Extract<typeof resultado, { ok: true }>) });
}

export async function reclasificarCorreo(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const destino = "/modulos/compras?pestana=fuentes";
  const mensaje = campo(formulario, "mensaje");
  const clase = campo(formulario, "clase");
  if (!ES_UUID.test(mensaje) || (clase !== "soporte" && clase !== "otro")) volver(formulario, destino, { error: "No se reconoció el correo." });
  const r = await reclasificarMensaje(cliente, mensaje, clase as "soporte" | "otro");
  if (!r.ok) volver(formulario, destino, { error: r.mensaje });
  volver(formulario, destino, {
    aviso: clase === "soporte" ? `Listo: el correo quedó como soporte, con ${plural(r.ok ? r.fuentes : 0, "archivo", "archivos")} por procesar.` : "Listo: el correo quedó archivado como otro, sin acción.",
  });
}

// ---------------------------------------------------------------------------------------------
// Bandeja y documento
// ---------------------------------------------------------------------------------------------

// Aprueba lo seleccionado. Un botón de grupo («grupo») aprueba los documentos de ese grupo, estén marcados o no.
export async function aprobarSeleccion(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const grupo = campo(formulario, "grupo");
  const ids = (grupo ? lista(formulario, `grupo:${grupo}`) : lista(formulario, "doc")).filter((id) => ES_UUID.test(id));
  if (ids.length === 0) volver(formulario, "/bandeja", { error: "No hay ningún documento seleccionado." });
  // En la bandeja (campo «ventana»), aprobar se puede deshacer durante la ventana (decisión 0004): mientras corre,
  // nada sale. Desde el documento y al autorizar la nómina no hay ventana: entra a la cola enseguida.
  const conVentana = campo(formulario, "ventana") === "1";
  const resultado = await aprobar(cliente, ids, conVentana ? { deshacerSegundos: VENTANA_EN_LA_BASE_S } : {});
  // R1: lo que no tiene ruta en la API (el gasto bancario, el sobrante) o no cupo en el mes queda aprobado, sin entrar
  // a la cola: se dice por qué, sin presentarlo como un error.
  const retenidos = resultado.fallidos.filter((f) => f.codigo === "SIN_RUTA_EN_WO" || f.codigo === "CC012");
  const fallidos = resultado.fallidos.filter((f) => !retenidos.includes(f));
  const motivos = [...new Set(fallidos.map((f) => f.motivo))];
  const porQue = [...new Set(retenidos.map((f) => f.motivo))];
  // R2: una compra que World Office ya causó y que no cambió no se envía: queda revisada. Solo sale su corrección.
  const { data: causadas } = resultado.aprobados.length > 0
    ? await cliente.from("documentos").select("id, explicacion").in("id", resultado.aprobados).like("llave_origen", "wo:%")
    : { data: [] };
  const sinCambios = (causadas ?? []).filter((d) => (d.explicacion as { datos?: { correccion?: string } } | null)?.datos?.correccion !== "si").length;
  const porEnviar = resultado.aprobados.length - sinCambios;
  const avisos = [
    porEnviar > 0 ? `${plural(porEnviar, "documento aprobado", "documentos aprobados")}: ${porEnviar === 1 ? "quedó" : "quedaron"} por enviar a World Office.` : "",
    sinCambios > 0 ? `${plural(sinCambios, "compra causada por World Office quedó revisada", "compras causadas por World Office quedaron revisadas")}: World Office ya ${sinCambios === 1 ? "la" : "las"} tiene y no se envía nada.` : "",
    retenidos.length > 0 ? `${plural(retenidos.length, "quedó aprobado", "quedaron aprobados")} y no ${retenidos.length === 1 ? "sale" : "salen"} hacia World Office: ${porQue.join(" ")}` : "",
  ].filter((a) => a !== "");
  volver(formulario, "/bandeja", {
    ...(avisos.length > 0 ? { aviso: avisos.join(" ") } : {}),
    ...(fallidos.length > 0 ? { error: `${plural(fallidos.length, "documento no se aprobó", "documentos no se aprobaron")}: ${motivos.join(" ")}` } : {}),
  }, resultado.lote && resultado.hasta ? { deshacer: resultado.lote, hasta: resultado.hasta } : {});
}

// «Deshacer» de una aprobación de la bandeja: el lote vuelve a «Por revisar», como estaba. Solo quien aprobó y
// dentro de la ventana; lo decide la base. El foco vuelve a «Por revisar».
export async function deshacerAprobacionDeLote(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const lote = campo(formulario, "lote");
  if (!ES_UUID.test(lote)) volver(formulario, "/bandeja", { error: "No se reconoció qué deshacer." });
  const resultado = await deshacerAprobacion(cliente, lote);
  const motivos = [...new Set(resultado.fallidos.map((f) => f.motivo))];
  volver(formulario, "/bandeja", {
    ...(resultado.revertidos.length > 0
      ? { aviso: `Se deshizo la aprobación: ${plural(resultado.revertidos.length, "documento volvió", "documentos volvieron")} a «Por revisar», como ${resultado.revertidos.length === 1 ? "estaba" : "estaban"}. Nada salió hacia World Office.` }
      : {}),
    ...(motivos.length > 0 ? { error: motivos.join(" ") } : resultado.revertidos.length === 0 ? { error: "No había nada que deshacer: esa aprobación ya se había deshecho." } : {}),
  }, { foco: "por-revisar" });
}

// Primer paso de la nómina: quien la revisa la valida. Queda por revisar hasta que la dueña la autorice.
export async function validarNomina(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "documento");
  if (!ES_UUID.test(id)) volver(formulario, "/bandeja", { error: "No se reconoció el documento." });
  const resultado = await validar(cliente, [id]);
  const fallo = resultado.fallidos[0];
  if (fallo) volver(formulario, `/documentos/${id}`, { error: fallo.motivo });
  volver(formulario, `/documentos/${id}`, { aviso: "Nómina validada: quedó a tu nombre en la bitácora. Falta el segundo paso: que la dueña la autorice." });
}

export async function descartarDocumento(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "documento");
  if (!ES_UUID.test(id)) volver(formulario, "/bandeja", { error: "No se reconoció el documento." });
  const resultado = await descartar(cliente, id, campo(formulario, "motivo"));
  if (!resultado.ok) volver(formulario, `/documentos/${id}`, { error: resultado.mensaje });
  volver(formulario, `/documentos/${id}`, { aviso: "Documento descartado. Quedó en la bitácora con su motivo." });
}

// Corrige el tercero, las cuentas o los centros de costo. Cada línea trae su cuenta en un campo «cuenta:<línea>»
// y su centro de costo en «centro:<línea>». Solo identificadores del catálogo: aquí no viaja ningún monto.
export async function corregirDocumento(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "documento");
  if (!ES_UUID.test(id)) volver(formulario, "/bandeja", { error: "No se reconoció el documento." });
  const porLinea = new Map<string, { linea: string; cuenta?: string; centro_costo?: string }>();
  for (const [nombre, valor] of formulario.entries()) {
    if (typeof valor !== "string" || valor === "") continue;
    const esCuenta = nombre.startsWith("cuenta:");
    if (!esCuenta && !nombre.startsWith("centro:")) continue;
    const linea = nombre.slice(nombre.indexOf(":") + 1);
    if (!ES_UUID.test(linea)) continue;
    const cambio = porLinea.get(linea) ?? { linea };
    if (esCuenta) cambio.cuenta = valor;
    else cambio.centro_costo = valor;
    porLinea.set(linea, cambio);
  }
  const tercero = campo(formulario, "tercero");
  const resultado = await corregir(cliente, id, { ...(tercero ? { tercero } : {}), cuentas: [...porLinea.values()] });
  if (!resultado.ok) volver(formulario, `/documentos/${id}`, { error: resultado.mensaje });
  volver(formulario, `/documentos/${id}`, { aviso: "Corrección guardada. Quedó marcada en el documento y en la bitácora. Si cambiaste la cuenta o el centro de costo de un renglón, más abajo puedes guardarla como regla." });
}

// Corrección que enseña: guarda la corrección de un renglón como regla y procesa otra vez los pendientes que cambia.
export async function guardarReglaDeCorreccion(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const id = campo(formulario, "documento");
  const linea = campo(formulario, "linea");
  if (!ES_UUID.test(id) || !ES_UUID.test(linea)) volver(formulario, "/bandeja", { error: "No se reconoció la corrección." });
  const soloEstaSede = campo(formulario, "alcance") === "sede";
  const resultado = await guardarComoRegla(cliente, perfil, id, linea, soloEstaSede, { modelo: await modeloDeLaEmpresa(cliente, "sugerir") });
  if (!resultado.ok) volver(formulario, `/documentos/${id}`, { error: resultado.mensaje });
  volver(formulario, `/documentos/${id}`, {
    // #78: dice lo que de verdad pasó con cada pendiente (nucleo/correccion.ts).
    aviso: avisoDeReglaGuardada({ soloEstaSede, ...resultado }),
    ...(resultado.avisos.length > 0 ? { error: resultado.avisos.join(" ") } : {}),
  });
}

// ---------------------------------------------------------------------------------------------
// Aprobación automática: «Se aprueba solo cuando…»
// ---------------------------------------------------------------------------------------------

// La propone quien aprueba el módulo en todas las sedes (el contador). Nace sin activar.
export async function proponerAprobacionAutomatica(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const propuesta = await proponerPolitica(cliente, perfil, {
    modulo: campo(formulario, "modulo"), confirmaciones: Number(campo(formulario, "confirmaciones")), topePesos: Number(campo(formulario, "tope").replace(/[.\s$]/g, "")),
  });
  if (!propuesta.ok) volver(formulario, "/aprobacion", { error: propuesta.mensaje });
  volver(formulario, "/aprobacion", { aviso: "Propuesta guardada. Todavía no rige: la activa la dueña." });
}

// La activa la dueña: lo decide la base. Lo que hoy está por revisar y la cumple se aprueba solo en ese momento.
export async function activarAprobacionAutomatica(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const id = campo(formulario, "politica");
  if (!ES_UUID.test(id)) volver(formulario, "/aprobacion", { error: "No se reconoció la propuesta." });
  const { data: politica } = await cliente.from("politicas_aprobacion").select("modulo, confirmaciones_minimas, tope_centavos").eq("id", id).maybeSingle();
  const activada = await activarPolitica(cliente, perfil, id);
  if (!activada.ok) volver(formulario, "/aprobacion", { error: activada.mensaje });
  const nombre = esModulo(activada.modulo) ? NOMBRE_MODULO[activada.modulo] : activada.modulo;
  const condicion = politica ? condicionDePolitica({ modulo: activada.modulo, confirmaciones_minimas: Number(politica.confirmaciones_minimas), tope_centavos: String(politica.tope_centavos) }) : "se aprueba solo lo que cumple la propuesta";
  volver(formulario, "/aprobacion", {
    aviso: `Activada. Desde ahora, en ${nombre} ${condicion}. ${activada.aprobados === 0
      ? "Hoy ningún documento por revisar la cumple."
      : `${plural(activada.aprobados, "documento que estaba por revisar la cumple y se aprobó solo", "documentos que estaban por revisar la cumplen y se aprobaron solos")}, por ${pesos(activada.centavos)}.`} Quedó en la bitácora.`,
  });
}

export async function apagarAprobacionAutomatica(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "politica");
  if (!ES_UUID.test(id)) volver(formulario, "/aprobacion", { error: "No se reconoció la propuesta." });
  const resultado = await desactivarPolitica(cliente, id);
  if (!resultado.ok) volver(formulario, "/aprobacion", { error: resultado.mensaje });
  // R15 (DR-11): «Apagar» con deshacer. La barra la pinta la página con la política y hasta cuándo.
  volver(formulario, "/aprobacion", {}, { apagada: id, hasta: new Date(Date.now() + VENTANA_EN_LA_BASE_S * 1000).toISOString() });
}

// El «Deshacer» de apagar: la vuelve a activar. Lo que mientras tanto quedó por revisar y la cumple se aprueba solo,
// como al activarla la primera vez.
export async function deshacerApagarAprobacion(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const id = campo(formulario, "politica");
  if (!ES_UUID.test(id)) volver(formulario, "/aprobacion", { error: "No se reconoció la propuesta." });
  // Solo dentro de la ventana de «Deshacer». [S] La ventana la trae el formulario; la base deja a la dueña reactivar una
  // política apagada en cualquier momento (desde B8), así que esto no le da nada que no pudiera hacer.
  if (msHasta(campo(formulario, "hasta")) <= 0) volver(formulario, "/aprobacion", { error: "Ya pasaron los segundos para deshacer." });
  const activada = await activarPolitica(cliente, perfil, id);
  if (!activada.ok) volver(formulario, "/aprobacion", { error: activada.mensaje });
  volver(formulario, "/aprobacion", { aviso: "Deshiciste: «Se aprueba solo» rige otra vez. Quedó en la bitácora." });
}

// ---------------------------------------------------------------------------------------------
// Primer uso guiado
// ---------------------------------------------------------------------------------------------

export async function terminarPrimerUso(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const resultado = await marcarPrimerUso(cliente, perfil.id);
  if (!resultado.ok) volver(formulario, inicioDe(perfil.rol), { error: resultado.mensaje });
  volver(formulario, inicioDe(perfil.rol), { aviso: "Listo. Tus primeros pasos se pueden volver a abrir desde «Ayuda»." });
}

export async function reabrirPrimerUso(): Promise<void> {
  const { cliente, perfil } = await sesion();
  const resultado = await repetirPrimerUso(cliente, perfil.id);
  if (!resultado.ok) redirect(`/ayuda?error=${encodeURIComponent(resultado.mensaje)}`);
  redirect(conParametro(inicioDe(perfil.rol), "guia", "1"));
}

export async function reabrirDocumento(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "documento");
  if (!ES_UUID.test(id)) volver(formulario, "/bandeja", { error: "No se reconoció el documento." });
  const resultado = await reabrir(cliente, id);
  if (!resultado.ok) volver(formulario, `/documentos/${id}`, { error: resultado.mensaje });
  volver(formulario, `/documentos/${id}`, { aviso: "El documento volvió a quedar por revisar, como versión nueva. Corrígelo si hace falta y apruébalo para reenviarlo: sale con el mismo número, así que no se duplica." });
}

// Lo que pasó al preguntar por los sin confirmar, dicho en frases (B9).
function loQueSePregunto(v: { confirmados: number; reencolados: number; agotados: number; sinRespuesta: number; esperando: number }, enviados?: ResultadoDeEnvio): string[] {
  return [
    v.confirmados > 0 ? `${v.confirmados} ya ${v.confirmados === 1 ? "estaba" : "estaban"} en World Office: ${v.confirmados === 1 ? "quedó allá sin enviarlo" : "quedaron allá sin enviarlos"} otra vez.` : "",
    v.reencolados > 0 ? `${v.reencolados} no ${v.reencolados === 1 ? "estaba" : "estaban"} en World Office: ${v.reencolados === 1 ? "salió" : "salieron"} otra vez con el mismo número${enviados ? ` (${plural(enviados.confirmados, "quedó", "quedaron")} en World Office${enviados.inciertos > 0 ? `, ${plural(enviados.inciertos, "sigue", "siguen")} sin confirmar` : ""})` : ""}.` : "",
    v.sinRespuesta > 0 ? `World Office tampoco respondió la pregunta por ${plural(v.sinRespuesta, "documento", "documentos")}: se volverá a preguntar más tarde.` : "",
    v.agotados > 0 ? `${plural(v.agotados, "documento superó", "documentos superaron")} el tope de intentos: ${v.agotados === 1 ? "está" : "están"} en «Necesita atención» como «World Office no responde».` : "",
    v.esperando > 0 ? `${plural(v.esperando, "documento espera", "documentos esperan")} su turno para preguntar otra vez.` : "",
  ].filter((f) => f !== "");
}

// Antes de reintentar un documento sin confirmar se pregunta a World Office si ya lo tiene, por prefijo y número;
// solo si no lo tiene sale otra vez, con el mismo número. Una persona que lo pide no espera su turno, pero el tope
// de intentos sigue valiendo. Sirve para uno (campo «documento») o para todos los sin confirmar.
export async function preguntarPorSinConfirmar(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "documento");
  if (id !== "" && !ES_UUID.test(id)) volver(formulario, "/salida", { error: "No se reconoció el documento." });
  const conexion = conectorODisculpa();
  if ("disculpa" in conexion) volver(formulario, "/salida", { error: conexion.disculpa });
  const v = await verificarInciertos(cliente, conexion.conector, { esperaBaseMs: 0, ...(id ? { documentos: [id] } : {}) });
  const enviados = v.reencoladosIds.length > 0 ? await enviarPendientes(cliente, conexion.conector, { documentos: v.reencoladosIds }) : undefined;
  const frases = loQueSePregunto(v, enviados);
  const avisos = [...v.avisos, ...(enviados?.avisos ?? [])];
  volver(formulario, "/salida", {
    ...(frases.length > 0 ? { aviso: frases.join(" ") } : avisos.length === 0 ? { aviso: "No había nada sin confirmar a lo que le tocara preguntar." } : {}),
    ...(avisos.length > 0 ? { error: [...new Set(avisos)].join(" ") } : {}),
  });
}

// La divergencia (B9): pregunta a World Office por cada documento confirmado y abre «cambiado en World Office»
// si alguien lo tocó a mano allá.
export async function revisarLoConfirmado(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const conexion = conectorODisculpa();
  if ("disculpa" in conexion) volver(formulario, "/salida", { error: conexion.disculpa });
  const r = await revisarConfirmados(cliente, conexion.conector);
  const cambios = r.cambiados + r.desaparecidos;
  const partes = [
    `Se revisaron ${plural(r.revisados, "documento", "documentos")} en World Office`,
    r.iguales > 0 ? `${plural(r.iguales, "está igual", "están iguales")} a lo que se envió` : "",
    r.cambiados > 0 ? `${r.cambiados} ${r.cambiados === 1 ? "cambió" : "cambiaron"} en World Office` : "",
    r.desaparecidos > 0 ? `${r.desaparecidos} ya no ${r.desaparecidos === 1 ? "está" : "están"} en World Office` : "",
    r.sinRespuesta > 0 ? `de ${plural(r.sinRespuesta, "documento", "documentos")} no hubo respuesta` : "",
  ].filter((p) => p !== "");
  volver(formulario, "/salida", {
    aviso: `${partes.join("; ")}.${cambios > 0 ? " Lo que cambió está en «Necesita atención» de su módulo, como «Cambiado en World Office»." : ""}`,
    ...(r.avisos.length > 0 ? { error: [...new Set(r.avisos)].join(" ") } : {}),
  });
}

// Un documento que ya está en World Office se corrige con un reverso (B9).
export async function reversarDocumento(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "documento");
  if (!ES_UUID.test(id)) volver(formulario, "/bandeja", { error: "No se reconoció el documento." });
  const resultado = await reversar(cliente, id, campo(formulario, "motivo"));
  if (!resultado.ok) volver(formulario, `/documentos/${id}`, { error: resultado.mensaje });
  // Lleva al reverso, que es lo que sigue: revisarlo y aprobarlo.
  const aviso = "El reverso quedó por revisar: tiene las mismas líneas con el débito y el crédito cambiados. Apruébalo y envíalo como cualquier documento. El original quedó «Reversado», y los dos quedaron en la bitácora.";
  redirect(`/documentos/${resultado.reverso}?aviso=${encodeURIComponent(aviso)}`);
}

// Reabrir un mes cerrado: pide motivo, avisa a la dueña y queda en la bitácora (B9).
export async function reabrirMes(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const modulo = campo(formulario, "modulo");
  const sede = campo(formulario, "sede");
  const mes = campo(formulario, "mes");
  const destino = `/modulos/${esModulo(modulo) ? modulo : "compras"}`;
  if (!esModulo(modulo) || !ES_UUID.test(sede) || !ES_MES.test(mes)) volver(formulario, destino, { error: "No se reconoció qué mes reabrir." });
  const resultado = await reabrirPeriodo(cliente, { sede, modulo, mes, motivo: campo(formulario, "motivo") });
  if (!resultado.ok) volver(formulario, destino, { error: resultado.mensaje });
  volver(formulario, destino, { aviso: "Mes reabierto. La dueña recibió el aviso con tu motivo, y quedó en la bitácora. Vuelve a cerrarlo cuando termines." });
}

// La acción sugerida para «World Office no reconoce a este proveedor»: crearlo allá con los datos del catálogo.
export async function crearProveedorEnWo(formulario: FormData): Promise<void> {
  const { cliente, perfil } = await sesion();
  const id = campo(formulario, "documento");
  if (!ES_UUID.test(id)) volver(formulario, "/bandeja", { error: "No se reconoció el documento." });
  const destino = `/documentos/${id}`;
  const { data: doc } = await cliente.from("documentos").select("id, modulo, sede_id, tercero, estado").eq("id", id).maybeSingle();
  if (!doc || !doc.tercero) volver(formulario, destino, { error: "No existe ese documento o no tiene proveedor." });
  const { data: puede } = await cliente.rpc("tiene_permiso", { modulo: doc.modulo, sede: doc.sede_id, accion: "aprobar" });
  if (puede !== true) volver(formulario, destino, { error: "No tienes permiso de corregir este documento." });
  const { data: tercero } = await cliente.from("catalogo_wo").select("codigo, nombre, datos").eq("tipo", "tercero").eq("codigo", doc.tercero).maybeSingle();
  if (!tercero) volver(formulario, destino, { error: "El proveedor no está en el catálogo de la plataforma." });

  const conexion = conectorODisculpa();
  if ("disculpa" in conexion) volver(formulario, destino, { error: conexion.disculpa });
  const resultado = await conexion.conector.crearTercero(terceroParaCrear({ identificacion: String(tercero.codigo), nombre: String(tercero.nombre) }));
  const yaEstaba = resultado.tipo === "rechazado" && resultado.codigo === "DUPLICATE_KEY";
  if (resultado.tipo !== "confirmado" && !yaEstaba) volver(formulario, destino, { error: "World Office no confirmó la creación del proveedor. Intenta de nuevo o créalo directamente en World Office." });
  // El espejo guarda el id que dio World Office: los cuerpos reales van por id (R1). Si ya estaba, se pregunta por él.
  let idWo = resultado.tipo === "confirmado" ? resultado.id : null;
  if (!idWo) {
    const lista = await conexion.conector.listarTerceros();
    idWo = lista.tipo === "listado" ? String(lista.terceros.find((t) => t.identificacion === String(tercero.codigo))?.id ?? "") || null : null;
  }
  if (idWo) await cliente.from("catalogo_wo").update({ id_wo: Number(idWo) }).eq("tipo", "tercero").eq("codigo", String(tercero.codigo));
  await cliente.from("bitacora").insert({ empresa_id: perfil.empresa_id, quien: perfil.id, accion: "tercero.crear_en_wo", entidad: "catalogo_wo", entidad_id: String(tercero.codigo), detalle: { tercero: `${String(tercero.nombre)} (${String(tercero.codigo)})` } });
  volver(formulario, destino, { aviso: yaEstaba ? "World Office ya tenía a ese proveedor. Devuelve el documento a revisión y apruébalo para reenviarlo." : "Proveedor creado en World Office. Ahora devuelve el documento a revisión y apruébalo para reenviarlo." });
}

// ---------------------------------------------------------------------------------------------
// Cola de salida
// ---------------------------------------------------------------------------------------------

// D150 (A): «Ya lo digité en World Office», en «Por digitar en World Office» de /salida. La base decide si quien oprime
// aprueba inventarios de la sede; no se escribe nada en World Office y queda quién y cuándo en la bitácora.
export async function marcarSobranteDigitado(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const id = campo(formulario, "documento");
  if (!ES_UUID.test(id)) volver(formulario, "/salida", { error: "No se reconoció el sobrante." });
  const r = await marcarDigitado(cliente, id);
  if (!r.ok) volver(formulario, "/salida", { error: r.mensaje });
  volver(formulario, "/salida", { aviso: "El sobrante quedó «Digitado» en World Office. La plataforma no escribió nada allá; quedó en la bitácora con tu nombre y la hora." });
}

export async function enviarAWorldOffice(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const conexion = conectorODisculpa();
  if ("disculpa" in conexion) volver(formulario, "/salida", { error: conexion.disculpa });
  const r = await enviarPendientes(cliente, conexion.conector);
  const enviados = r.confirmados + r.devueltos + r.inciertos;
  // Lo que pasó antes de enviar con los sin confirmar a los que les tocaba (B9).
  const antes = loQueSePregunto({ confirmados: r.verificados, reencolados: r.reencolados, agotados: r.agotados, sinRespuesta: 0, esperando: 0 });
  const partes = [
    r.confirmados > 0 ? `${plural(r.confirmados, "quedó", "quedaron")} en World Office` : "",
    r.devueltos > 0 ? `${plural(r.devueltos, "volvió devuelto", "volvieron devueltos")}: ${r.devueltos === 1 ? "está" : "están"} en la bandeja con su motivo` : "",
    r.inciertos > 0 ? `${plural(r.inciertos, "quedó", "quedaron")} sin confirmar` : "",
  ].filter((p) => p !== "");
  // R2: las compras causadas por World Office aprobadas sin cambios no se envían: quedan revisadas allá.
  const revisadas = r.revisadas > 0 ? `${plural(r.revisadas, "compra causada por World Office quedó revisada", "compras causadas por World Office quedaron revisadas")} sin enviarse: World Office ya ${r.revisadas === 1 ? "la" : "las"} tenía.` : "";
  volver(formulario, "/salida", {
    ...(enviados > 0 || antes.length > 0 || revisadas !== ""
      ? { aviso: [...antes, enviados > 0 ? `Se ${enviados === 1 ? "envió" : "enviaron"} ${plural(enviados, "documento", "documentos")}: ${partes.join("; ")}.` : "", revisadas].filter((f) => f !== "").join(" ") }
      : r.avisos.length === 0 ? { aviso: "No había nada por enviar." } : {}),
    ...(r.avisos.length > 0 ? { error: [...new Set(r.avisos)].join(" ") } : {}),
  });
}

// ---------------------------------------------------------------------------------------------
// Lo que necesita atención
// ---------------------------------------------------------------------------------------------

interface ExcepcionLeida {
  id: string;
  modulo: string;
  sede_id: string | null;
  motivo: string;
  detalle: Record<string, unknown>;
  documento_id: string | null;
}

async function leerExcepcion(formulario: FormData): Promise<{ excepcion: ExcepcionLeida; destino: string } & Awaited<ReturnType<typeof sesion>>> {
  const actual = await sesion();
  const id = campo(formulario, "excepcion");
  if (!ES_UUID.test(id)) volver(formulario, "/bandeja", { error: "No se reconoció lo que necesitaba atención." });
  const { data } = await actual.cliente.from("excepciones").select("id, modulo, sede_id, motivo, detalle, estado, documento_id").eq("id", id).maybeSingle();
  if (!data || data.estado !== "abierta") volver(formulario, "/bandeja", { error: "Eso ya no necesita atención, o no tienes permiso de verlo." });
  const excepcion: ExcepcionLeida = {
    id, modulo: String(data.modulo), sede_id: data.sede_id === null ? null : String(data.sede_id), motivo: String(data.motivo), detalle: (data.detalle ?? {}) as Record<string, unknown>,
    documento_id: data.documento_id === null ? null : String(data.documento_id),
  };
  return { ...actual, excepcion, destino: `/modulos/${excepcion.modulo}?pestana=atencion` };
}

// Cierra la excepción y corre el motor otra vez sobre su fuente.
async function resolverYProcesar(formulario: FormData, entrada: Awaited<ReturnType<typeof leerExcepcion>>, hecho: string): Promise<never> {
  const resuelta = await resolverExcepcion(entrada.cliente, entrada.excepcion.id);
  if (!resuelta.ok) volver(formulario, entrada.destino, { error: resuelta.mensaje });
  const resultado = await procesarModulo(entrada.cliente, entrada.excepcion.modulo, entrada.excepcion.sede_id ? { sede: entrada.excepcion.sede_id } : {}, { modelo: await modeloDeLaEmpresa(entrada.cliente, "sugerir") });
  if (!resultado.ok) volver(formulario, entrada.destino, { error: resultado.mensaje });
  volver(formulario, entrada.destino, {
    aviso: [`${hecho} Se procesó otra vez: ${plural(resultado.propuestas, "documento quedó", "documentos quedaron")} por revisar${resultado.excepciones > 0 ? ` y ${plural(resultado.excepciones, "sigue necesitando", "siguen necesitando")} atención` : ""}.`, ...loQuePasoSolo(resultado)].join(" "),
    ...(resultado.avisos.length > 0 ? { error: resultado.avisos.join(" ") } : {}),
  });
}

export async function reprocesarExcepcion(formulario: FormData): Promise<void> {
  const entrada = await leerExcepcion(formulario);
  // «World Office no responde» (B9): no hay archivo que procesar. Se cierra, se pregunta a World Office si ya
  // tiene el documento y solo sale otra vez si no lo tiene.
  if (entrada.excepcion.motivo === "world_office_no_responde" && entrada.excepcion.documento_id) {
    const resuelta = await resolverExcepcion(entrada.cliente, entrada.excepcion.id);
    if (!resuelta.ok) volver(formulario, entrada.destino, { error: resuelta.mensaje });
    const conexion = conectorODisculpa();
    if ("disculpa" in conexion) volver(formulario, entrada.destino, { error: conexion.disculpa });
    const v = await verificarInciertos(entrada.cliente, conexion.conector, { esperaBaseMs: 0, documentos: [entrada.excepcion.documento_id] });
    const enviados = v.reencoladosIds.length > 0 ? await enviarPendientes(entrada.cliente, conexion.conector, { documentos: v.reencoladosIds }) : undefined;
    const frases = loQueSePregunto(v, enviados);
    volver(formulario, entrada.destino, { aviso: ["Listo.", ...frases].join(" "), ...(v.avisos.length > 0 ? { error: v.avisos.join(" ") } : {}) });
  }
  // «No llegó a World Office» (R4): no hay archivo que procesar. Se leen otra vez las compras de World Office y se
  // procesan compras, que cruza el buzón: si World Office ya la causó, se cierra sola; si no, sigue abierta.
  if (entrada.excepcion.motivo === "no_llego_a_world_office") {
    const conexion = conectorODisculpa();
    if ("disculpa" in conexion) volver(formulario, entrada.destino, { error: conexion.disculpa });
    const lectura = "conector" in conexion ? await leerMesesAbiertos(entrada.cliente, conexion.conector) : { ok: false as const, mensaje: "" };
    if (!lectura.ok) volver(formulario, entrada.destino, { error: lectura.mensaje });
    const resultado = await procesarModulo(entrada.cliente, "compras", {}, { modelo: await modeloDeLaEmpresa(entrada.cliente, "sugerir"), hoy: hoy() });
    if (!resultado.ok) volver(formulario, entrada.destino, { error: resultado.mensaje });
    const { data: sigue } = await entrada.cliente.from("excepciones").select("estado").eq("id", entrada.excepcion.id).maybeSingle();
    volver(formulario, entrada.destino, sigue?.estado !== "abierta"
      ? { aviso: ["Listo: World Office ya la causó. Se cerró sola y quedó en la bitácora.", ...(resultado.ok ? resultado.notas : [])].join(" ") }
      : { error: "World Office todavía no la causa. Sigue en «Necesita atención»: reprocésala allá o corrige el dato que falló." });
  }
  // El recibo del bien (R3): no hay archivo que procesar. Se revisa otra vez si la sede ya confirmó; si no, sigue abierta.
  if (entrada.excepcion.motivo === "sin_recibo_del_bien" || entrada.excepcion.motivo === "recibido_distinto") {
    const revision = await revisarRecibos(entrada.cliente);
    if (!revision.ok) volver(formulario, entrada.destino, { error: revision.mensaje });
    const { data: sigue } = await entrada.cliente.from("excepciones").select("estado").eq("id", entrada.excepcion.id).maybeSingle();
    if (sigue?.estado !== "abierta") volver(formulario, entrada.destino, { aviso: "Listo: ya no necesita atención." });
    const ya = entrada.excepcion.motivo === "recibido_distinto" ? await resolverExcepcion(entrada.cliente, entrada.excepcion.id) : null;
    if (ya && !ya.ok) volver(formulario, entrada.destino, { error: ya.mensaje });
    volver(formulario, entrada.destino, ya
      ? { aviso: "Listo: la diferencia quedó resuelta, con tu nombre en la bitácora." }
      : { error: "La sede todavía no confirma lo que llegó. Sigue en «Necesita atención»." });
  }
  await resolverYProcesar(formulario, entrada, "Listo.");
}

export async function descartarLoQueNecesitaAtencion(formulario: FormData): Promise<void> {
  const entrada = await leerExcepcion(formulario);
  const resultado = await descartarExcepcion(entrada.cliente, entrada.excepcion.id, campo(formulario, "motivo"));
  if (!resultado.ok) volver(formulario, entrada.destino, { error: resultado.mensaje });
  volver(formulario, entrada.destino, { aviso: "Descartado, con su motivo en la bitácora. Ya no cuenta como pendiente." });
}

// Da la cuenta (y la retención) que faltaba, como regla, y procesa otra vez. Sirve para dos motivos:
//   proveedor nuevo: agrega el proveedor al catálogo y crea su regla general;
//   sin regla: crea una regla por cada ítem que ninguna regla cubría.
// La regla es un identificador del catálogo; nunca un monto.
export async function resolverConRegla(formulario: FormData): Promise<void> {
  const entrada = await leerExcepcion(formulario);
  const { cliente, perfil, excepcion, destino } = entrada;
  if (!moduloDe(excepcion.modulo)) volver(formulario, destino, { error: "Ese módulo todavía no procesa fuentes." });
  const cuenta = campo(formulario, "cuenta");
  const retencionPedida = campo(formulario, "retencion");
  const retencion = retencionPedida === "compras" || retencionPedida === "servicios" ? retencionPedida : null;
  const identificacion = typeof excepcion.detalle.identificacion === "string" ? excepcion.detalle.identificacion : "";
  if (!cuenta || !identificacion) volver(formulario, destino, { error: "Elige la cuenta contable." });
  const { data: existe } = await cliente.from("catalogo_wo").select("codigo").eq("tipo", "cuenta").eq("codigo", cuenta).maybeSingle();
  if (!existe) volver(formulario, destino, { error: "Esa cuenta no está en el catálogo." });

  let condiciones: Record<string, string>[];
  if (excepcion.motivo === "proveedor_nuevo") {
    const nombre = typeof excepcion.detalle.proveedor === "string" ? excepcion.detalle.proveedor : identificacion;
    const alCatalogo = await cliente.from("catalogo_wo").insert({ empresa_id: perfil.empresa_id, tipo: "tercero", codigo: identificacion, nombre, datos: { clase: "proveedor", origen: "creado desde una factura" } });
    if (alCatalogo.error && alCatalogo.error.code !== "23505") volver(formulario, destino, { error: "No se pudo agregar el proveedor al catálogo. Solo el contador o la dueña pueden." });
    condiciones = [{ proveedor: identificacion }];
  } else if (excepcion.motivo === "sin_regla") {
    const items = typeof excepcion.detalle.renglones_sin_regla === "string" ? excepcion.detalle.renglones_sin_regla.split(";").map((i) => i.trim()).filter((i) => i !== "") : [];
    if (items.length === 0) volver(formulario, destino, { error: "No se reconoció qué renglones no tienen regla." });
    condiciones = items.map((item) => ({ proveedor: identificacion, item }));
  } else {
    volver(formulario, destino, { error: "Esto no se resuelve con una regla." });
  }

  for (const condicion of condiciones) {
    const regla = await cliente.from("reglas").insert({ empresa_id: perfil.empresa_id, modulo: excepcion.modulo, condicion, resultado: { cuenta, retencion }, origen: "manual", creada_por: perfil.id }).select("id").maybeSingle();
    if (regla.error || !regla.data) volver(formulario, destino, { error: "No se pudo crear la regla. Hace falta permiso de aprobar en todas las sedes." });
    await cliente.from("bitacora").insert({ empresa_id: perfil.empresa_id, quien: perfil.id, accion: "regla.crear", entidad: "reglas", entidad_id: String(regla.data.id), detalle: { modulo: excepcion.modulo, tercero: identificacion, cuenta, ...(condicion.item ? { item: condicion.item } : {}) } });
  }
  await resolverYProcesar(formulario, entrada, excepcion.motivo === "proveedor_nuevo" ? "Proveedor agregado al catálogo, con su regla." : "Regla creada.");
}

// ---------------------------------------------------------------------------------------------
// Cierre de periodo
// ---------------------------------------------------------------------------------------------

export async function cerrarMes(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const modulo = campo(formulario, "modulo");
  const sede = campo(formulario, "sede");
  const mes = campo(formulario, "mes");
  const destino = `/modulos/${esModulo(modulo) ? modulo : "compras"}`;
  if (!esModulo(modulo) || !ES_UUID.test(sede) || !ES_MES.test(mes)) volver(formulario, destino, { error: "No se reconoció qué mes cerrar." });
  const resultado = await cerrarPeriodo(cliente, { sede, modulo, mes });
  if (!resultado.ok) volver(formulario, destino, { error: resultado.mensaje });
  volver(formulario, destino, { aviso: "Mes cerrado. Ya no acepta documentos, y quedó en la bitácora." });
}

// R8: el contador cierra la sede cuando sus siete partes están listas (nucleo/cierre.ts): se cierran sus cinco
// módulos del mes, cada uno por la base. Si una parte no está lista, se dice cuál y por qué.
export async function cerrarElMesDeLaSede(formulario: FormData): Promise<void> {
  const { cliente } = await sesion();
  const sede = campo(formulario, "sede");
  const mes = campo(formulario, "mes");
  const destino = "/bandeja?vista=atencion";
  if (!ES_UUID.test(sede) || !ES_MES.test(mes)) volver(formulario, destino, { error: "No se reconoció qué sede cerrar." });
  const resultado = await cerrarSede(cliente, sede, mes, hoy());
  if (!resultado.ok) volver(formulario, destino, { error: resultado.mensaje });
  volver(formulario, destino, { aviso: "Sede cerrada: sus siete partes del mes ya no aceptan documentos, y quedó en la bitácora. Planeación de compras sigue abierta para operar." });
}
