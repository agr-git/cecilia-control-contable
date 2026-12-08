// R9: «Modelo de lenguaje», para la dueña (R15: entrada propia de Ajustes, DR-06; antes, una tarjeta al final de Accesos). Muestra si está apagado o activo, de qué proveedor es la llave y
// sus últimos cuatro caracteres, nunca la llave. Desde aquí la pone (y se prueba), lo activa, lo apaga y la quita;
// elige la llave de demostración de la plataforma y cómo se leen las fotos de los soportes.
// R55 · Limpieza visual (maquetas/limpieza/_partes/70-ajustes.js): el estado y el botón a la vista; «La llave y los
// proveedores» y «Cómo se leen las fotos de los soportes», dos filas con su panel. Los paneles llegan en el HTML con los
// formularios de siempre y también se abren por dirección (?panel=llave o fotos; la de antes, ?abrir=llave). La llave
// nunca se muestra: a lo sumo, sus cuatro últimos caracteres.
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { FilaQueAbre } from "@/components/fila-de-lista";
import { EnlaceAPanel, Panel } from "@/components/panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ConfiguracionVisible } from "@/lib/modelo-empresa";
import { COMPATIBLES_CONOCIDOS, MODELOS_SUGERIDOS, NOMBRE_DE_LA_LECTURA, NOMBRE_DEL_PROVEEDOR, llaveEnUnaFila, type HojaDelModelo } from "@/nucleo/modelo-config";
import { activarModelo, elegirLecturaDeFotos, guardarLlaveDelModelo, probarLlaveGuardada, quitarLlaveDelModelo, usarLlaveDeDemostracion } from "./acciones";

const fechaCorta = (iso: string | null): string => (iso ? new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: "America/Bogota" }).format(new Date(iso)) : "");

