// ---------- Sedes (app/(privado)/sedes: lista, nueva y [id]) ----------
D.sedesAdm = [
  { clave: "cable", nombre: "Cable", municipio: "Manizales", codigo: "17001", centro: "CC-02", bodega: "BOD-02", aviso: true, gente: "Brayan Giraldo" },
  { clave: "centro", nombre: "Centro", municipio: "Manizales", codigo: "17001", centro: "CC-01", bodega: "BOD-01", aviso: true, gente: "Yuliana Cardona" },
  { clave: "circunvalar", nombre: "Circunvalar", municipio: "Pereira", codigo: "66001", centro: "CC-03", bodega: "BOD-03", aviso: false, gente: "Luz Dary Henao" },
];
const sF = () => (E.s.f = E.s.f || { nombre: "", municipio: "", codigo: "", centro: "", bodega: "", copia: "", ventas: "archivo", aviso: "no", cuentas: "", datafonos: "" });
const sedesAdm = () => D.sedesAdm.map((s) => Object.assign({}, s, E.s.cambios?.[s.clave])).concat(E.s.nueva ? [E.s.nueva] : []);
const fechaLarga = (iso) => { const [a, m, d] = iso.split("-").map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; };
const estOpera = (s, corto) => (s.cierra ? est("transito", `${s.cierra > "2026-11-10" ? "Deja de operar el" : "No opera desde el"} ${fechaLarga(s.cierra)}`, { quieto: true, icono: "clock", cls: "parte" }) : corto ? est("bien", "Opera", { quieto: true }) : "Opera.");
const sCambia = (clave, o) => { E.s.cambios = Object.assign({}, E.s.cambios, { [clave]: Object.assign({}, E.s.cambios?.[clave], o) }); };
const sAviso = (largo, corto, icono) => { E.deshacer = null; E.aviso = { largo: `<b>Listo.</b> ${largo}`, corto: corto || largo, icono: icono || "circle-check" }; E._nuevo = "aviso"; };
const sError = (t) => { E.deshacer = null; E.aviso = { largo: `<b>Ojo.</b> ${t}`, corto: t, icono: "triangle-alert" }; };
const leer = (el, nombres) => {
  const raiz = el.closest(".hoja, main"); const o = {};
  nombres.forEach((n) => { const c = raiz.querySelector(`[name="${n}"]`); if (!c) return; if (c.type === "checkbox") o[n] = c.checked; else if (c.type === "radio") { const m = raiz.querySelector(`[name="${n}"]:checked`); o[n] = m ? m.value : ""; } else o[n] = c.value.trim(); });
  return o;
};

