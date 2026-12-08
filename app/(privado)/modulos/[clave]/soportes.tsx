// R5 · Pestaña «Soportes» de Compras: lo que no es factura electrónica. El contador (el auxiliar desde R7) ve cada
// soporte completo: la foto, los datos con su origen («Sugerido» si lo leyó la foto), las validaciones del script y
// lo que se sabe del proveedor; completa lo que falta y elige el tratamiento de una lista cerrada de cuatro. La
// plataforma no elige el tratamiento por su cuenta: sin regla ni historial, el soporte espera al contador.
// Es la presentación propia de Compras dentro de la única pantalla de módulo (decisión 0003).
// R56 (limpieza; maqueta 87-modulos-todos.js): el veredicto, una fila por soporte con su estado y, al tocarla, su panel
// por dirección (?panel=soporte-<id>) con los datos, «Cómo se registra», la cuenta y el mismo formulario. Solo se pintan
// (y se leen sus fotos, cuentas y terceros) los del soporte pedido. «Ya decididos», en una fila con su panel.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronRight, FileText } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Estado, EstadoQuieto } from "@/components/estado";
import { FilaQueAbre } from "@/components/fila-de-lista";
import { EnlaceAPanel, Panel } from "@/components/panel";
import { Veredicto } from "@/components/veredicto";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { claveDeProveedor, reglasDeTratamiento } from "@/lib/soportes/servicio";
import { cn } from "@/lib/utils";
import { fechaHoraLarga, fechaLarga } from "@/nucleo/calendario";
import { veredictoDeSoportes } from "@/nucleo/modulo-limpio";
import { pesos } from "@/nucleo/palabras";
import { ESTADO_CORTO_DEL_SOPORTE, NOMBRE_DEL_CAMPO, ORIGEN_DEL_DATO } from "@/nucleo/soportes/palabras";
import { NOMBRE_TRATAMIENTO, QUE_HACE_EL_TRATAMIENTO, TRATAMIENTOS, type DatosDelSoporte, type OrigenDeDato } from "@/nucleo/soportes/tipos";
import type { Validacion } from "@/nucleo/soportes/validar";
import { NOMBRE_DEL_LECTOR_LOCAL } from "@/nucleo/soportes/texto";
import { decidirTratamiento, guardarDatosDelSoporte, marcarSoporteHecho } from "../../_ciclo/soportes";

