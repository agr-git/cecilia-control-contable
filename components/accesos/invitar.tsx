"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { crearInvitacion, type EstadoDeInvitacion } from "@/app/(privado)/accesos/acciones";
import { LO_QUE_RECIBE, RECIBE_EN_TODAS, ROLES_AL_INVITAR, puedeTenerNomina } from "@/nucleo/personas";
import { MODULOS_DEL_COLABORADOR, NOMBRE_MODULO, NOMBRE_ROL, type Rol } from "@/nucleo/permisos";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { EnlaceListo } from "./enlace-listo";

const OPCION = "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2 has-[:checked]:border-primary";
const FICHA = "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium has-[:checked]:border-primary has-[:checked]:bg-primary/10";

// R15 · Invitar a una persona (DR-07, DR-10): un formulario de una pantalla. Al guardar, el enlace se muestra aquí una
// sola vez (estado de la acción, nunca en la dirección).
export function FormularioDeInvitacion({ sedes, sedeMarcada }: { sedes: { id: string; nombre: string }[]; sedeMarcada: string | null }) {
  const [estado, accion] = useActionState<EstadoDeInvitacion, FormData>(crearInvitacion, { tipo: "inicio" });
  const previos = estado.tipo === "error" ? estado.valores : {};
  const [rol, setRol] = useState<Rol>(typeof previos.rol === "string" ? (previos.rol as Rol) : "colaborador");
  const alerta = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (estado.tipo === "error") alerta.current?.focus();
    if (estado.tipo === "lista") titulo.current?.focus();
  }, [estado]);

  if (estado.tipo === "lista") {
    return (
      <div className="flex max-w-2xl flex-col gap-4">
        <h1 ref={titulo} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">
          Invitación lista
        </h1>
        <div role="status" className="flex items-start gap-3 rounded-xl border border-success-border bg-success px-4 py-3 text-sm">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-foreground" />
          <div>
            <p className="font-medium text-success-foreground">{estado.resumen}</p>
            <p>Copia este enlace y mándaselo por WhatsApp. Vence en 24 horas y sirve una sola vez.</p>
          </div>
        </div>
        <EnlaceListo enlace={estado.enlace} />
        <div className="flex flex-wrap gap-2">
          <Link href="/accesos" className={buttonVariants({ variant: "outline" })}>
            Listo
          </Link>
          <Link href={`/accesos/${estado.id}`} className={buttonVariants({ variant: "ghost" })}>
            Ver su ficha
          </Link>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <p>Al salir de esta pantalla, el enlace ya no se vuelve a mostrar.</p>
          <AyudaAlTocar titulo="Por qué se copia">
            <p>En la versión de prueba los correos terminan en .test y no reciben nada: por eso el enlace se copia.</p>
          </AyudaAlTocar>
        </div>
      </div>
    );
  }

  const error = estado.tipo === "error" ? estado : null;
  const errorEn = (campo: string): string | null => (error?.campo === campo ? error.mensaje : null);
  const sedesPrevias = Array.isArray(previos.sedes) ? previos.sedes : sedeMarcada ? [sedeMarcada] : [];
  const modulosPrevios = Array.isArray(previos.modulos) ? previos.modulos : [...MODULOS_DEL_COLABORADOR];

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">Invitar a una persona</h1>
      {error ? (
        <div ref={alerta} tabIndex={-1} role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm outline-none">
          <CircleX aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div>
            <p className="font-medium">Hay 1 cosa por corregir</p>
            <p>{error.campo ? <a href={`#inv-${error.campo}`} className="underline underline-offset-4">{error.mensaje}</a> : error.mensaje}</p>
          </div>
        </div>
      ) : null}
      <form action={accion} className="flex flex-col gap-5 rounded-xl border border-border bg-card p-4" key={JSON.stringify(previos)}>
        <div className="flex flex-col gap-1">
          <Label htmlFor="inv-nombre">Nombre</Label>
          <Input id="inv-nombre" name="nombre" required minLength={3} maxLength={80} autoComplete="off" defaultValue={String(previos.nombre ?? "")} aria-invalid={errorEn("nombre") ? true : undefined} aria-describedby={errorEn("nombre") ? "inv-nombre-error" : undefined} />
          {errorEn("nombre") ? <p id="inv-nombre-error" className="text-sm text-destructive">{errorEn("nombre")}</p> : null}
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <Label htmlFor="inv-correo">Correo</Label>
            <AyudaAlTocar titulo="Correo">
              <p>En la versión de prueba, solo correos que terminan en .test. No reciben nada: por eso el enlace se copia y se manda por WhatsApp.</p>
            </AyudaAlTocar>
          </div>
          <Input
            id="inv-correo"
            name="correo"
            type="email"
            required
            spellCheck={false}
            autoComplete="off"
            placeholder="nombre@cecilia.test"
            defaultValue={String(previos.correo ?? "")}
            aria-invalid={errorEn("correo") ? true : undefined}
            aria-describedby={errorEn("correo") ? "inv-correo-error" : undefined}
          />
          {errorEn("correo") ? <p id="inv-correo-error" className="text-sm text-destructive">{errorEn("correo")}</p> : null}
        </div>
        <fieldset className="flex flex-col gap-2">
          {/* R55: lo que recibe cada rol, en su «?» (maqueta, 70-ajustes.js), junto a la leyenda y fuera de ella. */}
          <legend className="sr-only">Rol</legend>
          <div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
            <span aria-hidden="true">Rol</span>
            <AyudaAlTocar titulo="Qué recibe cada rol">
              <dl className="flex flex-col gap-2">
                {ROLES_AL_INVITAR.map((r) => (
                  <div key={r}>
                    <dt className="font-medium">{NOMBRE_ROL[r]}</dt>
                    <dd className="text-muted-foreground">{LO_QUE_RECIBE[r]}</dd>
                  </div>
                ))}
              </dl>
              <p>Al colaborador de sede le marcamos los módulos de su rol: desmarca lo que no necesite.</p>
            </AyudaAlTocar>
          </div>
          <div className="flex flex-wrap gap-2">
            {ROLES_AL_INVITAR.map((r) => (
              <label key={r} className={FICHA}>
                <input type="radio" name="rol" value={r} checked={rol === r} onChange={() => setRol(r)} className="size-5 accent-primary" />
                {NOMBRE_ROL[r]}
              </label>
            ))}
          </div>
          {rol === "dueno" ? (
            <p className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning px-3 py-2 text-sm">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
              Otra dueña puede hacer todo lo que haces tú, también quitarte el acceso.
            </p>
          ) : null}
        </fieldset>
        {rol === "colaborador" ? (
          <>
            <fieldset className="flex flex-col gap-2" id="inv-sedes" aria-describedby={errorEn("sedes") ? "inv-sedes-error" : undefined}>
              <legend className="mb-1 text-sm font-medium">Sedes</legend>
              <div className="flex flex-wrap gap-2">
                {sedes.map((s) => (
                  <label key={s.id} className={FICHA}>
                    <input type="checkbox" name="sedes" value={s.id} defaultChecked={sedesPrevias.includes(s.id)} className="size-5 accent-primary" />
                    {s.nombre}
                  </label>
                ))}
              </div>
              {errorEn("sedes") ? <p id="inv-sedes-error" className="text-sm text-destructive">{errorEn("sedes")}</p> : null}
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Módulos</legend>
              <div className="flex flex-wrap gap-2">
                {MODULOS_DEL_COLABORADOR.map((m) => (
                  <label key={m} className={FICHA}>
                    <input type="checkbox" name="modulos" value={m} defaultChecked={modulosPrevios.includes(m)} className="size-5 accent-primary" />
                    {NOMBRE_MODULO[m]}
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Recibe {RECIBE_EN_TODAS[rol]} en todas las sedes. Puedes afinarlo después en su ficha.</p>
        )}
        {puedeTenerNomina(rol) ? (
          <label className={OPCION}>
            <input type="checkbox" name="nomina" value="si" defaultChecked={previos.nomina === "si"} className="mt-1 size-5 accent-primary" />
            <span className="flex flex-col">
              <span className="font-medium">Puede ver la nómina y los salarios</span>
              <span className="text-sm text-muted-foreground">La nómina solo la ven quienes tienen este permiso.</span>
            </span>
          </label>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Enviar />
          <Link href="/accesos" className={buttonVariants({ variant: "outline" })}>
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  );
}

function Enviar() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
      {pending ? "Creando la invitación…" : "Crear la invitación"}
    </Button>
  );
}
