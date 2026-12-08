// Maqueta navegable del rediseño, fase 3 (los cuatro roles). Sin servidor ni dependencias: el estado va en el hash.
// #v=<vista>&d=<telefono|escritorio>&c=<c|p>&rol=<dueno|contador|auxiliar|colaborador>&yo=<persona del colaborador>
//  &e=<estado>&va=<variante>&s=<sede>&p=<persona>&m=<módulo>&mes=<AAAA-MM>&mq=<trimestre o año abierto>&aj=1&cmp=1&limpio=1
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ic = (n, etiqueta) => `<svg class="i" ${etiqueta ? `role="img" aria-label="${esc(etiqueta)}"` : 'aria-hidden="true"'}><use href="#i-${n}"/></svg>`;
const ICONO_ESTADO = { revisar: "circle-dot", atencion: "triangle-alert", sugerido: "sparkles", bien: "circle-check", problema: "calendar-x", transito: "clock" };
const est = ([tipo, texto], quieto = false, icono) => `<span class="estado ${tipo}${quieto ? " quieto" : ""}">${ic(icono || ICONO_ESTADO[tipo])}${esc(texto)}</span>`;
const NOMBRE_ROL = { dueno: "Dueña", contador: "Contador", auxiliar: "Auxiliar contable", colaborador: "Colaborador de sede" };
// Quién entra con cada rol. El colaborador tiene tres personas, una por sede (DATOS.colaboradores).
const PERSONA_ROL = { dueno: "Cecilia Marulanda", contador: "Hernán Ospina", auxiliar: "Natalia Restrepo", colaborador: "Brayan Giraldo" };

let Q = {};
function leer() {
  const p = new URLSearchParams(location.hash.slice(1));
  Q = {
    // La maqueta abre en «Ingresar» (cambio 3 de la fase 3).
    v: p.get("v") || "ingreso", d: p.get("d") || "telefono", c: p.get("c") || "p",
    rol: p.get("rol") || "dueno", yo: p.get("yo") || "", e: p.get("e") || "contenido", va: p.get("va") || "", s: p.get("s") || "",
    p: p.get("p") || "brayan", m: p.get("m") || "", cmp: p.get("cmp") === "1", limpio: p.get("limpio") === "1", menu: p.get("menu") === "1",
    ira: p.get("ira") === "1", mes: p.get("mes") || "", mq: p.get("mq") || "", aj: p.get("aj") === "1",
  };
  if (!DATOS.colaboradores[Q.yo]) Q.yo = "brayan";
  if (!Q.s) Q.s = Q.rol === "colaborador" ? DATOS.colaboradores[Q.yo].sede : "circunvalar";
  if (!Q.m) Q.m = Q.rol === "dueno" || Q.rol === "contador" ? "nomina" : "compras";
  if (Q.e === "mes-cerrado" && !Q.mes) Q.mes = "2026-09";
}
// La persona que entró: nombre, rol y, si es colaborador, su sede.
function yo() {
  if (Q.rol === "colaborador") { const c = DATOS.colaboradores[Q.yo]; return { nombre: c.nombre, corto: c.corto, detalle: `Colaborador de sede · ${c.nombreSede}`, iniciales: c.iniciales }; }
  const n = PERSONA_ROL[Q.rol];
  return { nombre: n, corto: n.split(" ")[0], detalle: NOMBRE_ROL[Q.rol], iniciales: n.split(" ").map((x) => x[0]).join("") };
}
// Enlace que conserva dispositivo, color, rol, persona y mes, y reemplaza lo demás.
function h(cambios = {}) {
  const base = { v: Q.v, d: Q.d, c: Q.c, rol: Q.rol };
  if (Q.rol === "colaborador") base.yo = Q.yo;
  if (Q.mes && Q.mes !== MES_TRABAJO) base.mes = Q.mes;
  if (Q.limpio) base.limpio = "1";
  const todo = { ...base, ...cambios };
  if (!("e" in cambios)) delete todo.e;
  return "#" + new URLSearchParams(Object.entries(todo).filter(([, v]) => v !== "" && v != null)).toString();
}
const ir = (v, extra = {}) => h({ v, ...extra });
// Lo que conserva un enlace que se queda en la misma pantalla (abrir el menú, el diálogo, un trimestre).
const aqui = (extra = {}) => h({ v: Q.v, s: Q.s, p: Q.p, m: Q.m, va: Q.va, e: Q.e === "contenido" ? "" : Q.e, ...extra });

