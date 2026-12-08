// El Chromium de Playwright con el que se toman capturas, el manual y los videos (encargo del 01/12/2026, A230).
// Sin pantalla, en Linux, Chromium ajusta la letra a la rejilla de píxeles y redondea el avance de cada letra a un
// píxel entero: la «t» y la «f» de Figtree (6,2 px) salen con 7 y dejan un espacio de más («oct ubre», «World
// Of fice»). La aplicación no lo tiene; un navegador de verdad ubica las letras con fracciones. Remotion ya lanza
// su Chrome así (videos/montaje).
import { chromium, type Browser, type LaunchOptions } from "@playwright/test";

export const ARGUMENTOS_DE_LA_LETRA = ["--font-render-hinting=none"];

export function lanzarNavegador(opciones: LaunchOptions = {}): Promise<Browser> {
  return chromium.launch({ ...opciones, args: [...ARGUMENTOS_DE_LA_LETRA, ...(opciones.args ?? [])] });
}
