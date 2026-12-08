import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { FileUp } from "lucide-react";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { Esqueleto } from "@/components/esqueleto";
import { Plegable } from "@/components/plegable";
import { Veredicto } from "@/components/veredicto";
import { Estado, EstadoQuieto } from "@/components/estado";
import { SelectorDeMeses } from "@/components/selector-de-meses";
import { SinPermiso } from "@/components/sin-permiso";
import { mesesDeLaPantalla } from "@/lib/meses";
import { modulosDondeCarga, quienAtiende, sedeDelColaborador } from "@/lib/mi-sede";
import { sesionDePantalla } from "@/lib/sesion";
import { modulos as modulosRegistrados } from "@/motores/registro";
import { fechaHoraLarga, mesLargo } from "@/nucleo/calendario";
import { loQueMande, porQueTieneError, type FilaMande } from "@/nucleo/mi-sede";
import { plieguesDeLoQueCargaste, veredictoDeLoQueCargaste } from "@/nucleo/mi-sede-limpia";
import { esModulo, NOMBRE_MODULO } from "@/nucleo/permisos";
import { ESTADO_DEL_SOPORTE } from "@/nucleo/soportes/palabras";
import { hoy, ventanaDelMes } from "@/nucleo/tiempo";

export const metadata: Metadata = { title: "Lo que cargaste" };

const ESTADO_DE_FUENTE: Record<string, { tipo: "transito" | "bien" | "problema"; texto: string }> = {
  pendiente: { tipo: "transito", texto: "Recibido, sin procesar" },
  procesada: { tipo: "bien", texto: "Procesado" },
  con_error: { tipo: "problema", texto: "Con error: necesita atención" },
};