// ---------------------------------------------------------------------------------------------------------------
// Navegación (DR-03, DR-04, DR-15): barra lateral con secciones de 5 entradas o menos; en el teléfono, la misma barra
// en un cajón. Lo administrativo no va en el menú: va en «Ajustes», el engranaje junto al nombre, abajo (DR-15).
function navDe(rol) {
  if (rol === "contador") return [
    { sec: null, items: [["inicio", "Inicio", "layout-grid"]] },
    { sec: "Tu trabajo", items: [["sede", "Cierre por sede", "calendar-check"], ["nomina-c", "Nómina", "banknote"], ["modulo", "Módulos", "layers"], ["bandeja", "Bandeja", "inbox"], ["salida", "Por enviar a World Office", "send"]] },
    { sec: null, items: [["bitacora", "Bitácora", "scroll-text"], ["ayuda", "Ayuda", "life-buoy"]] },
  ];
  if (rol === "auxiliar") return [
    { sec: null, items: [["inicio", "Tu día", "list-ordered"]] },
    { sec: "Tu trabajo", items: [["bandeja", "Bandeja", "inbox"], ["de-sedes", "De las sedes", "store"], ["modulo", "Módulos", "layers"], ["salida", "Por enviar a World Office", "send"]] },
    { sec: null, items: [["bitacora", "Bitácora", "scroll-text"], ["ayuda", "Ayuda", "life-buoy"]] },
  ];
  if (rol === "colaborador") {
    const c = DATOS.colaboradores[Q.yo];
    return [
      { sec: null, items: [["inicio", "Mi sede", "store"]] },
      { sec: `En ${c.nombreSede}`, items: [["cargado", "Lo que cargaste", "history"], ...c.modulos.map((m) => ["modulo-col", DATOS.modulos.find((x) => x[0] === m)[1], m === "compras" ? "receipt" : m === "inventarios" ? "package-check" : "wallet", m])] },
      { sec: null, items: [["ayuda", "Ayuda", "life-buoy"]] },
    ];
  }
  return [
    { sec: null, items: [["inicio", "Inicio", "layout-grid"]] },
    { sec: "Para revisar", items: [["sede", "Cierre por sede", "calendar-check"], ["modulo", "Módulos", "layers"], ["salida", "Por enviar a World Office", "send"], ["bitacora", "Bitácora", "scroll-text"], ["bandeja", "Bandeja", "inbox"]] },
    { sec: null, items: [["ayuda", "Ayuda", "life-buoy"]] },
  ];
}
// Ajustes (el engranaje): solo lo que ese rol administra. La auxiliar y el colaborador no administran nada.
function ajustesDe(rol) {
  if (rol === "dueno") return [
    { sec: "Lo que decides tú", items: [["accesos", "Personas y accesos", "users"], ["aprobacion", "Se aprueba solo", "shield-check"], ["sede-nueva", "Abrir una sede", "store"], ["modelo", "Modelo de lenguaje", "sparkles"]] },
    { sec: "Para mirar (los mantiene el contador)", items: [["parametros", "Parámetros", "sliders-horizontal"], ["migracion", "Migración", "folder-input"]] },
  ];
  if (rol === "contador") return [
    { sec: "Lo que mantienes tú", items: [["parametros", "Parámetros", "sliders-horizontal"], ["aprobacion", "Se aprueba solo", "shield-check"], ["migracion", "Migración", "folder-input"]] },
  ];
  return [];
}
const NOMBRE_VISTA = {};
for (const r of Object.keys(NOMBRE_ROL)) for (const g of [...navDe.call(null, r === "colaborador" ? "dueno" : r), ...ajustesDe(r)]) for (const [k, n] of g.items) NOMBRE_VISTA[k] = NOMBRE_VISTA[k] || n;
Object.assign(NOMBRE_VISTA, { cargado: "Lo que cargaste", "de-sedes": "De las sedes", "nomina-c": "Nómina", persona: "Personas y accesos", invitar: "Personas y accesos", limites: "Límites", documento: "Documento", caso: "Necesita atención", subir: "Subir un soporte", recibido: "Lo que llegó", caja: "Cuadrar la caja", novedad: "Novedades de nómina", comentario: "Pregunta", devolver: "Devolver", cierre: "Cerrar el mes", "modulo-col": "Módulo" });
// Pantalla activa en el menú: las vistas hijas marcan a su madre.
const MADRE = { persona: "accesos", invitar: "accesos", limites: "ayuda", documento: "bandeja", caso: "inicio", subir: "inicio", recibido: "inicio", caja: "inicio", novedad: "inicio", comentario: "inicio", devolver: "bandeja", cierre: "sede" };

