"use strict";
// Maqueta «limpieza» de las pantallas de la dueña (30/11/2026). Todo es ficticio: los datos son los de la maqueta
// aprobada el 23/11 (octubre de 2026, «hoy» es el 10 de noviembre), con cifras inventadas que cuadran entre pantallas.
// Los textos del «antes» salen del código de la versión 3; lo que la copia no trae (nucleo/inicio, nucleo/ayuda…) va
// como supuesto y está anotado en 04-nada-se-perdio.md.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Iconos de Lucide (trazos), solo los que se usan.
const IC = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  "list-checks": '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  "file-text": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  "log-out": '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  "chev-r": '<path d="m9 18 6-6-6-6"/>',
  "chev-d": '<path d="m6 9 6 6 6-6"/>',
  "chev-l": '<path d="m15 18-6-6 6-6"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M9 20v-6h6v6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  "calendar-x": '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/><path d="m14 14-4 4"/><path d="m10 14 4 4"/>',
  "circle-check": '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  "circle-dot": '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  "triangle-alert": '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  sparkles: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  "circle-x": '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  "circle-help": '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  "shield-check": '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  sliders: '<path d="M4 6h10"/><path d="M18 6h2"/><circle cx="16" cy="6" r="2"/><path d="M4 12h2"/><path d="M10 12h10"/><circle cx="8" cy="12" r="2"/><path d="M4 18h10"/><path d="M18 18h2"/><circle cx="16" cy="18" r="2"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36z"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  pencil: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  copy: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54z"/>',
};
const ic = (n, c = "") => `<svg class="i${c ? " " + c : ""}" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || ""}</svg>`;
const pesos = (n) => "$ " + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const ICONO_E = { revisar: "circle-dot", atencion: "triangle-alert", sugerido: "sparkles", bien: "circle-check", problema: "calendar-x", transito: "clock" };
const est = (tipo, texto, o = {}) => `<span class="estado ${tipo}${o.quieto ? " quieto" : ""}${o.cls ? " " + o.cls : ""}">${o.icono === null ? "" : ic(o.icono || ICONO_E[tipo])}${texto}</span>`;
const SIN_VALIDAR = "Cálculo sin validar por un contador";

// ---------- Estado de la maqueta ----------
const BASE = () => ({
  rol: "dueno", pantalla: "inicio", sub: null, lado: "despues", disp: "auto", mes: "2026-10", grupoMes: null,
  primera: true, guiaCerrada: false, pasos: {}, autorizado: false, aut: {}, deshacer: null, aviso: null, propuesta: null,
  abiertos: {}, capa: null, cajon: false, cajonAj: false, ajustes: false, _modo: null,
  // Bandeja, Sedes y Ajustes guardan aquí lo suyo (ver sus partes).
  b: {}, s: {}, aj: {},
});
let E = BASE();
const modoReal = () => (E.disp === "tel" || window.innerWidth < 820 ? "tel" : "esc");
const modo = () => E._modo || modoReal();
const abierto = (id, porOmision = false) => (id in E.abiertos ? E.abiertos[id] : porOmision);
// Solo se anima lo que se acaba de abrir, no todo lo que se vuelve a pintar.
const ap = (id) => (E._nuevo === id ? " aparece" : "");