// R17 (DR-18): el historial del colaborador, por mes (DR-16): lo que mandó con quién lo tiene, los archivos de su sede y
// sus soportes en papel. Desde aquí se carga otro archivo en los módulos que la dueña le dio.
async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/mi-sede/cargaste");
  const sedeId = pantalla.perfil.sede_id;
  if (!pantalla.permitida || !sedeId) return <SinPermiso titulo="Lo que cargaste" duena={pantalla.duena} />;
  const { cliente, perfil } = pantalla;
  const parametros = await searchParams;
  const delSelector = await mesesDeLaPantalla(cliente, parametros.mes);
  const mes = delSelector.elegido;
  // #73: en el demo, lo subido después del día del demo (con la hora real) cae en el mes del demo; fuera del demo, nada cambia.
  const ventana = ventanaDelMes(mes);
  const fuentesDelMes = cliente.from("fuentes").select("id, modulo, nombre, estado, cargada_en").eq("sede_id", sedeId);
  const soportesDelMes = cliente.from("soportes").select("id, estado, datos, cargado_en").eq("sede_id", sedeId).gte("cargado_en", ventana.desde);
  const [sede, modulos, mande, { data: fuentes, error: errorDeFuentes }, { data: soportes, error: errorDeSoportes }, auxiliar, contador] = await Promise.all([
    sedeDelColaborador(cliente, sedeId),
    modulosDondeCarga(cliente, perfil.id, sedeId),
    cliente.rpc("lo_que_mande", { p_desde: `${mes}-01` }),
    (ventana.hasta === null ? fuentesDelMes.gte("periodo", mes) : fuentesDelMes.eq("periodo", mes)).order("cargada_en", { ascending: false }),
    (ventana.hasta === null ? soportesDelMes : soportesDelMes.lt("cargado_en", ventana.hasta)).order("cargado_en", { ascending: false }).limit(60),
    quienAtiende(cliente, "auxiliar"),
    quienAtiende(cliente, "contador"),
  ]);
  // R17 (hueco 8; issue #1): el archivo con error dice cuál fue el error (la excepción abierta más reciente).
  const conError = (fuentes ?? []).filter((f) => f.estado === "con_error").map((f) => String(f.id));
  const { data: errores } = conError.length > 0
    ? await cliente.from("excepciones").select("fuente_id, motivo, detalle, creada_en").in("fuente_id", conError).eq("estado", "abierta").order("creada_en", { ascending: false })
    : { data: [] };
  const errorDe = new Map<string, string>();
  for (const x of (errores ?? []) as { fuente_id: string; motivo: string; detalle: Record<string, unknown> | null }[]) {
    if (!errorDe.has(String(x.fuente_id))) errorDe.set(String(x.fuente_id), porQueTieneError({ ...(x.detalle ?? {}), motivo: x.motivo }));
  }
  const hasta = ventana.hasta === null ? Infinity : Date.parse(ventana.hasta);
  const filas = ((mande.data ?? []) as FilaMande[]).filter((f) => Date.parse(f.cuando) < hasta).map((f) => ({ ...f, detalle: (f.detalle ?? {}) as Record<string, unknown> }));
  const mandado = loQueMande(filas, { hoy: hoy(), ...(auxiliar ? { auxiliar } : {}), ...(contador ? { contador } : {}) });
  const dondeCarga = modulosRegistrados().filter((m) => modulos.includes(m.clave) && !m.leeDeWorldOffice);

  const archivos = fuentes ?? [];
  const nombreDelModulo = (m: string): string => (esModulo(m) ? NOMBRE_MODULO[m as keyof typeof NOMBRE_MODULO] : m);
  // R61 · El veredicto de arriba y qué bloque abre solo: el de los archivos, si alguno trae un error (regla 13).
  const veredicto = veredictoDeLoQueCargaste({
    mes,
    conError: archivos.filter((f) => f.estado === "con_error").map((f) => nombreDelModulo(String(f.modulo))),
    sinProcesar: archivos.filter((f) => f.estado === "pendiente").length,
    archivos: archivos.length,
    mandado: mandado.length,
    soportes: (soportes ?? []).length,
  });
  const abre = plieguesDeLoQueCargaste({ conError: conError.length, mandado: mandado.length });
  const lista = "-mx-4 -my-3 flex flex-col divide-y divide-border";

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-2xl font-bold tracking-tight">Lo que cargaste</h1>
          <p className="text-sm text-muted-foreground">Sede {sede?.nombre ?? ""} · {mesLargo(mes)}</p>
        </div>
        <SelectorDeMeses {...delSelector} base="/mi-sede/cargaste" />
      </div>
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      {/* Sin todo leído, la frase no afirma nada: lo que no se pudo leer lo dice su bloque, abierto. */}
      {mande.error || errorDeFuentes || errorDeSoportes ? null : <Veredicto veredicto={veredicto} className="text-sm md:text-base" />}

      <Plegable titulo="Lo que mandaste, con quién lo tiene" resumen={mande.error ? "No se pudo leer" : String(mandado.length)} abierto={abre.mandado || Boolean(mande.error)} data-plegable="mandaste">
        {mande.error ? (
          <p role="alert" className="text-sm text-destructive">No se pudo leer lo que mandaste. Vuelve a cargar la página en un momento.</p>
        ) : mandado.length === 0 ? (
          <p className="text-sm text-muted-foreground">No mandaste nada en {mesLargo(mes)}. Lo que subas desde Mi sede aparece aquí con quién lo tiene.</p>
        ) : (
          <ul className={lista}>
            {mandado.map((m) => (
              <li key={m.clave} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5">
                <div className="min-w-0 flex-[1_1_12rem]">
                  <p className="text-sm break-words">
                    <span className="font-medium">{m.titulo}</span>
                    <span className="text-muted-foreground"> · {m.cuando}</span>
                  </p>
                  <p className="text-xs break-words text-muted-foreground">{m.detalle}</p>
                </div>
                {m.estado.tipo === "bien" ? <EstadoQuieto tipo="bien" className="shrink-0">{m.estado.texto}</EstadoQuieto> : <Estado tipo={m.estado.tipo} className="shrink-0">{m.estado.texto}</Estado>}
              </li>
            ))}
          </ul>
        )}
      </Plegable>

      <Plegable titulo="Archivos de tu sede" resumen={errorDeFuentes ? "No se pudo leer" : conError.length > 0 ? `${archivos.length} · ${conError.length} con error` : String(archivos.length)} abierto={abre.archivos || Boolean(errorDeFuentes)} data-plegable="archivos">
        {errorDeFuentes ? (
          <p role="alert" className="text-sm text-destructive">No se pudieron leer los archivos de tu sede. Vuelve a cargar la página en un momento.</p>
        ) : archivos.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay archivos de tu sede en {mesLargo(mes)}.</p>
        ) : (
          <ul className={lista}>
            {archivos.map((f) => {
              const e = ESTADO_DE_FUENTE[String(f.estado)] ?? { tipo: "transito" as const, texto: String(f.estado) };
              return (
                <li key={String(f.id)} className="flex flex-col gap-1 px-4 py-2.5">
                  <p className="text-sm font-medium break-all">{String(f.nombre)}</p>
                  <p className="text-xs text-muted-foreground">
                    {nombreDelModulo(String(f.modulo))} · {fechaHoraLarga(String(f.cargada_en))}
                  </p>
                  {e.tipo === "problema" ? <Estado tipo="problema" className="self-start">{e.texto}</Estado> : <EstadoQuieto tipo={e.tipo} className="self-start">{e.texto}</EstadoQuieto>}
                  {f.estado === "con_error" ? <p className="text-sm break-words">{errorDe.get(String(f.id)) ?? "No se pudo leer"}. Sácalo otra vez y cárgalo en su módulo.</p> : null}
                </li>
              );
            })}
          </ul>
        )}
      </Plegable>

      <Plegable titulo="Tus soportes en papel" resumen={errorDeSoportes ? "No se pudo leer" : String((soportes ?? []).length)} abierto={abre.soportes || Boolean(errorDeSoportes)} data-plegable="soportes">
        {errorDeSoportes ? (
          <p role="alert" className="text-sm text-destructive">No se pudieron leer tus soportes en papel. Vuelve a cargar la página en un momento.</p>
        ) : (soportes ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No subiste soportes en papel en {mesLargo(mes)}.</p>
        ) : (
          <ul className={lista}>
            {(soportes ?? []).map((s) => {
              const datos = (s.datos ?? {}) as { proveedor_nombre?: string; concepto?: string };
              return (
                <li key={String(s.id)} className="flex flex-col gap-1 px-4 py-2.5">
                  <p className="text-sm font-medium break-words">
                    {datos.concepto || "Soporte sin concepto todavía"}
                    {datos.proveedor_nombre ? ` · ${datos.proveedor_nombre}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">Subido {fechaHoraLarga(String(s.cargado_en))}</p>
                  <EstadoQuieto tipo={s.estado === "hecho" || s.estado === "en_documento" ? "bien" : "transito"} className="self-start">{ESTADO_DEL_SOPORTE[String(s.estado)] ?? String(s.estado)}</EstadoQuieto>
                </li>
              );
            })}
          </ul>
        )}
      </Plegable>

      {dondeCarga.length > 0 ? (
        <section aria-labelledby="otro" className="flex flex-col gap-2">
          <h2 id="otro" className="text-base font-semibold">Cargar otro archivo</h2>
          <div className="flex flex-wrap gap-2">
            {dondeCarga.map((m) => (
              <Link key={m.clave} href={`/modulos/${m.clave}?pestana=fuentes`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium hover:bg-accent md:min-h-9">
                <FileUp aria-hidden="true" className="size-4" />
                <span className="sr-only">Cargar en </span>
                {m.nombre}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

export default function Cargaste({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Lo que cargaste" />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