export function TarjetaDelModelo({ config, lectorLocal, pedida }: { config: ConfiguracionVisible; lectorLocal: boolean; pedida: HojaDelModelo | null }) {
  const conLlave = config.usar_llave_demo || config.tiene_llave;
  const llave = config.usar_llave_demo
    ? `Usa la llave de demostración de la plataforma (${NOMBRE_DEL_PROVEEDOR.anthropic}, ${MODELOS_SUGERIDOS.anthropic}).`
    : config.tiene_llave
      ? `Llave terminada en …${config.llave_final ?? ""}, de ${NOMBRE_DEL_PROVEEDOR[config.proveedor]}${config.nombre_modelo ? `, modelo ${config.nombre_modelo}` : ""}${config.llave_puesta_por ? `. La puso ${config.llave_puesta_por}` : ""}${config.llave_puesta_en ? ` el ${fechaCorta(config.llave_puesta_en)}` : ""}.`
      : "Sin llave.";
  return (
    <>
      <section aria-label="Estado del modelo" className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-border bg-card px-4 py-3.5">
        <p className="flex-[1_1_200px] text-pretty">{config.activo ? "Sugiere cuentas y redacta el resumen. Nunca fija un monto." : "Viene apagado. Nada lo necesita."}</p>
        {config.activo || conLlave ? (
          <form action={activarModelo.bind(null, !config.activo)}>
            <Button type="submit" variant={config.activo ? "outline" : "default"} className="min-h-11 md:min-h-9">
              {config.activo ? "Apagar el modelo" : "Activar el modelo"}
            </Button>
          </form>
        ) : (
          <EnlaceAPanel href="/modelo?panel=llave" clave="llave" className={buttonVariants({ variant: "default", className: "min-h-11 md:min-h-9" })}>
            Poner una llave y activarlo
          </EnlaceAPanel>
        )}
      </section>

      <section aria-label="La llave y la lectura de fotos" className="overflow-hidden rounded-xl border border-border bg-card">
        <ul className="flex flex-col divide-y divide-border">
          <FilaQueAbre panel="llave" nombre="La llave y los proveedores" valor={llaveEnUnaFila(config)} />
          <FilaQueAbre panel="fotos" nombre="Cómo se leen las fotos de los soportes" valor={NOMBRE_DE_LA_LECTURA[config.lectura_fotos].split(",")[0]} />
        </ul>
      </section>

      <Panel id="llave" abierto={pedida === "llave"} cerrar={pedida === "llave" ? "/modelo" : undefined} titulo="La llave y los proveedores" subtitulo={llave}>
        <div className="flex flex-col gap-6">
          <AyudaAlTocar titulo="Qué llave sirve y cómo se guarda" enSitio>
            <p>
              Sirve una llave de Anthropic o de un proveedor compatible con la API de OpenAI. La llave (la clave que te da el proveedor) se prueba antes de guardarla, se guarda
              cifrada y nunca se vuelve a mostrar entera. También puedes usar la llave de demostración de la plataforma.
            </p>
          </AyudaAlTocar>
          <div className="flex flex-wrap gap-2">
            {config.tiene_llave ? (
              <>
                <form action={probarLlaveGuardada}>
                  <Button type="submit" variant="outline">Probar la llave</Button>
                </form>
                <form action={quitarLlaveDelModelo}>
                  <Button type="submit" variant="outline" className="border-destructive-border text-destructive">Quitar la llave</Button>
                </form>
              </>
            ) : null}
            <form action={usarLlaveDeDemostracion.bind(null, !config.usar_llave_demo)}>
              <Button type="submit" variant="outline" className="h-auto min-h-11 md:min-h-9 whitespace-normal text-left">
                {config.usar_llave_demo ? "Dejar la llave de demostración" : "Usar la llave de demostración de la plataforma"}
              </Button>
            </form>
          </div>
          <form action={guardarLlaveDelModelo} className="flex flex-col gap-4" autoComplete="off">
            <fieldset className="flex flex-col gap-4">
              <legend className="text-sm font-medium">{config.tiene_llave ? "Cambiar la llave" : "Poner una llave propia"}</legend>
              <div className="grid gap-4">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="proveedor">Proveedor</Label>
                  <NativeSelect id="proveedor" name="proveedor" defaultValue={config.proveedor}>
                    <NativeSelectOption value="anthropic">{NOMBRE_DEL_PROVEEDOR.anthropic}</NativeSelectOption>
                    <NativeSelectOption value="compatible_openai">{NOMBRE_DEL_PROVEEDOR.compatible_openai}</NativeSelectOption>
                  </NativeSelect>
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="nombre_modelo">Modelo</Label>
                  <Input id="nombre_modelo" name="nombre_modelo" maxLength={120} defaultValue={config.nombre_modelo ?? ""} placeholder={MODELOS_SUGERIDOS.anthropic} />
                  <p className="text-xs text-muted-foreground">Sugerencia de uno barato: {MODELOS_SUGERIDOS.anthropic} en Anthropic. En los compatibles, la de la lista de abajo.</p>
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="direccion">Dirección de la API (solo si es compatible con OpenAI)</Label>
                  <Input id="direccion" name="direccion" type="url" maxLength={300} defaultValue={config.direccion_base ?? ""} placeholder="https://api.openai.com/v1" />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="llave-campo">Llave</Label>
                  <Input id="llave-campo" name="llave" type="password" required minLength={16} maxLength={400} autoComplete="new-password" spellCheck={false} />
                  <p className="text-xs text-muted-foreground">Al guardarla se prueba con una llamada mínima al proveedor. Si no responde, no se guarda ni se activa.</p>
                </div>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer py-3 md:py-1">Proveedores compatibles con la API de OpenAI (sugerencias por precio: verifica el nombre del modelo en tu proveedor)</summary>
                <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
                  {COMPATIBLES_CONOCIDOS.map((p) => (
                    <li key={p.nombre}>
                      {p.nombre}: {p.direccion} · sugerencia: {p.modelo}
                    </li>
                  ))}
                </ul>
              </details>
              <div>
                <Button type="submit">Probar y guardar la llave</Button>
              </div>
            </fieldset>
          </form>
        </div>
      </Panel>

      <Panel id="fotos" variante="corto" abierto={pedida === "fotos"} cerrar={pedida === "fotos" ? "/modelo" : undefined} titulo="Cómo se leen las fotos de los soportes">
        <form action={elegirLecturaDeFotos} className="flex flex-col gap-2">
          <Label htmlFor="lectura_fotos">Leer fotos de soportes</Label>
          <div className="flex flex-wrap items-center gap-2">
            <NativeSelect id="lectura_fotos" name="lectura_fotos" defaultValue={config.lectura_fotos}>
              {(["apagado", "local", "modelo"] as const).map((modo) => (
                <NativeSelectOption key={modo} value={modo}>
                  {NOMBRE_DE_LA_LECTURA[modo]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button type="submit" variant="outline">Guardar</Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Ahora: {NOMBRE_DE_LA_LECTURA[config.lectura_fotos]}. El lector local lee la foto en la plataforma, sin llave ni modelo
            {lectorLocal ? " (disponible en este servidor)" : " (no disponible en este servidor: falta Python o Tesseract)"}. Lo leído queda «Sugerido» hasta que una persona lo confirma.
          </p>
        </form>
      </Panel>
    </>
  );
}
