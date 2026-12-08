// ---------- Parámetros (parametros/page.tsx, nucleo/parametros.ts) y Límites (limites/page.tsx, nucleo/limites.ts) ----------
// Los nombres son los del código. Los valores son de ejemplo y todos van como «Supuesto»: ninguno es un dato legal.
const P_VAL = {
  "nomina.salario_minimo": ["1750905", "pesos"], "nomina.auxilio_transporte": ["249095", "pesos"], "nomina.auxilio_transporte.tope": ["2", "salarios_minimos"], "nomina.divisor_horas_mes": ["220", "horas"], "nomina.inicio_jornada_nocturna": ["19:00", "hora"],
  "nomina.recargo_nocturno": ["0.35", "tasa"], "nomina.hora_extra_diurna": ["0.25", "tasa"], "nomina.hora_extra_nocturna": ["0.75", "tasa"], "nomina.recargo_dominical_festivo": ["0.8", "tasa"], "nomina.hora_extra_diurna_dominical_festiva": ["1.05", "tasa"], "nomina.hora_extra_nocturna_dominical_festiva": ["1.55", "tasa"],
  "nomina.salud_empleado": ["0.04", "tasa"], "nomina.pension_empleado": ["0.04", "tasa"], "nomina.pension_empleador": ["0.12", "tasa"], "nomina.salud_empleador": ["0.085", "tasa"], "nomina.sena": ["0.02", "tasa"], "nomina.icbf": ["0.03", "tasa"], "nomina.exoneracion_salud_sena_icbf": ["si", "texto"],
  "nomina.riesgos_laborales": ["0.01044", "tasa"], "nomina.caja_compensacion": ["0.04", "tasa"], "nomina.cesantias": ["0.0833", "tasa"], "nomina.intereses_cesantias": ["0.12", "tasa"], "nomina.prima_servicios": ["0.0833", "tasa"], "nomina.vacaciones": ["0.0417", "tasa"],
  "tratamiento_iva_compras": ["mayor_valor", "texto"], "retefuente.compras.tarifa": ["0.025", "tasa"], "retefuente.compras.base_minima": ["498000", "pesos"], "retefuente.servicios.tarifa": ["0.04", "tasa"], "retefuente.servicios.base_minima": ["100000", "pesos"], "impoconsumo.tarifa": ["0.08", "tasa"],
  "ica.avisos_tableros.tarifa": ["0.15", "tasa"], "ica.tarifa.17001": ["0.01", "tasa"], "ica.tarifa.66001": ["0.01", "tasa"], "datafono.comision": ["0.025", "tasa"], "datafono.retefuente": ["0.015", "tasa"], "datafono.reteica": ["0.00414", "tasa"],
  "impuestos.regimen_ventas": ["impoconsumo", "texto"], "cruce.ventana_dias": ["3", "dias"], "cruce.tolerancia": ["100", "centavos"], "tercero.banco": ["Banco de la empresa", "texto"], "tercero.datafono": ["Redeban", "texto"], "tarjeta.centro_costo": ["CC-01", "texto"], "tercero.empresa": ["Restaurantes Cecilia S.A.S.", "texto"],
  "inventarios.tolerancia": ["0.03", "tasa"], "inventarios.tolerancia.empaque": ["0.05", "tasa"], "inventarios.aseo.rango": ["0.2", "tasa"], "planeacion.dias_cobertura": ["7", "dias"], "planeacion.dias_minimo": ["2", "dias"], "redondeo.modo": ["mitad_arriba", "texto"], "redondeo.multiplo": ["50", "pesos"],
  "compras.tolerancia_precio": ["0.1", "tasa"], "compras.tolerancia_cantidad": ["0.05", "tasa"], "compras.recibo_dias": ["3", "dias"], "compras.formas_pago_contado": ["efectivo, tarjeta, transferencia", "texto"], "compras.no_llego_dias": ["5", "dias"], "compras.soporte_recordar_dias": ["5", "dias"],
  "soportes.codigo_documento_soporte": ["DS", "texto"], "soportes.cuenta_caja_menor": ["110510", "cuenta"], "soportes.cuenta_por_pagar": ["233595", "cuenta"], "soportes.cuenta_proveedores": ["220505", "cuenta"], "soportes.tarifas_iva": ["0, 5, 19", "texto"], "soportes.tolerancia": ["100", "centavos"],
  "wo.prefijo.causacion_dian": ["FC", "texto"], "wo.prefijo.gastos_bancarios": ["NB", "texto"],
  "cuenta.compras.materia_prima": ["613505", "cuenta"], "cuenta.iva_descontable": ["240810", "cuenta"], "cuenta.proveedores": ["220505", "cuenta"], "cuenta.nomina.sueldos": ["510506", "cuenta"], "cuenta.bancos": ["111005", "cuenta"], "cuenta.caja": ["110505", "cuenta"], "cuenta.ica_por_pagar": ["236805", "cuenta"], "cuenta.retefuente_por_pagar": ["236540", "cuenta"],
};
const P_GRUPOS = [
  ["Nómina", "Salario mínimo, auxilio, recargos, aportes y provisiones. Cálculo sin validar por un contador.", (c) => c.startsWith("nomina."), "Valor de uso corriente, sin contrastar con la norma"],
  ["Impuestos y retenciones", "Tarifas de ICA por municipio (de ejemplo, no las reales), impuesto al consumo, retención en la fuente y retenciones del datáfono.", (c) => /^(ica|impoconsumo|retefuente|datafono)\./.test(c) || c === "tratamiento_iva_compras", "Tarifa de ejemplo, no la real"],
  ["Operación", "Decisiones de la empresa: cruces, tolerancias, cobertura de compras, redondeo y terceros.", (c) => !c.startsWith("cuenta.") && !c.startsWith("nomina.") && !/^(ica|impoconsumo|retefuente|datafono)\./.test(c) && c !== "tratamiento_iva_compras", "Decisión de la empresa"],
  ["Cuentas contables", "La cuenta que usa cada motor cuando no hay una regla más específica. Plan de cuentas de ejemplo.", (c) => c.startsWith("cuenta."), "Plan de cuentas de ejemplo"],
];
const P_SUB = [["Compras", (c) => c.startsWith("compras.")], ["Soportes en papel", (c) => c.startsWith("soportes.")], ["Conciliación", (c) => c.startsWith("cruce.")], ["Inventarios", (c) => c.startsWith("inventarios.")], ["Planeación de compras", (c) => c.startsWith("planeacion.")], ["Redondeo", (c) => c.startsWith("redondeo.")], ["Terceros y World Office", (c) => /^(tercero|tarjeta|wo|impuestos)\./.test(c)]];
const pNombre = (c) => NOMBRES_P[c] || (/^ica\.tarifa\.\d+$/.test(c) ? `Tarifa de ICA del municipio ${c.split(".")[2]}` : c.startsWith("cuenta.") ? `Cuenta: ${c.slice(7).replace(/[._]/g, " ")}` : mayus(c.replace(/[._]/g, " ")));
const porCiento = (d) => String(Math.round(Number(d) * 1e6) / 1e4).replace(".", ",") + " %";
const pValorHoy = (v, u) => (u === "pesos" ? pesos(Number(v)) : u === "tasa" ? `${v} (${porCiento(v)})` : u === "centavos" ? `${v} centavos` : u === "dias" ? `${v} días` : u === "horas" ? `${v} horas` : u === "salarios_minimos" ? `${v} salarios mínimos` : v);
const pValor = (v, u) => (u === "tasa" ? porCiento(v) : pValorHoy(v, u));
const pGrupoDe = (c) => P_GRUPOS.find((g) => g[2](c));
// Cada fila: la vigencia de cada parámetro. Las agregadas en la maqueta van al final de su parámetro.
function pFilas() {
  const filas = [];
  Object.keys(P_VAL).forEach((c) => {
    if (c === "nomina.salario_minimo") filas.push({ clave: c, valor: "1623500", unidad: "pesos", desde: "2025-01-01", fuente: pGrupoDe(c)[3], estado: "Supuesto" });
    filas.push({ clave: c, valor: P_VAL[c][0], unidad: P_VAL[c][1], desde: "2026-01-01", fuente: pGrupoDe(c)[3], estado: "Supuesto" });
    (E.aj.vig || []).filter((v) => v.clave === c).forEach((v) => filas.push(v));
  });
  (E.aj.vig || []).filter((v) => !P_VAL[v.clave]).forEach((v) => filas.push(v));
  return filas;
}
const HOY_ISO = "2026-11-10";
const pRige = (filas, c) => filas.filter((f) => f.clave === c && f.desde <= HOY_ISO).sort((a, b) => (a.desde < b.desde ? 1 : -1))[0];
const pSituacion = (filas, f) => (f.desde > HOY_ISO ? `Regirá desde el ${fechaLarga(f.desde)}` : pRige(filas, f.clave) === f ? "Rige hoy" : "Reemplazado por uno posterior");
ACC.pAgregarOk = (d, el) => {
  const o = leer(el, ["clave", "clave_nueva", "valor", "desde", "fuente", "estado"]);
  const clave = o.clave_nueva || o.clave;
  if (!clave || !o.valor || !o.desde || (o.fuente || "").length < 5) { E.aj.errorP = !clave ? "Elige un parámetro." : !o.valor ? "Escribe el valor." : !o.desde ? "Elige la fecha desde la que rige el valor." : "Escribe la norma o la fuente que respalda el valor: decreto, ley, acuerdo municipal o decisión de la empresa."; if (E.lado === "antes") sError(E.aj.errorP); return { arriba: E.lado === "antes" }; }
  E.aj.errorP = null;
  E.aj.vig = (E.aj.vig || []).concat([{ clave, valor: o.valor.replace(",", "."), unidad: P_VAL[clave] ? P_VAL[clave][1] : "tasa", desde: o.desde, fuente: o.fuente, estado: o.estado && o.estado.startsWith("Verificado") ? "Verificado" : "Supuesto" }]);
  E.capa = null; sAviso(`Valor agregado: rige desde el ${fechaLarga(o.desde)}. El valor anterior queda en la lista.`, `Valor agregado. Rige desde el ${fechaLarga(o.desde).replace(/ de \d{4}$/, "")}.`);
  return { arriba: true };
};
ACC.pBuscar = (d, el) => {
  const t = el.value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!t) { pintar(); return; }
  const raiz = el.closest("main");
  let total = 0;
  $$("[data-grupo]", raiz).forEach((g) => {
    let n = 0;
    $$("[data-fila]", g).forEach((f) => { const ok = (f.textContent + " " + f.dataset.arg).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(t); f.hidden = !ok; if (ok) n += 1; });
    $("[data-cuerpo]", g).hidden = false; g.hidden = n === 0; total += n;
  });
  $$("[data-zona]", raiz).forEach((z) => { z.hidden = !$$("[data-grupo]", z).some((g) => !g.hidden); });
  $("[data-sin-resultados]", raiz).hidden = total > 0;
};
const formaParam = (elegida) => {
  const claves = Object.keys(P_VAL).filter((c) => E.lado === "antes" || E.rol !== "dueno" || pGrupoDe(c)[0] === "Operación");
  return `<div class="dos-c"><div><label class="et" for="pp-c">Parámetro</label><select class="campo" id="pp-c" name="clave"><option value="">Elige un parámetro</option>${claves.map((c) => `<option value="${c}" ${c === elegida ? "selected" : ""}>${pNombre(c)} (${c})</option>`).join("")}</select></div>
    <div><label class="et" for="pp-n">O uno nuevo, para un municipio o un producto</label><input class="campo" id="pp-n" name="clave_nueva" placeholder="Por ejemplo: ica.tarifa.63001"></div>
    <div><label class="et" for="pp-v">Valor</label><input class="campo" id="pp-v" name="valor" placeholder="Una tarifa, como 0.009; o pesos enteros, como 1750905"></div>
    <div><label class="et" for="pp-d">Rige desde</label><input class="campo" id="pp-d" name="desde" type="date"></div></div>
    <div><label class="et" for="pp-f">Norma o fuente que lo respalda</label><input class="campo" id="pp-f" name="fuente" placeholder="Por ejemplo: Acuerdo municipal 1083 de 2025, artículo 3"></div>
    <div><label class="et" for="pp-e">Estado</label><select class="campo" id="pp-e" name="estado"><option>Supuesto: nadie lo comparó contra la norma</option><option>Verificado contra el texto de la norma</option></select></div>`;
};
const TXT_PARAM = "Tarifas y valores legales, con la fecha desde la que rigen y la norma que los respalda. Un valor no se edita: se agrega otro con su fecha de inicio, y cada documento usa el que regía en su fecha.";
const TXT_SUPUESTO = "«Supuesto» quiere decir que es el valor de uso corriente o un ejemplo, y que nadie lo comparó contra la norma para este proyecto. Antes de usarlo en un cálculo real se contrasta con el texto de la norma.";
function parametrosAntes() {
  const filas = pFilas();
  return `<div><h1 class="titulo">Parámetros</h1><p class="sub" style="max-width:80ch">${TXT_PARAM}</p></div>${avisosHTML("antes")}
    <div class="caja" style="padding:12px 16px"><p style="font-weight:600">Ningún valor fue validado por un contador</p><p class="sub">${TXT_SUPUESTO}</p></div>
    <section class="caja a-tar"><h2 class="sec">Agregar un valor con fecha de inicio</h2><p class="sub">Rige para los documentos fechados desde ese día. Los documentos anteriores no cambian y el valor anterior queda en la lista.</p>${formaParam("")}<div><button type="button" class="btn prim" data-a="pAgregarOk">Agregar la vigencia</button></div></section>
    ${P_GRUPOS.map(([t, desc, incluye]) => `<section class="caja a-tar"><h2 class="sec">${t}</h2><p class="sub">${desc}</p><div class="a-tabla-c" role="region" aria-label="Valores con su vigencia" tabindex="0"><table class="a-tabla densa"><thead><tr><th>Parámetro</th><th>Valor</th><th>Rige desde</th><th>Norma o fuente</th><th>Estado</th></tr></thead><tbody>
      ${filas.filter((f) => incluye(f.clave)).map((f) => `<tr><td><span style="font-weight:500">${pNombre(f.clave)}</span><span class="mini" style="display:block;font-weight:400">${f.clave}</span></td><td class="num">${pValorHoy(f.valor, f.unidad)}</td><td>${fechaLarga(f.desde)}<span class="mini" style="display:block;font-weight:400">${pSituacion(filas, f)}</span></td><td>${f.fuente}</td><td>${f.estado === "Verificado" ? est("bien", "Verificado", { quieto: true }) : est("atencion", "Supuesto", { quieto: true })}</td></tr>`).join("")}</tbody></table></div></section>`).join("")}`;
}
AY.parametros = { t: "Parámetros", h: `<p>${TXT_PARAM}</p><p class="sub">Las decisiones de la empresa las cambias tú. Lo que fija la norma o el plan de cuentas lo mantiene el contador.</p>` };
AY.supuesto = { t: "Ningún valor fue validado por un contador", h: `<p>${TXT_SUPUESTO}</p>` };
CAPAS.param = (clave) => {
  const filas = pFilas(), rige = pRige(filas, clave), todas = filas.filter((f) => f.clave === clave), g = pGrupoDe(clave), fijo = g[0] !== "Operación";
  return { lado: true, t: pNombre(clave), sub: g[0] === "Operación" ? "Decisión de la empresa" : g[0],
    h: `<p class="num" style="font-size:20px;font-weight:700">${pValor(rige.valor, rige.unidad)}</p>
      <dl class="dl" style="gap:10px 16px"><dt>Rige desde</dt><dd>${fechaLarga(rige.desde)}</dd><dt>Fuente</dt><dd>${rige.fuente}</dd><dt>Estado</dt><dd>${rige.estado === "Verificado" ? est("bien", "Verificado", { quieto: true }) : est("atencion", "Supuesto", { quieto: true })}</dd><dt>Quién lo cambia</dt><dd>${fijo ? `${ic("lock")} Es fijo: lo pone ${g[0] === "Cuentas contables" ? "el plan de cuentas" : "la norma"}. Si cambia, el contador agrega el valor nuevo.` : "Tú o el contador, con un valor nuevo y su fecha de inicio."}</dd></dl>
      ${todas.length > 1 ? `<details class="a-txt"><summary>Otros valores (${todas.length - 1})</summary><ul class="filas">${todas.filter((f) => f !== rige).map((f) => `<li class="f" style="padding:6px 0;min-height:0"><span class="n" style="font-weight:400">${pValor(f.valor, f.unidad)}<small>${fechaLarga(f.desde)} · ${pSituacion(filas, f)}</small></span></li>`).join("")}</ul></details>` : ""}
      <p class="mini" style="font-weight:400">Nombre técnico: ${clave}</p>`,
    pie: fijo && E.rol === "dueno" ? "" : `<button type="button" class="btn" data-a="capa" data-c="pAgregar" data-arg="${clave}">${E.rol === "dueno" ? "Cambiar este valor" : "Agregar un valor con fecha de inicio"}</button>` };
};
CAPAS.pAgregar = (clave) => ({ lado: true, t: E.rol === "dueno" ? "Cambiar una decisión de la empresa" : "Agregar un valor con fecha de inicio", h: `${E.aj.errorP ? `<div class="aviso atencion" role="alert">${ic("triangle-alert")}<span class="txt">${E.aj.errorP}</span></div>` : ""}<details class="a-txt"><summary>Qué pasa con el valor anterior</summary><p class="mini" style="font-weight:400">Rige para los documentos fechados desde ese día. Los documentos anteriores no cambian y el valor anterior queda en la lista.</p></details>${formaParam(clave || "")}`, pie: `<button type="button" class="btn prim" data-a="pAgregarOk">Agregar la vigencia</button><button type="button" class="btn" data-a="cerrar">Cancelar</button>` });
function parametrosDespues() {
  const filas = pFilas(), claves = [...new Set(filas.map((f) => f.clave))];
  const fila = (c) => { const r = pRige(filas, c) || filas.find((f) => f.clave === c); return `<button type="button" class="f" data-fila data-a="capa" data-c="param" data-arg="${c}"><span class="n" style="font-weight:400">${pNombre(c)}</span><span class="v"><b>${pValor(r.valor, r.unidad)}</b></span>${ic("chev-r")}</button>`; };
  const grupo = (nombre, cs, id) => cs.length ? `<div class="grupo-p" data-grupo><button type="button" class="pleg-cab" data-a="plegar" data-id="${id}" aria-expanded="${abierto(id)}"><span class="t" style="font-size:14px;flex:1">${nombre}</span><span class="res" style="flex:none;order:0;font-size:14px">${cs.length}</span>${ic("chev-d", "giro")}</button><div class="filas" data-cuerpo ${abierto(id) ? "" : "hidden"}>${cs.map(fila).join("")}</div></div>` : "";
  const op = claves.filter((c) => pGrupoDe(c)[0] === "Operación"), fijos = claves.filter((c) => pGrupoDe(c)[0] !== "Operación"), verFijos = abierto("p-fijos");
  return `<div class="fila-t"><h1 class="titulo">Parámetros ${q("parametros")}</h1><button type="button" class="btn" data-a="capa" data-c="pAgregar">${ic(E.rol === "dueno" ? "pencil" : "plus")}${E.rol === "dueno" ? "Cambiar una decisión" : "Agregar un valor"}</button></div>${avisosHTML("despues")}
    <div class="aviso atencion">${ic("triangle-alert")}<span class="txt"><b>Ningún valor fue validado por un contador</b></span>${q("supuesto")}</div>
    <div class="con-lupa">${ic("search")}<input class="campo" type="search" data-guarda="pBuscar" placeholder="Buscar un parámetro" aria-label="Buscar un parámetro"></div>
    <p class="sub" data-sin-resultados hidden>Ningún parámetro se llama así.</p>
    <section class="caja" data-zona><h2 class="sec" style="padding:12px 16px 8px">Decisiones de la empresa <span class="sec-n num">${op.length}</span></h2>${P_SUB.map(([n, f], i) => grupo(n, op.filter(f), "pg-" + i)).join("")}</section>
    <button type="button" class="pleg-cab caja" style="color:var(--tenue);background:#fff;border:1px solid var(--borde)" data-a="plegar" data-id="p-fijos" aria-expanded="${verFijos}"><span class="t" style="font-size:14px;display:flex;gap:8px;align-items:center;flex:1">${ic("lock")}Ver los fijos</span><span class="res" style="flex:none;order:0;font-size:14px">${fijos.length}</span>${ic("chev-d", "giro")}</button>
    <section class="caja${ap("p-fijos")}" data-zona ${verFijos ? "" : "hidden"}><p class="mini" style="padding:12px 16px 4px">Los pone la norma o el plan de cuentas. Los mantiene el contador.</p>${P_GRUPOS.filter((g) => g[0] !== "Operación").map((g, i) => grupo(g[0], fijos.filter(g[2]), "pf-" + i)).join("")}</section>`;
}
P.parametros = { antes: parametrosAntes, despues: parametrosDespues };