ACC.sCampo = (d, el) => { sF()[d.k] = el.type === "radio" ? el.value : el.value; };
ACC.sSeguir = () => { const f = sF(); if (!f.nombre.trim() || !f.municipio.trim() || !/^\d{5}$/.test(f.codigo.trim()) || !f.centro.trim() || !f.bodega.trim()) { sError(!f.nombre.trim() ? "Escribe el nombre de la sede." : !/^\d{5}$/.test(f.codigo.trim()) ? "El código del municipio tiene cinco dígitos." : "Faltan datos de la sede."); return { arriba: true }; } E.aviso = null; E.s.paso = 2; return { arriba: true }; };
ACC.sVolver = () => { E.s.paso = 1; E.aviso = null; return { arriba: true }; };
ACC.sAbrir = () => {
  const f = sF();
  if (!f.copia) { sError("Elige de qué sede copia las reglas."); return { arriba: true }; }
  E.s.nueva = { clave: "nueva", nombre: f.nombre.trim(), municipio: f.municipio.trim(), codigo: f.codigo.trim(), centro: f.centro.trim(), bodega: f.bodega.trim(), aviso: f.aviso === "si", gente: "", copia: f.copia, ventas: f.ventas, cuentas: f.cuentas, datafonos: f.datafonos };
  E.s.paso = 3; E.aviso = null; return { arriba: true };
};
ACC.sOtra = () => { E.s.paso = 1; E.s.f = null; E.aviso = null; return { arriba: true }; };
ACC.sModo = (d) => { E.s.modo = d.m || null; E.s.dia = null; E.aviso = null; };
ACC.sGuardar = (d, el) => {
  const o = leer(el, ["nombre", "municipio", "codigo", "aviso", "desde"]);
  const s = sedesAdm().find((x) => x.clave === d.s);
  if ("nombre" in o && o.nombre.length < 2) return {};
  if (typeof o.aviso === "string") o.aviso = o.aviso === "si";
  if ("municipio" in o) {
    if ((o.municipio !== s.municipio || o.codigo !== s.codigo) && o.desde) o.cambio = `desde el 1 de ${MESES[Number(o.desde.slice(5)) - 1]} de ${o.desde.slice(0, 4)}, ${o.municipio} (${o.codigo})`;
    delete o.municipio; delete o.codigo;
  }
  delete o.desde;
  sCambia(d.s, o); E.capa = null; E.s.modo = null;
  sAviso(`Guardaste los datos de ${o.nombre || s.nombre}.`);
  return { arriba: true };
};
ACC.sDia = (d, el) => { const o = leer(el, ["dia"]); E.s.dia = o.dia || "2026-11-30"; E._nuevo = "pend"; };
ACC.sCerrarSede = (d) => { const s = sedesAdm().find((x) => x.clave === d.s); sCambia(d.s, { cierra: E.s.dia }); E.capa = null; E.s.modo = null; sAviso(`Deja de operar el ${fechaLarga(E.s.dia)}. Si cambias de idea, usa «Volver a operar».`, `${s.nombre} deja de operar el ${fechaLarga(E.s.dia).replace(" de 2026", "")}.`); E.s.dia = null; return { arriba: true }; };
ACC.sReabrir = (d) => { sCambia(d.s, { cierra: null }); sAviso("La sede opera otra vez: acepta documentos y su gente vuelve a tener su acceso.", "La sede opera otra vez."); return { arriba: true }; };
alLlegar.push((p) => { if (p === "sedes") { E.s.modo = null; E.s.dia = null; if (E.s.paso === 3) { E.s.paso = 1; E.s.f = null; } } });
const campo = (k, et, ej, extra = "") => `<div><label class="et" for="c-${k}">${et}${extra}</label><input class="campo" id="c-${k}" name="${k}" data-guarda="sCampo" data-k="${k}" value="${(sF()[k] || "").replace(/"/g, "&quot;")}" placeholder="${ej}" autocomplete="off"></div>`;
const TARIFAS = ["17001", "66001"], CATALOGO = /^(CC|BOD)-0[1-4]$/;
const pendientes = (s) => [["No tiene documentos por enviar.", "Documentos por enviar", "Ninguno"], ["Meses que siguen abiertos: octubre de 2026, noviembre de 2026. Siguen igual que siempre.", "Meses abiertos", "Octubre y noviembre: siguen igual"], [s.gente ? `Pierden el acceso desde ese día, porque solo trabajan en ${s.nombre}: ${s.gente}.` : "Nadie tiene acceso solo a esta sede.", "Pierde el acceso", s.gente || "Nadie"], ["Su historia se sigue viendo, y no sale en Inicio ni en la planeación desde ese día.", "Su historia", "Se sigue viendo"]];
const MIN_DIA = "Tiene que ser después del 9 de noviembre de 2026: ese día hay un documento ya enviado a World Office.";

