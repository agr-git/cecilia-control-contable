import { SinPermiso } from "@/components/sin-permiso";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Esqueleto } from "@/components/esqueleto";
import Link from "next/link";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { Check, ChevronDown, CircleCheck, TriangleAlert } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { exigirRol, sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { mesLargo } from "@/nucleo/calendario";
import { CAMPOS_DEL_PASO_UNO, validarPasoUno } from "@/nucleo/sedes";
import { abrirSedeNueva } from "./acciones";

export const metadata: Metadata = { title: "Abrir una sede" };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Caja de texto con el borde de campo (3:1) y 16 px en el teléfono, como los demás campos (DESIGN.md).
const CAJA = "min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-base md:text-sm";

// Lo que pasó al abrir la sede: se lee de la base con la sesión de la dueña, no de la dirección.
async function Abierta({ id, reglas, generales }: { id: string; reglas: string; generales: string }) {
  const { cliente } = await exigirRol("dueno");
  const { data: sede } = await cliente.from("sedes").select("id, nombre, municipio, codigo_municipio, centro_costo_wo, bodega_wo, cuentas_bancarias, datafonos, hereda_de").eq("id", id).maybeSingle();
  if (!sede) return null;
  const clave = `ica.tarifa.${String(sede.codigo_municipio)}`;
  const [{ data: origen }, { data: periodos }, { data: tarifa }, { data: catalogo }] = await Promise.all([
    sede.hereda_de ? cliente.from("sedes").select("nombre").eq("id", sede.hereda_de).maybeSingle() : Promise.resolve({ data: null }),
    cliente.from("periodos").select("mes").eq("sede_id", id).eq("estado", "abierto"),
    cliente.from("parametros").select("id").eq("clave", clave).limit(1),
    cliente.from("catalogo_wo").select("tipo, codigo").in("tipo", ["centro_costo", "bodega"]).in("codigo", [String(sede.centro_costo_wo), String(sede.bodega_wo)]),
  ]);
  const enCatalogo = (tipo: string, codigo: string): boolean => (catalogo ?? []).some((c) => c.tipo === tipo && c.codigo === codigo);
  const falta = [
    ...(enCatalogo("centro_costo", String(sede.centro_costo_wo)) ? [] : [`el centro de costo ${String(sede.centro_costo_wo)}`]),
    ...(enCatalogo("bodega", String(sede.bodega_wo)) ? [] : [`la bodega ${String(sede.bodega_wo)}`]),
  ].join(" ni ");
  const meses = [...new Set((periodos ?? []).map((p) => String(p.mes)))].sort();
  const copiadas = /^\d+$/.test(reglas) ? Number(reglas) : 0;
  const deTodas = /^\d+$/.test(generales) ? Number(generales) : 0;
  const nombreDeOrigen = String(origen?.nombre ?? "la sede elegida");
  const cuentas = (sede.cuentas_bancarias ?? []) as string[];
  const datafonos = (sede.datafonos ?? []) as string[];

  const sinTarifa = (tarifa ?? []).length === 0;
  return (
    <Card franja={false}>
      <CardContent className="flex flex-col gap-3 text-sm">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-success-foreground" />
          Abriste {String(sede.nombre)}.
        </h2>
        <p className="text-muted-foreground">Ya aparece en tu inicio, todavía sin movimientos. Falta que alguien de la sede pueda cargar.</p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/accesos/invitar?sede=${String(sede.id)}`} className={buttonVariants({ variant: "default", className: "h-auto min-h-11 md:min-h-9 whitespace-normal" })}>
            Invitar a una persona de {String(sede.nombre)}
          </Link>
          <Link href="/panel" className={buttonVariants({ variant: "outline", className: "min-h-11 md:min-h-9" })}>
            Ir al inicio
          </Link>
        </div>
        <details className="group rounded-lg border border-border">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 py-2 font-medium">Lo que quedó abierto</summary>
          <ul className="flex list-disc flex-col gap-1 border-t border-border py-3 pr-4 pl-9">
            <li>
              {String(sede.municipio)} ({String(sede.codigo_municipio)}) · centro de costo {String(sede.centro_costo_wo)} · bodega {String(sede.bodega_wo)}.
            </li>
            <li>Mes abierto: {meses.length > 0 ? meses.map(mesLargo).join(", ") : "ninguno"}, en todos los módulos.</li>
            <li>
              Reglas: {copiadas === 1 ? "se copió 1 regla propia" : `se copiaron ${copiadas} reglas propias`} de la sede {nombreDeOrigen}.{" "}
              {deTodas > 0 ? `Las ${deTodas} reglas de toda la empresa valen para la sede nueva desde ya, sin copiarlas.` : ""}
            </li>
            <li>
              Cuentas bancarias: {cuentas.length > 0 ? cuentas.join("; ") : "ninguna todavía"}. Datáfonos: {datafonos.length > 0 ? datafonos.join("; ") : "ninguno todavía"}.
            </li>
            <li>Quedó en la bitácora, a tu nombre.</li>
          </ul>
        </details>

        {/* R51: los dos avisos, a la vista y en una línea (la tarifa, con su enlace a Parámetros). */}
        {sinTarifa ? (
          <div data-alerta="tarifa" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning-border bg-warning px-3 py-2.5 text-foreground">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-warning-foreground" />
            <span className="flex-[1_1_180px]">
              <b className="font-semibold">{String(sede.municipio)} no tiene tarifa de ICA.</b> La pone el contador en Parámetros ({clave}); mientras tanto, Impuestos la muestra en «Necesita atención».
            </span>
            <Link href={`/parametros?clave=${clave}`} className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11 md:min-h-8" })}>
              Agregar la tarifa en Parámetros
            </Link>
          </div>
        ) : null}
        {falta ? (
          <div data-alerta="catalogo" className="flex items-center gap-x-3 rounded-xl border border-warning-border bg-warning px-3 py-2.5 text-foreground">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-warning-foreground" />
            <span>
              <b className="font-semibold">Falta crear en World Office</b> {falta.replace(" ni ", " y ")}. Mientras tanto, World Office devuelve sus documentos.
            </span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// R15 (DR-11): en dos pasos. El paso 1 es un formulario GET (no guarda nada); el 2 lleva lo del 1 en campos ocultos y
// abre la sede. Si la base dice que no, vuelve al paso 1 con lo escrito.
const CAMPO = "flex flex-col gap-1";
// R51: las opciones, cortas y una junto a otra (maqueta: `.opcion.corta`).
const CORTA = "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-border py-1.5 pr-3.5 pl-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent";

// El paso en que va: un indicador de dos puntos y, para el lector de pantalla, «Paso 1 de 2 · la sede».
function Pasos({ paso }: { paso: 1 | 2 }) {
  const punto = "grid size-6 place-items-center rounded-full border text-xs font-bold";
  return (
    <p className="mt-1.5 flex items-center gap-2 text-sm font-medium text-muted-foreground">
      <span className="sr-only">{paso === 1 ? "Paso 1 de 2 · la sede" : "Paso 2 de 2 · lo que hereda"}</span>
      <span aria-hidden="true" className={cn(punto, paso === 1 ? "border-primary bg-primary text-primary-foreground" : "border-success-border bg-success text-success-foreground")}>
        {paso === 1 ? "1" : <Check className="size-3.5" />}
      </span>
      <span aria-hidden="true" className={paso === 1 ? "text-foreground" : undefined}>La sede</span>
      <i aria-hidden="true" className="h-px w-6 bg-input" />
      <span aria-hidden="true" className={cn(punto, paso === 2 ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card")}>
        2
      </span>
      <span aria-hidden="true" className={paso === 2 ? "text-foreground" : undefined}>Lo que hereda</span>
    </p>
  );
}

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/sedes/nueva");
  if (!pantalla.permitida) return <SinPermiso titulo={"Abrir una sede"} duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const parametros = await searchParams;
  const abierta = textoDe(parametros.abierta);
  const { data: sedes } = await cliente.from("sedes").select("id, nombre, municipio").eq("activa", true).order("nombre");
  const escrito = Object.fromEntries(CAMPOS_DEL_PASO_UNO.map((c) => [c, textoDe(parametros[c], 80)])) as Record<(typeof CAMPOS_DEL_PASO_UNO)[number], string>;
  const pidePaso2 = textoDe(parametros.paso) === "2";
  const errorDelPaso1 = pidePaso2 ? validarPasoUno(escrito) : null;
  const paso2 = pidePaso2 && errorDelPaso1 === null;
  const error = errorDelPaso1 ?? textoDe(parametros.error);
  const volverAlPaso1 = `/sedes/nueva?${new URLSearchParams(escrito).toString()}`;

  if (ES_UUID.test(abierta)) {
    return (
      <>
        <h1 className="text-2xl font-bold tracking-tight">Abrir una sede</h1>
        <Abierta id={abierta} reglas={textoDe(parametros.reglas)} generales={textoDe(parametros.generales)} />
        <Link href="/sedes/nueva" className="inline-flex min-h-11 items-center self-start text-sm underline underline-offset-4 md:min-h-6">
          Abrir otra sede
        </Link>
      </>
    );
  }

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Abrir una sede</h1>
        <Pasos paso={paso2 ? 2 : 1} />
      </div>

      <Avisos aviso="" error={error} />

      <Card franja={false}>
        <CardContent>
          {paso2 ? (
            <form action={abrirSedeNueva} className="flex max-w-xl flex-col gap-5">
              {CAMPOS_DEL_PASO_UNO.map((c) => (
                <input key={c} type="hidden" name={c} value={escrito[c]} />
              ))}
              <p className="text-sm">
                <span className="font-semibold">{escrito.nombre}</span> · {escrito.municipio}
              </p>
              <fieldset aria-labelledby="pregunta-copia" className="flex flex-col gap-2">
                <legend className="mb-1.5 flex items-center gap-2 text-sm font-medium">
                  <span id="pregunta-copia">¿De qué sede copia las reglas?</span>
                  <AyudaAlTocar titulo="¿De qué sede copia las reglas?">
                    <p>Se copian sus reglas propias de cuenta. Las de toda la empresa ya valen para la sede nueva.</p>
                  </AyudaAlTocar>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {(sedes ?? []).map((s) => (
                    <label key={String(s.id)} className={CORTA}>
                      <input type="radio" name="hereda_de" value={String(s.id)} required className="size-5 accent-primary" />
                      <span className="font-medium">{String(s.nombre)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset aria-labelledby="pregunta-ventas" className="flex flex-col gap-2">
                <legend className="mb-1.5 flex items-center gap-2 text-sm font-medium">
                  <span id="pregunta-ventas">¿Cómo llegan sus ventas?</span>
                  <AyudaAlTocar titulo="¿Cómo llegan sus ventas?">
                    <dl className="flex flex-col gap-1">
                      <dt className="font-semibold">Del punto de venta de World Office</dt>
                      <dd>Se leen de World Office: la sede no carga sus ventas.</dd>
                      <dt className="mt-1.5 font-semibold">De otro punto de venta, por archivo</dt>
                      <dd>La sede sube cada mes la exportación de su caja.</dd>
                    </dl>
                  </AyudaAlTocar>
                </legend>
                <div className="flex flex-wrap gap-2">
                  <label className={CORTA}>
                    <input type="radio" name="origen_ventas" value="wo_pos" className="size-5 accent-primary" />
                    <span className="font-medium">Del punto de venta de World Office</span>
                  </label>
                  <label className={CORTA}>
                    <input type="radio" name="origen_ventas" value="otro_pos" defaultChecked className="size-5 accent-primary" />
                    <span className="font-medium">De otro punto de venta, por archivo</span>
                  </label>
                </div>
              </fieldset>
              <fieldset aria-labelledby="pregunta-aviso" className="flex flex-col gap-2">
                <legend className="mb-1.5 flex items-center gap-2 text-sm font-medium">
                  <span id="pregunta-aviso">¿Tiene aviso a la calle?</span>
                  <AyudaAlTocar titulo="Aviso a la calle">
                    <p>Es el letrero del local. Cuenta para el impuesto de avisos y tableros, que va con el ICA: suma el 15 % del ICA.</p>
                    <p className="text-muted-foreground">Se puede cambiar después, en la sede.</p>
                  </AyudaAlTocar>
                </legend>
                <div className="flex flex-wrap gap-2">
                  <label className={CORTA}>
                    <input type="radio" name="tiene_aviso" value="si" className="size-5 accent-primary" />
                    <span className="font-medium">Sí</span>
                  </label>
                  <label className={CORTA}>
                    <input type="radio" name="tiene_aviso" value="no" defaultChecked className="size-5 accent-primary" />
                    <span className="font-medium">No</span>
                  </label>
                </div>
              </fieldset>
              <details className="group rounded-lg border border-border">
                <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 py-2 text-sm font-medium">
                  <span className="flex-1">Cuentas bancarias y datáfonos</span>
                  <span className="font-normal text-muted-foreground">Para después</span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open:rotate-180" />
                </summary>
                <div className="flex flex-col gap-4 border-t border-border px-4 py-4">
                  <div className={CAMPO}>
                    <Label htmlFor="cuentas_bancarias">Cuentas bancarias, una por renglón</Label>
                    <textarea id="cuentas_bancarias" name="cuentas_bancarias" rows={3} maxLength={2500} className={CAJA} placeholder="Banco, tipo y número" />
                  </div>
                  <div className={CAMPO}>
                    <Label htmlFor="datafonos">Datáfonos, uno por renglón</Label>
                    <textarea id="datafonos" name="datafonos" rows={3} maxLength={2500} className={CAJA} placeholder="El código de cada datáfono" />
                  </div>
                </div>
              </details>
              <div className="flex flex-wrap gap-2">
                <Button type="submit">Abrir la sede</Button>
                <Link href={volverAlPaso1} className={buttonVariants({ variant: "outline" })}>
                  Volver
                </Link>
              </div>
            </form>
          ) : (
            <form action="/sedes/nueva" method="get" className="flex max-w-xl flex-col gap-4">
              <input type="hidden" name="paso" value="2" />
              <div className={CAMPO}>
                <Label htmlFor="nombre">Nombre de la sede</Label>
                <Input id="nombre" name="nombre" autoComplete="off" required maxLength={60} defaultValue={escrito.nombre} placeholder="Por ejemplo: Norte" />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className={CAMPO}>
                  <Label htmlFor="municipio">Municipio</Label>
                  <Input id="municipio" name="municipio" autoComplete="off" required maxLength={60} defaultValue={escrito.municipio} placeholder="Por ejemplo: Armenia" />
                </div>
                <div className={CAMPO}>
                  <span className="flex items-center gap-2">
                    <Label htmlFor="codigo_municipio">Código del municipio</Label>
                    <AyudaAlTocar titulo="Código del DANE">
                      <p>Es el código del DANE, de cinco dígitos. Con él se busca la tarifa de ICA.</p>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                        <dt>Manizales</dt>
                        <dd className="font-semibold tabular-nums">17001</dd>
                        <dt>Pereira</dt>
                        <dd className="font-semibold tabular-nums">66001</dd>
                        <dt>Armenia</dt>
                        <dd className="font-semibold tabular-nums">63001</dd>
                      </dl>
                    </AyudaAlTocar>
                  </span>
                  <Input id="codigo_municipio" name="codigo_municipio" autoComplete="off" spellCheck={false} required inputMode="numeric" pattern="[0-9]{5}" maxLength={5} defaultValue={escrito.codigo_municipio} placeholder="Por ejemplo: 63001" />
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className={CAMPO}>
                  <span className="flex items-center gap-2">
                    <Label htmlFor="centro_costo_wo">Centro de costo en World Office</Label>
                    <AyudaAlTocar titulo="Centro de costo y bodega">
                      <p>Deben existir en World Office con ese mismo código. Después de abrir la sede no se cambian aquí.</p>
                      <p className="text-muted-foreground">Si no los tienes a la mano, pídeselos al contador.</p>
                    </AyudaAlTocar>
                  </span>
                  <Input id="centro_costo_wo" name="centro_costo_wo" autoComplete="off" spellCheck={false} required maxLength={30} defaultValue={escrito.centro_costo_wo} placeholder="Por ejemplo: CC-04" />
                </div>
                <div className={CAMPO}>
                  <Label htmlFor="bodega_wo">Bodega en World Office</Label>
                  <Input id="bodega_wo" name="bodega_wo" autoComplete="off" spellCheck={false} required maxLength={30} defaultValue={escrito.bodega_wo} placeholder="Por ejemplo: BOD-04" />
                </div>
              </div>
              <div>
                <Button type="submit">Seguir</Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function SedeNueva({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
