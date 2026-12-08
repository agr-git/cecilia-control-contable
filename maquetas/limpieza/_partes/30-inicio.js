// ---------- Inicio de la dueña (app/(privado)/panel/page.tsx) ----------
// Deshacer (components/deshacer.tsx): lo que se hizo, un botón en contorno con los segundos a la vista y, al vencer, una línea.
let reloj = null;
function conDeshacer(o) {
  E.deshacer = Object.assign({ hasta: Date.now() + 5000 }, o); E.aviso = null; E._nuevo = "aviso";
  clearInterval(reloj);
  reloj = setInterval(() => {
    if (!E.deshacer) { clearInterval(reloj); return; }
    const seg = Math.ceil((E.deshacer.hasta - Date.now()) / 1000);
    if (seg <= 0) { clearInterval(reloj); E.aviso = { largo: E.deshacer.vencido, corto: E.deshacer.vencidoCorto, icono: "check" }; E.deshacer = null; pintar(); return; }
    const n = $("#app [data-seg]");
    if (n) n.textContent = seg;
  }, 250);
}
ACC.deshacer = () => { const d = E.deshacer; if (!d) return; clearInterval(reloj); E.deshacer = null; d.deshace(); E.aviso = { largo: d.deshecho, corto: d.deshechoCorto, icono: "undo" }; };
function avisosHTML(lado) {
  const largo = lado === "antes";
  if (E.deshacer) {
    return `<div class="aviso bien${ap("aviso")}" role="status">${ic("circle-check")}<span class="txt">${largo ? E.deshacer.largo : E.deshacer.corto}</span>
      <button type="button" class="btn chico" data-a="deshacer">${ic("undo")}${E.deshacer.etiqueta} (<span data-seg class="num">5</span>${largo ? " s" : ""})</button></div>`;
  }
  if (E.aviso) return `<div class="aviso" role="status">${ic(E.aviso.icono || "check")}<span class="txt">${largo ? E.aviso.largo : E.aviso.corto}</span>${largo ? "" : `<button type="button" class="b-x" data-a="cerrarAviso">${ic("x")}Cerrar</button>`}</div>`;
  return "";
}
const avisoDeAutorizar = avisosHTML;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const nomTexto = () => { const p = nomPend(); return { n: p.length, sedes: p.map((k) => D.sedes.find((s) => s.clave === k).nombre).join(" y "), valor: p.reduce((a, k) => a + D.sedes.find((s) => s.clave === k).cifras.nomina, 0) }; };
function autorizarNominas(cuales) {
  const antes = { autorizado: E.autorizado, aut: Object.assign({}, E.aut), paso: E.pasos[1] };
  cuales.forEach((k) => (E.aut[k] = true));
  if (!nomPend().length) { E.autorizado = true; E.pasos[1] = true; }
  const n = cuales.length;
  conDeshacer({
    largo: `Autorizaste ${plural(n, "nómina", "nóminas")} de octubre de 2026. ${n === 1 ? "Va" : "Van"} a World Office desde «Por enviar a World Office».`, corto: `Autorizaste ${plural(n, "nómina", "nóminas")}.`,
    etiqueta: "Deshacer la autorización",
    vencido: "Ya no se puede deshacer: pasaron los 5 segundos. La nómina va a World Office desde «Por enviar a World Office».", vencidoCorto: `${n === 1 ? "Nómina autorizada. Va" : "Nóminas autorizadas. Van"} a World Office.`,
    deshecho: "Se deshizo la autorización. Las nóminas siguen esperando tu decisión.", deshechoCorto: "Autorización deshecha.",
    deshace: () => { E.autorizado = antes.autorizado; E.aut = antes.aut; E.pasos[1] = antes.paso; },
  });
}
ACC.autorizar = () => { autorizarNominas(nomPend()); return { arriba: true }; };
ACC.cerrarGuia = () => { E.guiaCerrada = true; };
ACC.paso1 = () => ({ ancla: "te-toca" });
ACC.irSede = (d) => { E.abiertos["sede-" + d.s] = true; E.anclaPend = "sede-" + d.s; };
alLlegar.push((p) => { if (p === "cierre") E.pasos[2] = true; if (p === "accesos") E.pasos[3] = true; });

