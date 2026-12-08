// R41 · El auxiliar por cuenta de World Office en la pestaña «Fuentes» de Impuestos (fuente de respaldo, D121 [S]): lo
// que se cargó y el formulario para cargar otro. La API no trae las retenciones de una compra causada
// (docs/contrato-wo.md): para cruzar la retención en la fuente y el impuesto al consumo contra lo contabilizado, este
// archivo es lo único que hay. Lo ve quien revisa Impuestos de todas las sedes.
// R58 · Limpio (maqueta 87-modulos-todos.js): una fila con el último cargado y su fecha; en su panel, para qué sirve, los
// últimos tres y el formulario («Cargar otro»). El panel no se llama «cargar» (ese es el de «Cargar un archivo»).
import type { SupabaseClient } from "@supabase/supabase-js";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { FilaQueAbreYParte } from "@/components/fila-de-lista";
import { Panel } from "@/components/panel";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fechaHoraLarga } from "@/nucleo/calendario";
import { cargarAuxiliar } from "./acciones-impuestos";

export async function AuxiliarDeImpuestos({ cliente, mes, abierto, cerrar }: { cliente: SupabaseClient; mes: string; abierto: boolean; cerrar: string }) {
  const { data } = await cliente.from("fuentes").select("id, nombre, cargada_en").eq("modulo", "impuestos").eq("tipo", "auxiliar_cuenta").order("cargada_en", { ascending: false }).limit(3);
  const cargados = data ?? [];
  const ultimo = cargados[0];
  return (
    <section aria-label="Auxiliar por cuenta de World Office" className="flex flex-col">
      <ul className="flex flex-col rounded-xl border border-border bg-card">
        <FilaQueAbreYParte
          panel="auxiliar"
          nombre="Auxiliar por cuenta de World Office"
          detalle={ultimo ? `${String(ultimo.nombre)} · ${fechaHoraLarga(String(ultimo.cargada_en))}` : "Todavía no se ha cargado ninguno."}
          valor={<span className="text-primary">{ultimo ? "Cargar otro" : "Cargar"}</span>}
        />
      </ul>
      <Panel key={abierto ? "auxiliar-abierto" : "auxiliar"} id="auxiliar" abierto={abierto} cerrar={cerrar} titulo="Auxiliar por cuenta de World Office" subtitulo="Toda la empresa">
        <p className="text-muted-foreground">
          Con él, Impuestos cruza la retención en la fuente y el impuesto al consumo contra lo que World Office contabilizó: la API no trae las retenciones de una compra. Es de toda la empresa. Expórtalo en World Office con las cuentas de retención (2365, 2368) y del impuesto al consumo (2460), en CSV separado por punto y coma, con las columnas fecha, tipo_documento, prefijo, numero, tercero_nit, tercero_nombre, cuenta, centro_costo, detalle, debito y credito. El cruce toma el último que se cargó para cada mes de sus fechas.
        </p>
        {cargados.length === 0 ? (
          <p className="text-muted-foreground">Todavía no se ha cargado ninguno.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {cargados.map((f, k) => (
              <li key={String(f.id)} className="break-all">
                {String(f.nombre)} · cargado el {fechaHoraLarga(String(f.cargada_en))}{k === 0 ? " · el último" : ""}
              </li>
            ))}
          </ul>
        )}
        <form action={cargarAuxiliar} className="flex flex-col gap-3">
          <input type="hidden" name="mes" value={mes} />
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor="auxiliar-archivo">{cargados.length === 0 ? "Auxiliar por cuenta (CSV)" : "Otro auxiliar por cuenta (CSV)"}</Label>
            <Input id="auxiliar-archivo" name="archivo" type="file" required accept=".csv,text/csv" />
          </div>
          <BotonDeEnvio className="min-h-11 self-start md:min-h-9" enEspera="Cargando…">
            Cargar el auxiliar
          </BotonDeEnvio>
        </form>
      </Panel>
    </section>
  );
}
