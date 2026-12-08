// Controles de la maqueta y dibujo. Lo de aquí no es producto: el selector de rol, de vista, de color, la tira de
// estados y el lado a lado.
"use strict";

const ORDEN_VISTAS = () => Object.keys(VISTAS);

// ¿Puede el rol elegido abrir esta vista? (las que no, muestran «sin permiso»).
const puedeVer = (v, rol = Q.rol) => v.meta || !v.roles || v.roles.includes(rol) || (v.porRol && v.porRol[rol]);
function controles() {
  const vista = infoVista(Q.v);
  const opcionesVista = ORDEN_VISTAS().map((k) => `<option value="${k}" ${k === Q.v ? "selected" : ""}>${esc(VISTAS[k].nombre)}${puedeVer(VISTAS[k]) ? "" : " (sin permiso)"}</option>`).join("");
  const boton = (clave, valor, texto) => `<button type="button" class="mq-b" aria-pressed="${Q[clave] === valor}" data-q="${clave}" data-val="${valor}">${texto}</button>`;
  const actual = Q.rol === "colaborador" ? "colaborador:" + Q.yo : Q.rol;
  const roles = [["dueno", "Dueña · Cecilia"], ["contador", "Contador · Hernán"], ["auxiliar", "Auxiliar contable · Natalia"],
    ...Object.entries(DATOS.colaboradores).map(([k, c]) => [`colaborador:${k}`, `Colaborador · ${c.corto} (${c.nombreSede})`])]
    .map(([k, n]) => `<option value="${k}" ${k === actual ? "selected" : ""}>${esc(n)}</option>`).join("");
  return `<div class="mq" role="region" aria-label="Controles de la maqueta">
    <strong>Maqueta · los cuatro roles</strong>
    <label>Rol <select data-sel="rol">${roles}</select></label>
    <label>Pantalla <select data-sel="v">${opcionesVista}</select></label>
    <span class="mq-grupo" role="group" aria-label="Dispositivo">${boton("d", "telefono", "Teléfono")}${boton("d", "escritorio", "Escritorio")}</span>
    <span class="mq-grupo" role="group" aria-label="Color">${boton("c", "c", "Color actual (C)")}${boton("c", "p", "Propuesta")}</span>
    <button type="button" class="mq-b" aria-pressed="${Q.cmp}" data-cmp="1">Lado a lado</button>
  </div>
  ${vista && vista.estados ? `<div class="mq-tira" role="region" aria-label="Estados de esta pantalla">
    <span>Estado:</span>${vista.estados.map((e) => `<button type="button" class="mq-b" aria-pressed="${Q.e === e}" data-q="e" data-val="${e}">${NOMBRE_ESTADO[e] || e}</button>`).join("")}
    ${vista.variantes ? `<span style="margin-left:8px">Variante:</span>${vista.variantes.map(([k, n]) => {
      const clave = vista.varEs || "va"; const actual = Q[clave] || vista.variantes[0][0];
      return `<button type="button" class="mq-b" aria-pressed="${actual === k}" data-q="${clave}" data-val="${k}">${esc(n)}</button>`; }).join("")}` : ""}
    ${vista.nota ? `<span class="mq-nota">${vista.nota}</span>` : ""}
  </div>` : ""}`;
}

function cambiar(clave, valor) {
  const p = new URLSearchParams(location.hash.slice(1));
  p.set(clave, valor);
  if (clave === "rol") {
    const [rol, persona] = valor.split(":");
    p.set("rol", rol); if (persona) p.set("yo", persona); else p.delete("yo");
    ["e", "va", "s", "m", "p", "mq", "aj"].forEach((k) => p.delete(k));
  }
  if (clave === "v") { p.delete("e"); p.delete("va"); p.delete("mq"); p.delete("aj"); }
  if (clave === "va" || clave === "s" || clave === "p") p.delete("e");
  ["menu", "ira"].forEach((k) => p.delete(k));
  location.hash = p.toString();
}

function pantalla(color) {
  const vista = VISTAS[Q.v] || VISTAS.inicio;
  const guardado = Q.c; Q.c = color;
  let html;
  if (vista.meta) html = vista.fn();
  else if (vista.porRol && vista.porRol[Q.rol]) html = vista.porRol[Q.rol]();
  else if (!puedeVer(vista)) html = vista.sinPermiso ? vista.sinPermiso() : marco(sinPermiso(vista.nombre.split(" · ")[0], `Esta pantalla no es de tu rol (${NOMBRE_ROL[Q.rol].toLowerCase()}).`), { titulo: vista.nombre.split(" · ")[0] });
  else html = vista.fn();
  Q.c = guardado;
  if (vista.meta) return html;
  return `<div class="marco-disp ${Q.d}" data-color="${color}">${html}${Q.d === "telefono" ? '<div class="pliegue" aria-hidden="true"><span>Fin del primer pantallazo (844 px)</span></div>' : '<div class="pliegue" aria-hidden="true"><span>Fin del primer pantallazo (900 px)</span></div>'}</div>`;
}