function iniciales(n) { return `<span class="avatar" aria-hidden="true">${esc(n)}</span>`; }
function barra(enCajon) {
  const activa = MADRE[Q.v] || Q.v;
  const suf = enCajon ? "c" : "b";
  const pend = { dueno: Q.va === "nada" ? 0 : 1, contador: 2, auxiliar: 3, colaborador: DATOS.colaboradores[Q.yo].pendientes }[Q.rol];
  const secs = navDe(Q.rol).map((s) => `
    <div class="nav-sec">${s.sec ? `<h2>${esc(s.sec)}</h2>` : ""}<ul>${s.items.map(([k, n, i, m]) => {
      const act = activa === k && (!m || m === Q.m);
      return `<li><a href="${ir(k, m ? { m } : { s: Q.s })}" ${act ? 'aria-current="page"' : ""}>${ic(i)}<span>${esc(n)}</span>${k === "inicio" && pend ? `<span class="cuenta" aria-label="${pend} pendientes">${pend}</span>` : ""}</a></li>`;
    }).join("")}</ul></div>`).join("");
  const aj = ajustesDe(Q.rol);
  const enAjustes = aj.some((g) => g.items.some(([k]) => k === activa));
  const panel = Q.aj && aj.length ? `<div class="ajustes${enCajon ? " en-cajon" : ""}" id="ajustes-${suf}" role="region" aria-label="Ajustes">
      <p class="aj-tit">Ajustes de Restaurantes Cecilia</p>
      ${aj.map((g) => `<div class="aj-grupo"><h3>${esc(g.sec)}</h3><ul>${g.items.map(([k, n, i]) => `<li><a href="${ir(k)}" ${activa === k ? 'aria-current="page"' : ""}>${ic(i)}<span>${esc(n)}</span></a></li>`).join("")}</ul></div>`).join("")}
    </div>` : "";
  const p = yo();
  // En el teléfono, Ajustes reemplaza al menú dentro del cajón (con «Volver al menú»): no empuja el nombre ni «Salir»
  // fuera de la pantalla (hallazgo 8 de la revisión independiente).
  const ajEnCajon = enCajon && Q.aj && aj.length;
  return `<nav class="barra${enCajon ? " en-cajon" : ""}" aria-label="Menú">
    ${enCajon ? `<a class="btn cerrar-cajon btn-barra" href="${aqui()}">${ic("x")}Cerrar el menú</a>` : ""}
    <a class="marca" href="${ir("inicio")}"><span class="marca-signo" aria-hidden="true">C</span><span><b>Restaurantes Cecilia</b><small>Datos de prueba</small></span></a>
    ${ajEnCajon ? `<a class="btn btn-barra volver-menu" href="${aqui({ menu: "1" })}">${ic("chevron-left")}Volver al menú</a>${panel}` : secs}
    <div class="persona-barra">
      ${ajEnCajon ? "" : panel}
      <div class="yo">${iniciales(p.iniciales)}<span><b>${esc(p.nombre)}</b><small>${esc(p.detalle)}</small></span></div>
      <div class="yo-acc">
        ${aj.length ? `<button type="button" class="btn btn-barra${enAjustes ? " activa" : ""}" aria-expanded="${Q.aj}" aria-controls="ajustes-${suf}" onclick="location.hash='${aqui({ aj: Q.aj ? "" : "1", menu: enCajon ? "1" : "" })}'">${ic("settings")}Ajustes${enAjustes ? '<span class="sr"> (estás en una pantalla de ajustes)</span>' : ""}</button>` : ""}
        <a class="btn btn-barra" href="${h({ v: "ingreso", rol: "", yo: "", mes: "" })}">${ic("log-out")}Salir</a>
      </div>
    </div>
  </nav>`;
}

function marco(cuerpo, { titulo, vercomo } = {}) {
  const cajon = Q.menu ? `<a class="cajon-fondo" href="${aqui()}" aria-label="Cerrar el menú"></a><div class="cajon" role="dialog" aria-modal="true" aria-label="Menú">${barra(true)}</div>` : "";
  const ira = Q.ira ? dialogoIra() : "";
  const activa = MADRE[Q.v] || Q.v;
  const enAjustes = ajustesDe(Q.rol).some((g) => g.items.some(([k]) => k === activa));
  const t = titulo || NOMBRE_VISTA[Q.v] || "";
  return `<div class="app">${barra(false)}
    <div class="cuerpo">
      <div class="cima">
        <a class="btn-menu" href="${aqui({ menu: "1" })}" aria-label="Abrir el menú">${ic("menu")}</a>
        <span class="titulo-cima">${enAjustes ? `<span class="tenue">Ajustes ›</span> ` : ""}${esc(t)}</span>
        <a class="btn-ira" href="${aqui({ ira: "1" })}">${ic("search")}<span class="ira-txt">Ir a una pantalla…</span><span class="tecla" aria-hidden="true">Ctrl K</span></a>
      </div>
      ${vercomo ? `<div class="vercomo" role="status">${ic("eye")}<span>Estás viendo la plataforma como ${esc(vercomo)}. No puedes hacer cambios.</span><a class="btn" href="${h({ v: "accesos", rol: "dueno", yo: "" })}">Volver a ser tú</a></div>` : ""}
      <main class="contenido" id="contenido">${cuerpo}</main>
    </div>${cajon}${ira}</div>`;
}

function dialogoIra() {
  return `<div class="ira-dlg"><div class="ira-caja" role="dialog" aria-modal="true" aria-labelledby="ira-t">
    <h2 class="sec" id="ira-t">Ir a una pantalla</h2>
    <div class="campo"><label for="ira-q">Escribe el nombre de una pantalla o de un módulo</label><input id="ira-q" value="nóm" autocomplete="off"></div>
    <ul>${Q.rol === "colaborador" || Q.rol === "auxiliar" ? `<li><a href="${ir("ayuda")}">${ic("life-buoy")}&nbsp;Ayuda: qué pasa con la nómina</a></li>` : `<li><a href="${ir(Q.rol === "contador" ? "nomina-c" : "modulo", { m: "nomina" })}">${ic("layers")}&nbsp;Nómina (módulo)</a></li><li><a href="${ir("aprobacion")}">${ic("shield-check")}&nbsp;Se aprueba solo</a></li>`}</ul>
    <a class="btn" href="${aqui()}">Cerrar</a></div></div>`;
}

