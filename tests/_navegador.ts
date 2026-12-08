// Un navegador sin JavaScript para los recorridos: pide páginas a la aplicación local, envía formularios con
// sus campos ocultos y sigue las redirecciones con la cookie que recibe. Solo habla con URL_APP.
import { contrasenaDePrueba, correoDe } from "../scripts/_entrar";
export const URL_APP = process.env.URL_APP ?? "";

export const desescapar = (texto: string): string =>
  texto.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// El texto visible de una página, sin etiquetas ni guiones. Los comentarios con que React separa dos textos
// seguidos («Por revisar (<!-- -->41<!-- -->)») se quitan sin dejar espacio, para leer lo que lee la persona.
export const visible = (html: string): string =>
  desescapar(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");

// React parte una página grande en segmentos: deja `<template id="P:xx">` donde va cada uno y lo manda después en
// `<div hidden id="S:xx">`; el navegador los pone en su lugar con un script. Aquí se hace lo mismo, para leer la
// página como la ve la persona (R2: la página de un documento con muchas líneas ya llega partida).
export function ensamblar(html: string): string {
  const segmentos = new Map<string, string>();
  const apertura = /<div hidden="" id="S:([0-9a-z]+)">|<div hidden id="S:([0-9a-z]+)">/g;
  let resto = html;
  for (let m = apertura.exec(html); m; m = apertura.exec(html)) {
    const id = m[1] ?? m[2] ?? "";
    const desde = m.index + m[0].length;
    const etiquetas = /<div\b[^>]*>|<\/div>/g;
    etiquetas.lastIndex = desde;
    let profundidad = 1;
    let hasta = -1;
    for (let t = etiquetas.exec(html); t; t = etiquetas.exec(html)) {
      profundidad += t[0].startsWith("</") ? -1 : 1;
      if (profundidad === 0) {
        hasta = t.index;
        break;
      }
    }
    if (hasta < 0) continue;
    segmentos.set(id, html.slice(desde, hasta));
    resto = resto.replace(html.slice(m.index, hasta + "</div>".length), "");
  }
  // Un límite de Suspense que ya resolvió: $RC("B:x","S:y") cambia su espera por el segmento y.
  const limites = new Map<string, string>();
  for (const m of html.matchAll(/\$RC\("B:([0-9a-z]+)","S:([0-9a-z]+)"\)/g)) limites.set(m[1] ?? "", m[2] ?? "");
  for (let vuelta = 0; vuelta < 20 && /<template id="[PB]:[0-9a-z]+"><\/template>/.test(resto); vuelta += 1) {
    const antes = resto;
    resto = resto.replace(/<template id="B:([0-9a-z]+)"><\/template>[\s\S]*?<!--\/\$-->/g, (todo, id: string) => {
      const segmento = segmentos.get(limites.get(id) ?? "");
      return segmento === undefined ? todo : `${segmento}<!--/$-->`;
    });
    resto = resto.replace(/<template id="P:([0-9a-z]+)"><\/template>/g, (todo, id: string) => segmentos.get(id) ?? todo);
    if (resto === antes) break;
  }
  return resto;
}

export class Navegador {
  private cookies = new Map<string, string>();

  private guardar(respuesta: Response): void {
    for (const cookie of respuesta.headers.getSetCookie()) {
      const [par] = cookie.split(";");
      const corte = par?.indexOf("=") ?? -1;
      if (!par || corte < 1) continue;
      const nombre = par.slice(0, corte);
      const valor = par.slice(corte + 1);
      if (valor === "" || /max-age=0/i.test(cookie)) this.cookies.delete(nombre);
      else this.cookies.set(nombre, valor);
    }
  }

  private encabezados(): Record<string, string> {
    return { cookie: [...this.cookies].map(([n, v]) => `${n}=${v}`).join("; "), origin: URL_APP };
  }

  // Pide una ruta sin seguir redirecciones: devuelve el estado, a dónde manda y el cuerpo.
  async pedir(ruta: string): Promise<{ estado: number; destino: string | null; html: string }> {
    const respuesta = await fetch(new URL(ruta, URL_APP), { headers: this.encabezados(), redirect: "manual" });
    this.guardar(respuesta);
    const destino = respuesta.headers.get("location");
    return { estado: respuesta.status, destino: destino ? new URL(destino, URL_APP).pathname : null, html: ensamblar(await respuesta.text()) };
  }

  // Envía el formulario del botón que contiene `texto`, con sus campos ocultos, como un navegador sin JavaScript.
  // `campos` es lo que la persona llenaría a mano; `contiene` distingue entre varios formularios con el mismo botón.
  // R5: un archivo puede traer su tipo (una foto, «image/png») y su contenido en bytes; sin tipo, va como XML.
  async oprimir(ruta: string, texto: string, campos: [string, string | { archivo: string; contenido: string | Uint8Array; tipo?: string }][] = [], contiene = ""): Promise<{ estado: number; destino: string | null; parametros: URLSearchParams }> {
    const { html } = await this.pedir(ruta);
    // R15: un formulario con `action="/ruta"` (una ruta de la aplicación, no una acción de servidor) se envía allí.
    const encontrado = [...html.matchAll(/<form([^>]*)>([\s\S]*?)<\/form>/g)]
      .map((m) => ({ atributos: m[1] ?? "", formulario: m[2] ?? "" }))
      .find((f) => visible(f.formulario).includes(texto) && desescapar(f.formulario).includes(contiene));
    if (!encontrado) throw new Error(`No hay un botón con «${texto}» en ${ruta}`);
    const { formulario } = encontrado;
    const destinoDelFormulario = /\saction="(\/[^"]*)"/.exec(encontrado.atributos)?.[1];
    const cuerpo = new FormData();
    for (const [nombre, valor] of campos) {
      if (typeof valor === "string") cuerpo.append(nombre, valor);
      else cuerpo.append(nombre, new Blob([typeof valor.contenido === "string" ? valor.contenido : new Uint8Array(valor.contenido)], { type: valor.tipo ?? "text/xml" }), valor.archivo);
    }
    for (const campo of formulario.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
      const nombre = /name="([^"]*)"/.exec(campo[0])?.[1];
      const valor = /value="([^"]*)"/.exec(campo[0])?.[1] ?? "";
      if (nombre) cuerpo.append(desescapar(nombre), desescapar(valor));
    }
    const respuesta = await fetch(new URL(destinoDelFormulario ? desescapar(destinoDelFormulario) : ruta, URL_APP), { method: "POST", headers: this.encabezados(), body: cuerpo, redirect: "manual" });
    this.guardar(respuesta);
    await respuesta.arrayBuffer();
    const destino = respuesta.headers.get("location");
    const completo = destino ? new URL(destino, URL_APP) : null;
    return { estado: respuesta.status, destino: completo?.pathname ?? null, parametros: completo?.searchParams ?? new URLSearchParams() };
  }

  // R22: entra como en la vida real, con el correo y la contraseña de prueba en el formulario de /ingreso (ya no hay
  // botones por persona). `quien` es el nombre de una persona sembrada o un correo. La contraseña sale de DEMO_PASSWORD.
  async ingresar(quien: string, ruta = "/ingreso"): Promise<{ estado: number; destino: string | null; parametros: URLSearchParams }> {
    return this.oprimir(ruta, "Ingresar", [["correo", correoDe(quien)], ["contrasena", contrasenaDePrueba()]]);
  }
}
