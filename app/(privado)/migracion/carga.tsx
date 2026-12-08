"use client";

// R42 · El formulario «Cargar al histórico» y su avance. Sin JavaScript el formulario se envía igual (la acción hace todo
// en el servidor); con JavaScript, mientras la acción guarda los lotes, la pantalla pregunta cada segundo cuántos
// documentos hay en el histórico y dice cuántos van.
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cargarAlHistorico } from "./acciones";

const miles = (n: number): string => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

function Avance({ alEmpezar }: { alEmpezar: number }) {
  const { pending } = useFormStatus();
  const [van, setVan] = useState<number | null>(null);
  useEffect(() => {
    if (!pending) return;
    let vivo = true;
    const preguntar = async (): Promise<void> => {
      try {
        const r = await fetch("/api/migracion/avance", { cache: "no-store" });
        const { documentos } = (await r.json()) as { documentos: number | null };
        if (vivo && typeof documentos === "number") setVan(Math.max(0, documentos - alEmpezar));
      } catch {
        // Sin respuesta se sigue esperando: la carga no depende de esto.
      }
    };
    const reloj = setInterval(() => void preguntar(), 1000);
    return () => {
      vivo = false;
      clearInterval(reloj);
      setVan(null);
    };
  }, [pending, alEmpezar]);
  // La región viva queda siempre montada: una que nace con su texto casi nunca se anuncia.
  return (
    <p role="status" aria-live="polite" className="text-sm text-muted-foreground empty:hidden">
      {!pending
        ? ""
        : van === null || van === 0
          ? "Cargando: se lee el archivo entero y se revisa cada documento antes de guardar nada. No cierres esta página hasta que termine."
          : `Cargando: van ${miles(van)} ${van === 1 ? "documento nuevo" : "documentos nuevos"} en el histórico, por lotes de 250. No cierres esta página hasta que termine.`}
    </p>
  );
}

export function CargaDelHistorico({ alEmpezar }: { alEmpezar: number }) {
  return (
    <form action={cargarAlHistorico} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-end">
        <div className="flex flex-col gap-1">
          <Label htmlFor="tipo-de-exportacion">Qué archivo es</Label>
          <NativeSelect id="tipo-de-exportacion" name="tipo" defaultValue="historico_movimiento">
            <NativeSelectOption value="historico_movimiento">Movimiento contable</NativeSelectOption>
            <NativeSelectOption value="historico_saldos">Saldos al corte</NativeSelectOption>
            <NativeSelectOption value="historico_partidas_abiertas">Partidas abiertas al corte</NativeSelectOption>
            <NativeSelectOption value="saldos_iniciales_nube">Saldos iniciales de la nube</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="exportacion">Archivo (CSV separado por punto y coma)</Label>
          <Input id="exportacion" name="archivo" type="file" required accept=".csv,text/csv" />
        </div>
        <BotonDeEnvio className="min-h-11 md:min-h-9" enEspera="Cargando…">
          Cargar al histórico
        </BotonDeEnvio>
      </div>
      <Avance alEmpezar={alEmpezar} />
    </form>
  );
}