// Estados genéricos de una vista con datos (DESIGN.md, «Estados de una vista con datos»).
const cargando = (titulo) => `<div><h1 class="titulo">${titulo}</h1></div><p class="sr" role="status">Cargando…</p>
  <div class="bloque"><div class="cuerpo-b">${'<div class="esqueleto"></div>'.repeat(5)}</div></div>`;
const errorLeer = (titulo, que) => `<div><h1 class="titulo">${titulo}</h1></div>
  <div class="aviso problema" role="alert">${ic("circle-x")}<div><b>No se pudo leer ${que}.</b><p>Revisa tu conexión y vuelve a intentarlo. Si sigue igual, avísale a soporte: lo que ya estaba guardado no se perdió.</p><p style="margin-top:8px"><a class="btn" href="${aqui({ e: "" })}">Intentar de nuevo</a></p></div></div>`;
const sinPermiso = (titulo, que) => `<div><h1 class="titulo">${titulo}</h1></div>
  <div class="aviso info">${ic("lock")}<div><b>${que}</b><p>Si crees que deberías verla, pídele acceso a Cecilia Marulanda, la dueña.</p></div></div>`;
const barraDeshacer = (texto) => `<div class="deshacer" role="status">${ic("circle-check")}<span>${texto}</span><a class="btn" href="${aqui({ e: "" })}">Deshacer · 5 s</a></div>`;