// ---------- Navegación de la dueña (components/marco/navegacion.ts) ----------
const NAV = [
  { t: null, e: [["inicio", "Inicio", "home"]] },
  { t: "Para revisar", e: [["cierre", "Cierre por sede", "list-checks"], ["modulos", "Módulos", "grid"], ["salida", "Por enviar a World Office", "send"], ["bitacora", "Bitácora", "file-text"], ["bandeja", "Bandeja", "inbox"]] },
  { t: null, e: [["ayuda", "Ayuda", "help"]] },
];
const AJUSTES = [
  { t: "Lo que decides tú", e: [["accesos", "Personas y accesos", "users"], ["aprobacion", "Se aprueba solo", "shield-check"], ["sedes", "Sedes", "store"], ["modelo", "Modelo de lenguaje", "sparkles"]] },
  { t: "Para mirar (los mantiene el contador)", e: [["parametros", "Parámetros", "sliders"], ["migracion", "Migración", "database"]] },
];
// Los cuatro roles (decisión 0007): cada uno con su menú, sus Ajustes y su pantalla de inicio.
const E_ = { cierre: ["cierre", "Cierre por sede", "list-checks"], modulos: ["modulos", "Módulos", "grid"], salida: ["salida", "Por enviar a World Office", "send"], bitacora: ["bitacora", "Bitácora", "file-text"], bandeja: ["bandeja", "Bandeja", "inbox"], ayuda: ["ayuda", "Ayuda", "help"] };
const ROL = {
  dueno: { nombre: "Dueña", persona: ["CM", "Cecilia Marulanda", "Dueña"], corto: "Cecilia", casa: "inicio", nav: NAV, ajustes: AJUSTES },
  contador: { nombre: "Contador", persona: ["HO", "Hernán Ospina", "Contador"], corto: "Hernán", casa: "inicio",
    nav: [{ t: null, e: [["inicio", "Inicio", "home"]] }, { t: "Tu trabajo", e: [E_.cierre, ["modulos/nomina", "Nómina", "users"], E_.modulos, E_.bandeja, E_.salida] }, { t: null, e: [E_.bitacora, E_.ayuda] }],
    ajustes: [{ t: "Lo que mantienes tú", e: [["parametros", "Parámetros", "sliders"], ["aprobacion", "Se aprueba solo", "shield-check"], ["migracion", "Migración", "database"]] }] },
  auxiliar: { nombre: "Auxiliar", persona: ["NR", "Natalia Restrepo", "Auxiliar contable"], corto: "Natalia", casa: "tudia",
    nav: [{ t: null, e: [["tudia", "Tu día", "calendar"]] }, { t: "Tu trabajo", e: [E_.bandeja, ["delassedes", "De las sedes", "store"], E_.modulos, E_.salida] }, { t: null, e: [E_.bitacora, E_.ayuda] }], ajustes: [] },
  colaborador: { nombre: "Colaboradora", persona: ["LH", "Luz Dary Henao", "Colaborador de sede · Circunvalar"], corto: "Luz Dary", casa: "misede",
    nav: [{ t: null, e: [["misede", "Mi sede", "store"]] }, { t: "En Circunvalar", e: [["misede/cargaste", "Lo que cargaste", "file-text"], ["modulos/compras", "Compras", "grid"], ["modulos/planeacion", "Planeación de compras", "grid"], ["modulos/inventarios", "Inventarios", "grid"], ["modulos/conciliacion", "Conciliación bancaria", "grid"]] }, { t: null, e: [E_.ayuda] }], ajustes: [] },
};
const rol = () => ROL[E.rol];
const TITULO = { limites: "Lo que la plataforma no hace", documento: "Documento", tudia: "Tu día", delassedes: "De las sedes", misede: "Mi sede" };
[...NAV, ...AJUSTES].forEach((g) => g.e.forEach(([k, n]) => (TITULO[k] = n)));
const esAjuste = (p) => rol().ajustes.some((g) => g.e.some(([k]) => k === p));
const puedeAbrir = (p) => ["limites", "documento"].includes(p) || [...rol().nav, ...rol().ajustes].some((g) => g.e.some(([k]) => k.split("/")[0] === p)) || (E.rol === "dueno" && p === "accesos");
const rutaActual = () => E.pantalla + (E.sub ? "/" + E.sub : "");
const FUERA = ["modulos", "salida", "bitacora", "ayuda", "migracion", "documento"]; // no cambian en esta maqueta

// ---------- Pantallas: cada parte registra { antes(), despues() } ----------
const P = {};
const CAPAS = {};
const ACC = {};
const AY = {}; // textos de cada «?»: { t, h }

