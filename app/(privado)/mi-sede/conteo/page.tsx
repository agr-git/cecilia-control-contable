// R34 · El conteo de inventario de la sede, desde el teléfono: materia prima, aseo y empaques, en ese orden. Lo que se
// guarda es el archivo de conteo de la sede en Inventarios; lo compara el contador al procesar. Sin maqueta nueva
// (D113 [S]): el patrón de «Cuadrar la caja».
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AbrirGrupoConError, CuentaDelGrupo } from "@/components/grupos-del-conteo";
import { Plegable } from "@/components/plegable";
import { BorradorDelConteo } from "@/components/borrador-del-conteo";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Esqueleto } from "@/components/esqueleto";
import { SinPermiso } from "@/components/sin-permiso";
import { sesionDePantalla } from "@/lib/sesion";
import { cn } from "@/lib/utils";
import { mesLargo } from "@/nucleo/calendario";
import { gruposDelConteo, PATRON_DE_CANTIDAD } from "@/nucleo/conteo";
import { hoy } from "@/nucleo/tiempo";
import { guardarConteo } from "../acciones";

export const metadata: Metadata = { title: "Conteo de inventario" };

const TITULO = "Conteo de inventario";
const ultimoDia = (mes: string): string => {
  const [anio = 2000, numero = 1] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(anio, numero, 0)).getUTCDate()).padStart(2, "0")}`;
};

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/mi-sede/conteo");
  const sedeId = pantalla.perfil.sede_id;
  if (!pantalla.permitida || !sedeId) return <SinPermiso titulo={TITULO} duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const parametros = await searchParams;
  const hoyEs = hoy();
  const [{ data: catalogo, error }, { data: abiertos }, { data: sede }] = await Promise.all([
    cliente.from("catalogo_wo").select("tipo, codigo, nombre, datos").eq("tipo", "producto").order("codigo").limit(2000),
    cliente.from("periodos").select("mes").eq("sede_id", sedeId).eq("modulo", "inventarios").eq("estado", "abierto").order("mes").limit(1),
    cliente.from("sedes").select("nombre").eq("id", sedeId).maybeSingle(),
  ]);
  const volverAMi = (
    <Link href="/mi-sede" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 self-start gap-1 px-2 md:min-h-9")}>
      <ChevronLeft aria-hidden="true" className="size-4" />
      Mi sede
    </Link>
  );
  const grupos = gruposDelConteo((catalogo ?? []).map((c) => ({ tipo: String(c.tipo), codigo: String(c.codigo), nombre: String(c.nombre), datos: c.datos })));
  if (error || grupos.length === 0) {
    return (
      <>
        {volverAMi}
        <h1 className="text-2xl font-bold tracking-tight">{TITULO}</h1>
        {error ? (
          <p role="alert" className="text-sm text-destructive">No se pudo leer la lista de productos. Nada se perdió: vuelve a intentarlo en un momento.</p>
        ) : (
          <p className="text-sm text-muted-foreground">Todavía no hay productos para contar. Los da de alta el contador en World Office.</p>
        )}
      </>
    );
  }
  // El mes que se cuenta: el más antiguo que la sede tiene abierto en Inventarios; el día, el último de ese mes, o hoy
  // si el mes no ha terminado [S].
  const mes = abiertos?.[0]?.mes ? String(abiertos[0].mes) : hoyEs.slice(0, 7);
  const hasta = ultimoDia(mes) < hoyEs ? ultimoDia(mes) : hoyEs;
  const desde = `${mes}-01` <= hasta ? `${mes}-01` : hasta;

  return (
    <>
      {volverAMi}
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{TITULO}</h1>
        {/* R61 · La explicación, en un «?» (la maqueta de la limpieza). */}
        <AyudaAlTocar titulo={TITULO}>
          <p>Cuenta lo que hay en {sede?.nombre ? `la sede ${String(sede.nombre)}` : "tu sede"} y escribe cuánto, en la unidad que dice cada producto. Primero la materia prima, después el aseo y al final los empaques. Lo que no contaste, déjalo vacío.</p>
          <p id="como-escribir-conteo" className="text-muted-foreground">Con coma para los decimales: 14,5. Sin puntos de miles.</p>
          <p className="text-muted-foreground">El contador lo compara con lo que dicen las ventas, las compras y el conteo anterior. Si cuentas otra vez el mismo día, vale el último.</p>
        </AyudaAlTocar>
      </div>
      <BorradorDelConteo formulario="formulario-conteo" clave={sedeId} restaurar={textoDe(parametros.error) !== ""} />
      <AbrirGrupoConError formulario="formulario-conteo" />
      <form id="formulario-conteo" action={guardarConteo} className="flex flex-col gap-3">
        <input type="hidden" name="sede" value={sedeId} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fecha-conteo">Día del conteo ({mesLargo(mes)})</Label>
          <Input id="fecha-conteo" name="fecha" type="date" required defaultValue={hasta} min={desde} max={hasta} className="h-12 w-full text-base sm:w-56 md:h-10" />
        </div>
        <p className="text-sm text-muted-foreground">Lo que no contaste, déjalo vacío.</p>
        {/* Tres grupos plegables; abre primero «Materia prima». Un campo de un grupo cerrado se envía igual. */}
        {grupos.map((g, k) => (
          <Plegable key={g.clase} id={`grupo-${g.clase}`} abierto={k === 0} titulo={g.nombre} como="h2" resumen={<CuentaDelGrupo grupo={`grupo-${g.clase}`} total={g.productos.length} />} data-grupo={g.clase}>
            <ul aria-label={g.nombre} className="-mx-4 -my-3 flex flex-col divide-y divide-border">
              {g.productos.map((p) => (
                <li key={p.codigo} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <Label htmlFor={`cantidad-${p.codigo}`} className="min-w-0 flex-col items-start gap-0.5 text-base leading-snug font-medium">
                    <span className="break-words">{p.nombre}</span>
                    <span className="text-sm font-normal text-muted-foreground">en {p.unidad}</span>
                  </Label>
                  <Input id={`cantidad-${p.codigo}`} name={`cantidad-${p.codigo}`} inputMode="decimal" pattern={PATRON_DE_CANTIDAD} title="Un número, con coma para los decimales: 14,5" autoComplete="off" placeholder="14,5" aria-describedby="como-escribir-conteo" className="h-12 w-24 shrink-0 text-right text-base tabular-nums md:h-10" />
                </li>
              ))}
            </ul>
          </Plegable>
        ))}
        {/* «Guardar» fijo abajo; al final del formulario, así que no tapa el último producto. */}
        <div data-barra-fija="" className="zona-segura-abajo sticky bottom-0 z-10 -mx-4 -mb-8 border-t border-border bg-background/95 px-4 pt-2 backdrop-blur-sm md:-mx-8 md:-mb-12 md:px-8">
          <BotonDeEnvio enEspera="Guardando…" size="lg" className="h-12 w-full text-base md:h-11" data-primario="">
            Guardar el conteo
          </BotonDeEnvio>
        </div>
      </form>
    </>
  );
}

export default function Conteo({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo={TITULO} />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