function dibujar() {
  leer();
  document.body.classList.toggle("limpio", Q.limpio);
  const vista = VISTAS[Q.v] || VISTAS.inicio;
  if (vista.pagina) document.body.classList.add("con-pagina"); else document.body.classList.remove("con-pagina");
  let escena;
  if (Q.cmp && !vista.meta) {
    escena = `<div class="escena comparar${Q.d === "escritorio" ? " escala" : ""}">
      <div class="columna-cmp" role="region" aria-label="Color actual (C)"><p>Color actual (C)</p>${pantalla("c").replace(/<main /g, '<div role="presentation" ').replace(/<\/main>/g, "</div>").replace(/ id="[^"]*"/g, "").replace(/aria-labelledby="[^"]*"/g, "")}</div>
      <div class="columna-cmp" role="region" aria-label="Propuesta de color"><p>Propuesta</p>${pantalla("p").replace(/<main /g, '<div role="presentation" ').replace(/<\/main>/g, "</div>").replace(/ id="[^"]*"/g, "").replace(/aria-labelledby="[^"]*"/g, "")}</div></div>`;
    escena = `<main id="principal" aria-label="Comparación de color">${escena}</main>`;
  } else {
    escena = `<div class="escena">${pantalla(Q.c)}</div>`;
  }
  $("#raiz").innerHTML = controles() + escena;
  document.title = `${(VISTAS[Q.v] || {}).nombre || "Maqueta"} · Maqueta de los cuatro roles`;
}

document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-q]");
  if (b) { cambiar(b.dataset.q, b.dataset.val); return; }
  const c = ev.target.closest("[data-cmp]");
  if (c) { cambiar("cmp", Q.cmp ? "0" : "1"); }
});
document.addEventListener("change", (ev) => {
  const s = ev.target.closest("[data-sel]");
  if (s) cambiar(s.dataset.sel, s.value);
});
document.addEventListener("keydown", (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); cambiar("ira", "1"); }
  if (ev.key === "Escape" && (Q.ira || Q.menu || Q.aj || Q.mq)) { const p = new URLSearchParams(location.hash.slice(1)); ["ira", "menu", "aj", "mq"].forEach((k) => p.delete(k)); location.hash = p.toString(); }
});
// Avisos para lectores de pantalla (copiar un enlace, guardar una casilla): una región cortés fuera de la escena.
function avisar(texto) { const v = document.getElementById("voz"); if (!v || !texto) return; v.textContent = ""; setTimeout(() => { v.textContent = texto; }, 50); setTimeout(() => { v.textContent = ""; }, 4000); }
// El foco después de cada cambio (hallazgo 1 de la revisión independiente; el producto debe hacer lo mismo): al abrir un
// panel, a su primer elemento; al cerrarlo, al botón que lo abrió; al cambiar de pantalla, al título.
let antes = {};
addEventListener("hashchange", () => {
  const prev = { ...antes };
  dibujar();
  antes = { aj: Q.aj, mq: Q.mq, menu: Q.menu, v: Q.v };
  const enfocar = (el) => { if (el) { el.focus({ preventScroll: el.tagName === "H1" ? false : true }); return true; } return false; };
  const q = document.getElementById("ira-q"); if (q) { q.focus(); return; }
  if (Q.aj && enfocar(document.querySelector(Q.menu ? ".cajon .ajustes a" : ".barra:not(.en-cajon) .ajustes a"))) return;
  if (Q.mq && enfocar(document.querySelector("#mes-panel button:not([aria-disabled])"))) return;
  if (prev.aj && !Q.aj && enfocar(document.querySelector(Q.menu ? ".cajon [aria-controls^=ajustes]" : ".barra:not(.en-cajon) [aria-controls^=ajustes]"))) return;
  if (prev.mq && !Q.mq && prev.v === Q.v && enfocar(document.querySelector(`[data-grupo="${prev.mq}"]`) || document.querySelector(".meses-t button.mes[aria-pressed=true]"))) return;
  if (Q.menu && enfocar(document.querySelector(".cajon a"))) return;
  if (prev.menu && !Q.menu && enfocar(document.querySelector(".btn-menu"))) return;
  const h1 = document.querySelector("main h1"); if (h1) { h1.setAttribute("tabindex", "-1"); enfocar(h1); }
});
// El cajón es modal: Tab no sale de él.
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Tab" || !Q.menu) return;
  const caj = document.querySelector(".cajon"); if (!caj) return;
  const f = [...caj.querySelectorAll("a, button")]; if (!f.length) return;
  if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
  else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
});
dibujar();