const q = (clave) => `<button type="button" class="q" data-a="capa" data-c="ayuda" data-arg="${clave}" aria-label="Qué es esto: ${AY[clave] ? AY[clave].t : ""}">?</button>`;
CAPAS.ayuda = (clave) => ({ t: AY[clave].t, h: AY[clave].h });
CAPAS.salir = () => ({ t: "Salir", h: `<p>En el producto, «Salir» cierra tu sesión. En la maqueta no pasa nada.</p>` });
CAPAS.ira = () => ({
  t: "Ir a una pantalla",
  h: `<div class="con-lupa">${ic("search")}<input class="campo" type="search" data-filtro=".lista-ira a" placeholder="Escribe el nombre" aria-label="Buscar una pantalla"></div>
    <div class="lista-ira">${[...rol().nav, ...rol().ajustes].flatMap((g) => g.e).concat([["limites", "Lo que la plataforma no hace", "ban"]]).map(([k, n, i]) => `<a href="#${k}">${ic(i)}${n}</a>`).join("")}</div>`,
});

function fueraDeLaMaqueta(p) {
  if (p === "documento") return `<h1 class="titulo">Documento</h1><div class="vacio"><b>El documento completo no cambia en esta maqueta.</b>
    <p class="sub">Sigue como está hoy: líneas, historia, comentarios, devolver, descartar y reversar. Lo que más se usa ya está en el panel de la bandeja.</p>
    <a class="btn" href="#bandeja">Volver a la bandeja</a></div>`;
  return `<h1 class="titulo">${TITULO[p]}</h1><div class="vacio"><b>Esta pantalla no cambia en esta maqueta.</b>
    <p class="sub">Sigue como está hoy. La limpieza cubre Inicio, Cierre por sede, Bandeja, Sedes y lo que cuelga de Ajustes.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" href="#inicio">Volver a Inicio</a>${p === "ayuda" ? `<a class="btn" href="#limites">Lo que la plataforma no hace</a>` : ""}</div></div>`;
}
function contenidoDe(p, lado) {
  if (!puedeAbrir(p)) return `<h1 class="titulo">${TITULO[p] || ""}</h1><div class="aviso" style="align-items:flex-start">${ic("lock")}<div class="txt"><p style="font-weight:600">No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.</p><p class="sub">Lo que puedes abrir está en el menú.</p></div></div>`;
  const pant = P[p];
  if (!pant) return FUERA.includes(p) ? fueraDeLaMaqueta(p) : `<h1 class="titulo">${TITULO[p] || "Inicio"}</h1><div class="vacio"><b>Esta pantalla llega en la siguiente parte de la maqueta.</b><a class="btn" href="#inicio">Volver a Inicio</a></div>`;
  return (pant[lado] || pant.despues)();
}