// ===== Límites de esta versión =====
const MOD_LIM = { compras: "Compras", egresos: "Egresos", nomina: "Nómina", planeacion: "Planeación de compras", inventarios: "Inventarios", conciliacion: "Conciliación bancaria", impuestos: "Impuestos", migracion: "Migración" };
const estWO = (e) => (e.startsWith("Verificado") ? est("bien", e, { quieto: true, cls: "parte" }) : est("atencion", e, { quieto: true }));
const lista = (xs) => `<ul style="list-style:disc;padding-left:20px;display:flex;flex-direction:column;gap:6px">${xs.map((x) => `<li>${x}</li>`).join("")}</ul>`;
const TXT_LIM = "Qué hace cada módulo y qué no, qué se sabe de World Office y qué es supuesto. Se dice antes de que alguien lo descubra.";
function limitesAntes() {
  return `<div><h1 class="titulo">Límites de esta versión</h1><p class="sub">${TXT_LIM}</p></div>
    <section class="caja a-tar"><h2 class="sec">Lo que no entra</h2><p class="sub">Ni en el cierre de cada sede ni en la plataforma. Lo hace el contador en World Office o fuera de él.</p>${lista(LIM.fueraDelCierre)}</section>
    <section style="display:flex;flex-direction:column;gap:8px"><h2 class="sec" style="font-size:18px">Por módulo</h2><p class="sub">Abre un módulo para ver lo que hace, lo que no hace y lo que está en camino.</p>
      <div style="display:grid;gap:8px;${modo() === "esc" ? "grid-template-columns:1fr 1fr;align-items:start" : ""}">${LIM.modulos.map((m) => `<details class="a-det"><summary>${MOD_LIM[m.modulo]}<span class="der">${ic("chev-d")}</span></summary><div><h3 style="font-size:14px;font-weight:500">Sí hace</h3>${lista(m.siHace)}<h3 style="font-size:14px;font-weight:500">No hace</h3>${lista(m.noHace)}</div></details>`).join("")}</div></section>
    <section class="caja a-tar"><h2 class="sec">Qué sabemos de World Office</h2><p class="sub">No hay acceso a la API real ni a un ambiente de pruebas. Cada tema dice si está verificado en la especificación de la API, en la documentación pública, o si es supuesto.</p>
      <ul style="display:flex;flex-direction:column;gap:12px">${LIM.worldOffice.map((w) => `<li style="display:flex;flex-direction:column;gap:4px"><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><span style="font-weight:500">${w.tema}</span>${estWO(w.estado)}</div><span class="sub">${w.loQueSabemos}</span></li>`).join("")}</ul></section>
    <section class="caja a-tar"><h2 class="sec">Supuestos abiertos</h2><p class="sub">Lo que falta confirmar antes de usar la plataforma con datos reales.</p>${lista(LIM.supuestos)}</section>`;
}
AY.limites = { t: "Límites de esta versión", h: `<p>${TXT_LIM}</p><p class="sub">No hay acceso a la API real de World Office ni a un ambiente de pruebas.</p>` };
CAPAS.limMod = (k) => { const m = LIM.modulos.find((x) => x.modulo === k); return { lado: true, t: MOD_LIM[k], sub: "Lo que hace y lo que no", h: `<details class="a-det" open><summary>Sí hace <span class="sec-n num">${m.siHace.length}</span></summary><div>${lista(m.siHace)}</div></details><details class="a-det" open><summary>No hace <span class="sec-n num">${m.noHace.length}</span></summary><div>${lista(m.noHace)}</div></details>` }; };
CAPAS.limWO = (i) => { const w = LIM.worldOffice[Number(i)]; return { t: w.tema, sub: "Qué sabemos de World Office", h: `<div>${estWO(w.estado)}</div><p>${w.loQueSabemos}</p>` }; };
function limitesDespues() {
  const ver = LIM.worldOffice.filter((w) => w.estado.startsWith("Verificado")).length, sup = LIM.worldOffice.length - ver;
  const sec = (id, titulo, res, cuerpo) => `<section class="caja"><button type="button" class="pleg-cab" data-a="plegar" data-id="${id}" aria-expanded="${abierto(id)}"><span class="t">${titulo}</span><span class="res">${res}</span>${ic("chev-d", "giro")}</button>${abierto(id) ? `<div class="${ap(id).trim()}" style="border-top:1px solid var(--borde)">${cuerpo}</div>` : ""}</section>`;
  return `<h1 class="titulo">Límites de esta versión ${q("limites")}</h1>
    <p class="veredicto transito">${ic("ban", "g")}<span><b>Se dice antes de que alguien lo descubra.</b></span></p>
    ${sec("l-fuera", "Lo que no entra", `<b class="num">${LIM.fueraDelCierre.length}</b> cosas`, `<div style="padding:12px 16px"><p class="sub" style="margin-bottom:8px">Lo hace el contador en World Office o fuera de él.</p>${lista(LIM.fueraDelCierre)}</div>`)}
    ${sec("l-mod", "Por módulo", `<b class="num">${LIM.modulos.length}</b> módulos`, `<div class="filas">${LIM.modulos.map((m) => `<button type="button" class="f" data-a="capa" data-c="limMod" data-arg="${m.modulo}"><span class="n">${MOD_LIM[m.modulo]}</span><span class="v">${m.siHace.length} sí · ${m.noHace.length} no</span>${ic("chev-r")}</button>`).join("")}</div>`)}
    ${sec("l-wo", "Qué sabemos de World Office", `<b class="num">${ver}</b> verificados · <b class="num">${sup}</b> supuestos`, `<div class="filas">${LIM.worldOffice.map((w, i) => `<button type="button" class="f" data-a="capa" data-c="limWO" data-arg="${i}"><span class="n" style="font-weight:400">${w.tema}</span>${w.estado.startsWith("Verificado") ? est("bien", "Verificado", { quieto: true }) : est("atencion", w.estado, { quieto: true })}${ic("chev-r")}</button>`).join("")}</div>`)}
    ${sec("l-sup", "Supuestos abiertos", `<b class="num">${LIM.supuestos.length}</b> por confirmar`, `<div style="padding:12px 16px">${lista(LIM.supuestos)}</div>`)}`;
}
P.limites = { antes: limitesAntes, despues: limitesDespues };