// ---------------------------------------------------------------------------------------------------------------
// MESES POR TRIMESTRE (DR-16). El trimestre del mes de trabajo muestra sus tres meses; los trimestres anteriores del
// mismo año son un botón cada uno, que abre sus tres meses; los años anteriores, un botón por año, que abre sus
// trimestres con sus meses. Con más de tres años, los más viejos van juntos en «Antes».
const MES_TRABAJO = "2026-10";
const MES_HOY = "2026-11";
const PRIMER_MES = "2025-08"; // [maqueta] Los meses anteriores a octubre de 2026 son ficticios: el demo siembra octubre.
const NOMBRES_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const CORTO_MES = ["Ene.", "Feb.", "Mar.", "Abr.", "May.", "Jun.", "Jul.", "Ago.", "Sept.", "Oct.", "Nov.", "Dic."];
const mesDe = (k) => { const [a, m] = k.split("-").map(Number); return { a, m, t: Math.ceil(m / 3) }; };
const claveMes = (a, m) => `${a}-${String(m).padStart(2, "0")}`;
const nombreMes = (k) => { const { a, m } = mesDe(k); return `${NOMBRES_MES[m - 1]} de ${a}`; };
function estadoMes(k) {
  if (k < PRIMER_MES) return "sin";
  if (k < MES_TRABAJO) return "cerrado";
  if (k === MES_TRABAJO) return "trabajo";
  if (k <= MES_HOY) return "curso";
  return "futuro";
}
const mesSel = () => (Q.mes && estadoMes(Q.mes) !== "sin" && estadoMes(Q.mes) !== "futuro" ? Q.mes : MES_TRABAJO);
const ORD = ["", "Primer", "Segundo", "Tercer", "Cuarto"];
// destino: lo que conserva el enlace al cambiar de mes (la vista y su sede o módulo).
function selectorMes(destino = {}) {
  const sel = mesSel();
  const ir2 = (k) => h({ v: Q.v, s: Q.s, m: Q.m, va: Q.va, ...destino, mes: k === MES_TRABAJO ? "" : k, mq: "" });
  const t0 = mesDe(MES_TRABAJO);
  const vigentes = [1, 2, 3].map((i) => claveMes(t0.a, (t0.t - 1) * 3 + i));
  const botonMes = (k, largo) => {
    const est0 = estadoMes(k); const { m } = mesDe(k);
    if (est0 === "futuro" || est0 === "sin") return `<button type="button" class="mes" aria-disabled="true"><span>${largo ? NOMBRES_MES[m - 1][0].toUpperCase() + NOMBRES_MES[m - 1].slice(1) : CORTO_MES[m - 1]}</span><span class="sr"> (${est0 === "futuro" ? "todavía no empieza" : "sin datos"})</span></button>`;
    const nota = est0 === "trabajo" ? "en cierre" : est0 === "curso" ? "en curso" : "";
    return `<button type="button" class="mes" aria-pressed="${k === sel}" onclick="location.hash='${ir2(k)}'"><span class="solo-tel">${CORTO_MES[m - 1]}</span><span class="ocultar-tel">${NOMBRES_MES[m - 1][0].toUpperCase() + NOMBRES_MES[m - 1].slice(1)}</span>${nota ? `<small>${nota}</small>` : '<span class="sr"> (cerrado)</span>'}<span class="sr"> de ${mesDe(k).a}</span></button>`;
  };
  // Trimestres anteriores del año de trabajo, del más reciente al más viejo.
  const anteriores = [];
  for (let t = t0.t - 1; t >= 1; t--) anteriores.push({ clave: `${t0.a}-T${t}`, a: t0.a, t });
  const primer = mesDe(PRIMER_MES);
  const anios = []; for (let a = t0.a - 1; a >= primer.a; a--) anios.push(a);
  const selM = mesDe(sel);
  const grupoSel = sel >= vigentes[0] ? "" : selM.a === t0.a ? `${t0.a}-T${selM.t}` : String(selM.a);
  const botonGrupo = (clave, texto, aria) => {
    const abierto = Q.mq === clave; const tiene = grupoSel === clave;
    const meses = /T\d$/.test(clave) ? (() => { const t = Number(clave.slice(-1)); return `${CORTO_MES[t * 3 - 3].toLowerCase()}–${CORTO_MES[t * 3 - 1].toLowerCase()}`; })() : "";
    return `<button type="button" data-grupo="${clave}" class="mes grupo${tiene ? " con-sel" : ""}" aria-expanded="${abierto}" aria-controls="mes-panel" onclick="location.hash='${h({ v: Q.v, s: Q.s, m: Q.m, va: Q.va, ...destino, mq: abierto ? "" : clave })}'"><span>${tiene ? `${CORTO_MES[selM.m - 1]} ${selM.a === t0.a ? "" : selM.a}` : texto}${!tiene && /T/.test(texto) ? `<span class="ocultar-tel"> ${t0.a}</span>` : ""}</span>${meses && !tiene ? `<small aria-hidden="true">${meses}</small>` : ""}<span class="sr"> (${aria}${tiene ? `: ${nombreMes(sel)} elegido` : ""})</span>${ic("chevron-down")}</button>`;
  };
  let panel = "";
  if (Q.mq) {
    const fila = (a, t) => [1, 2, 3].map((i) => botonMes(claveMes(a, (t - 1) * 3 + i), true)).join("");
    if (/-T\d$/.test(Q.mq)) {
      const [a, t] = [Number(Q.mq.slice(0, 4)), Number(Q.mq.slice(-1))];
      panel = `<div class="mes-panel" id="mes-panel" role="group" aria-label="${ORD[t]} trimestre de ${a}"><p>${ORD[t]} trimestre de ${a}</p><div class="mes-fila">${fila(a, t)}</div></div>`;
    } else {
      const a = Number(Q.mq);
      const ts = [4, 3, 2, 1].filter((t) => claveMes(a, t * 3) >= PRIMER_MES);
      panel = `<div class="mes-panel" id="mes-panel" role="group" aria-label="${a}"><p>Meses de ${a}, por trimestre</p>${ts.map((t) => `<div class="mes-tri"><span class="tenue chico">T${t}</span><div class="mes-fila">${fila(a, t)}</div></div>`).join("")}</div>`;
    }
  }
  return `<div class="meses-t" role="group" aria-labelledby="mes-rot"><span class="mes-rot" id="mes-rot">Mes</span>
    <div class="mes-fila vigente">${vigentes.map((k) => botonMes(k)).join("")}</div>
    <div class="mes-fila antes">${anteriores.map((g) => botonGrupo(g.clave, `T${g.t}`, `${ORD[g.t]} trimestre de ${g.a}`)).join("")}${anios.map((a) => botonGrupo(String(a), String(a), `Año ${a}`)).join("")}</div>
    ${panel}
  </div>`;
}
// Aviso para un mes que no es el de trabajo.
function avisoMes(quien = "las tres sedes") {
  const k = mesSel(); const e = estadoMes(k);
  if (e === "cerrado") return `<div class="aviso info">${ic("lock")}<div><b>${nombreMes(k)[0].toUpperCase() + nombreMes(k).slice(1)} está cerrado en ${quien}.</b><p>Solo se puede mirar. Si hay que corregir algo, el contador lo reabre y le avisa a la dueña.${k < "2026-09" ? " [maqueta: mes ficticio]" : ""}</p></div></div>`;
  if (e === "curso") return `<div class="aviso info">${ic("calendar")}<div><b>Noviembre va en curso.</b><p>Ves lo que hay hasta hoy, 10 de noviembre. Se cierra en diciembre, después de octubre.</p></div></div>`;
  return "";
}