// ---------- Marco: barra, cima, cajón, Ajustes ----------
function teTocaN() { return E.rol !== "dueno" ? 0 : (nomPend().length ? 1 : 0) + (E.propuesta ? 0 : 1); }
function panelAj(flota) {
  return `<div class="panel-aj clara${flota ? " flota" + ap("_aj") : ""}" role="region" aria-label="Ajustes"><p>Ajustes de Restaurantes Cecilia</p>${rol().ajustes.map((g) => `<div><h3>${g.t}</h3><ul>${g.e.map(([k, n, i]) => `<li><a href="#${k}" ${E.pantalla === k ? 'aria-current="page"' : ""}>${ic(i)}${n}</a></li>`).join("")}</ul></div>`).join("")}</div>`;
}
function barraHTML(enCajon) {
  const enAj = esAjuste(E.pantalla);
  const llaves = rol().nav.flatMap((g) => g.e.map((x) => x[0]));
  const activa = E.pantalla === "limites" ? "ayuda" : E.pantalla === "documento" ? "bandeja" : llaves.includes(rutaActual()) ? rutaActual() : E.pantalla;
  const conAj = rol().ajustes.length > 0;
  const n = teTocaN();
  const menu = `<nav class="nav" aria-label="Menú">${rol().nav.map((g) => `<div>${g.t ? `<h2>${g.t}</h2>` : ""}<ul>${g.e.map(([k, nombre, i]) => `<li><a href="#${k}" ${activa === k ? 'aria-current="page"' : ""}>${ic(i)}${nombre}${k === "inicio" && n ? `<span class="cuenta num">${n}<span class="sr"> ${n === 1 ? "decisión te espera" : "decisiones te esperan"}</span></span>` : ""}</a></li>`).join("")}</ul></div>`).join("")}</nav>`;
  const enCajonAj = enCajon && E.cajonAj;
  return `<aside class="barra" ${enCajon ? 'role="dialog" aria-modal="true" aria-label="Menú"' : ""}>
    ${enCajon ? `<button type="button" class="b-barra" style="flex:none;align-self:flex-end" data-a="cerrar">${ic("x")}Cerrar el menú</button>` : ""}
    <a class="marca-e" href="#${rol().casa}"><span class="signo" aria-hidden="true">C</span><span><b>Restaurantes Cecilia</b><small>Datos de prueba</small></span></a>
    ${enCajonAj ? `<button type="button" class="b-barra" style="flex:none;justify-content:flex-start" data-a="cajonAj">${ic("chev-l")}Volver al menú</button>${panelAj(false)}` : menu}
    <div class="pie-barra">${!enCajon && E.ajustes ? panelAj(true) : ""}
      <div class="persona"><span class="ini" aria-hidden="true">${rol().persona[0]}</span><span><b>${rol().persona[1]}</b><small>${rol().persona[2]}</small></span></div>
      <div class="dos">${conAj ? `<button type="button" class="b-barra${enAj || E.ajustes || enCajonAj ? " activo" : ""}" data-a="${enCajon ? "cajonAj" : "ajustes"}" aria-expanded="${enCajon ? E.cajonAj : E.ajustes}">${ic("settings")}Ajustes</button>` : ""}
      <button type="button" class="b-barra" data-a="capa" data-c="salir">${ic("log-out")}Salir</button></div>
    </div></aside>`;
}
function capaHTML() {
  if (E.cajon) return `<div class="capa cajon" data-a="fondo">${barraHTML(true)}</div>`;
  if (!E.capa || !CAPAS[E.capa.c]) return "";
  const c = CAPAS[E.capa.c](E.capa.arg);
  return `<div class="capa ${c.lado ? "lado" : "vent"}" data-a="fondo"><section class="hoja${ap("_capa")}" role="dialog" aria-modal="true" aria-label="${c.t.replace(/<[^>]+>/g, "")}">
    <header><h2>${c.t}${c.sub ? `<span class="mini">${c.sub}</span>` : ""}</h2><button type="button" class="b-x" data-a="cerrar">${ic("x")}Cerrar</button></header>
    <div class="dentro">${c.h}</div>${c.pie ? `<footer>${c.pie}</footer>` : ""}</section></div>`;
}
function marcoHTML() {
  const p = E.pantalla;
  const titulo = TITULO[p] || "Restaurantes Cecilia";
  return `${barraHTML(false)}<div class="cuerpo">
    <header class="cima"><button type="button" class="b-cima b-menu" data-a="cajon" aria-label="Abrir el menú">${ic("menu", "g")}</button>
      <p class="titulo-cima">${esAjuste(p) ? "<span>Ajustes › </span>" : ""}${titulo}</p>
      <button type="button" class="b-cima" data-a="capa" data-c="ira" aria-label="Ir a una pantalla">${ic("search")}<span class="txt">Ir a una pantalla… <span class="tecla">Ctrl K</span></span></button></header>
    <div class="desliza"><main class="contenido" id="contenido" tabindex="-1">${contenidoDe(p, E.lado)}</main></div></div>${capaHTML()}`;
}

