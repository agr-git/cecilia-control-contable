import { SinPermiso } from "@/components/sin-permiso";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Esqueleto } from "@/components/esqueleto";
import { Estado, EstadoQuieto } from "@/components/estado";
import Link from "next/link";
import { ChevronRight, CircleCheck, Clock, Search, TriangleAlert } from "lucide-react";
import { AbrirPorAncla } from "@/components/abrir-por-ancla";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { BotonDePanel, Panel } from "@/components/panel";
import { Plegable } from "@/components/plegable";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { sesionDePantalla } from "@/lib/sesion";
import { fechaLarga } from "@/nucleo/calendario";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { buscarEnElHistorico, cuadreDelHistorico, documentoDelHistorico, resumenDelHistorico, TOPE_DE_DOCUMENTOS } from "@/lib/historico";
import { centavos } from "@/nucleo/dinero";
import { AVISO_DEL_FORMATO, busquedaDe, controlDeSaldos, leerPartidas, leerSaldos, llaveDePartida, miles, numeroDePartida, QUE_PEDIR } from "@/nucleo/historico";
import { CargaDelHistorico } from "./carga";
import { CuadreContraLaNube } from "./cuadre";
import { estadoDeDocumento, pesos } from "@/nucleo/palabras";
import { PLAN_DE_MIGRACION, type ComoVa } from "@/nucleo/plan-migracion";
import { resultadoDelControl, resultadoDelCuadre, resultadoDePartidas, veredictoDelHistorico, type Resultado } from "@/nucleo/migracion-limpia";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Migración" };

// R60 (limpieza; maqueta 86-modulos.js, migracionDespues): «Cargar al histórico» y «Buscar» arriba, tres filas con su
// resultado y su panel (Cuadre, Control de saldos y Partidas abiertas al corte), y el plan plegado, con cada paso y cada
// lista en su panel. La búsqueda y el documento abierto llegan en su panel por la dirección. Nada de la carga ni del
// cuadre cambió.
// El módulo 8: el plan de migración y, debajo, el archivo histórico (R42): «Cargar al histórico» para la dueña y el
// contador, la búsqueda por tercero, documento, fechas y sede (en la dirección), el documento abierto con sus
// renglones, el control de saldos, el cuadre contra los saldos iniciales de la nube (R43) y las partidas abiertas al corte. Lo cargado es de solo lectura: nada se edita ni
// se envía a World Office (D124).
const VARIANTE: Record<ComoVa, "outline" | "secondary" | "default"> = {
  Plan: "outline",
  "Prototipo con datos de prueba": "secondary",
  "Construido con datos de prueba": "secondary",
  "Datos de prueba cargados; la pantalla falta": "secondary",
  "Sin construir": "outline",
};

type Parametros = Promise<Record<string, string | string[] | undefined>>;
const uno = (valor: string | string[] | undefined, largo = 60): string => (Array.isArray(valor) ? (valor[0] ?? "") : (valor ?? "")).trim().slice(0, largo);
const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));

const FILA = "flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 pr-3 pl-4 text-left hover:bg-accent focus-visible:bg-accent focus-visible:-outline-offset-2";

// Las tres listas del plan, cada una en su panel (R60).
const LISTAS = [
  { clave: "visto-bueno", lista: "vistoBueno", titulo: "Quién da el visto bueno", descripcion: "Al final: nada se da por migrado sin estas dos firmas." },
  { clave: "a-cargo", lista: "aCargoDeQuienImplemente", titulo: "A cargo de quien implemente", descripcion: "Lo que esta plataforma no puede hacer sola." },
  { clave: "sin-resolver", lista: "sinResolver", titulo: "Lo que no está resuelto", descripcion: "Preguntas abiertas, dichas antes de que alguien las descubra." },
] as const;

// En la fila, la píldora quieta y corta de la maqueta; en el panel del paso, completa.
function ComoVaElPaso({ comoVa, corto = false }: { comoVa: ComoVa; corto?: boolean }) {
  if (corto) return <EstadoQuieto tipo="transito">{comoVa.replace(" con datos de prueba", "")}</EstadoQuieto>;
  return VARIANTE[comoVa] === "secondary" ? <Estado tipo="revisar">{comoVa}</Estado> : <EstadoQuieto tipo="transito">{comoVa}</EstadoQuieto>;
}

