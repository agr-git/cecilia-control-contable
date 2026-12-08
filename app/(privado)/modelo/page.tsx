import { Suspense } from "react";
import type { Metadata } from "next";
import { SinPermiso } from "@/components/sin-permiso";
import { Esqueleto } from "@/components/esqueleto";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { configuracionVisible } from "@/lib/modelo-empresa";
import { sesionDePantalla } from "@/lib/sesion";
import { lectorLocalDisponible } from "@/lib/soportes/lector-local";
import { Ban } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Estado } from "@/components/estado";
import { hojaDelModelo } from "@/nucleo/modelo-config";
import { TarjetaDelModelo } from "./tarjeta";

export const metadata: Metadata = { title: "Modelo de lenguaje" };

// R15 · «Modelo de lenguaje» como entrada propia de Ajustes (DR-06): apagado o activo y un botón; lo demás, plegado.
// R55: el estado en una píldora junto al título y el párrafo en el «?»; la llave y las fotos, en filas con su panel.
async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/modelo");
  if (!pantalla.permitida) return <SinPermiso titulo="Modelo de lenguaje" duena={pantalla.duena} />;
  const parametros = await searchParams;
  const config = await configuracionVisible(pantalla.cliente);
  const pedida = hojaDelModelo({ panel: textoDe(parametros.panel), abrir: textoDe(parametros.abrir) });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Modelo de lenguaje</h1>
          <AyudaAlTocar titulo="Modelo de lenguaje">
            <p>Solo tú lo enciendes o lo apagas. Viene apagado.</p>
            <p>
              Apagado, nada lo necesita: la plataforma sugiere cuentas con reglas y con el historial de lo aprobado, sin modelo, y el resumen de la semana va sin redactar.
            </p>
            <p>
              Si lo activas, sugiere la cuenta de lo que no tiene regla ni historial y redacta el resumen de la semana. Nunca fija un monto, y todo lo que sugiere queda «Sugerido»
              hasta que una persona lo revisa.
            </p>
          </AyudaAlTocar>
        </div>
        <span data-estado-modelo={config.activo ? "activo" : "apagado"}>
          {config.activo ? (
            <Estado tipo="sugerido">Activo</Estado>
          ) : (
            <Estado tipo="transito" icono={Ban}>
              Apagado
            </Estado>
          )}
        </span>
      </div>
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      <TarjetaDelModelo config={config} lectorLocal={lectorLocalDisponible()} pedida={pedida} />
    </>
  );
}

export default function Modelo({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto filas={3} />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