// ----- Antes: la pantalla de hoy, con sus textos -----
function cifrasDeHoy(c) {
  if (!c) return `<p class="mini" style="padding:0 16px 10px">Sin cifras de ${mesLargo()} todavía.</p>`;
  const x = [["Ventas", pesos(c.ventas)], ["Compras", pesos(c.compras)], ["Nómina", pesos(c.nomina)], ["ICA", pesos(c.ica)]];
  return `<div class="a-cifras">${x.map(([e, v]) => `<a href="#modulos"><span>${e}</span><b>${v}</b></a>`).join("")}<a class="ancha" href="#salida"><span>En World Office</span><b>${c.docs} documentos</b></a></div>`;
}
function teTocaDeHoy() {
  const esc_ = modo() === "esc";
  const d = [];
  const nm = nomTexto();
  if (nm.n) d.push(`<li><div class="que"><p><b>Autorizar ${plural(nm.n, "nómina", "nóminas")} de octubre</b> (${nm.sedes}). El contador ya ${nm.n === 1 ? "la" : "las"} validó.</p><div>${est("atencion", SIN_VALIDAR)}</div></div>
    <span class="acc llena"><button type="button" class="btn prim" data-a="autorizar">${nm.n === 1 ? "Autorizar la nómina" : "Autorizar las nóminas"}</button><a class="btn fant" href="#modulos">Verlas</a></span></li>`);
  if (!E.propuesta) d.push(`<li><div class="que"><p><b>Decidir si las compras se aprueban solas</b>.${esc_ || !nm.n ? " Lo propuso Hernán Ospina, el contador." : ""}</p></div><span class="acc"><a class="btn" href="#aprobacion">Verla</a></span></li>`);
  if (!d.length) return `<section class="toca vacia" style="flex-direction:column;align-items:flex-start;gap:4px"><h2 data-ancla="te-toca">${ic("circle-check", "g")}No te toca nada hoy</h2><p class="sub">Cuando el contador valide una nómina o proponga algo para aprobar solo, aparece aquí.</p></section>`;
  return `<section class="toca" data-ancla="te-toca"><h2>${ic("hand", "g")}Te toca a ti <span class="n num">${d.length === 1 ? "1 decisión" : d.length + " decisiones"}</span></h2><ul>${d.join("")}</ul></section>`;
}
function inicioAntes() {
  const esc_ = modo() === "esc";
  const sedes = sedesDelMes();
  const emp = cifrasDeLaEmpresa(sedes);
  const cerraron = sedes.filter((s) => s.cerrada).length;
  const filas = sedes.map((s) => `<li><a class="a-sede" href="#cierre/${s.clave}"><span class="nombre">${s.nombre}</span>${estSede(s)}${ic("chev-r")}
      <span class="todo">${esc_ ? s.corto : `${s.listas} de 7 partes listas`}</span>${marcasDeHoy(s)}</a>${cifrasDeHoy(s.cifras)}</li>`).join("");
  const queda = D.cupo.tope - D.cupo.usados;
  return `<div class="cab"><div><h1 class="titulo">Hola, Cecilia</h1><p class="sub">Hoy es ${D.hoy}</p></div>${mesesHTML()}</div>
  ${avisoDeAutorizar("antes")}
  <div class="a-rej"><div class="a-col">
    ${teTocaDeHoy()}
    <section class="bloque"><div class="franja"><h2>${ic("store")}Tus sedes en ${mesLargo()}</h2></div>
      <div style="display:flex;flex-direction:column;gap:8px;padding:12px 0 0">
      ${esc_ ? `<p class="sub" style="padding:0 16px">${tipoDeMes() === "trabajo" ? "1 sede atrasada, 1 con pendientes y 1 cerrada." : cerraron === 3 ? "3 sedes cerradas." : "3 sedes con pendientes."}</p>` : ""}
      <section style="border-bottom:1px solid var(--borde);padding-bottom:8px"><h3 style="padding:0 16px;font-size:14px;font-weight:600">Toda la empresa</h3>${cifrasDeHoy(emp)}${emp ? `<p class="mini" style="padding:0 16px;font-weight:400">Nómina e ICA: cálculo sin validar por un contador.</p>` : ""}</section>
      <ul class="a-sedes">${filas}</ul></div></section>
  </div><div class="a-col">
    <section class="bloque"><div class="franja"><h2>${ic("eye")}Lo que debes saber</h2></div><div class="dentro"><ul class="a-saber">
      <li><div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline"><span>Quedan ${queda} de ${D.cupo.tope} documentos este mes</span><a class="enl enl-t" href="#salida">Ver</a></div><span class="barrita" aria-hidden="true"><i style="width:${queda}%"></i></span></li>
      <li><span>Se aprobó solo en octubre</span><span>Nada</span></li>
      <li><span>Por revisar<small>Las revisa Natalia, la auxiliar contable</small></span><a class="nro num enl-t" href="#bandeja">${nPorRevisar()}</a></li>
      <li><span>Necesitan atención<small>Las resuelve Hernán, el contador</small></span><a class="nro num enl-t" href="#bandeja">${D.atencion}</a></li>
    </ul></div></section>
    <details class="a-det"><summary>${ic("calendar")}Resumen de la semana</summary><div><ol style="list-style:decimal;padding-left:20px;display:flex;flex-direction:column;gap:4px">${D.semana.map((l) => `<li>${l}</li>`).join("")}</ol>
      <p class="mini" style="font-weight:400">Versión sin redactar: las cifras tal como salen de las consultas. No hace falta un modelo de lenguaje: viene apagado y, si la empresa lo activa en «Modelo de lenguaje», solo redacta estas líneas.</p></div></details>
    ${E.primera
      ? `<details class="a-det"><summary><span style="color:var(--accion);display:inline-flex">${ic("compass")}</span><span style="font-weight:500">Tus primeros pasos · paso 1 de 4</span><span class="der">Ver el paso ${ic("chev-d")}</span></summary>
          <div><p>Mira «Te toca a ti» y tus sedes: una línea por sede con su estado en palabras. Toca una para ver qué le falta y quién actúa.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn chico">Paso siguiente</button><button type="button" class="btn chico fant" data-a="primera">Entendido, no mostrar más</button></div><p class="mini" style="font-weight:400">Se vuelven a abrir desde «Ayuda».</p></div></details>`
      : `<details class="a-det"><summary>Tus primeros pasos</summary><div><p>Ya los viste. <button type="button" class="enl" style="border:0;background:none;padding:0" data-a="primera">Verlos otra vez</button></p></div></details>`}
  </div></div>`;
}

// ----- Después -----
AY.empresa = { t: "Cifras del mes", h: `<p>Son las cifras del mes que elegiste arriba. Cada una abre su módulo.</p><p>${est("atencion", SIN_VALIDAR)}</p><p>Nómina e ICA: cálculo sin validar por un contador.</p>` };
AY.saber = { t: "Lo que debes saber", h: `<p>Es el trabajo que lleva tu equipo. No te pide nada: si algo necesitara tu decisión, aparecería en «Te toca a ti».</p>` };
CAPAS.semana = () => ({
  t: "Resumen de la semana",
  h: `<ol style="list-style:decimal;padding-left:20px;display:flex;flex-direction:column;gap:6px">${D.semana.map((l) => `<li>${l}</li>`).join("")}</ol>
    <details class="a-txt"><summary>De dónde salen estas líneas</summary><p class="mini" style="font-weight:400">Versión sin redactar: las cifras tal como salen de las consultas. No hace falta un modelo de lenguaje: viene apagado y, si la empresa lo activa en «Modelo de lenguaje», solo redacta estas líneas.</p></details>`,
});
function guiaHTML() {
  if (!E.primera || E.guiaCerrada) return "";
  const pasos = [
    [1, "Autoriza lo que te toca", `<button type="button" class="paso CL" data-a="paso1">`, "</button>"],
    [2, "Mira cómo va cada sede", `<a class="paso CL" href="#cierre">`, "</a>"],
    [3, "Revisa quién tiene acceso", `<a class="paso CL" href="#accesos">`, "</a>"],
  ];
  const hechos = pasos.filter(([n]) => E.pasos[n]).length;
  const sigue = (pasos.find(([n]) => !E.pasos[n]) || [0])[0];
  return `<section class="guia" aria-label="Por dónde empiezo"><div class="cabeza"><h2>${ic("compass", "g")}Por dónde empiezo</h2><span class="avance">${hechos} de 3</span>
    <button type="button" class="b-x" data-a="cerrarGuia" aria-label="Cerrar la guía">${ic("x")}${hechos === 3 ? "Listo" : "Cerrar"}</button></div>
    <ol>${pasos.map(([n, t, abre, cierra]) => `<li>${abre.replace("CL", E.pasos[n] ? "hecho" : n === sigue ? "sigue" : "")}<span class="nro num" aria-hidden="true">${E.pasos[n] ? ic("check") : n}</span>${t}${E.pasos[n] ? '<span class="sr"> (hecho)</span>' : ""}${ic("chev-r")}${cierra}</li>`).join("")}</ol></section>`;
}
function teTocaHTML() {
  const d = [];
  const nm = nomTexto();
  if (nm.n) d.push(`<li><div class="que"><p><b>Autorizar ${plural(nm.n, "nómina", "nóminas")}</b> · <span class="cifra">${pesos(nm.valor)}</span></p>
      <p class="mini">${nm.sedes} · ${nm.n === 1 ? "la" : "las"} validó Hernán</p><div class="linea">${est("atencion", SIN_VALIDAR)}${q("sinValidar")}</div></div>
      <span class="acc llena"><button type="button" class="btn prim" data-a="autorizar">${nm.n === 1 ? "Autorizar la nómina" : "Autorizar las nóminas"}</button><a class="btn fant" href="#modulos">Verlas</a></span></li>`);
  if (!E.propuesta) d.push(`<li><div class="que"><p><b>Decidir si las compras se aprueban solas</b></p><p class="mini">Lo propuso Hernán, el contador</p></div><span class="acc"><a class="btn" href="#aprobacion">Verla</a></span></li>`);
  if (!d.length) return `<section class="toca vacia" data-ancla="te-toca"><h2>${ic("circle-check", "g")}No te toca nada hoy</h2>${q("teTocaVacio")}</section>`;
  return `<section class="toca" data-ancla="te-toca"><h2>${ic("hand", "g")}Te toca a ti <span class="n num">${d.length}</span></h2><ul>${d.join("")}</ul></section>`;
}
AY.teTocaVacio = { t: "No te toca nada hoy", h: `<p>Cuando el contador valide una nómina o proponga algo para aprobar solo, aparece aquí.</p>` };
const bChev = (id, nombre) => `<button type="button" class="b-chev" data-a="plegar" data-id="${id}" aria-expanded="${abierto(id)}" aria-label="${nombre}">${ic("chev-d", "giro")}</button>`;
function masCifras(c, id) {
  return `<div class="mas-c${ap(id)}"><a class="par" href="#modulos"><span>Compras</span><b>${pesos(c.compras)}</b></a><a class="par" href="#modulos"><span>Nómina</span><b>${pesos(c.nomina)}</b></a>
    <a class="par" href="#modulos"><span>ICA</span><b>${pesos(c.ica)}</b></a><a class="par" href="#salida"><span>En World Office</span><b>${c.docs} documentos</b></a>
    <p class="nota-c">${est("atencion", "Nómina e ICA: cálculo sin validar por un contador", { cls: "parte" })}${q("sinValidar")}</p></div>`;
}
function inicioDespues() {
  const sedes = sedesDelMes();
  const emp = cifrasDeLaEmpresa(sedes);
  const tipo = tipoDeMes();
  const cuenta = { atrasadas: sedes.filter((s) => s.estado[0] === "problema").length, cerradas: sedes.filter((s) => s.cerrada).length };
  const veredicto = tipo === "curso" ? "Va en curso" : cuenta.cerradas === 3 ? "Las 3 cerraron" : `${cuenta.cerradas} cerró · ${cuenta.atrasadas} atrasada`;
  const tarjetas = sedes.map((s) => `<li class="sede-t"><a class="sede-cab" href="#cierre" data-a="irSede" data-s="${s.clave}"><span class="nombre">${s.nombre}</span>${estSede(s)}${ic("chev-r")}
      ${marcas(s)}<span class="det">${s.listas} de 7 partes</span></a>
      ${s.cifras ? `<div class="sede-pie"><a class="par" href="#modulos"><span>Ventas</span><b>${pesos(s.cifras.ventas)}</b></a>${bChev("cif-" + s.clave, "Más cifras de " + s.nombre)}${abierto("cif-" + s.clave) ? masCifras(s.cifras, "cif-" + s.clave) : ""}</div>` : ""}</li>`).join("");
  const eq = abierto("saber");
  const queda = D.cupo.tope - D.cupo.usados;
  const tel = modo() === "tel";
  // En el teléfono el mes va junto a lo único que cambia con él: las sedes. «Te toca a ti» es de hoy.
  return `<div class="cab"><div><h1 class="titulo">Hola, Cecilia</h1><p class="sub">${D.hoyCorto}</p></div>${tel ? "" : mesesHTML()}</div>
  ${avisoDeAutorizar("despues")}${guiaHTML()}${teTocaHTML()}
  <section style="display:flex;flex-direction:column;gap:10px"><div class="fila-t"><h2 class="sec">${ic("store")}Tus sedes en ${mesSolo()}</h2><span class="sub">${veredicto}</span></div>${tel ? mesesHTML() : ""}
    ${emp ? `<div class="empresa"><span class="quien">Toda la empresa</span><a class="par der" href="#modulos"><span>Ventas</span><b>${pesos(emp.ventas)}</b></a>${bChev("cif-empresa", "Más cifras de toda la empresa")}${abierto("cif-empresa") ? masCifras(emp, "cif-empresa") : ""}</div>` : `<p class="sub">Sin cifras de ${mesLargo()} todavía.</p>`}
    <ul class="sedes-g">${tarjetas}</ul></section>
  <section class="caja"><button type="button" class="pleg-cab" data-a="plegar" data-id="saber" aria-expanded="${eq}"><span class="t">Lo que debes saber</span><span class="res"><b class="num">${nPorRevisar()}</b> por revisar · <b class="num">${D.atencion}</b> necesitan atención</span>${ic("chev-d", "giro")}</button>
    ${eq ? `<div class="filas${ap("saber")}" style="border-top:1px solid var(--borde)">
      <a class="f" href="#bandeja"><span class="n">Por revisar<small>Natalia, auxiliar contable</small></span><span class="v"><b>${nPorRevisar()}</b></span>${ic("chev-r")}</a>
      <a class="f" href="#bandeja" data-a="bVista" data-v="atencion"><span class="n">Necesitan atención<small>Hernán, contador</small></span><span class="v"><b>${D.atencion}</b></span>${ic("chev-r")}</a>
      <a class="f" href="#salida"><span class="n">Cupo de World Office<span class="barrita" aria-hidden="true" style="display:block;margin-top:4px;max-width:160px"><i style="width:${queda}%"></i></span></span><span class="v">Quedan <b>${queda}</b> de ${D.cupo.tope}</span>${ic("chev-r")}</a>
      <div class="f"><span class="n">Se aprobó solo en octubre</span><span class="v">Nada</span></div>
      <button type="button" class="f" data-a="capa" data-c="semana"><span class="n">Resumen de la semana</span>${ic("chev-r")}</button>
      ${E.guiaCerrada || !E.primera ? `<button type="button" class="f" data-a="verGuia"><span class="n">Por dónde empiezo</span><span class="v">Ver otra vez</span>${ic("chev-r")}</button>` : ""}
    </div>` : ""}</section>`;
}
P.inicio = { antes: inicioAntes, despues: inicioDespues };