const COLOR_DEL_RESULTADO: Record<Resultado["tipo"], string> = {
  bien: "text-success-foreground",
  atencion: "font-semibold text-warning-foreground",
  problema: "font-semibold text-destructive",
  transito: "text-muted-foreground",
};

// Una fila con su resultado que abre su panel: Cuadre, Control de saldos y Partidas abiertas al corte.
function FilaDeResultado({ panel, nombre, resultado }: { panel: string; nombre: string; resultado: Resultado }) {
  return (
    <li className="flex">
      <BotonDePanel panel={panel} className={cn(FILA, "w-full")}>
        <span className="min-w-0 flex-1 font-medium">{nombre}</span>
        <span className={cn("cifra text-sm", COLOR_DEL_RESULTADO[resultado.tipo])}>{resultado.texto}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </BotonDePanel>
    </li>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/migracion");
  if (!pantalla.permitida) return <SinPermiso titulo={"Migración"} duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const parametros = await searchParams;
  const plan = PLAN_DE_MIGRACION;

  const plano: Record<string, string> = Object.fromEntries(Object.entries(parametros).map(([k, v]) => [k, uno(v)]));
  const busqueda = busquedaDe(plano);
  const busca = Object.keys(busqueda).length > 0;
  const puedeCargar = pantalla.perfil.rol === "dueno" || pantalla.perfil.rol === "contador";

  // La exportación del escritorio: el histórico en la base y los saldos y las partidas como archivo. Quien no ve
  // Migración de toda la empresa no ve nada de esto (la base decide).
  const [resumen, { data: exportaciones }, { data: egresos }, { data: sedes }, { data: cuentas }, { data: porCuenta }] = await Promise.all([
    resumenDelHistorico(cliente),
    cliente.from("fuentes").select("tipo, contenido, cargada_en").eq("modulo", "migracion").in("tipo", ["historico_saldos", "historico_partidas_abiertas"]).order("cargada_en", { ascending: false }),
    cliente.from("documentos").select("id, fecha, estado, explicacion").eq("modulo", "egresos").eq("tipo_documento", "CE").neq("estado", "descartado").limit(1000),
    cliente.from("sedes").select("id, nombre, centro_costo_wo").order("nombre"),
    cliente.from("catalogo_wo").select("codigo, nombre").eq("tipo", "cuenta"),
    cliente.rpc("historico_por_cuenta"),
  ]);
  const contenido = (tipo: string): string => texto((exportaciones ?? []).find((f) => f.tipo === tipo)?.contenido);
  const nombreDeSede = new Map((sedes ?? []).map((x) => [texto(x.id), texto(x.nombre)]));
  const sedeDelCentro = new Map((sedes ?? []).map((x) => [texto(x.centro_costo_wo).toUpperCase(), texto(x.nombre)]));
  const nombreDeCuenta = new Map((cuentas ?? []).map((c) => [texto(c.codigo), texto(c.nombre)]));
  const saldos = contenido("historico_saldos") === "" ? null : leerSaldos(contenido("historico_saldos"));
  const partidas = contenido("historico_partidas_abiertas") === "" ? null : leerPartidas(contenido("historico_partidas_abiertas"));
  const movimientoPorCuenta = new Map(((porCuenta ?? []) as { cuenta: string; saldo_centavos: number | string }[]).map((c) => [c.cuenta, centavos(BigInt(c.saldo_centavos))]));
  const control = resumen.documentos > 0 && saldos?.legible ? controlDeSaldos(movimientoPorCuenta, saldos.saldos) : [];
  const descuadradas = control.filter((c) => !c.cuadra);
  const corte = saldos?.legible ? saldos.saldos[0]?.corte : undefined;
  const cuadre = resumen.documentos > 0 ? await cuadreDelHistorico(cliente, resumen.documentos) : null;
  const encontrados = busca && resumen.documentos > 0 ? await buscarEnElHistorico(cliente, busqueda) : null;
  const abierto = uno(parametros.doc) !== "" ? await documentoDelHistorico(cliente, uno(parametros.doc)) : null;
  const aviso = uno(parametros.aviso, 1500);
  const error = uno(parametros.error, 1500);
  // Qué egreso pagó cada partida abierta: su llave queda en los datos del egreso.
  const pagoDe = new Map<string, { id: string; fecha: string; estado: string }>();
  for (const e of egresos ?? []) {
    const facturas = texto((e.explicacion as { datos?: { facturas?: unknown } } | null)?.datos?.facturas).split(",");
    for (const llave of facturas) if (llave.startsWith("partida:")) pagoDe.set(llave, { id: texto(e.id), fecha: texto(e.fecha), estado: texto(e.estado) });
  }
  const conBusqueda = (extra: Record<string, string>): string => {
    const q = new URLSearchParams();
    for (const k of ["tercero", "documento", "desde", "hasta", "sede"]) if (plano[k]) q.set(k, plano[k] ?? "");
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    return `/migracion?${q.toString()}${extra.doc ? "#documento-abierto" : "#historico"}`;
  };
  const anio = (fecha: string | null): string => (fecha ?? "").slice(0, 4);

  // R60: los resultados de las tres filas y la frase del histórico (nucleo/migracion-limpia.ts).
  const veredicto = veredictoDelHistorico(resumen);
  const resCuadre = cuadre ? resultadoDelCuadre(cuadre) : null;
  const resControl = resultadoDelControl({ legible: saldos === null || resumen.documentos === 0 ? null : saldos.legible, cuentas: control.length, noCuadran: descuadradas.length });
  const pagadas = partidas?.legible ? partidas.partidas.filter((p) => pagoDe.has(llaveDePartida(p.tercero_nit, numeroDePartida(p)))).length : 0;
  const resPartidas = resultadoDePartidas({ legible: partidas === null ? null : partidas.legible, partidas: partidas?.legible ? partidas.partidas.length : 0, pagadas });
  // La búsqueda y el documento abierto se piden por la dirección: su panel llega abierto. Nunca una hoja sobre otra:
  // con un documento abierto, la búsqueda espera debajo y vuelve al cerrarlo.
  const verDocumento = uno(parametros.doc) !== "";
  const verBusqueda = busca && !verDocumento;
  const vuelta = aviso !== "" || error !== "" ? "-vuelta" : "";
  // Los paneles que viven en la página también se abren por la dirección (?panel=cargar, cuadre, paso-1…): así se
  // llega a ellos sin JavaScript y con un enlace. Pedido, se monta otra vez (otra key) y «Cerrar» quita el ?panel.
  const pedido = uno(parametros.panel);
  const llave = (id: string): string => `${id}${pedido === id ? "-pedido" : ""}${vuelta}`;
  const enPagina = (id: string) => ({ id, abierto: pedido === id, cerrar: pedido === id ? "/migracion#historico" : undefined });

  return (
    <>
      <AbrirPorAncla />
      <div className="flex items-center gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Migración: el plan</h1>
        <AyudaAlTocar titulo="Migración: el plan">
          <p>{plan.problema}</p>
        </AyudaAlTocar>
      </div>

      <div data-franja="es-un-plan" className="flex items-center gap-2.5 rounded-xl border border-warning-border bg-warning px-4 py-2.5 text-foreground">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-warning-foreground" />
        <p className="flex-1 font-semibold">Esto es un plan, no una migración hecha</p>
        <AyudaAlTocar titulo="Esto es un plan, no una migración hecha">
          <p>
            Cada paso dice cómo va. Ninguno se ha probado con datos reales ni con World Office. El archivo histórico carga y consulta la exportación del escritorio con las columnas acordadas y
            la cuadra contra los saldos iniciales de la nube, probado con una exportación inventada; la exportación real de la empresa no se ha visto, y las partidas abiertas son un prototipo sobre esos
            datos.
          </p>
        </AyudaAlTocar>
      </div>

      <section id="historico" aria-labelledby="historico-titulo" className="flex scroll-mt-20 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 id="historico-titulo" className="text-base font-semibold">
            {resumen.documentos === 0 ? "Archivo histórico" : `Archivo histórico de ${anio(resumen.desde)} a ${anio(resumen.hasta)}`}
          </h2>
          <div className="flex flex-wrap gap-2">
            {puedeCargar ? (
              <BotonDePanel panel="cargar" className={cn(buttonVariants({ variant: "default" }), "min-h-11 md:min-h-9")}>
                Cargar al histórico
              </BotonDePanel>
            ) : null}
            {resumen.documentos > 0 ? (
              <BotonDePanel panel="buscar" className={cn(buttonVariants({ variant: "outline" }), "min-h-11 md:min-h-9")}>
                <Search aria-hidden="true" className="size-4" />
                Buscar
              </BotonDePanel>
            ) : null}
          </div>
        </div>

        {error !== "" ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>No se cargó</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {aviso !== "" ? (
          <Alert variant={uno(parametros.rechazados) !== "" ? "atencion" : "bien"} role="status">
            <AlertTitle>{uno(parametros.rechazados) !== "" ? "Cargado, con documentos que no entraron" : "Cargado"}</AlertTitle>
            <AlertDescription>
              {aviso}
              {uno(parametros.rechazados) !== "" ? " Los que no entraron no se guardaron: corrígelos en el escritorio y carga el archivo otra vez; los que ya están no se repiten." : ""}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex items-start gap-2 text-sm leading-snug">
          {veredicto.tipo === "bien" ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-foreground" /> : <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
          <p>
            {/* El punto va junto a la frase: «Todavía no hay histórico cargado.» */}
            <b className="font-semibold">{veredicto.resto.startsWith(".") ? `${veredicto.cifra}.` : veredicto.cifra}</b>
            {veredicto.resto.startsWith(".") ? veredicto.resto.slice(1) : veredicto.resto}
          </p>
        </div>

        {resumen.documentos === 0 ? (
          <section aria-labelledby="que-pedir" className="flex flex-col gap-2 rounded-xl border border-border bg-card px-4 py-3">
            <h3 id="que-pedir" className="font-semibold">Qué pedirle a la empresa</h3>
            <p className="text-sm text-muted-foreground">
              Tres archivos del World Office de escritorio y uno de World Office Cloud, en CSV separado por punto y coma, con las fechas en dd/mm/aaaa y la coma decimal.
            </p>
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
              {QUE_PEDIR.map((q) => (
                <li key={q.archivo}>
                  <span className="font-medium">{q.archivo}:</span> {q.deDonde}
                </li>
              ))}
            </ol>
            <p className="text-sm text-muted-foreground">
              {AVISO_DEL_FORMATO}{" "}
              <a href="/ejemplos/historico-movimiento.csv" download className="underline underline-offset-4">
                Descargar el archivo de ejemplo del movimiento
              </a>{" "}
              (inventado, de enero de 2024 a septiembre de 2026).
            </p>
          </section>
        ) : null}

        {resCuadre || saldos || partidas ? (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {resCuadre ? <FilaDeResultado panel="cuadre" nombre="Cuadre" resultado={resCuadre} /> : null}
            {resumen.documentos > 0 && saldos ? <FilaDeResultado panel="control-de-saldos" nombre="Control de saldos" resultado={resControl} /> : null}
            {partidas ? <FilaDeResultado panel="partidas-abiertas" nombre="Partidas abiertas al corte" resultado={resPartidas} /> : null}
          </ul>
        ) : null}
      </section>

      <Plegable id="plan" titulo="Los seis pasos" resumen="En este orden" data-plan="">
        <ul className="-mx-4 divide-y divide-border border-y border-border">
          {plan.pasos.map((paso, indice) => (
            <li key={paso.titulo} className="flex">
              <BotonDePanel panel={`paso-${indice + 1}`} className={cn(FILA, "w-full")}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">
                    {indice + 1}. {paso.titulo}
                  </span>
                  <span className="text-xs text-muted-foreground">{paso.quien}</span>
                </span>
                <ComoVaElPaso comoVa={paso.comoVa} corto />
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </BotonDePanel>
            </li>
          ))}
          {LISTAS.map((l) => (
            <li key={l.clave} className="flex">
              <BotonDePanel panel={l.clave} className={cn(FILA, "w-full")}>
                <span className="flex-1 font-medium">{l.titulo}</span>
                <span className="cifra text-sm font-semibold">{plan[l.lista].length}</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </BotonDePanel>
            </li>
          ))}
        </ul>
      </Plegable>

      {plan.pasos.map((paso, indice) => (
        <Panel key={llave(`paso-${indice + 1}`)} {...enPagina(`paso-${indice + 1}`)} titulo={`${indice + 1}. ${paso.titulo}`} subtitulo={paso.quien}>
          <div>
            <ComoVaElPaso comoVa={paso.comoVa} />
          </div>
          <p>{paso.que}</p>
          {paso.nota ? <p className="text-muted-foreground">{paso.nota}</p> : null}
        </Panel>
      ))}
      {LISTAS.map((l) => (
        <Panel key={llave(l.clave)} {...enPagina(l.clave)} titulo={l.titulo} subtitulo={l.descripcion}>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {plan[l.lista].map((linea) => (
              <li key={linea}>{linea}</li>
            ))}
          </ul>
        </Panel>
      ))}

      {puedeCargar ? (
        <Panel key={llave("cargar")} {...enPagina("cargar")} variante="corto" titulo="Cargar al histórico">
          <AyudaAlTocar titulo="Qué se revisa al cargar" enSitio>
            <p>
              Cada documento se revisa antes de guardarlo: si sus débitos no igualan sus créditos, o una fecha, un valor, un NIT o una cuenta no se leen, no entra y se dice por qué. Los demás se
              guardan por lotes. Cargar otra vez el mismo archivo no repite ningún documento.
            </p>
          </AyudaAlTocar>
          <CargaDelHistorico alEmpezar={resumen.documentos} />
        </Panel>
      ) : null}

      {resumen.documentos > 0 ? (
        <Panel
          key={verBusqueda || pedido === "buscar" ? "buscar-abierto" : "buscar"}
          id="buscar"
          abierto={verBusqueda || pedido === "buscar"}
          cerrar={verBusqueda || pedido === "buscar" ? "/migracion#historico" : undefined}
          titulo="Buscar en el histórico"
          subtitulo="Solo consulta"
        >
          <AyudaAlTocar titulo="Cómo se busca" enSitio>
            <p>Por tercero (su NIT o un pedazo del nombre), por documento (tipo y número, como «FC 1001», o solo el número), por fechas y por sede. Las condiciones se suman.</p>
          </AyudaAlTocar>
          <form method="get" action="/migracion#historico" className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="tercero">Tercero</Label>
              <Input id="tercero" name="tercero" defaultValue={plano.tercero ?? ""} placeholder="900100001 o Pradera…" autoComplete="off" spellCheck={false} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="documento">Documento</Label>
              <Input id="documento" name="documento" defaultValue={plano.documento ?? ""} placeholder="FC 1001…" autoComplete="off" spellCheck={false} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="desde">Desde</Label>
              <Input id="desde" name="desde" type="date" defaultValue={busqueda.desde ?? ""} min={resumen.desde ?? undefined} max={resumen.hasta ?? undefined} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="hasta">Hasta</Label>
              <Input id="hasta" name="hasta" type="date" defaultValue={busqueda.hasta ?? ""} min={resumen.desde ?? undefined} max={resumen.hasta ?? undefined} />
            </div>
            <div className="col-span-2 flex flex-col gap-1">
              <Label htmlFor="sede">Sede</Label>
              <NativeSelect id="sede" name="sede" defaultValue={busqueda.sede ?? ""}>
                <NativeSelectOption value="">Todas</NativeSelectOption>
                {(sedes ?? []).map((x) => (
                  <NativeSelectOption key={texto(x.id)} value={texto(x.id)}>
                    {texto(x.nombre)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="col-span-2">
              <Button type="submit" className="min-h-11 md:min-h-9">
                Buscar en el histórico
              </Button>
            </div>
          </form>
          {encontrados ? (
            <>
              <p className="text-sm" role="status">
                <b className="font-semibold">
                  {encontrados.error
                    ? "La búsqueda no respondió. Inténtalo otra vez."
                    : encontrados.total === 0
                      ? "Ningún documento cumple esas condiciones. Prueba con menos condiciones o con otras fechas."
                      : `${miles(encontrados.total)} ${encontrados.total === 1 ? "documento encontrado" : "documentos encontrados"}${encontrados.total > TOPE_DE_DOCUMENTOS ? `; se muestran los ${TOPE_DE_DOCUMENTOS} más recientes` : ""}.`}
                </b>{" "}
                <Link href="/migracion#historico" className="underline underline-offset-4">
                  Limpiar la búsqueda
                </Link>
              </p>
              {encontrados.documentos.length > 0 ? (
                <Table etiqueta="Documentos encontrados en el histórico">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Documento</TableHead>
                      <TableHead>Tercero</TableHead>
                      <TableHead>Sede</TableHead>
                      <TableHead>Factura del proveedor</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {encontrados.documentos.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="whitespace-nowrap">{d.fecha}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Link href={conBusqueda({ doc: d.id })} className="underline underline-offset-4">
                            {[d.tipo_documento, d.prefijo, d.numero].filter((x) => x !== "").join(" ")}
                          </Link>
                          {d.anulado ? " · anulado" : ""}
                        </TableCell>
                        <TableCell>{[d.tercero_nombre, d.tercero_nit ? `(${d.tercero_nit})` : ""].filter((x) => x).join(" ")}</TableCell>
                        <TableCell>{d.sede_id ? (nombreDeSede.get(d.sede_id) ?? d.centro_costo ?? "Sin sede") : "Toda la empresa"}</TableCell>
                        <TableCell>{d.documento_externo ?? ""}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </>
          ) : null}
        </Panel>
      ) : null}

      {verDocumento ? (
        <Panel key="documento-abierto" id="documento-abierto" abierto cerrar={conBusqueda({}).replace(/#.*$/, "") + (busca ? "" : "#historico")} titulo={abierto ? `${[abierto.documento.tipo_documento, abierto.documento.prefijo, abierto.documento.numero].filter((x) => x !== "").join(" ")} del ${fechaLarga(abierto.documento.fecha)}${abierto.documento.anulado ? " · anulado" : ""}` : "Ese documento no está en el histórico"} subtitulo={abierto ? "Solo consulta" : undefined}>
          {abierto ? (
            <>
              <p>
                {abierto.documento.tercero_nombre ? `${abierto.documento.tercero_nombre} (${abierto.documento.tercero_nit ?? ""}). ` : ""}
                {abierto.documento.documento_externo ? `Factura del proveedor ${abierto.documento.documento_externo}. ` : ""}
                {abierto.renglones.length === 1 ? "1 renglón" : `${miles(abierto.renglones.length)} renglones`}; débitos y créditos iguales.
              </p>
              <Table etiqueta="Renglones del documento">
                <TableHeader>
                  <TableRow>
                    <TableHead>Cuenta</TableHead>
                    <TableHead>Centro de costo</TableHead>
                    <TableHead>Sede</TableHead>
                    <TableHead>Tercero</TableHead>
                    <TableHead>Detalle</TableHead>
                    <TableHead className="text-right">Débito</TableHead>
                    <TableHead className="text-right">Crédito</TableHead>
                    <TableHead>Cruza con</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {abierto.renglones.map((r) => (
                    <TableRow key={r.orden}>
                      <TableCell>
                        {r.cuenta}
                        {nombreDeCuenta.get(r.cuenta) ? ` · ${nombreDeCuenta.get(r.cuenta) ?? ""}` : ""}
                      </TableCell>
                      <TableCell>{r.centro_costo ?? ""}</TableCell>
                      <TableCell>{r.sede_id ? (nombreDeSede.get(r.sede_id) ?? "") : "Toda la empresa"}</TableCell>
                      <TableCell>{r.tercero_nit ?? ""}</TableCell>
                      <TableCell>{r.detalle}</TableCell>
                      <TableCell className="cifra text-right">{r.debito_centavos !== "0" ? pesos(r.debito_centavos) : ""}</TableCell>
                      <TableCell className="cifra text-right">{r.credito_centavos !== "0" ? pesos(r.credito_centavos) : ""}</TableCell>
                      <TableCell>{[r.documento_cruce, r.vencimiento ? `vence el ${r.vencimiento}` : ""].filter((x) => x).join(" · ")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Link href={conBusqueda({})} className="self-start underline underline-offset-4">
                Cerrar el documento
              </Link>
            </>
          ) : (
            <p>
              O no tienes permiso para verlo. Búscalo otra vez o pídele acceso a la dueña.{" "}
              <Link href={conBusqueda({})} className="underline underline-offset-4">
                Volver a la búsqueda
              </Link>
            </p>
          )}
        </Panel>
      ) : null}

      {cuadre ? (
        <Panel key={llave("cuadre")} {...enPagina("cuadre")} titulo="Cuadre" subtitulo={resCuadre?.detalle}>
          <CuadreContraLaNube estado={cuadre} nombreDeCuenta={nombreDeCuenta} puedeCargar={puedeCargar} />
        </Panel>
      ) : null}

      {resumen.documentos > 0 && saldos ? (
        <Panel key={llave("control-de-saldos")} {...enPagina("control-de-saldos")} titulo="Control de saldos" subtitulo={resControl.detalle}>
          {!saldos.legible ? (
            <Alert variant="destructive">
              <AlertTitle>Los saldos al corte no se pudieron leer</AlertTitle>
              <AlertDescription>{saldos.motivo}</AlertDescription>
            </Alert>
          ) : (
            <>
              <p>
                La suma del movimiento cargado de cada cuenta, contra el saldo al corte del {fechaLarga(corte ?? "")}.{" "}
                {descuadradas.length === 0 ? "Todas las cuentas cuadran." : `${descuadradas.length} ${descuadradas.length === 1 ? "cuenta no cuadra" : "cuentas no cuadran"}: la diferencia se muestra, no se esconde. La revisa un contador antes de dar por buena la migración.`}
              </p>
              {control.length > 0 ? (
                <Table etiqueta="Control de saldos">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cuenta</TableHead>
                      <TableHead>Nombre</TableHead>
                      <TableHead className="text-right">Suma del movimiento</TableHead>
                      <TableHead className="text-right">Saldo al corte</TableHead>
                      <TableHead className="text-right">Diferencia</TableHead>
                      <TableHead>Cómo está</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...descuadradas, ...control.filter((c) => c.cuadra)].map((c) => (
                      <TableRow key={c.cuenta}>
                        <TableCell>{c.cuenta}</TableCell>
                        <TableCell>{nombreDeCuenta.get(c.cuenta) ?? ""}</TableCell>
                        <TableCell className="cifra text-right">{pesos(c.movimiento)}</TableCell>
                        <TableCell className="cifra text-right">{pesos(c.migrado)}</TableCell>
                        <TableCell className="cifra text-right">{c.cuadra ? "" : pesos(c.diferencia)}</TableCell>
                        <TableCell>{c.cuadra ? <EstadoQuieto tipo="bien">Cuadra</EstadoQuieto> : <Estado tipo="problema">No cuadra</Estado>}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </>
          )}
        </Panel>
      ) : null}

      {partidas ? (
        <Panel key={llave("partidas-abiertas")} {...enPagina("partidas-abiertas")} titulo={partidas.legible ? `Partidas abiertas al corte (${partidas.partidas.length})` : "Partidas abiertas al corte"} subtitulo={resPartidas.detalle}>
          {!partidas.legible ? (
            <Alert variant="destructive">
              <AlertTitle>Las partidas abiertas no se pudieron leer</AlertTitle>
              <AlertDescription>{partidas.motivo}</AlertDescription>
            </Alert>
          ) : (
            <>
              <AyudaAlTocar titulo="Qué son" enSitio>
                <p>
                  Facturas de proveedores que quedaron sin pagar en el escritorio. Egresos las cruza con los pagos que llegan después, como cualquier factura, y Conciliación bancaria concilia ese egreso con el
                  extracto. Se ven pagadas cuando Egresos ya procesó el pago.
                </p>
              </AyudaAlTocar>
              <Table etiqueta="Partidas abiertas al corte">
                <TableHeader>
                  <TableRow>
                    <TableHead>Proveedor</TableHead>
                    <TableHead>Factura</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Sede</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                    <TableHead>Cómo va</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {partidas.partidas.map((p) => {
                    const numero = numeroDePartida(p);
                    const pago = pagoDe.get(llaveDePartida(p.tercero_nit, numero));
                    return (
                      <TableRow key={`${p.tercero_nit}-${numero}`}>
                        <TableCell>
                          {p.tercero_nombre} ({p.tercero_nit})
                        </TableCell>
                        <TableCell>{numero}</TableCell>
                        <TableCell>{p.fecha}</TableCell>
                        <TableCell>{sedeDelCentro.get(p.centro_costo.toUpperCase()) ?? p.centro_costo}</TableCell>
                        <TableCell className="cifra text-right">{pesos(p.saldo)}</TableCell>
                        <TableCell>
                          {pago ? (
                            <Link href={`/documentos/${pago.id}`} className="underline underline-offset-4">
                              Pagada en {pago.fecha.startsWith("2026-10") ? "octubre" : pago.fecha} · egreso {estadoDeDocumento(pago.estado).toLowerCase()}
                            </Link>
                          ) : (
                            "Sigue abierta"
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </>
          )}
        </Panel>
      ) : null}
    </>
  );
}

export default function Migracion({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