// ----- Antes -----
function sedesAntes() {
  if (E.sub === "nueva") return sedeNuevaAntes();
  if (E.sub) return sedeAntes(E.sub);
  const ss = sedesAdm();
  return `<div class="fila-t" style="align-items:flex-start"><div><h1 class="titulo">Sedes</h1><p class="sub">Cambia el nombre, el municipio o el aviso de una sede, o deja de operarla. Su historia se sigue viendo.</p></div><a class="btn prim" href="#sedes/nueva">${ic("plus")}Abrir una sede</a></div>
    ${avisosHTML("antes")}
    <section class="bloque"><div class="franja"><h2>${ic("store")}${ss.length} sedes</h2></div><ul class="filas">${ss.map((s) => `<li class="f" style="align-items:flex-start;padding:12px 16px"><span class="n" style="font-weight:600">${s.nombre}<small style="font-size:14px">${s.municipio} (${s.codigo}) · ${s.centro} · ${s.bodega}</small>${s.cierra ? estOpera(s) : ""}</span><a class="btn chico" href="#sedes/${s.clave}">Ver</a></li>`).join("")}</ul></section>`;
}
function sedeNuevaAntes() {
  const f = sF(), paso = E.s.paso || 1, n = E.s.nueva;
  const pie = `<p class="mini" style="font-weight:400">Solo la dueña abre una sede. El centro de costo y la bodega deben existir en World Office con ese mismo código. Sedes de hoy: ${D.sedesAdm.map((s) => `${s.nombre} (${s.municipio})`).join(", ")}.</p>`;
  if (paso === 3 && n) return sedeResultado("antes");
  const radio = (k, v, t, ayuda) => `<label class="opcion"><input type="radio" name="${k}" value="${v}" data-guarda="sCampo" data-k="${k}" ${f[k] === v ? "checked" : ""}><span><b>${t}</b>${ayuda ? `<small>${ayuda}</small>` : ""}</span></label>`;
  if (paso === 1) return `<div><h1 class="titulo">Abrir una sede</h1><p class="sub">Paso 1 de 2 · la sede</p></div>${avisosHTML("antes")}
    <section class="caja forma">${campo("nombre", "Nombre de la sede", "Por ejemplo: Norte")}${campo("municipio", "Municipio", "Por ejemplo: Armenia")}
      <div>${campo("codigo", "Código del municipio (cinco dígitos)", "Por ejemplo: 63001")}<p class="mini" style="font-weight:400;margin-top:4px">Es el código del DANE. Con él se busca la tarifa de ICA: Manizales 17001, Pereira 66001, Armenia 63001.</p></div>
      ${campo("centro", "Centro de costo en World Office", "Por ejemplo: CC-04")}${campo("bodega", "Bodega en World Office", "Por ejemplo: BOD-04")}<div><button type="button" class="btn prim" data-a="sSeguir">Seguir</button></div></section>${pie}`;
  return `<div><h1 class="titulo">Abrir una sede</h1><p class="sub">Paso 2 de 2 · lo que hereda</p></div>${avisosHTML("antes")}
    <section class="caja forma"><p><b>${f.nombre}</b> · ${f.municipio} (${f.codigo}) · centro de costo ${f.centro} · bodega ${f.bodega}</p>
      <fieldset><legend>¿De qué sede copia las reglas?</legend><p class="sub">Se copian sus reglas propias de cuenta. Las de toda la empresa ya valen para la sede nueva.</p>${D.sedesAdm.map((s) => radio("copia", s.clave, s.nombre)).join("")}</fieldset>
      <fieldset><legend>¿Cómo llegan sus ventas?</legend>${radio("ventas", "wo", "Del punto de venta de World Office", "Se leen de World Office: la sede no carga sus ventas.")}${radio("ventas", "archivo", "De otro punto de venta, por archivo", "La sede sube cada mes la exportación de su caja.")}</fieldset>
      <fieldset><legend>¿Tiene aviso a la vista?</legend>${radio("aviso", "si", "Sí, tiene aviso", "Su ICA suma avisos y tableros, el 15 % del ICA.")}${radio("aviso", "no", "No tiene aviso", "Se puede cambiar después, en la sede.")}</fieldset>
      <details class="a-det"><summary>Cuentas bancarias y datáfonos (puedes dejarlos para después)</summary><div><label class="et" for="c-cuentas">Cuentas bancarias, una por renglón</label><textarea class="campo" id="c-cuentas" rows="3" data-guarda="sCampo" data-k="cuentas" placeholder="Banco, tipo y número">${f.cuentas}</textarea><label class="et" for="c-datafonos">Datáfonos, uno por renglón</label><textarea class="campo" id="c-datafonos" rows="3" data-guarda="sCampo" data-k="datafonos" placeholder="El código de cada datáfono">${f.datafonos}</textarea></div></details>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn prim" data-a="sAbrir">Abrir la sede</button><button type="button" class="btn" data-a="sVolver">Volver</button></div></section>${pie}`;
}
function sedeResultado(lado) {
  const n = E.s.nueva, antes = lado === "antes";
  const sinTarifa = !TARIFAS.includes(n.codigo), falta = [!CATALOGO.test(n.centro) ? `el centro de costo ${n.centro}` : "", !CATALOGO.test(n.bodega) ? `la bodega ${n.bodega}` : ""].filter(Boolean);
  const origen = D.sedesAdm.find((s) => s.clave === n.copia);
  const lineas = (t) => (t || "").split("\n").map((x) => x.trim()).filter(Boolean).join("; ");
  const quedo = `<ul style="list-style:disc;padding-left:20px;display:flex;flex-direction:column;gap:4px"><li>${n.municipio} (${n.codigo}) · centro de costo ${n.centro} · bodega ${n.bodega}.</li><li>Mes abierto: noviembre de 2026, en todos los módulos.</li><li>Reglas: se copiaron 6 reglas propias de la sede ${origen ? origen.nombre : "Cable"}. Las 23 reglas de toda la empresa valen para la sede nueva desde ya, sin copiarlas.</li><li>Cuentas bancarias: ${lineas(n.cuentas) || "ninguna todavía"}. Datáfonos: ${lineas(n.datafonos) || "ninguno todavía"}.</li><li>Quedó en la bitácora, a tu nombre.</li></ul>`;
  const aTarifa = antes
    ? `<div class="aviso atencion" style="align-items:flex-start">${ic("triangle-alert")}<div class="txt"><p style="font-weight:600">${n.municipio} no tiene tarifa de ICA</p><p>Impuestos lo va a mostrar en «Necesita atención» para esta sede hasta que el contador agregue la tarifa (ica.tarifa.${n.codigo}) en Parámetros, con su fecha de inicio y la norma que la respalda. <a class="enl" href="#parametros">Agregar la tarifa en Parámetros</a></p></div></div>`
    : `<div class="aviso atencion">${ic("triangle-alert")}<span class="txt"><b>${n.municipio} no tiene tarifa de ICA.</b> La pone el contador.</span><a class="btn chico" href="#parametros">Agregar la tarifa en Parámetros</a></div>`;
  const aFalta = antes
    ? `<div class="aviso atencion" style="align-items:flex-start">${ic("triangle-alert")}<div class="txt"><p style="font-weight:600">Falta crear algo en World Office</p><p>En el catálogo traído de World Office no está ${falta.join(" ni ")}. La sede puede cargar y revisar desde ya, pero World Office va a devolver sus documentos hasta que eso exista allá con ese mismo código.</p></div></div>`
    : `<div class="aviso atencion">${ic("triangle-alert")}<span class="txt"><b>Falta crear en World Office</b> ${falta.join(" y ")}. Mientras tanto, World Office devuelve sus documentos.</span></div>`;
  return `<h1 class="titulo">Abrir una sede</h1>
    <section class="caja forma"><h2 class="sec" style="font-size:18px">${antes ? "" : `<span style="color:var(--bien-t);display:inline-flex">${ic("circle-check", "g")}</span>`}Abriste ${n.nombre}.</h2>
      <p class="sub">${antes ? `Ya aparece en tu inicio, todavía sin movimientos. Falta que alguien de la sede pueda cargar${sinTarifa ? `, y que el contador ponga la tarifa de ICA de ${n.municipio}` : ""}.` : "Falta que alguien de la sede pueda cargar."}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn prim" style="white-space:normal" href="#accesos/invitar">Invitar a una persona de ${n.nombre}</a><a class="btn" href="#inicio">Ir al inicio</a></div>
      <details class="a-det"><summary>Lo que quedó abierto</summary><div>${quedo}</div></details>
      ${sinTarifa ? aTarifa : ""}${falta.length ? aFalta : ""}</section>
    <div><button type="button" class="enl enl-t" style="border:0;background:none;padding:0" data-a="sOtra">Abrir otra sede</button></div>`;
}
function sedeAntes(clave) {
  const s = sedesAdm().find((x) => x.clave === clave) || sedesAdm()[0], modo_ = E.s.modo;
  const datos = modo_ === "datos"
    ? `<section class="bloque"><div class="franja"><h2>${ic("pencil")}Editar la sede</h2></div><div class="dentro forma" style="padding:16px"><div><label class="et" for="e-nombre">Nombre de la sede</label><input class="campo" id="e-nombre" name="nombre" value="${s.nombre}"></div>
        <fieldset><legend>Municipio (cuenta para el ICA)</legend><div><label class="et" for="e-mun">Municipio</label><input class="campo" id="e-mun" name="municipio" value="${s.municipio}"></div><div><label class="et" for="e-cod">Código del municipio (cinco dígitos)</label><input class="campo" id="e-cod" name="codigo" value="${s.codigo}"></div>
          <div><label class="et" for="e-desde">Desde qué mes cuenta, si lo cambias</label><input class="campo" id="e-desde" type="month" name="desde" value="2026-12" min="2026-11"><p class="mini" style="font-weight:400;margin-top:4px">El ICA se liquida por mes: el municipio nuevo cuenta desde el primer día de ese mes. Un mes que ya terminó su cierre no cambia.</p></div></fieldset>
        <label class="opcion"><input type="checkbox" name="aviso" ${s.aviso ? "checked" : ""}><span><b>Tiene aviso a la calle</b><small>Para el impuesto de avisos y tableros, que va con el ICA.</small></span></label>
        <p class="sub">El centro de costo (${s.centro}) y la bodega (${s.bodega}) vienen de World Office: no se cambian aquí.</p>
        <div style="display:flex;gap:8px"><button type="button" class="btn prim" data-a="sGuardar" data-s="${s.clave}">Guardar</button><button type="button" class="btn" data-a="sModo">Cancelar</button></div></div></section>`
    : `<section class="bloque"><div class="franja"><h2>${ic("store")}Datos de la sede</h2><button type="button" class="btn chico" data-a="sModo" data-m="datos">${ic("pencil")}Editar</button></div><dl class="dl" style="padding:14px 16px;gap:10px 24px"><dt class="sub" style="font-weight:400">Municipio</dt><dd style="color:var(--texto)">${s.municipio} (${s.codigo})${s.cambio ? " · " + s.cambio : ""}</dd><dt class="sub" style="font-weight:400">Aviso a la calle</dt><dd style="color:var(--texto)">${s.aviso ? "Sí" : "No"}</dd><dt class="sub" style="font-weight:400">Centro de costo en World Office</dt><dd style="color:var(--texto)">${s.centro}</dd><dt class="sub" style="font-weight:400">Bodega en World Office</dt><dd style="color:var(--texto)">${s.bodega}</dd></dl></section>`;
  const pend = pendientes(s);
  const operar = s.cierra
    ? `<section class="bloque"><div class="franja"><h2>${ic("undo")}${s.cierra > "2026-11-10" ? "Deja de operar el" : "No opera desde el"} ${fechaLarga(s.cierra)}</h2></div><div class="dentro"><p>Desde ese día no acepta documentos y quien solo trabaja en ella pierde el acceso. Si cambiaste de idea, vuelve a operarla.</p><div><button type="button" class="btn" data-a="sReabrir" data-s="${s.clave}">${ic("undo")}Volver a operar</button></div></div></section>`
    : modo_ === "operar"
      ? `<section class="bloque"><div class="franja"><h2>${ic("ban")}Dejar de operar la sede ${s.nombre}</h2></div><div class="dentro"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><div><label class="et" for="e-dia">Desde el día</label><input class="campo" id="e-dia" type="date" name="dia" value="${E.s.dia || "2026-11-30"}" min="2026-11-10" style="width:auto"></div><button type="button" class="btn" data-a="sDia">Ver lo que queda pendiente</button></div><p class="sub">${MIN_DIA}</p>
          ${E.s.dia ? `<div class="a-caja at" style="color:var(--texto);font-weight:400"><p style="font-weight:600">Antes de confirmar, lo que queda pendiente de ${s.nombre}:</p><ul style="list-style:disc;padding-left:20px">${pend.map((x) => `<li>${x[0]}</li>`).join("")}</ul></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn peligro" style="white-space:normal;background:var(--problema-t);color:#fff;border-color:var(--problema-t)" data-a="sCerrarSede" data-s="${s.clave}">Dejar de operar ${s.nombre} desde el ${fechaLarga(E.s.dia)}</button><button type="button" class="btn" data-a="sModo">No cambiar nada</button></div>` : ""}</div></section>`
      : `<div><button type="button" class="btn peligro" data-a="sModo" data-m="operar">${ic("ban")}Dejar de operar la sede</button><p class="mini" style="font-weight:400;margin-top:6px">Antes de confirmar, la pantalla te dice lo que queda pendiente. Lo puedes deshacer con «Volver a operar».</p></div>`;
  return `<a class="enl-t" href="#sedes" style="gap:4px;text-decoration:none;color:var(--tenue);width:fit-content">${ic("chev-l")}Sedes</a><div><h1 class="titulo">${s.nombre}</h1><p class="sub">${estOpera(s)}</p></div>${avisosHTML("antes")}${datos}${operar}`;
}

