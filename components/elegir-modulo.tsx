"use client";

import { useRouter } from "next/navigation";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

// R56 · La tira de módulos en el teléfono es una lista desplegable (maqueta 87-modulos-todos.js): al elegir, abre ese
// módulo en su primera pestaña. Sin JavaScript no hace nada: las fichas de la tira siguen en el HTML (en el
// escritorio, en lugar de ella). [S] En el teléfono sin JavaScript se cambia de módulo desde el menú.
export function ElegirModulo({ modulos, actual }: { modulos: readonly { ruta: string; nombre: string }[]; actual: string }) {
  const router = useRouter();
  return (
    <label className="flex min-w-0 flex-1 md:hidden">
      <span className="sr-only">Módulo</span>
      <NativeSelect aria-label="Módulo" defaultValue={actual} onChange={(e) => router.push(e.currentTarget.value)} className="w-full font-semibold">
        {modulos.map((m) => (
          <NativeSelectOption key={m.ruta} value={m.ruta}>
            {m.nombre}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}
