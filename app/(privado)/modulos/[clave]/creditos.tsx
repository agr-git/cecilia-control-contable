// R32 · Los créditos bancarios, en «Por revisar» de Conciliación bancaria: cada crédito dado de alta y, para quien
// aprueba Conciliación en todas las sedes, el formulario para dar de alta otro. Lo que pasó con el desembolso y cada
// cuota (el saldo, lo que cobró el banco, la cuota recalculada y la diferencia) está en el reporte «Créditos».
// R57 (maqueta 86-modulos.js, lado «después»): una fila «Créditos bancarios» con su «?» y su número; la lista y «Dar de
// alta un crédito», en su panel (llega cerrado en el HTML y se abre también con ?panel=creditos).
import type { SupabaseClient } from "@supabase/supabase-js";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { BotonDePanel, Panel } from "@/components/panel";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { porcentaje } from "@/motores/conciliacion/credito";
import { fechaLarga } from "@/nucleo/calendario";
import { pesos } from "@/nucleo/palabras";
import { darDeAltaUnCredito } from "../../_ciclo/acciones";

export async function CreditosDeConciliacion({ cliente, nombreDeSede, daDeAlta, abierto, cerrar }: { cliente: SupabaseClient; nombreDeSede: Map<string, string>; daDeAlta: boolean; abierto: boolean; cerrar: string }) {
  const [{ data: creditos }, { data: terceros }, { data: banco }] = await Promise.all([
    cliente.from("creditos").select("id, numero, banco, sede_id, valor_centavos, tasa_mensual, plazo, desembolso").order("desembolso").limit(200),
    cliente.from("catalogo_wo").select("codigo, nombre").eq("tipo", "tercero").limit(2000),
    // El banco de las notas bancarias (parámetro tercero.banco), para no escribirlo cada vez.
    cliente.from("parametros").select("valor").eq("clave", "tercero.banco").order("vigente_desde", { ascending: false }).limit(1),
  ]);
  const bancoPorOmision = String(banco?.[0]?.valor ?? "");
  const lista = creditos ?? [];
  if (lista.length === 0 && !daDeAlta) return null;
  const nombreDe = new Map((terceros ?? []).map((t) => [String(t.codigo), String(t.nombre)]));
  return (
    <section aria-label="Créditos bancarios" className="flex flex-col">
      <ul className="flex flex-col rounded-xl border border-border bg-card">
        <li data-fila="" className="flex items-center gap-1 pr-2">
          <BotonDePanel panel="creditos" className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-x-3 px-4 py-2 text-left hover:bg-accent focus-visible:-outline-offset-2">
            <span className="min-w-0 flex-1 font-medium">Créditos bancarios</span>{" "}
            <b className="cifra shrink-0 font-semibold">{lista.length}</b>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </BotonDePanel>
          <AyudaAlTocar titulo="Créditos bancarios">
            <p>{EXPLICACION}</p>
          </AyudaAlTocar>
        </li>
      </ul>
      <Panel key={abierto ? "creditos-abierto" : "creditos"} id="creditos" abierto={abierto} cerrar={cerrar} titulo="Créditos bancarios" subtitulo={lista.length === 1 ? "1 crédito" : `${lista.length} créditos`} cuerpoEnfocable>
      {lista.length > 0 ? (
        <ul aria-label="Créditos bancarios" className="flex flex-col divide-y divide-border">
          {lista.map((c) => (
            <li key={String(c.id)} className="flex flex-col gap-0.5 px-1 py-3 text-sm">
              <span className="font-medium" translate="no">Crédito {String(c.numero)}</span>
              <span className="text-xs text-muted-foreground">
                {[nombreDe.get(String(c.banco)) ?? `NIT ${String(c.banco)}`, nombreDeSede.get(String(c.sede_id)) ?? "", `desembolsado el ${fechaLarga(String(c.desembolso).slice(0, 10))}`].filter((t) => t !== "").join(" · ")}
              </span>
              <span className="cifra">
                {pesos(BigInt(String(c.valor_centavos)))} · {Number(c.plazo)} cuotas al {porcentaje(String(c.tasa_mensual))} mes vencido
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Todavía no hay créditos dados de alta.</p>
      )}
      {daDeAlta ? (
        <details className="group rounded-lg border border-border p-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium md:min-h-0 [&::-webkit-details-marker]:hidden">
            Dar de alta un crédito
            <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <form action={darDeAltaUnCredito} className="mt-4 flex flex-col gap-4">
            <input type="hidden" name="volver" value="/modulos/conciliacion?pestana=revisar" />
            <div className="flex flex-col gap-1">
              <Label htmlFor="credito-numero">Número del crédito</Label>
              <Input id="credito-numero" name="numero" required autoComplete="off" spellCheck={false} placeholder="CR-0000-0000…" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="credito-banco">NIT del banco</Label>
              <Input id="credito-banco" name="banco" required inputMode="numeric" autoComplete="off" defaultValue={bancoPorOmision} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="credito-sede">Sede cuya cuenta lo recibió</Label>
              <NativeSelect id="credito-sede" name="sede" required>
                {[...nombreDeSede].map(([id, nombre]) => (
                  <NativeSelectOption key={id} value={id}>
                    {nombre}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="credito-valor">Valor desembolsado, en pesos</Label>
              <Input id="credito-valor" name="valor" required inputMode="numeric" autoComplete="off" placeholder="60.000.000…" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="credito-tasa">Tasa mensual vencida, en %</Label>
              <Input id="credito-tasa" name="tasa" required inputMode="decimal" autoComplete="off" placeholder="1,45…" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="credito-plazo">Número de cuotas</Label>
              <Input id="credito-plazo" name="plazo" required inputMode="numeric" autoComplete="off" placeholder="36…" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="credito-desembolso">Fecha del desembolso</Label>
              <Input id="credito-desembolso" name="desembolso" type="date" required />
            </div>
            <p className="text-xs text-muted-foreground">
              Solo cuota fija (sistema francés). Después carga la tabla de amortización del banco en «Fuentes», con el número del crédito en el nombre del archivo.
            </p>
            <div>
              <Button type="submit">Dar de alta el crédito</Button>
            </div>
          </form>
        </details>
      ) : null}
      </Panel>
    </section>
  );
}

const EXPLICACION = "Con el alta y la tabla del banco, la plataforma propone la nota del desembolso y la de cada cuota, cruzadas con el extracto, y recalcula la cuota con la tasa del alta: si el banco cobró distinto en más de $ 1, lo ves en «Créditos» y en «Necesita atención».";