// ----- Después -----
AY.sedes = { t: "Sedes", h: `<p>Cambia el nombre, el municipio o el aviso de una sede, o deja de operarla. Su historia se sigue viendo.</p><p>Solo la dueña abre una sede.</p>` };
AY.dane = { t: "Código del municipio", h: `<p>Es el código del DANE, de cinco dígitos. Con él se busca la tarifa de ICA.</p><dl class="dl"><dt>Manizales</dt><dd>17001</dd><dt>Pereira</dt><dd>66001</dd><dt>Armenia</dt><dd>63001</dd></dl>` };
AY.wo = { t: "Centro de costo y bodega", h: `<p>Deben existir en World Office con ese mismo código. Después de abrir la sede no se cambian aquí.</p><p class="sub">Si no los tienes a la mano, pídeselos a Hernán, el contador.</p>` };
AY.copia = { t: "¿De qué sede copia las reglas?", h: `<p>Se copian sus reglas propias de cuenta. Las de toda la empresa ya valen para la sede nueva.</p>` };
AY.ventas = { t: "¿Cómo llegan sus ventas?", h: `<dl class="dl" style="grid-template-columns:1fr"><dt>Del punto de venta de World Office</dt><dd>Se leen de World Office: la sede no carga sus ventas.</dd><dt>De otro punto de venta, por archivo</dt><dd>La sede sube cada mes la exportación de su caja.</dd></dl>` };
AY.avisoCalle = { t: "Aviso a la calle", h: `<p>Es el letrero del local. Cuenta para el impuesto de avisos y tableros, que va con el ICA: suma el 15 % del ICA.</p><p class="sub">Se puede cambiar después, en la sede.</p>` };
AY.operar = { t: "Dejar de operar la sede", h: `<p>Antes de confirmar, la pantalla te dice lo que queda pendiente. Lo puedes deshacer con «Volver a operar».</p><p>Su historia se sigue viendo.</p>` };
CAPAS.sNombre = (clave) => { const s = sedesAdm().find((x) => x.clave === clave); return { t: "Cambiar el nombre", sub: s.nombre, h: `<div><label class="et" for="h-nombre">Nombre de la sede</label><input class="campo" id="h-nombre" name="nombre" value="${s.nombre}" maxlength="40"></div>`, pie: `<button type="button" class="btn prim" data-a="sGuardar" data-s="${clave}">Guardar</button><button type="button" class="btn" data-a="cerrar">Cancelar</button>` }; };
CAPAS.sMunicipio = (clave) => { const s = sedesAdm().find((x) => x.clave === clave); return { t: "Cambiar el municipio", sub: `${s.nombre} · cuenta para el ICA`, h: `<div><label class="et" for="h-mun">Municipio</label><input class="campo" id="h-mun" name="municipio" value="${s.municipio}"></div><div><label class="et" for="h-cod">Código del municipio (cinco dígitos)</label><input class="campo" id="h-cod" name="codigo" value="${s.codigo}" inputmode="numeric" maxlength="5"></div>
    <div><label class="et" for="h-desde">Desde qué mes cuenta</label><input class="campo" id="h-desde" type="month" name="desde" value="2026-12" min="2026-11"></div>
    <details class="a-txt"><summary>Por qué se pide el mes</summary><p class="mini" style="font-weight:400">El ICA se liquida por mes: el municipio nuevo cuenta desde el primer día de ese mes. Un mes que ya terminó su cierre no cambia.</p></details>`, pie: `<button type="button" class="btn prim" data-a="sGuardar" data-s="${clave}">Guardar</button><button type="button" class="btn" data-a="cerrar">Cancelar</button>` }; };