const PARA_TRABAJAR = ["por_completar", "por_decidir", "es_factura", "esperando_factura", "a_mano"];
const RUTA = "/modulos/compras?pestana=soportes";
const objeto = (valor: unknown): Record<string, unknown> => (typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});
const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));
// Centavos en texto a pesos para el campo del formulario: «2380000» → «23.800».
const pesosParaCampo = (centavos: string | undefined): string => {
  if (!centavos || !/^\d+$/.test(centavos)) return "";
  const entero = (BigInt(centavos) / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const resto = BigInt(centavos) % 100n;
  return resto === 0n ? entero : `${entero},${resto.toString().padStart(2, "0")}`;
};
const tipoDelEstado = (estado: string) => (estado === "es_factura" ? "atencion" : estado === "por_decidir" ? "revisar" : "transito") as "atencion" | "revisar" | "transito";

function Origen({ origen, confianza }: { origen: OrigenDeDato | undefined; confianza?: "alta" | "baja" | undefined }) {
  if (!origen) return null;
  if (origen === "foto") return <Estado tipo="sugerido">{ORIGEN_DEL_DATO.foto}{confianza ? ` · confianza ${confianza}` : ""}</Estado>;
  return <EstadoQuieto tipo="transito">{ORIGEN_DEL_DATO[origen]}{confianza === "baja" ? " · sin con qué contrastarlo" : ""}</EstadoQuieto>;
}

export async function PestanaDeSoportes({
  cliente,
  sedes,
  hoy,
  apruebaEnTodas,
  pedido,
  aPanel,
  cerrar,
}: {
  cliente: SupabaseClient;
  sedes: { id: string; nombre: string }[];
  hoy: string;
  apruebaEnTodas: boolean;
  /** La clave del panel pedido por dirección (`soporte-<id>` o `decididos`), o null. */
  pedido: string | null;
  aPanel: (clave: string) => string;
  cerrar: string;
}) {
  const { data: soportes } = await cliente
    .from("soportes")
    .select("id, sede_id, origen, estado, datos, origenes, lectura, validacion, proveedor, fecha, valor_centavos, tratamiento, tratamiento_origen, cuenta, no_deducible, pedida_en, recordar_en, llave_documento, tarde, cargado_en")
    .order("cargado_en", { ascending: false })
    .limit(200);
  const lista = soportes ?? [];
  const nombreDeSede = new Map(sedes.map((s) => [s.id, s.nombre]));
  const abiertos = lista.filter((s) => PARA_TRABAJAR.includes(texto(s.estado)));
  const otros = lista.filter((s) => !PARA_TRABAJAR.includes(texto(s.estado)));
  const elegido = pedido?.startsWith("soporte-") ? (abiertos.find((s) => `soporte-${texto(s.id)}` === pedido) ?? null) : null;
  // Las fotos, las cuentas, los terceros y las reglas solo hacen falta para el soporte abierto.
  const [{ data: imagenes }, { data: cuentas }, { data: terceros }, reglas] = elegido
    ? await Promise.all([
        cliente.from("soportes_imagenes").select("soporte_id, orden, mime, base64").eq("soporte_id", texto(elegido.id)).order("orden"),
        cliente.from("catalogo_wo").select("codigo, nombre").eq("tipo", "cuenta").order("codigo").limit(500),
        cliente.from("catalogo_wo").select("codigo, nombre, datos").eq("tipo", "tercero").order("nombre").limit(500),
        reglasDeTratamiento(cliente),
      ])
    : [{ data: [] as Record<string, unknown>[] }, { data: [] as Record<string, unknown>[] }, { data: [] as Record<string, unknown>[] }, new Map() as Awaited<ReturnType<typeof reglasDeTratamiento>>];
  const noObligado = new Set((terceros ?? []).filter((t) => objeto(t.datos).no_obligado_a_facturar === true).map((t) => texto(t.codigo)));
  const anio = hoy.slice(0, 4);

  // Lo que se sabe de un proveedor: cuánto se le ha comprado en el año en soportes y cómo se trataron antes.
  const delProveedor = (clave: string, excluir: string) => {
    const previos = lista.filter((s) => texto(s.id) !== excluir && claveDeProveedor(texto(s.proveedor), texto(objeto(s.datos).proveedor_nombre)) === clave);
    const enElAnio = previos.filter((s) => texto(s.fecha).startsWith(anio)).reduce((suma, s) => suma + BigInt(texto(s.valor_centavos) || "0"), 0n);
    const tratados = [...new Set(previos.map((s) => texto(s.tratamiento)).filter((t) => t !== ""))];
    return { previos: previos.length, enElAnio, tratados };
  };

  const porEstado = new Map<string, number>();
  for (const s of lista) porEstado.set(texto(s.estado), (porEstado.get(texto(s.estado)) ?? 0) + 1);
  const esperando = abiertos.filter((s) => texto(s.estado) === "esperando_factura").length;
  const veredicto = veredictoDeSoportes({ porResolver: abiertos.length - esperando, esperandoFactura: esperando });

  return (
    <section aria-labelledby="soportes-titulo" className="flex flex-col gap-4">
      <h2 id="soportes-titulo" className="sr-only">
        Soportes sin factura electrónica
      </h2>
      <div data-veredicto="">
      <Veredicto veredicto={veredicto}>
        <AyudaAlTocar titulo="Soportes sin factura electrónica">
          <p>
            Recibos, cuentas de cobro, caja menor y compras a no obligados a facturar, de Mi sede o del buzón. Cada uno con su foto, sus datos y de dónde salió cada dato. Tú eliges cómo se registra; la elección queda como regla del proveedor. Lo que sale por la API se agrupa por semana al oprimir «Procesar», en «Fuentes».
          </p>
          <p>{[...porEstado.entries()].map(([estado, n]) => `${ESTADO_CORTO_DEL_SOPORTE[estado] ?? estado}: ${n}`).join(" · ") || "Todavía no hay soportes."}</p>
        </AyudaAlTocar>
      </Veredicto>
      </div>

      {abiertos.length > 0 ? (
        <ul aria-label="Soportes por resolver" className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {abiertos.map((s) => {
            const id = texto(s.id);
            const datos = objeto(s.datos) as DatosDelSoporte;
            const estado = texto(s.estado);
            const sede = s.sede_id === null ? "Del buzón, sin sede" : (nombreDeSede.get(texto(s.sede_id)) ?? "");
            return (
              <li key={id} id={`soporte-${id}`} data-soporte={id} data-fila="" className="flex">
                <EnlaceAPanel href={aPanel(`soporte-${id}`)} clave={`soporte-${id}`} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 pr-3 pl-4 hover:bg-accent focus-visible:bg-accent">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:grid md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto_7rem] md:items-center md:gap-x-4">
                    <span className="flex items-baseline justify-between gap-3 md:contents">
                      <b className="min-w-0 truncate font-semibold md:order-1">{datos.concepto || "Soporte sin concepto"}</b>
                      <span className="cifra shrink-0 font-semibold md:order-4 md:text-right">{s.valor_centavos !== null ? pesos(s.valor_centavos) : "sin valor"}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground md:order-2">
                      <span className="min-w-0 truncate">
                        {sede}
                        {datos.proveedor_nombre ? ` · ${datos.proveedor_nombre}` : ""}
                      </span>
                    </span>
                    <span className="md:order-3">
                      <EstadoQuieto tipo={tipoDelEstado(estado)}>{ESTADO_CORTO_DEL_SOPORTE[estado] ?? estado}</EstadoQuieto>
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </EnlaceAPanel>
              </li>
            );
          })}
        </ul>
      ) : null}

      {elegido ? <PanelDelSoporte s={elegido} /> : null}

      {otros.length > 0 ? (
        <>
          <ul className="flex flex-col rounded-xl border border-border bg-card">
            <FilaQueAbre panel="decididos" nombre="Ya decididos" valor={<b className="font-semibold text-foreground">{otros.length}</b>} />
          </ul>
          <Panel key={pedido === "decididos" ? "decididos-abierto" : "decididos"} id="decididos" variante="corto" abierto={pedido === "decididos"} cerrar={cerrar} titulo={`Ya decididos (${otros.length})`}>
            <ul className="flex flex-col divide-y divide-border">
              {otros.map((s) => {
                const datos = objeto(s.datos) as DatosDelSoporte;
                return (
                  <li key={texto(s.id)} className="flex flex-col gap-1 py-2">
                    <p className="font-medium break-words">{[datos.concepto || "Soporte", datos.proveedor_nombre ?? "", s.valor_centavos !== null ? pesos(s.valor_centavos) : ""].filter((t) => t !== "").join(" · ")}</p>
                    <p className="text-xs text-muted-foreground">
                      {[s.sede_id ? `Sede ${nombreDeSede.get(texto(s.sede_id)) ?? ""}` : "", ESTADO_CORTO_DEL_SOPORTE[texto(s.estado)] ?? texto(s.estado)].filter((t) => t !== "").join(" · ")}
                      {s.tratamiento ? ` · ${NOMBRE_TRATAMIENTO[texto(s.tratamiento) as keyof typeof NOMBRE_TRATAMIENTO]}${s.tratamiento_origen === "regla" ? " (por la regla del proveedor)" : ""}` : ""}
                      {s.tarde ? " · llegó tarde" : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </>
      ) : null}
    </section>
  );

  function PanelDelSoporte({ s }: { s: Record<string, unknown> }) {
    const id = texto(s.id);
    const datos = objeto(s.datos) as DatosDelSoporte & { correo?: { remitente?: string; asunto?: string; archivo?: string } };
    const origenes = objeto(s.origenes) as Record<string, OrigenDeDato>;
    const validacion = objeto(s.validacion) as { validaciones?: Validacion[]; confianza?: Record<string, "alta" | "baja"> };
    const problemas = (validacion.validaciones ?? []).filter((v) => v.estado === "problema");
    const bien = (validacion.validaciones ?? []).filter((v) => v.estado === "bien");
    const clave = claveDeProveedor(texto(s.proveedor), texto(datos.proveedor_nombre));
    const regla = reglas.get(clave);
    const sabido = delProveedor(clave, id);
    const estado = texto(s.estado);
    const sede = s.sede_id === null ? null : texto(s.sede_id);
    const fotos = imagenes ?? [];
    const sugeridos = Object.entries(origenes).filter(([, o]) => o === "foto").map(([c]) => c);
    // R9: quién leyó la foto. El lector local no usa llave ni modelo: la pantalla lo dice.
    const leidoPor = texto(objeto(s.lectura).modelo);
    const cuentaPropuesta = texto(s.cuenta) || regla?.cuenta || "";
    const tratamientoPropuesto = texto(s.tratamiento) || regla?.tratamiento || (noObligado.has(texto(s.proveedor)) ? "documento_soporte" : datos.caja_menor ? "nota_contabilidad" : "");
    const completar = estado === "por_completar" || estado === "es_factura";
    const campoDe = (nombre: string) => (
      <span className="flex flex-wrap items-center gap-2">
        {NOMBRE_DEL_CAMPO[nombre] ?? nombre}
        <Origen origen={origenes[nombre]} confianza={validacion.confianza?.[nombre]} />
      </span>
    );
    return (
      <Panel
        id={`soporte-${id}`}
        abierto
        cerrar={cerrar}
        titulo={`${datos.concepto || "Soporte sin concepto"}${datos.proveedor_nombre ? ` · ${datos.proveedor_nombre}` : ""}`}
        subtitulo={`${sede ? `Sede ${nombreDeSede.get(sede) ?? ""}` : "Del buzón: sin sede todavía"} · ${s.valor_centavos !== null ? pesos(s.valor_centavos) : "sin valor"} · subido ${fechaHoraLarga(texto(s.cargado_en))}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Estado tipo={tipoDelEstado(estado)}>{ESTADO_CORTO_DEL_SOPORTE[estado] ?? estado}</Estado>
          {sugeridos.length > 0 ? <Estado tipo="sugerido">{sugeridos.length === 1 ? "1 dato leído de la foto" : `${sugeridos.length} datos leídos de la foto`}</Estado> : null}
          {sugeridos.length > 0 && leidoPor !== "" ? <span className="text-xs text-muted-foreground">{leidoPor === NOMBRE_DEL_LECTOR_LOCAL ? "Leído en la plataforma, sin llave" : "Leído con el modelo de lenguaje"}</span> : null}
        </div>
        {datos.correo ? <p className="text-xs text-muted-foreground">Correo de {datos.correo.remitente || "remitente desconocido"}: «{datos.correo.asunto}» · {datos.correo.archivo}</p> : null}

        {fotos.length > 0 ? (
          <div role="group" tabIndex={0} aria-label="Fotos del soporte" className="flex gap-2 overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
            {fotos.map((f) =>
              texto(f.mime) === "application/pdf" ? (
                <a key={texto(f.orden)} href={`data:application/pdf;base64,${texto(f.base64)}`} download={`soporte-${texto(f.orden)}.pdf`} className={cn(buttonVariants({ variant: "outline" }), "gap-2")}>
                  <FileText aria-hidden="true" className="size-4" />
                  Abrir el PDF {texto(f.orden)}
                </a>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- la foto vive en la base, no en public/
                <img key={texto(f.orden)} src={`data:${texto(f.mime)};base64,${texto(f.base64)}`} alt={`Foto ${texto(f.orden)} del soporte`} className="h-48 w-auto rounded-lg border border-border object-contain" />
              ),
            )}
          </div>
        ) : <p className="text-muted-foreground">Sin foto.</p>}

        {problemas.length > 0 || bien.length > 0 ? (
          <ul aria-label="Validaciones" className="flex flex-col gap-1">
            {problemas.map((v) => <li key={v.regla}><Estado tipo="problema">{v.mensaje}</Estado></li>)}
            {bien.map((v) => <li key={v.regla}><EstadoQuieto tipo="bien">{v.mensaje}</EstadoQuieto></li>)}
          </ul>
        ) : null}

        <div className="rounded-lg border border-border p-3">
          <p className="font-medium">Lo que se sabe del proveedor</p>
          <p className="text-muted-foreground">
            {noObligado.has(texto(s.proveedor)) ? "Marcado como no obligado a facturar. " : ""}
            {sabido.previos === 0 ? "Es su primer soporte." : `${sabido.previos === 1 ? "1 soporte antes" : `${sabido.previos} soportes antes`}; en ${anio} suma ${pesos(sabido.enElAnio.toString())}.`}
            {sabido.tratados.length > 0 ? ` Se trató como: ${sabido.tratados.map((t) => NOMBRE_TRATAMIENTO[t as keyof typeof NOMBRE_TRATAMIENTO] ?? t).join(", ")}.` : ""}
          </p>
          {regla ? <p>Regla del proveedor: {NOMBRE_TRATAMIENTO[regla.tratamiento]}{regla.cuenta ? `, cuenta ${regla.cuenta}` : ""}, vigente desde el {fechaLarga(regla.vigente_desde)}.</p> : null}
        </div>

        {estado === "a_mano" ? (
          <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <p className="font-medium">Ficha para digitar en World Office</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">Proveedor</dt><dd>{datos.proveedor_nombre || "—"} {datos.proveedor_identificacion ? `(${datos.proveedor_identificacion})` : ""}</dd>
              <dt className="text-muted-foreground">Fecha</dt><dd>{datos.fecha ?? "—"}</dd>
              <dt className="text-muted-foreground">Valor</dt><dd>{s.valor_centavos !== null ? pesos(texto(s.valor_centavos)) : "—"}</dd>
              <dt className="text-muted-foreground">Concepto</dt><dd>{datos.concepto ?? "—"}</dd>
              <dt className="text-muted-foreground">Cuenta</dt><dd>{texto(s.cuenta) || "—"}</dd>
            </dl>
            {apruebaEnTodas || sede ? (
              <form action={marcarSoporteHecho}>
                <input type="hidden" name="soporte" value={id} />
                <input type="hidden" name="volver" value={RUTA} />
                <button type="submit" className={buttonVariants({ variant: "default" })}>Ya lo registré en World Office</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {estado === "esperando_factura" ? (
          <p>
            Se le pidió la factura electrónica el {fechaLarga(texto(s.pedida_en))}.{" "}
            {texto(s.recordar_en) && hoy >= texto(s.recordar_en) ? <Estado tipo="atencion">Ya pasaron los días del recordatorio: vuelve a pedirla</Estado> : `Recordatorio el ${fechaLarga(texto(s.recordar_en))}.`}{" "}
            Si llega al buzón, este soporte se cierra solo.
          </p>
        ) : null}

        {estado !== "a_mano" ? (
          <form action={completar ? guardarDatosDelSoporte : decidirTratamiento} className="flex flex-col gap-4">
            <input type="hidden" name="soporte" value={id} />
            <input type="hidden" name="volver" value={RUTA} />
            <input type="hidden" name="con_datos" value="si" />
            <fieldset className="grid gap-3">
              <legend className="mb-2 font-medium">Datos del soporte {sugeridos.length > 0 ? "(al guardar, lo «Sugerido» queda revisado por ti)" : ""}</legend>
              {sede === null ? (
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-sede`}>Sede</Label>
                  <NativeSelect id={`${id}-sede`} name="sede_soporte" defaultValue="" required>
                    <NativeSelectOption value="">Elige la sede</NativeSelectOption>
                    {sedes.map((x) => <NativeSelectOption key={x.id} value={x.id}>{x.nombre}</NativeSelectOption>)}
                  </NativeSelect>
                </div>
              ) : <input type="hidden" name="sede_soporte" value={sede} />}
              <input type="hidden" name="proveedor" value="escrito" />
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-nombre`}>{campoDe("proveedor_nombre")}</Label>
                <Input id={`${id}-nombre`} name="proveedor_nombre" defaultValue={datos.proveedor_nombre ?? ""} maxLength={120} list={`${id}-terceros`} autoComplete="off" />
                <datalist id={`${id}-terceros`}>{(terceros ?? []).map((t) => <option key={texto(t.codigo)} value={texto(t.nombre)} />)}</datalist>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-nit`}>{campoDe("proveedor_identificacion")}</Label>
                <Input id={`${id}-nit`} name="proveedor_identificacion" defaultValue={datos.proveedor_identificacion ?? ""} inputMode="numeric" spellCheck={false} maxLength={20} autoComplete="off" />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-fecha`}>{campoDe("fecha")}</Label>
                <Input id={`${id}-fecha`} name="fecha" type="date" max={hoy} defaultValue={datos.fecha ?? ""} />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-valor`}>{campoDe("valor")}</Label>
                <Input id={`${id}-valor`} name="valor" inputMode="decimal" defaultValue={pesosParaCampo(datos.valor)} autoComplete="off" />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-concepto`}>{campoDe("concepto")}</Label>
                <Input id={`${id}-concepto`} name="concepto" defaultValue={datos.concepto ?? ""} maxLength={200} autoComplete="off" />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-numero`}>{campoDe("numero")}</Label>
                <Input id={`${id}-numero`} name="numero" defaultValue={datos.numero ?? ""} maxLength={40} autoComplete="off" />
              </div>
              <label className="flex min-h-11 items-center gap-2 md:min-h-6">
                <input type="checkbox" name="caja_menor" value="si" defaultChecked={datos.caja_menor === true} className="size-4 accent-primary" />
                Caja menor
              </label>
            </fieldset>

            {!completar ? (
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-2 font-medium">Cómo se registra {regla && !s.tratamiento ? <Estado tipo="revisar">Según la regla del proveedor</Estado> : null}</legend>
                {regla && !s.tratamiento ? <input type="hidden" name="origen" value="regla" /> : null}
                {TRATAMIENTOS.map((t) => (
                  <label key={t} className="flex items-start gap-3 rounded-lg border border-border p-3 has-[:checked]:border-primary">
                    <input type="radio" name="tratamiento" value={t} defaultChecked={tratamientoPropuesto === t} required className="mt-0.5 size-4 accent-primary" />
                    <span className="flex flex-col gap-0.5">
                      <span className="font-medium">{NOMBRE_TRATAMIENTO[t]}</span>
                      <span className="text-muted-foreground">{QUE_HACE_EL_TRATAMIENTO[t]}</span>
                    </span>
                  </label>
                ))}
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-cuenta`}>Cuenta del gasto {cuentaPropuesta && !s.cuenta ? <EstadoQuieto tipo="transito">De la regla del proveedor</EstadoQuieto> : null}</Label>
                  <NativeSelect id={`${id}-cuenta`} name="cuenta" defaultValue={cuentaPropuesta}>
                    <NativeSelectOption value="">Elige la cuenta (documento soporte o nota de contabilidad)</NativeSelectOption>
                    {(cuentas ?? []).map((c) => <NativeSelectOption key={texto(c.codigo)} value={texto(c.codigo)}>{texto(c.codigo)} · {texto(c.nombre)}</NativeSelectOption>)}
                  </NativeSelect>
                </div>
                <label className="flex min-h-11 items-center gap-2 md:min-h-6">
                  <input type="checkbox" name="no_deducible" value="si" defaultChecked={s.no_deducible === true || regla?.no_deducible === true} className="size-4 accent-primary" />
                  No deducible (va en el concepto)
                </label>
              </fieldset>
            ) : null}
            <button type="submit" className={cn(buttonVariants({ variant: "default" }), "self-start")}>{completar ? "Guardar los datos" : "Guardar el tratamiento"}</button>
          </form>
        ) : null}
      </Panel>
    );
  }
}
