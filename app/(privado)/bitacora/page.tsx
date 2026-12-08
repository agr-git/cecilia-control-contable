import { SinPermiso } from "@/components/sin-permiso";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Esqueleto } from "@/components/esqueleto";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { EnvioAlCambiar } from "@/components/envio-al-cambiar";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { sesionDePantalla } from "@/lib/sesion";
import { accionesDelTipo, agruparPorDia, cuantosVer, DE_A, detalleLegible, nombreDeAccion, TIPOS_DE_BITACORA, TOPE_DE_LA_BITACORA, tipoDeAccion } from "@/nucleo/bitacora";
import { sinRol } from "@/nucleo/inicio";
import { fechaEnBogota } from "@/nucleo/tiempo";

export const metadata: Metadata = { title: "Bitácora" };

type Parametros = Promise<Record<string, string | string[] | undefined>>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOMBRE_DEL_TIPO = new Map<string, string>(TIPOS_DE_BITACORA.map((t) => [t.clave, t.nombre]));

// El detalle en una línea, sin correos ni nombres de archivo: la frase ya dice qué pasó (DR-11).
function detalleSinCorreo(detalle: unknown): string {
  if (typeof detalle !== "object" || detalle === null || Array.isArray(detalle)) return "";
  return detalleLegible(Object.fromEntries(Object.entries(detalle as Record<string, unknown>).filter(([clave]) => clave !== "correo" && clave !== "archivo")));
}