CAPAS.sAvisoCalle = (clave) => { const s = sedesAdm().find((x) => x.clave === clave); return { t: "Aviso a la calle", sub: s.nombre, h: `<label class="opcion"><input type="radio" name="aviso" value="si" ${s.aviso ? "checked" : ""}><span><b>Sí, tiene aviso</b></span></label><label class="opcion"><input type="radio" name="aviso" value="no" ${s.aviso ? "" : "checked"}><span><b>No tiene aviso</b></span></label><p class="mini" style="font-weight:400">Para el impuesto de avisos y tableros, que va con el ICA.</p>`, pie: `<button type="button" class="btn prim" data-a="sGuardar" data-s="${clave}">Guardar</button><button type="button" class="btn" data-a="cerrar">Cancelar</button>` }; };
CAPAS.sOperar = (clave) => {
  const s = sedesAdm().find((x) => x.clave === clave);
  return { t: `Dejar de operar ${s.nombre}`, h: `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end"><div style="flex:1 1 150px"><label class="et" for="h-dia">Desde el día</label><input class="campo" id="h-dia" type="date" name="dia" value="${E.s.dia || "2026-11-30"}" min="2026-11-10"></div><button type="button" class="btn" data-a="sDia">Ver lo que queda pendiente</button></div>
      <details class="a-txt"><summary>Qué días se pueden elegir</summary><p class="mini" style="font-weight:400">${MIN_DIA}</p></details>
      ${E.s.dia ? `<div class="caja${ap("pend")}"><p style="padding:10px 12px 4px;font-weight:600">Lo que queda pendiente</p><dl class="filas">${pendientes(s).map((x) => `<div class="f" style="min-height:40px;padding:6px 12px"><dt class="n" style="font-weight:400">${x[1]}</dt><dd class="v"><b>${x[2]}</b></dd></div>`).join("")}</dl></div>` : ""}`,
    pie: E.s.dia ? `<button type="button" class="btn" style="white-space:normal;background:var(--problema-t);color:#fff;border-color:var(--problema-t)" data-a="sCerrarSede" data-s="${clave}">Dejar de operar ${s.nombre} desde el ${fechaLarga(E.s.dia)}</button><button type="button" class="btn" data-a="cerrar">No cambiar nada</button>` : "" };
};
function sedesDespues() {
  if (E.sub === "nueva") return sedeNuevaDespues();
  if (E.sub) return sedeDespues(E.sub);
  const ss = sedesAdm();
  return `<div class="fila-t"><h1 class="titulo">Sedes ${q("sedes")}</h1><a class="btn prim" href="#sedes/nueva">${ic("plus")}Abrir una sede</a></div>${avisosHTML("despues")}
    <ul class="sedes-g">${ss.map((s) => `<li class="sede-t"><a class="sede-cab" href="#sedes/${s.clave}" style="padding-bottom:12px"><span class="nombre">${s.nombre}</span>${estOpera(s, true)}${ic("chev-r")}<span class="det">${s.municipio}</span></a></li>`).join("")}</ul>`;
}
function sedeDespues(clave) {
  const s = sedesAdm().find((x) => x.clave === clave) || sedesAdm()[0], fijos = abierto("fijos-" + s.clave);
  const fila = (n, v, c) => `<button type="button" class="f" data-a="capa" data-c="${c}" data-arg="${s.clave}"><span class="n">${n}</span><span class="v"><b>${v}</b></span><span class="cambiar">Cambiar</span></button>`;
  return `<a class="enl-t" href="#sedes" style="gap:4px;text-decoration:none;color:var(--tenue);width:fit-content">${ic("chev-l")}Sedes</a>
    <div class="fila-t"><h1 class="titulo">${s.nombre}</h1>${s.cierra ? "" : estOpera(s, true)}</div>${s.cierra ? `<p>${estOpera(s, true)}</p>` : ""}${avisosHTML("despues")}
    <section class="caja"><div class="filas">${fila("Nombre", s.nombre, "sNombre")}${fila("Municipio", `${s.municipio} (${s.codigo})${s.cambio ? `</b><small style="display:block;font-size:12px">${s.cambio}</small><b>` : ""}`, "sMunicipio")}${fila("Aviso a la calle", s.aviso ? "Sí" : "No", "sAvisoCalle")}
      <button type="button" class="f fijo" data-a="plegar" data-id="fijos-${s.clave}" aria-expanded="${fijos}"><span class="n">${ic("lock")}Ver los fijos</span><span class="v">2</span>${ic("chev-d", "giro")}</button>
      ${fijos ? `<div class="f lectura${ap("fijos-" + s.clave)}"><span class="n">Centro de costo en World Office</span><span class="v"><b>${s.centro}</b></span></div><div class="f lectura"><span class="n">Bodega en World Office</span><span class="v"><b>${s.bodega}</b></span></div><p class="f mini" style="font-weight:400;min-height:0;padding-bottom:10px">Vienen de World Office: no se cambian aquí.</p>` : ""}</div></section>
    ${s.cierra ? `<section class="caja" style="padding:14px 16px;display:flex;gap:10px 16px;align-items:center;flex-wrap:wrap"><span style="flex:1 1 200px">Desde ese día no acepta documentos y quien solo trabaja en ella pierde el acceso.</span><button type="button" class="btn" data-a="sReabrir" data-s="${s.clave}">${ic("undo")}Volver a operar</button></section>`
      : `<div style="display:flex;align-items:center;gap:8px"><button type="button" class="btn peligro" data-a="capa" data-c="sOperar" data-arg="${s.clave}">${ic("ban")}Dejar de operar la sede</button>${q("operar")}</div>`}`;
}
function sedeNuevaDespues() {
  const f = sF(), paso = E.s.paso || 1;
  if (paso === 3 && E.s.nueva) return sedeResultado("despues");
  const chip = (k, v, t) => `<label class="opcion corta"><input type="radio" name="${k}" value="${v}" data-guarda="sCampo" data-k="${k}" ${f[k] === v ? "checked" : ""}><span><b>${t}</b></span></label>`;
  const pasos = `<p class="pasos-n" aria-label="Paso ${paso} de 2"><span class="${paso === 1 ? "act" : "ok"}">${paso === 1 ? "1" : ic("check")}</span>La sede<i></i><span class="${paso === 2 ? "act" : ""}">2</span>Lo que hereda</p>`;
  if (paso === 1) return `<div><h1 class="titulo">Abrir una sede</h1>${pasos}</div>${avisosHTML("despues")}
    <section class="caja forma">${campo("nombre", "Nombre de la sede", "Por ejemplo: Norte")}<div class="dos-c">${campo("municipio", "Municipio", "Por ejemplo: Armenia")}${campo("codigo", "Código del municipio", "Por ejemplo: 63001", " " + q("dane"))}</div>
      <div class="dos-c">${campo("centro", "Centro de costo en World Office", "Por ejemplo: CC-04", " " + q("wo"))}${campo("bodega", "Bodega en World Office", "Por ejemplo: BOD-04")}</div>
      <div><button type="button" class="btn prim" data-a="sSeguir">Seguir</button></div></section>`;
  return `<div><h1 class="titulo">Abrir una sede</h1>${pasos}</div>${avisosHTML("despues")}
    <section class="caja forma"><p><b>${f.nombre}</b> · ${f.municipio}</p>
      <fieldset class="limpio"><legend>¿De qué sede copia las reglas? ${q("copia")}</legend><div class="opciones">${D.sedesAdm.map((s) => chip("copia", s.clave, s.nombre)).join("")}</div></fieldset>
      <fieldset class="limpio"><legend>¿Cómo llegan sus ventas? ${q("ventas")}</legend><div class="opciones">${chip("ventas", "wo", "Del punto de venta de World Office")}${chip("ventas", "archivo", "De otro punto de venta, por archivo")}</div></fieldset>
      <fieldset class="limpio"><legend>¿Tiene aviso a la calle? ${q("avisoCalle")}</legend><div class="opciones">${chip("aviso", "si", "Sí")}${chip("aviso", "no", "No")}</div></fieldset>
      <details class="a-det"><summary>Cuentas bancarias y datáfonos<span class="der">Para después ${ic("chev-d")}</span></summary><div><label class="et" for="c-cuentas">Cuentas bancarias, una por renglón</label><textarea class="campo" id="c-cuentas" rows="3" data-guarda="sCampo" data-k="cuentas" placeholder="Banco, tipo y número">${f.cuentas}</textarea><label class="et" for="c-datafonos">Datáfonos, uno por renglón</label><textarea class="campo" id="c-datafonos" rows="3" data-guarda="sCampo" data-k="datafonos" placeholder="El código de cada datáfono">${f.datafonos}</textarea></div></details>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn prim" data-a="sAbrir">Abrir la sede</button><button type="button" class="btn" data-a="sVolver">Volver</button></div></section>`;
}
P.sedes = { antes: sedesAntes, despues: sedesDespues };