// ---------- Selector de meses por trimestre (components/selector-de-meses.tsx): igual en los dos lados ----------
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const CORTOS = ["Ene.", "Feb.", "Mar.", "Abr.", "May.", "Jun.", "Jul.", "Ago.", "Sept.", "Oct.", "Nov.", "Dic."];
const ORDINAL = ["", "Primer", "Segundo", "Tercer", "Cuarto"];
const mesLargo = (m = E.mes) => `${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;
const mesSolo = (m = E.mes) => MESES[Number(m.slice(5)) - 1];
const tipoDeMes = (m = E.mes) => (m === "2026-10" ? "trabajo" : m === "2026-11" ? "curso" : "cerrado");
function mesesHTML() {
  const an = modo() === "esc";
  const boton = (per, nota, apagado, largo) => {
    const i = Number(per.slice(5)) - 1;
    const txt = largo || an ? mayus(MESES[i]) : CORTOS[i];
    if (apagado) return `<span class="mes off" aria-disabled="true">${txt}<span class="sr"> (todavía no empieza)</span></span>`;
    return `<button type="button" class="mes${E.mes === per ? " elegido" : ""}" data-a="mes" data-m="${per}" ${E.mes === per ? 'aria-current="true"' : ""}>${txt}${nota ? `<small>${nota}</small>` : ""}</button>`;
  };
  const grupos = [["2026-T3", "T3", "jul.–sept.", [7, 8, 9]], ["2026-T2", "T2", "abr.–jun.", [4, 5, 6]], ["2026-T1", "T1", "ene.–mar.", [1, 2, 3]], ["2025", "2025", "", []]];
  const grupoDe = (m) => (m.startsWith("2025") ? "2025" : Number(m.slice(5)) >= 10 ? null : `2026-T${Math.ceil(Number(m.slice(5)) / 3)}`);
  const tiene = grupoDe(E.mes);
  const bGrupo = ([clave, corto, meses]) => {
    const es = tiene === clave;
    const txt = es ? CORTOS[Number(E.mes.slice(5)) - 1] + (clave === "2025" ? " 2025" : "") : an && clave !== "2025" ? `${corto} 2026` : corto;
    return `<button type="button" class="mes grupo${es ? " elegido" : ""}" data-a="grupoMes" data-g="${clave}" aria-expanded="${E.grupoMes === clave}"><span>${txt}${meses && !es ? `<small aria-hidden="true">${meses}</small>` : ""}</span>${ic("chev-d", "giro")}</button>`;
  };
  let panel = "";
  if (E.grupoMes) {
    const g = grupos.find((x) => x[0] === E.grupoMes);
    const fila = (anio, ms) => ms.map((n) => boton(`${anio}-${String(n).padStart(2, "0")}`, "", false, true)).join("");
    panel = E.grupoMes === "2025"
      ? `<div class="panel" role="group" aria-label="Meses de 2025, por trimestre"><p>Meses de 2025, por trimestre</p>${[4, 3, 2, 1].map((t) => `<div class="tr"><span aria-hidden="true">T${t}</span><div class="g">${fila(2025, [t * 3 - 2, t * 3 - 1, t * 3])}</div></div>`).join("")}</div>`
      : `<div class="panel" role="group" aria-label="${ORDINAL[Number(g[1][1])]} trimestre de 2026"><p>${ORDINAL[Number(g[1][1])]} trimestre de 2026</p><div class="g">${fila(2026, g[3])}</div></div>`;
  }
  return `<div class="meses" role="group" aria-label="Mes"><span class="rot">Mes</span>
    <div class="g">${boton("2026-10")}${boton("2026-11", "en curso")}${boton("2026-12", "", true)}</div>
    <div class="g gr">${grupos.map(bGrupo).join("")}</div>${panel}</div>`;
}
ACC.mes = (d) => { E.mes = d.m; E.grupoMes = null; };
ACC.grupoMes = (d) => { E.grupoMes = E.grupoMes === d.g ? null : d.g; };

// ---------- Acciones comunes ----------
ACC.plegar = (d) => { E.abiertos[d.id] = !abierto(d.id, d.def === "1"); E._nuevo = d.id; };
ACC.capa = (d) => { E.capa = { c: d.c, arg: d.arg }; E.ajustes = false; E._nuevo = "_capa"; };
ACC.cerrar = () => { E.capa = null; E.cajon = false; E.cajonAj = false; E.ajustes = false; };
ACC.fondo = ACC.cerrar;
ACC.cajon = () => { E.cajon = true; E.cajonAj = false; };
ACC.cajonAj = () => { E.cajonAj = !E.cajonAj; };
ACC.ajustes = () => { E.ajustes = !E.ajustes; E._nuevo = "_aj"; };
ACC.lado = (d) => { E.lado = d.l; E.capa = null; E.aviso = null; };
ACC.disp = (d) => { E.disp = d.v; };
ACC.primera = () => { E.primera = !E.primera; E.guiaCerrada = false; };
ACC.ocultarMq = () => { document.body.classList.add("sin-mq"); };
ACC.verMq = () => { document.body.classList.remove("sin-mq"); };
ACC.reiniciar = () => { const { lado, disp, pantalla, sub, rol: r } = E; E = Object.assign(BASE(), { lado, disp, pantalla, sub, rol: r }); };
document.addEventListener("change", (ev) => {
  if (ev.target.dataset && ev.target.dataset.cambia === "modulo") { location.hash = "#modulos/" + ev.target.value; return; }
  if (ev.target.dataset && ev.target.dataset.cambia === "rol") { const { lado, disp } = E; E = Object.assign(BASE(), { lado, disp, rol: ev.target.value, pantalla: "" }); const casa = "#" + rol().casa; if (location.hash === casa) irA(); else location.hash = casa; }
});
ACC.cerrarAviso = () => { E.aviso = null; };

// ---------- Medición: palabras a la vista y pantallas de teléfono ----------
function contarPalabras(nodo) {
  if (nodo.nodeType === 3) return (nodo.nodeValue.match(/[\p{L}\p{N}]+(?:[.,’'\-–][\p{L}\p{N}]+)*/gu) || []).length;
  if (nodo.nodeType !== 1) return 0;
  const t = nodo.tagName;
  if (t === "svg" || t === "SVG" || t === "SCRIPT" || t === "STYLE" || nodo.hidden || nodo.classList.contains("sr")) return 0;
  if (getComputedStyle(nodo).display === "none") return 0;
  if (t === "SELECT") return contarPalabras(document.createTextNode(nodo.options[nodo.selectedIndex] ? nodo.options[nodo.selectedIndex].text : ""));
  if (t === "INPUT" || t === "TEXTAREA") return contarPalabras(document.createTextNode(nodo.type === "hidden" ? "" : nodo.value || ""));
  let n = 0;
  for (const h of nodo.childNodes) {
    if (t === "DETAILS" && !nodo.open && !(h.nodeType === 1 && h.tagName === "SUMMARY")) continue;
    n += contarPalabras(h);
  }
  return n;
}
const ALTO_UTIL = 700; // alto útil de un teléfono de 390 × 844 px, sin la cima ni las barras del navegador
const medidas = {};
function medir(p, lado, m) {
  if (!P[p] || !P[p][lado]) return null;
  const clave = [p, lado, m, E.primera, E.sub, E.rol, p === "modulos" ? JSON.stringify(E.m || {}) : ""].join("|");
  if (medidas[clave]) return medidas[clave];
  const real = E;
  let html = "";
  E = Object.assign(BASE(), { rol: real.rol, m: real.m, pantalla: p, sub: real.pantalla === p ? real.sub : null, lado, primera: real.primera, _modo: m });
  try { html = P[p][lado](); } finally { E = real; }
  const metro = $("#metro");
  metro.className = "app " + m;
  metro.style.width = m === "tel" ? "390px" : "1112px";
  metro.innerHTML = `<div class="cuerpo"><main class="contenido">${html}</main></div>`;
  const main = metro.firstChild.firstChild;
  const r = { palabras: contarPalabras(main), alto: main.offsetHeight };
  metro.innerHTML = "";
  return (medidas[clave] = r);
}
// Para el informe: todas las pantallas, los dos lados, en teléfono y en escritorio.
window.medirTodo = () => Object.keys(P).map((p) => ["antes", "despues"].map((l) => ["tel", "esc"].map((m) => { const r = medir(p, l, m); return r ? `${p} ${l} ${m}: ${r.palabras} palabras, ${(r.alto / ALTO_UTIL).toFixed(1)} pantallas (${r.alto}px)` : ""; }).join("\n")).join("\n")).join("\n");

function pintarMq() {
  const p = E.pantalla, m = modoReal();
  const ancho = window.innerWidth >= 820;
  const una = (l, nombre) => {
    const pal = medir(p, l, m), tel = medir(p, l, "tel");
    if (!pal) return "";
    return `<span class="cnt${E.lado === l ? " act" : ""}" title="Palabras a la vista sin tocar nada, en el ancho que estás viendo (${m === "tel" ? "teléfono" : "escritorio"}). Pantallas: alto de la pantalla en un teléfono de 390 px, dividido entre ${ALTO_UTIL} px.">${nombre}: <b class="num">${pal.palabras}</b> ${ancho ? "palabras" : "pal."} · <b class="num">${(tel.alto / ALTO_UTIL).toFixed(1).replace(".", ",")}</b> ${ancho ? "pantallas de teléfono" : "pant."}</span>`;
  };
  $("#mq").className = ancho ? "" : "angosta";
  $("#mq").innerHTML = `<label class="mq-rol"><span class="sr">Rol</span><select data-cambia="rol" aria-label="Ver como">${Object.keys(ROL).map((k) => `<option value="${k}" ${E.rol === k ? "selected" : ""}>${ROL[k].nombre}</option>`).join("")}</select></label><div class="seg" role="group" aria-label="Versión de la pantalla"><button type="button" data-a="lado" data-l="antes" aria-pressed="${E.lado === "antes"}">Antes</button><button type="button" data-a="lado" data-l="despues" aria-pressed="${E.lado === "despues"}">Después</button></div>
    ${una("antes", "Antes")}${una("despues", "Después")}
    <span class="empuja">${["inicio", "tudia", "misede"].includes(p) ? `<button type="button" class="mqb" data-a="primera" aria-pressed="${E.primera}">Primera vez</button>` : ""}
    ${ancho ? `<button type="button" class="mqb" data-a="disp" data-v="${E.disp === "tel" ? "auto" : "tel"}" aria-pressed="${E.disp === "tel"}">Ver en teléfono</button>` : ""}
    <button type="button" class="mqb" data-a="reiniciar">Reiniciar</button><button type="button" class="mqb" data-a="ocultarMq">Ocultar</button></span>`;
}

// ---------- Pintar, foco y eventos ----------
const SEL_FOCO = "a[href], button, input, select, textarea, summary";
let abridor = null;
function pintar(o = {}) {
  const app = $("#app");
  const des = $(".desliza", app);
  const y = des ? des.scrollTop : 0;
  const todos = $$(SEL_FOCO, app);
  const i = todos.indexOf(document.activeElement);
  const etiqueta = i >= 0 ? todos[i].tagName : null;
  app.className = "app " + modoReal();
  $("#escena").className = E.disp === "tel" && window.innerWidth >= 820 ? "marco-tel" : "";
  app.innerHTML = marcoHTML();
  const des2 = $(".desliza", app);
  if (des2) des2.scrollTop = o.arriba ? 0 : y;
  pintarMq();
  const capa = $(".capa", app) || $(".panel-aj.flota", app);
  if (o.capaNueva && capa) {
    const primero = $("input, .b-x, a, button", capa);
    if (primero) primero.focus({ preventScroll: true });
  } else if (o.capaCerrada && abridor !== null) {
    const el = $$(SEL_FOCO, app)[abridor];
    if (el) el.focus({ preventScroll: true });
    abridor = null;
  } else if (o.arriba) {
    const main = $("#contenido");
    if (main) main.focus({ preventScroll: true });
  } else if (i >= 0) {
    const el = $$(SEL_FOCO, app)[i];
    if (el && el.tagName === etiqueta) el.focus({ preventScroll: true });
  }
  E._nuevo = null;
  if (o.ancla) {
    const el = $(`[data-ancla="${o.ancla}"]`, app);
    if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.add("pulso"); }
  }
}
const hayCapa = () => Boolean(E.capa || E.cajon || E.ajustes);
function actuar(nombre, datos, el) {
  const antes = hayCapa();
  if (!antes && el) abridor = $$(SEL_FOCO, $("#app")).indexOf(el);
  const r = ACC[nombre] ? ACC[nombre](datos || {}, el) : null;
  const ahora = hayCapa();
  pintar(Object.assign({ capaNueva: ahora && (!antes || nombre === "capa"), capaCerrada: antes && !ahora }, r || {}));
}
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-a]");
  if (!el) {
    // Un toque fuera cierra el panel de Ajustes del escritorio.
    if (E.ajustes && !ev.target.closest(".pie-barra")) actuar("cerrar");
    return;
  }
  if (el.dataset.a === "fondo" && ev.target !== el) return;
  if (el.getAttribute("aria-disabled") === "true") return;
  if (el.tagName !== "A" && el.tagName !== "INPUT" && el.tagName !== "LABEL") ev.preventDefault();
  actuar(el.dataset.a, el.dataset, el);
});
// Buscadores: filtran en el sitio, sin volver a pintar (el foco se queda en el campo).
document.addEventListener("input", (ev) => {
  const c = ev.target;
  if (c.dataset && c.dataset.filtro) {
    const texto = c.value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    const raiz = c.closest(".hoja, main") || document;
    let n = 0;
    $$(c.dataset.filtro, raiz).forEach((x) => {
      const ok = !texto || x.textContent.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(texto);
      x.hidden = !ok;
      if (ok) n += 1;
    });
    $$("[data-grupo-de-filtro]", raiz).forEach((g) => { g.hidden = !$$(c.dataset.filtro, g).some((x) => !x.hidden); });
    const nada = $("[data-sin-resultados]", raiz);
    if (nada) nada.hidden = n > 0;
  }
  if (c.dataset && c.dataset.guarda) ACC[c.dataset.guarda](c.dataset, c);
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && (hayCapa() || E.grupoMes)) { E.grupoMes = null; actuar("cerrar"); return; }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); actuar("capa", { c: "ira" }); return; }
  if (ev.key.toLowerCase() === "m" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !ev.ctrlKey && !ev.metaKey) document.body.classList.toggle("sin-mq");
});
function leerHash() {
  const [p, sub] = (location.hash.replace(/^#/, "") || rol().casa).split("/");
  return { p: TITULO[p] ? p : rol().casa, sub: sub || null };
}
const alLlegar = [];
function irA() {
  const { p, sub } = leerHash();
  const cambio = p !== E.pantalla || sub !== E.sub;
  Object.assign(E, { pantalla: p, sub, capa: null, cajon: false, cajonAj: false, ajustes: false, grupoMes: null });
  if (cambio && !E.guardaAviso) E.aviso = null;
  E.guardaAviso = false;
  alLlegar.forEach((f) => f(p, sub));
  pintar({ arriba: cambio });
}
window.addEventListener("hashchange", irA);
let anchoAntes = 0;
window.addEventListener("resize", () => { if (window.innerWidth !== anchoAntes) { anchoAntes = window.innerWidth; pintar(); } });
