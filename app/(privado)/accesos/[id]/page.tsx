import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, Lock, Trash2 } from "lucide-react";
import { SinPermiso } from "@/components/sin-permiso";
import { Esqueleto } from "@/components/esqueleto";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Deshacer } from "@/components/deshacer";
import { FilaCambiar, FilaDeLectura } from "@/components/fila-de-lista";
import { EnlaceAPanel, Panel } from "@/components/panel";
import { CasillaQueGuarda } from "@/components/accesos/casilla-que-guarda";
import { CopiarEnlace } from "@/components/accesos/copiar-enlace";
import { EstadoDePersona, hoyReal } from "@/components/accesos/persona";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { leerPersonas, type Persona } from "@/lib/personas";
import { msHasta } from "@/nucleo/deshacer";
import { sesionDePantalla } from "@/lib/sesion";
import { accionesDeLaMatriz, loQueVeConLoMarcado, modulosDeLaMatriz } from "@/nucleo/acceso";
import { LO_QUE_RECIBE, PUEDE_Y_NO_PUEDE, ROLES_AL_INVITAR, hojaDePersona, lineaDeLaFicha, modulosEnLista, puedeTenerNomina, resumenDeModulos, tieneNomina, type HojaDePersona } from "@/nucleo/personas";
import { NOMBRE_ACCION, NOMBRE_MODULO, NOMBRE_ROL, clavePermiso, esRolMirable, type PermisoNuevo } from "@/nucleo/permisos";
import { devolverElAcceso, eliminarLaInvitacion, eliminarLaPersona, guardarDatos, guardarMatriz, guardarNomina, guardarRol, quitarElAcceso } from "../acciones";

export const metadata: Metadata = { title: "Personas y accesos" };

// R15 · La ficha de una persona (DR-06 a DR-08).
// R55 · Limpieza visual (maquetas/limpieza/_partes/70-ajustes.js, regla 7): filas «nombre, valor, Cambiar» (rol, módulos
// y sedes, correo), la nómina (interruptor en el contador, fila de lectura con «?» en los demás) y «Lo que puede y lo que
// no». Cada «Cambiar» abre una hoja con un solo dato y el mismo formulario de antes. Las hojas se piden por dirección
// (?panel=rol, datos, sede, puede, mas o eliminar; las de antes, ?cambiar=…, siguen sirviendo). Rol, nombre y correo,
// lo que puede, «Más» y «Eliminar» son cortas y llegan siempre en el HTML (cerradas); «Cambiar por sede» (cientos de
// casillas en el contador) solo cuando se pide, como antes. A la vista: «Ver como esta persona» y «Quitar el acceso»;
// en «Más», «Copiar un enlace nuevo para entrar» y «Eliminar», que pide confirmar (dos tiempos, y 5 s para deshacer).

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAMPO_DE_OPCION = "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2 has-[:checked]:border-primary";
const HOJA = (h: HojaDePersona) => `hoja-${h}`;

function ErrorDeLaHoja({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="font-medium text-destructive">
      {error}
    </p>
  ) : null;
}

function Cancelar({ href, texto = "Cancelar" }: { href: string; texto?: string }) {
  return (
    <Link href={href} replace scroll={false} className={buttonVariants({ variant: "outline" })}>
      {texto}
    </Link>
  );
}

// Una hoja de la ficha: abierta si la dirección la pide; si no, cerrada en el HTML (se abre sin recargar).
function Hoja({ hoja, pedida, base, titulo, subtitulo, variante = "corto", children }: { hoja: HojaDePersona; pedida: HojaDePersona | null; base: string; titulo: string; subtitulo?: string; variante?: "corto" | "lado"; children: ReactNode }) {
  const abierta = pedida === hoja;
  return (
    <Panel id={HOJA(hoja)} variante={variante} abierto={abierta} cerrar={base} titulo={titulo} subtitulo={subtitulo}>
      {children}
    </Panel>
  );
}

