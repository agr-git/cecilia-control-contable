"use client";

import { useEffect } from "react";

// R34 (revisión de interfaz): el conteo de la sede es un formulario largo, en el teléfono. Dos cosas para no perderlo:
// · mientras se escribe, lo escrito queda en el navegador (sessionStorage, solo esta pestaña); si el servidor lo rechaza
//   y la pantalla vuelve con un error, los campos vuelven llenos. Si la pantalla se abre sin error, el borrador se
//   descarta: lo guardado ya está en la plataforma.
// · con algo escrito y sin guardar, salir (un enlace de la pantalla o de la barra, recargar o cerrar) pide confirmar.
// Sin JavaScript no hay nada de esto: el formulario funciona igual.
export const AVISO_AL_SALIR = "Tienes un conteo sin guardar. ¿Salir sin guardarlo?";

export function BorradorDelConteo({ formulario, clave, restaurar }: { formulario: string; clave: string; restaurar: boolean }) {
  useEffect(() => {
    const forma = document.getElementById(formulario);
    if (!(forma instanceof HTMLFormElement)) return;
    const llave = `conteo:${clave}`;
    const campos = (): HTMLInputElement[] => [...forma.querySelectorAll<HTMLInputElement>('input[name^="cantidad-"], input[name="fecha"]')];
    let escrito = false;
    let enviando = false;

    const restaurarBorrador = (): void => {
      try {
        const guardado = JSON.parse(sessionStorage.getItem(llave) ?? "{}") as Record<string, unknown>;
        for (const campo of campos()) {
          const valor = guardado[campo.name];
          if (typeof valor === "string" && valor !== "") campo.value = valor;
        }
        escrito = campos().some((c) => c.name !== "fecha" && c.value.trim() !== "");
      } catch {
        // Un borrador ilegible no se restaura.
      }
    };
    if (restaurar) restaurarBorrador();
    else sessionStorage.removeItem(llave);

    const alEscribir = (): void => {
      const valores: Record<string, string> = {};
      for (const campo of campos()) if (campo.value.trim() !== "") valores[campo.name] = campo.value;
      escrito = Object.keys(valores).some((nombre) => nombre !== "fecha");
      try {
        sessionStorage.setItem(llave, JSON.stringify(valores));
      } catch {
        // Sin espacio en el navegador: el formulario sigue igual, sin borrador.
      }
    };
    const alEnviar = (): void => {
      enviando = true;
    };
    // React vacía el formulario al terminar la acción; si el servidor lo devolvió con un error, se vuelve a llenar.
    const alVaciar = (): void => {
      window.setTimeout(() => {
        enviando = false;
        restaurarBorrador();
      }, 0);
    };
    const antesDeSalir = (evento: BeforeUnloadEvent): void => {
      if (escrito && !enviando) evento.preventDefault();
    };
    // Los enlaces de Next navegan sin recargar (no hay beforeunload): se confirma al tocar uno.
    const alTocar = (evento: MouseEvent): void => {
      if (!escrito || enviando || evento.defaultPrevented) return;
      const enlace = evento.target instanceof Element ? evento.target.closest("a[href]") : null;
      if (!enlace || enlace.getAttribute("target") === "_blank") return;
      if (!window.confirm(AVISO_AL_SALIR)) {
        evento.preventDefault();
        evento.stopPropagation();
      }
    };
    forma.addEventListener("input", alEscribir);
    forma.addEventListener("submit", alEnviar);
    forma.addEventListener("reset", alVaciar);
    window.addEventListener("beforeunload", antesDeSalir);
    document.addEventListener("click", alTocar, true);
    return () => {
      forma.removeEventListener("input", alEscribir);
      forma.removeEventListener("submit", alEnviar);
      forma.removeEventListener("reset", alVaciar);
      window.removeEventListener("beforeunload", antesDeSalir);
      document.removeEventListener("click", alTocar, true);
    };
  }, [formulario, clave, restaurar]);
  return null;
}