// R60 (limpieza; maqueta 91-pestanas.js, bitacoraP): dos listas que filtran al elegir, «Quitar filtros», y por día un
// registro por fila en dos líneas. Lo que lee y cómo filtra no cambió.
// R16 (DR-11; la maqueta, vista «Bitácora»): por día, con frases, filtro por persona y por tipo, de 50 en 50. Los días
// se cuentan con el reloj de Bogotá, no con la fecha del demo: la bitácora es un hecho de la base [S].
async function Contenido({ searchParams }: { searchParams: Parametros }) {
  // R7: el auxiliar contable también la lee. Nadie la edita.
  const pantalla = await sesionDePantalla("/bitacora");
  if (!pantalla.permitida) return <SinPermiso titulo={"Bitácora"} duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const parametros = await searchParams;
  const persona = typeof parametros.persona === "string" && ES_UUID.test(parametros.persona) ? parametros.persona : "";
  const tipo = typeof parametros.tipo === "string" && NOMBRE_DEL_TIPO.has(parametros.tipo) ? parametros.tipo : "";
  const ver = cuantosVer(parametros.ver);

  // Uno más de los que se muestran: así se sabe si hay más sin contarlos todos.
  let consulta = cliente.from("bitacora").select("id, quien, accion, detalle, creado_en").order("creado_en", { ascending: false }).limit(ver + 1);
  if (persona) consulta = consulta.eq("quien", persona);
  if (tipo) consulta = consulta.in("accion", accionesDelTipo(tipo));

  // Los nombres salen de una función que solo da id y nombre: el auxiliar no lee los perfiles completos (R7).
  const [{ data: leidas, error }, { data: nombresLeidos }] = await Promise.all([consulta, cliente.rpc("nombres_de_la_empresa")]);
  const perfiles = ((Array.isArray(nombresLeidos) ? nombresLeidos : []) as { id: string; nombre: string }[]).slice().sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const nombres = new Map(perfiles.map((p) => [String(p.id), sinRol(String(p.nombre))]));
  const filas = (leidas ?? []).slice(0, ver).map((f) => ({ id: String(f.id), quien: f.quien === null ? null : String(f.quien), accion: String(f.accion), detalle: f.detalle as unknown, creado_en: String(f.creado_en) }));
  const hayMas = (leidas ?? []).length > ver;
  const dias = agruparPorDia(filas, fechaEnBogota(new Date()));
  const masAlla = new URLSearchParams({ ...(persona ? { persona } : {}), ...(tipo ? { tipo } : {}), ver: String(ver + DE_A) });

  return (
    <>
      <div className="flex items-center gap-1">
        <h1 className="text-2xl font-bold tracking-tight">Bitácora</h1>
        <AyudaAlTocar titulo="Bitácora">
          <p>Quién hizo qué y cuándo. Nadie puede cambiar ni borrar lo que queda aquí.</p>
        </AyudaAlTocar>
      </div>

      {/* R60: las dos listas filtran al elegir (EnvioAlCambiar); sin JavaScript, el botón «Filtrar» sigue ahí. */}
      <form method="get" action="/bitacora" aria-label="Filtrar la bitácora" className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-3 md:max-w-xl">
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor="persona">Persona</Label>
            <NativeSelect id="persona" name="persona" defaultValue={persona} className="w-full">
              <NativeSelectOption value="">Todas</NativeSelectOption>
              {perfiles.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {sinRol(p.nombre)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor="tipo">Tipo</Label>
            <NativeSelect id="tipo" name="tipo" defaultValue={tipo} className="w-full">
              <NativeSelectOption value="">Todo</NativeSelectOption>
              {TIPOS_DE_BITACORA.map((t) => (
                <NativeSelectOption key={t.clave} value={t.clave}>
                  {t.nombre}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div className="hidden flex-wrap gap-2 has-[a,button]:flex">
          <EnvioAlCambiar>
            <Button type="submit" variant="outline" className="min-h-11 md:min-h-9">
              Filtrar
            </Button>
          </EnvioAlCambiar>
          {persona || tipo ? (
            <Link href="/bitacora" className={buttonVariants({ variant: "ghost", size: "sm", className: "min-h-11 md:min-h-8" })}>
              Quitar filtros
            </Link>
          ) : null}
        </div>
      </form>

      {error ? (
        <div className="flex flex-col gap-1 rounded-xl border border-destructive-border bg-destructive-surface p-4 text-sm">
          <p className="font-semibold text-destructive">No se pudo leer la bitácora.</p>
          <p>Vuelve a cargar la página en un momento. Lo que ya estaba guardado no se perdió.</p>
        </div>
      ) : dias.length === 0 ? (
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-sm">
          <ScrollText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div>
            <p className="font-semibold">{persona || tipo ? "Nada con ese filtro." : "Todavía no hay nada en la bitácora."}</p>
            <p className="text-muted-foreground">{persona || tipo ? "Prueba con otra persona o con «Todo»." : "Aquí queda cada cosa que alguien hace en la plataforma."}</p>
          </div>
        </div>
      ) : (
        dias.map((dia) => (
          <section key={dia.dia} aria-labelledby={`dia-${dia.dia}`} className="flex flex-col gap-2">
            <h2 id={`dia-${dia.dia}`} className="text-base font-semibold">{dia.titulo}</h2>
            {/* Un registro por fila, en dos líneas: quién y qué, con la hora; debajo, el tipo y el detalle. */}
            <ol className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {dia.filas.map((fila) => {
                const detalle = detalleSinCorreo(fila.detalle);
                // El tipo sobra cuando ya se filtra por él.
                const deTipo = tipo ? undefined : NOMBRE_DEL_TIPO.get(tipoDeAccion(fila.accion) ?? "");
                return (
                  <li key={fila.id} data-fila="" className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-sm">
                    <p className="min-w-0">
                      <span className="font-semibold">{fila.quien ? (nombres.get(fila.quien) ?? "Una persona que ya no está") : "La plataforma"}</span> · {nombreDeAccion(fila.accion)}
                    </p>
                    <span className="cifra text-xs whitespace-nowrap text-muted-foreground">{fila.hora}</span>
                    {detalle || deTipo ? (
                      <p className="col-span-full text-xs break-words text-muted-foreground">
                        {[deTipo, detalle].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}

      {hayMas && ver >= TOPE_DE_LA_BITACORA ? (
        <p className="text-sm text-muted-foreground">Se ven los {TOPE_DE_LA_BITACORA} más recientes. Para ver otros, filtra por persona o por tipo.</p>
      ) : hayMas ? (
        <div>
          <Link href={`/bitacora?${masAlla.toString()}`} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
            Ver {DE_A} más
          </Link>
        </div>
      ) : filas.length > DE_A ? (
        <p className="text-xs text-muted-foreground">No hay más registros con este filtro.</p>
      ) : null}
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Bitacora({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto filas={8} />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