// «Cambiar por sede»: la lista por módulo › sede › acciones, legible en 390 px sin desplazarse de lado.
function HojaPorSede({ persona, permisos, sedes, base, error }: { persona: Persona; permisos: PermisoNuevo[]; sedes: { id: string; nombre: string }[]; base: string; error: string }) {
  const marcados = new Set(permisos.map(clavePermiso));
  const nombres = new Map(sedes.map((s) => [s.id, s.nombre]));
  // R26: solo los módulos y las acciones que tienen pantalla para su rol (nucleo/acceso.ts).
  // El colaborador trabaja en sedes concretas; el contador y la auxiliar pueden tener «Todas las sedes» [S].
  const ambitos = [...(persona.rol === "colaborador" ? [] : [{ id: null as string | null, nombre: "Todas las sedes" }]), ...sedes.map((s) => ({ id: s.id as string | null, nombre: s.nombre }))];
  const hoy = modulosEnLista(permisos, nombres);
  return (
    <Panel id={HOJA("sede")} abierto cerrar={base} titulo="Cambiar por sede" subtitulo={persona.nombre}>
      <form action={guardarMatriz} className="flex flex-col gap-4">
        <input type="hidden" name="persona" value={persona.id} />
        <ErrorDeLaHoja error={error} />
        <p className="text-muted-foreground">Marca qué puede hacer en cada sede. Lo que no marques, no lo ve. La nómina se da aparte.</p>
        {hoy.length > 0 ? (
          <details className="group/hoy rounded-lg border border-border">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 py-2 font-medium hover:bg-accent">Lo que tiene hoy</summary>
            <ul className="flex flex-col divide-y divide-border border-t border-border">
              {hoy.map((r) => (
                <li key={`${r.modulos}|${r.acciones}|${r.sedes}`} className="px-3 py-2">
                  <p className="font-medium">{r.modulos}</p>
                  <p className="text-muted-foreground">
                    {r.acciones} · {r.sedes}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <p className="font-medium text-pretty" data-lo-que-ve="">
          {loQueVeConLoMarcado(persona.rol, permisos)}
        </p>
        <ul className="flex flex-col divide-y divide-border">
          {modulosDeLaMatriz(persona.rol).map((modulo) => (
            <li key={modulo} className="py-3">
              <fieldset className="flex flex-col gap-2">
                <legend className="font-medium">{NOMBRE_MODULO[modulo]}</legend>
                {ambitos.map((ambito) => (
                  <div key={ambito.id ?? "todas"} className="flex flex-col gap-1">
                    <p className="text-xs text-muted-foreground">{ambito.nombre}</p>
                    <div className="flex flex-wrap gap-2">
                      {accionesDeLaMatriz(persona.rol, modulo).map((accion) => {
                        const clave = clavePermiso({ modulo, sede_id: ambito.id, accion });
                        return (
                          <label key={accion} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent">
                            <input
                              type="checkbox"
                              name="p"
                              value={clave}
                              defaultChecked={marcados.has(clave)}
                              aria-label={`${NOMBRE_ACCION[accion]} · ${NOMBRE_MODULO[modulo]} · ${ambito.nombre}`}
                              className="size-5 accent-primary"
                            />
                            <span aria-hidden="true">{NOMBRE_ACCION[accion]}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </fieldset>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Guardar los permisos</Button>
          <Cancelar href={base} />
        </div>
      </form>
    </Panel>
  );
}

function HojaRol({ persona, sedes, pedida, base, error }: { persona: Persona; sedes: { id: string; nombre: string }[]; pedida: HojaDePersona | null; base: string; error: string }) {
  return (
    <Hoja hoja="rol" pedida={pedida} base={base} titulo="Cambiar el rol" subtitulo={persona.nombre}>
      <form action={guardarRol} className="flex flex-col gap-4">
        <input type="hidden" name="persona" value={persona.id} />
        <ErrorDeLaHoja error={pedida === "rol" ? error : ""} />
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Rol</legend>
          {ROLES_AL_INVITAR.map((rol) => (
            <label key={rol} className={CAMPO_DE_OPCION}>
              <input type="radio" name="rol" value={rol} defaultChecked={rol === persona.rol} className="mt-1 size-5 accent-primary" />
              <span className="flex flex-col">
                <span className="font-medium">{NOMBRE_ROL[rol]}</span>
                <span className="text-sm text-muted-foreground">{LO_QUE_RECIBE[rol]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-1">
          <label htmlFor="sede-del-rol" className="text-sm font-medium">
            Sede, si pasa a ser colaborador de sede
          </label>
          <NativeSelect id="sede-del-rol" name="sede" defaultValue={persona.sedeId ?? ""} className="w-full">
            <NativeSelectOption value="">Elige una sede</NativeSelectOption>
            {sedes.map((s) => (
              <NativeSelectOption key={s.id} value={s.id}>
                {s.nombre}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <AyudaAlTocar titulo="Qué pasa al cambiarlo" enSitio>
          <p>Al cambiar el rol, sus permisos pasan a los del rol nuevo. Lo que ya hizo no cambia.</p>
          <p>Si la nombras dueña: otra dueña puede hacer todo lo que haces tú, también quitarte el acceso.</p>
        </AyudaAlTocar>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Guardar el rol</Button>
          <Cancelar href={base} />
        </div>
      </form>
    </Hoja>
  );
}

function HojaDatos({ persona, nombre, correo, pedida, base, error }: { persona: Persona; nombre: string; correo: string; pedida: HojaDePersona | null; base: string; error: string }) {
  return (
    <Hoja hoja="datos" pedida={pedida} base={base} titulo="Editar nombre y correo" subtitulo={persona.nombre}>
      <form action={guardarDatos} className="flex flex-col gap-4">
        <input type="hidden" name="persona" value={persona.id} />
        <ErrorDeLaHoja error={pedida === "datos" ? error : ""} />
        <div className="flex flex-col gap-1">
          <Label htmlFor="datos-nombre">Nombre</Label>
          <Input id="datos-nombre" name="nombre" required minLength={3} maxLength={80} autoComplete="off" defaultValue={nombre || persona.nombre} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="datos-correo">Correo</Label>
          <Input id="datos-correo" name="correo" type="email" required autoComplete="off" spellCheck={false} defaultValue={correo || persona.correo} aria-describedby="datos-correo-ayuda" />
          <p id="datos-correo-ayuda" className="text-sm text-muted-foreground">
            Con este correo entra. Si lo cambias, su contraseña sigue igual.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Guardar</Button>
          <Cancelar href={base} />
        </div>
      </form>
    </Hoja>
  );
}

function HojaPuede({ persona, pedida, base }: { persona: Persona; pedida: HojaDePersona | null; base: string }) {
  const { puede, noPuede } = PUEDE_Y_NO_PUEDE[persona.rol];
  return (
    <Hoja hoja="puede" pedida={pedida} base={base} titulo={`Lo que puede: ${NOMBRE_ROL[persona.rol]}`} subtitulo={persona.nombre}>
      <div>
        <p className="font-medium">Puede</p>
        <ul className="mt-1 list-disc pl-5">
          {puede.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-medium">No puede</p>
        <ul className="mt-1 list-disc pl-5">
          {noPuede.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
    </Hoja>
  );
}

// «Eliminar» (D106 A): la confirmación dice qué pasa, y después hay 5 s para deshacer.
function HojaEliminar({ persona, pedida, base, error }: { persona: Persona; pedida: HojaDePersona | null; base: string; error: string }) {
  return (
    <Hoja hoja="eliminar" pedida={pedida} base={base} titulo={`Eliminar a ${persona.nombre}`}>
      <ErrorDeLaHoja error={pedida === "eliminar" ? error : ""} />
      <p className="font-medium">Sale de la lista y no podrá entrar. Lo que hizo queda en la bitácora.</p>
      <p className="text-muted-foreground">Tendrás 5 segundos para deshacerlo. Si vuelve, la invitas otra vez con el mismo correo.</p>
      <div className="flex flex-wrap gap-2">
        <form action={eliminarLaPersona}>
          <input type="hidden" name="persona" value={persona.id} />
          <Button type="submit" variant="destructive" className="h-auto min-h-11 text-left whitespace-normal md:min-h-9">
            Eliminar a {persona.nombre}
          </Button>
        </form>
        <Cancelar href={base} texto="No eliminar" />
      </div>
    </Hoja>
  );
}

function HojaMas({ persona, puedeEliminar, pedida, base }: { persona: Persona; puedeEliminar: boolean; pedida: HojaDePersona | null; base: string }) {
  return (
    <Hoja hoja="mas" pedida={pedida} base={base} titulo="Más acciones" subtitulo={persona.nombre}>
      {persona.rol === "dueno" ? null : <CopiarEnlace persona={persona.id} texto="Copiar un enlace nuevo para entrar" />}
      {puedeEliminar ? (
        <EnlaceAPanel href={`${base}?panel=eliminar`} clave={HOJA("eliminar")} className={buttonVariants({ variant: "outline", className: "min-h-11 justify-start gap-2 text-destructive md:min-h-9" })}>
          <Trash2 aria-hidden="true" />
          Eliminar
        </EnlaceAPanel>
      ) : null}
      <p className="text-xs text-muted-foreground">El enlace sirve si olvidó su contraseña y vence en 24 horas. «Eliminar» la saca de la lista.</p>
    </Hoja>
  );
}

const AYUDA_NOMINA = (
  <AyudaAlTocar titulo="Quién ve la nómina">
    <p>La nómina y los salarios solo los ven quienes tienen este permiso: la dueña y el contador, si se lo das. Un colaborador de sede o un auxiliar contable no puede tenerlo.</p>
  </AyudaAlTocar>
);

async function Contenido({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/accesos");
  if (!pantalla.permitida) return <SinPermiso titulo="Personas y accesos" duena={pantalla.duena} />;
  const { cliente } = pantalla;
  const { id } = await params;
  if (!ES_UUID.test(id)) notFound();
  const parametros = await searchParams;

  const [personas, { data: sedesLeidas }, { data: permisosLeidos }] = await Promise.all([
    leerPersonas(cliente),
    cliente.from("sedes").select("id, nombre").eq("activa", true).order("nombre"),
    cliente.from("permisos").select("modulo, sede_id, accion").eq("perfil_id", id).limit(2000),
  ]);
  const persona = personas.find((p) => p.id === id);
  if (!persona) notFound();
  const sedes = (sedesLeidas ?? []).map((s) => ({ id: String(s.id), nombre: String(s.nombre) }));
  const permisos = (permisosLeidos ?? []) as PermisoNuevo[];
  const nombres = new Map(sedes.map((s) => [s.id, s.nombre]));
  const base = `/accesos/${persona.id}`;
  const duenasActivas = personas.filter((p) => p.rol === "dueno" && p.activo).length;
  const unicaDuena = persona.rol === "dueno" && persona.activo && duenasActivas <= 1;
  const estado = persona.estado;
  const pendiente = estado.estado === "Invitación pendiente" || estado.estado === "Invitación vencida";
  const quitadoHasta = textoDe(parametros.quitado);
  const recienQuitada = !persona.activo && quitadoHasta !== "";
  const restante = recienQuitada ? Math.max(0, Math.min(8_000, msHasta(quitadoHasta))) : 0;
  // «Eliminar»: no a sí misma ni a la única dueña (la base también lo niega), ni a una invitación sin usar (para eso
  // está «Eliminar la invitación»).
  const puedeEliminar = !persona.esTu && !unicaDuena && !pendiente;
  const cambiaRol = !persona.esTu && !unicaDuena;
  const pedidaEnLaDireccion = hojaDePersona({ panel: textoDe(parametros.panel), cambiar: textoDe(parametros.cambiar) });
  // Solo se abre lo que esta persona admite.
  const pedida =
    pedidaEnLaDireccion === "rol" && !cambiaRol ? null : pedidaEnLaDireccion === "sede" && persona.rol === "dueno" ? null : pedidaEnLaDireccion === "eliminar" && !puedeEliminar ? null : pedidaEnLaDireccion;
  const error = textoDe(parametros.error);
  // Con una hoja abierta, el error va dentro de ella (lo de fuera queda inerte).
  const errorDeFuera = pedida && pedida !== "puede" && pedida !== "mas" ? "" : error;
  const resumen = resumenDeModulos(persona.rol, permisos, nombres);
  const hoy = hoyReal();
  const linea = lineaDeLaFicha(persona, hoy);
  const ayudaQuitar = (
    <AyudaAlTocar titulo="Quitar el acceso o eliminar">
      <p>«Quitar el acceso» es una pausa: sigue en la lista y se lo puedes devolver. «Eliminar» la saca de la lista.</p>
      <p className="text-muted-foreground">El enlace nuevo sirve si olvidó su contraseña. Vence en 24 horas. Su contraseña de hoy sigue sirviendo hasta que lo use.</p>
    </AyudaAlTocar>
  );

  return (
    <>
      <Link href="/accesos" className="inline-flex min-h-11 items-center gap-1 self-start text-sm text-muted-foreground underline-offset-4 hover:underline">
        <ChevronLeft aria-hidden="true" className="size-4" />
        Personas y accesos
      </Link>
      <div className="flex items-start justify-between gap-x-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight break-words">
            {persona.nombre}
            {persona.esTu ? " (tú)" : ""}
          </h1>
          <p className="text-sm text-muted-foreground">{linea}</p>
        </div>
        <span className="shrink-0 pt-1.5">
          <EstadoDePersona persona={persona} />
        </span>
      </div>

      {recienQuitada ? (
        <Deshacer
          texto={`Le quitaste el acceso a ${persona.nombre}.`}
          accion={devolverElAcceso}
          campos={{ persona: persona.id }}
          etiqueta={`Deshacer: quitarle el acceso a ${persona.nombre}`}
          restanteMs={restante}
          vencido="Ya no se puede deshacer. Puedes devolverle el acceso con el botón de abajo."
          focoAlVencer="devolver-acceso"
        />
      ) : null}
      <Avisos aviso={textoDe(parametros.aviso)} error={errorDeFuera} />

      <section aria-label="Datos de la persona" className="overflow-hidden rounded-xl border border-border bg-card">
        <ul data-datos="" className="flex flex-col divide-y divide-border">
          {cambiaRol ? (
            <FilaCambiar nombre="Rol" valor={NOMBRE_ROL[persona.rol]} href={`${base}?panel=rol`} clave={HOJA("rol")} />
          ) : (
            <FilaDeLectura nombre="Rol" valor={NOMBRE_ROL[persona.rol]} />
          )}
          {persona.rol === "dueno" ? (
            <FilaDeLectura nombre="Módulos y sedes" valor={`Todo · ${resumen.sedes}`} />
          ) : (
            <FilaCambiar nombre="Módulos y sedes" valor={<span className="flex flex-col"><span>{resumen.sedes}</span>{" "}<span className="text-xs font-normal text-muted-foreground">{resumen.modulos}</span></span>} href={`${base}?panel=sede`} clave={HOJA("sede")} />
          )}
          {persona.rol === "contador" ? (
            <li data-fila="" className="px-4 py-2">
              <form action={guardarNomina} className="flex min-h-10 flex-wrap items-center gap-3">
                <input type="hidden" name="persona" value={persona.id} />
                <input type="hidden" name="nombre" value={persona.nombre} />
                <span className="flex flex-1 items-center gap-1.5 font-medium">
                  <label htmlFor="nomina" className="cursor-pointer">
                    Ve la nómina y los salarios
                  </label>
                  {AYUDA_NOMINA}
                </span>
                <input id="nomina" type="checkbox" role="switch" name="nomina" value="si" defaultChecked={tieneNomina(permisos)} disabled={!puedeTenerNomina(persona.rol)} className="interruptor" />
                <CasillaQueGuarda id="nomina">
                  <Button type="submit" variant="outline" size="sm">
                    Guardar
                  </Button>
                </CasillaQueGuarda>
              </form>
            </li>
          ) : (
            <FilaDeLectura nombre="Nómina" valor={persona.rol === "dueno" ? "La ve y la autoriza" : "No la ve"} ayuda={AYUDA_NOMINA} />
          )}
          <FilaCambiar nombre="Correo" valor={persona.correo} href={`${base}?panel=datos`} clave={HOJA("datos")} />
          <li data-fila="">
            <EnlaceAPanel href={`${base}?panel=puede`} clave={HOJA("puede")} className="flex min-h-12 items-center gap-3 px-4 py-2 font-medium hover:bg-accent focus-visible:-outline-offset-2">
              <span className="flex-1">Lo que puede y lo que no</span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            </EnlaceAPanel>
          </li>
        </ul>
      </section>

      {unicaDuena ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock aria-hidden="true" className="size-4 shrink-0" />
          Eres la única dueña
          <AyudaAlTocar titulo="Eres la única dueña">
            <p>No puedes quitarte el acceso, eliminarte ni cambiar tu rol. Para hacerlo, primero nombra a otra persona como dueña.</p>
          </AyudaAlTocar>
        </div>
      ) : persona.esTu ? (
        // Con otra dueña activa: quitarse el acceso a sí misma la dejaría fuera sin poder deshacerlo. Lo hace la otra dueña [S].
        <p className="text-sm text-muted-foreground">Para quitarte el acceso o eliminarte, pídeselo a la otra dueña desde su sesión.</p>
      ) : !persona.activo ? (
        <div className="flex flex-wrap items-center gap-2">
          <form action={devolverElAcceso}>
            <input type="hidden" name="persona" value={persona.id} />
            <Button id="devolver-acceso" type="submit">
              Devolver el acceso
            </Button>
          </form>
          {puedeEliminar ? (
            <EnlaceAPanel href={`${base}?panel=eliminar`} clave={HOJA("eliminar")} className={buttonVariants({ variant: "outline", className: "gap-2 border-destructive-border text-destructive" })}>
              <Trash2 aria-hidden="true" />
              Eliminar
            </EnlaceAPanel>
          ) : null}
          <AyudaAlTocar titulo="Sin acceso">
            <p>{persona.nombre} ya no puede entrar. Lo que hizo sigue en la bitácora. Puedes devolverle el acceso cuando quieras.</p>
            <p className="text-muted-foreground">«Eliminar» la saca de la lista.</p>
          </AyudaAlTocar>
        </div>
      ) : pendiente ? (
        <div className="flex flex-wrap items-start gap-2">
          <CopiarEnlace persona={persona.id} texto="Copiar un enlace nuevo" principal />
          <form action={eliminarLaInvitacion}>
            <input type="hidden" name="persona" value={persona.id} />
            <Button type="submit" variant="outline" className="border-destructive-border text-destructive">
              Eliminar la invitación
            </Button>
          </form>
          <AyudaAlTocar titulo="La invitación">
            <p>Copia un enlace nuevo y mándaselo por WhatsApp. El anterior deja de servir.</p>
          </AyudaAlTocar>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {esRolMirable(persona.rol) ? (
            <form action="/accesos/vista" method="post" className="basis-full sm:basis-auto">
              <input type="hidden" name="que" value="entrar" />
              <input type="hidden" name="usuario" value={persona.id} />
              <Button type="submit" variant="outline" className="min-h-11 gap-2 md:min-h-9">
                <Eye aria-hidden="true" />
                Ver como esta persona
              </Button>
            </form>
          ) : null}
          <form action={quitarElAcceso}>
            <input type="hidden" name="persona" value={persona.id} />
            <Button type="submit" variant="outline" className="min-h-11 border-destructive-border text-destructive md:min-h-9">
              Quitar el acceso
            </Button>
          </form>
          <EnlaceAPanel href={`${base}?panel=mas`} clave={HOJA("mas")} className={buttonVariants({ variant: "ghost", className: "min-h-11 gap-2 text-primary md:min-h-9" })}>
            Más
          </EnlaceAPanel>
          {ayudaQuitar}
        </div>
      )}

      {cambiaRol ? <HojaRol persona={persona} sedes={sedes} pedida={pedida} base={base} error={error} /> : null}
      <HojaDatos persona={persona} nombre={textoDe(parametros.nombre)} correo={textoDe(parametros.correo)} pedida={pedida} base={base} error={error} />
      <HojaPuede persona={persona} pedida={pedida} base={base} />
      {persona.activo && !pendiente && !persona.esTu ? <HojaMas persona={persona} puedeEliminar={puedeEliminar} pedida={pedida} base={base} /> : null}
      {puedeEliminar ? <HojaEliminar persona={persona} pedida={pedida} base={base} error={error} /> : null}
      {pedida === "sede" ? <HojaPorSede persona={persona} permisos={permisos} sedes={sedes} base={base} error={error} /> : null}
    </>
  );
}

export default function Ficha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto filas={6} />}>
      <Contenido params={params} searchParams={searchParams} />
    </Suspense>
  );
}