// ---------------------------------------------------------------------------------------------------------------
// INICIO (panel global): DR-01, DR-02. Primero lo que te toca y el estado de cada sede, en el primer pantallazo.
function marcasDe(listas, tipo) {
  return `<span class="marcas" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<i class="${i < listas ? "lista" :  ""}"></i>`).join("")}</span>`;
}
function filaSede(nombre, estado, detalle, listas, clave, compacta) {
  if (compacta) return `<li><a href="${ir("sede", { s: clave })}" class="compacta"><span class="nombre">${esc(nombre)}</span>${est(estado, estado[0] !== "problema", estado[1] === "Cerró el mes" ? "lock" : undefined)}<span class="flecha">${ic("chevron-right")}</span></a></li>`;
  return `<li><a href="${ir("sede", { s: clave })}">
    <span class="nombre">${esc(nombre)}</span>${est(estado, estado[0] !== "problema", estado[1] === "Cerró el mes" ? "lock" : undefined)}
    <span class="flecha">${ic("chevron-right")}</span>
    <span class="det ocultar-tel">${esc(detalle)}</span><span class="det solo-tel">${listas} de 7 partes listas</span>${marcasDe(listas, estado[0])}</a></li>`;
}
function vistaInicio() {
  const va = Q.va || "demo";
  const titulo = "Hola, Cecilia";
  if (Q.e === "cargando") return marco(cargando(titulo));
  const em = estadoMes(mesSel());
  const septiembre = em === "cerrado";
  const curso = em === "curso";
  // Lo que te toca y lo que debes saber son de hoy: no cambian con el mes que miras (corrige la fase 2).
  const nada = va === "nada";
  const mes = nombreMes(mesSel());
  let sedes;
  if (curso) sedes = DATOS.sedes.map((s) => [s.nombre, ["transito", "En curso, sin atraso"], "El mes no ha terminado", 0, s.clave]);
  else if (va === "una") sedes = [["Centro", ["transito", "Con pendientes, sin atraso"], "3 de 7 partes listas · nada atrasado", 3, "centro"]];
  else if (va === "ocho") sedes = DATOS.ochoSedes.map(([n, t, x, l]) => [n, [t, x], `${l} de 7 partes listas`, l, "circunvalar"]);
  else if (nada || septiembre) sedes = DATOS.sedes.map((s) => [s.nombre, ["transito", "Cerró el mes"], "7 de 7 partes listas", 7, s.clave]);
  else sedes = DATOS.sedes.map((s) => [s.nombre, s.estado, s.corto, s.listas, s.clave]);
  const errorSede = Q.e === "error";
  const lista = sedes.map((s, i) => errorSede && i === 0
    ? `<li><a href="${h({ v: "inicio" })}"><span class="nombre">${s[0]}</span><span class="estado problema">${ic("circle-x")}No se pudo leer</span><span class="flecha">${ic("rotate-ccw")}</span><span class="det">Toca para intentar de nuevo. Las otras sedes sí se leyeron.</span></a></li>`
    : filaSede(...s, sedes.length > 4)).join("");
  const resumen = curso ? "Noviembre va en curso en las tres sedes." : nada || septiembre ? `Todas las sedes cerraron ${mes}.` : va === "ocho" ? "2 sedes atrasadas, 4 con pendientes y 2 cerradas." : va === "una" ? "Tu sede tiene pendientes, sin atraso." : "1 sede atrasada, 1 con pendientes y 1 cerrada.";
  const toca = nada
    ? `<section class="toca vacia" aria-labelledby="t-toca"><h2 id="t-toca">${ic("circle-check")}No te toca nada hoy</h2><p>Cuando el contador valide una nómina o proponga algo para aprobar solo, aparece aquí.</p></section>`
    : Q.e === "deshacer"
    ? `<section class="toca vacia" aria-labelledby="t-toca"><h2 id="t-toca">${ic("circle-check")}No te toca nada más hoy</h2><p>Las nóminas de Cable y Circunvalar quedaron autorizadas y van a World Office.</p></section>`
    : `<section class="toca" aria-labelledby="t-toca">
        <h2 id="t-toca">${ic("hand")}Te toca a ti <span class="n">1 decisión</span></h2>
        <ul><li><p><b>Autorizar 2 nóminas de octubre</b> (Cable y Circunvalar). El contador ya las validó. <span class="estado atencion">${ic("triangle-alert")}Cálculo sin validar por un contador</span></p>
          <span class="acciones-toca"><a class="btn prim" href="${h({ v: "inicio", e: "deshacer", va: Q.va })}">Autorizar las nóminas</a><a class="btn fant" href="${ir("modulo", { m: "nomina" })}">Verlas</a></span></li></ul>
      </section>`;
  // Variantes que muestran lo que le llega de otros (DR-21): la propuesta del contador y el mes reabierto.
  const tocaProp = va === "propuesta" ? toca.replace('<span class="n">1 decisión</span>', '<span class="n">2 decisiones</span>').replace("</ul>", `<li><p><b>Activar «Se aprueba solo»</b> para compras de Cable con regla y sin diferencia. Propuesta de Hernán, el contador. Al activarla se aprueban 12 compras.</p><span class="acciones-toca"><a class="btn" href="${ir("aprobacion", { va: "propuesta" })}">Verla</a></span></li></ul>`) : toca;
  const reabierto = va === "reabierto" ? `<div class="aviso atencion">${ic("lock-open")}<div><b>Hernán reabrió octubre de Centro.</b><p>Motivo: «Llegó una nota crédito de Frutas del Quindío fechada en octubre». Te avisa aquí hasta que la cierre otra vez.</p></div></div>` : "";
  const vercomo = va === "vercomo";
  if (vercomo) return vistaVerComo();
  const sedesBloque = `<section class="bloque" aria-labelledby="t-sedes">
      <div class="cabeza"><h2 id="t-sedes">${ic("store")}Tus sedes en ${mes}</h2></div>
      <p class="tenue ocultar-tel" style="padding:8px 16px 0">${resumen}</p>
      <ul class="sedes">${lista}</ul>
    </section>`;
  const cupoQueda = DATOS.cupo.tope - DATOS.cupo.usados;
  const saber = `
    <section class="bloque" aria-labelledby="t-saber">
      <div class="cabeza"><h2 id="t-saber">${ic("eye")}Lo que debes saber</h2></div>
      <div class="cuerpo-b">
        <div><div class="fila"><span>Quedan ${cupoQueda} de 100 documentos este mes</span><a href="${ir("salida")}" class="enlace chico" aria-label="Ver el cupo de World Office">Ver</a></div>
          <div class="barra-cupo" aria-hidden="true"><i style="width:${cupoQueda}%"></i></div></div>
        <div class="fila"><span>Se aprobó solo</span><span>Nada</span></div>
        <div class="fila"><span>Por revisar<br><span class="tenue chico">Las revisa Natalia, la auxiliar</span></span><a class="num enlace" href="${ir("bandeja")}">${nada ? "0" : "54"}</a></div>
        <div class="fila"><span>Necesitan atención<br><span class="tenue chico">Las resuelve Hernán, el contador</span></span><a class="num enlace" href="${ir("bandeja")}">${nada ? "0" : "25"}</a></div>
      </div>
    </section>
    <section class="bloque" aria-labelledby="t-semana">
      <details class="plegable"><summary id="t-semana">${ic("calendar")}Resumen de la semana</summary>
        <div><ol style="margin:0;padding-left:18px">${DATOS.semana.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
        <p class="tenue chico">Versión sin redactar: solo las cifras.</p></div></details>
    </section>
    <div class="pasos"><details class="plegable"><summary>${ic("footprints")}Tus primeros pasos · 1 de 4</summary><div><p>Mira cómo va cada sede: toca su nombre.</p></div></details></div>`;
  const cuerpo = `
    <div class="cabecera con-meses"><div><h1 class="titulo">${titulo}</h1><p class="sub ocultar-tel">Hoy es ${DATOS.hoy}</p></div>
      ${selectorMes({ v: "inicio" })}</div>
    ${avisoMes()}
    <div class="rejilla-inicio"><div class="col">${tocaProp}${sedesBloque}</div><div class="col">${reabierto}${saber}</div></div>
    ${Q.e === "deshacer" ? barraDeshacer("Autorizaste 2 nóminas.") : ""}`;
  return marco(cuerpo, { titulo: "Inicio" });
}

function vistaVerComo() {
  // «Ver como» activo: la dueña mira Mi sede de Brayan (colaborador de Cable). Solo lectura.
  const s = DATOS.sedes[1];
  const cuerpo = `<div><h1 class="titulo">Mi sede: Cable</h1><p class="sub">Lo que le falta a Brayan hoy</p></div>
    <section class="bloque" aria-labelledby="t-falta"><div class="cabeza"><h2 id="t-falta">${ic("list-checks")}Te falta hoy</h2></div>
      <ul class="partes"><li><span>Completar 2 soportes</span>${est(["transito", "Con pendientes"], true)}</li>
      <li><span>Confirmar lo que recibiste de Frutas del Quindío</span>${est(["atencion", "Necesita atención"])}</li></ul></section>
    <p><button class="btn prim" type="button" aria-disabled="true">Subir un soporte</button> <span class="tenue chico">Viendo como otra persona no se puede actuar.</span></p>`;
  return marco(cuerpo, { titulo: "Mi sede", vercomo: "Brayan Giraldo (Colaborador de sede, Cable)" });
}

// DETALLE DE SEDE: el bloque lleva aquí (DR-02). Lo que pide atención primero; lo listo, plegado.
function vistaSede() {
  const s = DATOS.sedes.find((x) => x.clave === Q.s) || DATOS.sedes[0];
  const titulo = `${s.nombre}`;
  if (Q.e === "cargando") return marco(cargando(titulo), { titulo: "Cierre por sede" });
  if (Q.e === "error") return marco(errorLeer(titulo, `el cierre de ${s.nombre}`), { titulo: "Cierre por sede" });
  const selector = `<div class="meses" role="group" aria-label="Sede">${DATOS.sedes.map((x) => `<a class="btn${x.clave === s.clave ? "" : " fant"}" ${x.clave === s.clave ? 'aria-current="page"' : ""} href="${ir("sede", { s: x.clave })}">${x.nombre}</a>`).join("")}</div>`;
  if (Q.e === "vacio") {
    return marco(`<div><h1 class="titulo">Norte</h1><p class="sub">Sede nueva · octubre de 2026</p></div>
      <div class="aviso info">${ic("store")}<div><b>Esta sede todavía no tiene movimientos.</b><p>Aparecen cuando World Office cause la primera compra con su centro de costo o cuando la sede suba su primer soporte. Para eso, invita a quien la atiende.</p><p style="margin-top:8px"><a class="btn" href="${ir("invitar")}">Invitar a una persona de Norte</a></p></div></div>`, { titulo: "Cierre por sede" });
  }
  const em = estadoMes(mesSel());
  const meses = selectorMes({ v: "sede" });
  if (s.cerrada || em === "cerrado") {
    const mesN = nombreMes(mesSel());
    return marco(`${selector}<div class="cabecera con-meses"><h1 class="titulo">${s.nombre} · ${mesN}</h1>${meses}</div>
      <div class="aviso bien">${ic("lock")}<div><b>${s.nombre} cerró ${mesN.split(" ")[0]}.</b><p>Lo cerró Hernán Ospina, el contador, ${em === "cerrado" ? "en los primeros días del mes siguiente" : "el 9 de noviembre"}. Las 7 partes quedaron listas y ya no se pueden cambiar. Si hay que corregir algo, el contador lo reabre y te avisa.</p></div></div>
      <section class="bloque"><details class="plegable"><summary>Ver las 7 partes</summary><div><ul class="partes">${DATOS.partes.map((p) => `<li><span>${p}</span>${est(["transito", "Cerrado"], true, "lock")}</li>`).join("")}</ul></div></details></section>`, { titulo: "Cierre por sede" });
  }
  const pend = s.partes.filter((p) => p.e[0] !== "bien");
  const listas = s.partes.filter((p) => p.e[0] === "bien");
  const parte = (p) => `<li><span style="font-weight:650">${p.p}</span>${est(p.e, p.e[0] === "transito")}
      ${p.lineas.length || (p.at || []).length ? `<ul class="lineas">${p.lineas.map((l) => `<li>${esc(l)}</li>`).join("")}${(p.at || []).map((l) => `<li class="at">${ic("triangle-alert")} ${esc(l)}</li>`).join("")}</ul>` : ""}
      ${p.quien ? `<span class="quien">${ic("user")}${esc(p.quien)}</span>` : ""}
      <a class="ir enlace chico" href="${ir("modulo", { m: p.modulo })}">Abrir ${esc(DATOS.modulos.find((m) => m[0] === p.modulo)[1])}</a></li>`;
  const cuerpo = `${selector}
    <div class="cabecera con-meses"><div><h1 class="titulo">${s.nombre} · ${nombreMes(mesSel())}</h1><p class="sub">${est(em === "curso" ? ["transito", "En curso"] : s.estado)} &nbsp;No ha cerrado el mes: ${em === "curso" ? 0 : s.listas} de 7 partes listas.</p></div>${meses}</div>
    ${avisoMes(s.nombre)}
    <section class="bloque" aria-labelledby="t-falta"><div class="cabeza"><h2 id="t-falta">${ic("list-checks")}Lo que falta para cerrar (${pend.length})</h2></div>
      <ul class="partes">${pend.map(parte).join("")}</ul></section>
    ${listas.length ? `<section class="bloque"><details class="plegable"><summary>Listas (${listas.length}): ${listas.map((p) => p.p).join(", ")}</summary><div><p class="tenue">Nada pendiente en estas partes.</p></div></details></section>` : ""}
    <p class="tenue chico">El mes lo cierra el contador cuando las 7 partes están listas. Tú no tienes que hacer nada más que lo que dice «Te toca a ti».</p>`;
  return marco(cuerpo, { titulo: "Cierre por sede" });
}

// ---------------------------------------------------------------------------------------------------------------
// Cada rol tiene su propio inicio (DR-18 a DR-20); los archivos de cada rol lo registran en INICIO.
const INICIO = {};
const VISTAS = {
  inicio: { nombre: "Inicio", fn: () => (INICIO[Q.rol] || vistaInicio)(), estados: ["contenido", "cargando", "error", "deshacer", "mes-cerrado"], variantes: [["demo", "3 sedes (demo)"], ["una", "1 sede"], ["ocho", "8 sedes"], ["vercomo", "«Ver como» activo"], ["nada", "Nada pendiente"], ["propuesta", "Propuesta del contador"], ["reabierto", "Mes reabierto"]], porRolInfo: {} },
  sede: { nombre: "Cierre por sede", fn: vistaSede, roles: ["dueno", "contador"], estados: ["contenido", "cargando", "error", "vacio", "mes-cerrado"], variantes: [["circunvalar", "Circunvalar"], ["cable", "Cable"], ["centro", "Centro (cerrada)"]], varEs: "s" },
};
// Lo que muestra la tira de estados para el rol elegido.
function infoVista(k) { const v = VISTAS[k]; if (!v) return v; return { ...v, ...((v.porRolInfo || {})[Q.rol] || {}) }; }
const NOMBRE_ESTADO = { contenido: "Contenido", cargando: "Cargando", error: "Error", vacio: "Vacío", "sin-permiso": "Sin permiso", deshacer: "Deshacer", "mes-cerrado": "Mes cerrado" };
