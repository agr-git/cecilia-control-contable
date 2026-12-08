// ---------- Colaboradora de sede: «Mi sede» y sus pantallas hijas (mi-sede/*). Pensada primero para el teléfono. ----------
const ms = () => (E.ms = E.ms || { paso: 1, tipo: "nose", hechos: {} });
const PEND = () => [
  { id: "dev", tono: "atencion", t: "Te devolvieron un recibo", por: "Natalia Restrepo, la auxiliar contable: «La foto no se lee». Tómale otra foto donde se vea el valor.", corto: "Natalia: «La foto no se lee»", e: est("atencion", "Te lo devolvieron", { icono: "undo" }), boton: ["Completarlo", "#misede/subir"] },
  { id: "caja", tono: "problema", t: "Cuadrar la caja de 13 días", por: "Del 28 de octubre al 9 de noviembre. Por esto Circunvalar lleva 12 días de atraso.", corto: "Del 28 de octubre al 9 de noviembre", e: est("problema", "Atrasado 12 días"), boton: ["Cuadrar", "#misede/caja"] },
  { id: "preg", t: "Natalia te hizo una pregunta", por: "Ferretería La 23 · $ 45.000: «¿La factura incluía el domicilio?»", corto: "Ferretería La 23 · $ 45.000", e: est("transito", "Por responder", { icono: "circle-dot" }), boton: ["Responder", "#misede/pregunta"] },
  { id: "llego", t: "Confirmar lo que llegó de Aseo Total S.A.S.", por: "Compra del 23 de octubre, $ 1.239.700. Sin tu confirmación, la auxiliar no puede aprobarla.", corto: "Compra del 23 de octubre · $ 1.239.700", e: est("transito", "Por confirmar", { icono: "circle-dot" }), dos: true },
].filter((p) => !ms().hechos[p.id]);
const PLAZO = [{ t: "Conteo de inventario de noviembre", por: "Inventarios · se cuenta hasta el 30 de noviembre: materia prima, aseo y empaques.", plazo: "Plazo 30 nov.", boton: ["Contar", "#misede/conteo"] }, { t: "Novedades de nómina de noviembre", por: "Horas extra, incapacidades o ausencias de tu sede. Plazo: 25 de noviembre.", plazo: "Plazo 25 nov.", boton: ["Reportar", "#misede/novedades"] }];
const PEDIR = [["Empaques del Eje", "3 productos", 684000, [["56 und", "Caja para llevar", 448000], ["40 und", "Vaso 12 oz", 156000], ["20 paq.", "Servilletas", 80000]]], ["Distribuidora La Vega", "5 productos", 912000, [["30 kg", "Papa", 96000], ["18 kg", "Tomate", 81000], ["12 kg", "Cebolla", 48000], ["60 und", "Aguacate", 420000], ["25 kg", "Plátano", 267000]]], ["Aseo Total S.A.S.", "2 productos", 246000, [["6 gal.", "Desengrasante", 186000], ["4 gal.", "Cloro", 60000]]]];
const MANDASTE = () => (ms().enviado ? [["Recibo nuevo", "hoy", "Lo tiene Natalia, la auxiliar contable", "Por revisar"]] : []).concat([["Recibo de la ferretería", "hoy", "Lo tiene Natalia, la auxiliar contable", "Por revisar"], ["ventas-circunvalar-octubre.csv", "9 nov.", "Se procesa pronto; no tienes que hacer nada más", "Sin procesar"], ["Caja del 24 al 27 de octubre", "28 oct.", "4 días", "Contada"]]);
const PASOS_COL = ["Abre «Mi sede»: «Te falta hoy» es tu lista corta, con lo más urgente arriba. Debajo, «Lo que mandaste hace poco» dice quién lo tiene ahora.", "Para cargar, entra al módulo, elige el tipo de archivo, búscalo en el teléfono o el computador y oprime «Cargar». Va un archivo a la vez.", "Abre «Lo que cargaste» y confirma que el archivo aparece, con su estado."];
ACC.msLlego = () => { ms().hechos = Object.assign({}, ms().hechos, { llego: true }); conDeshacer({ largo: "<b>Recibido en la sede.</b> Listo: quedó que llegó todo lo de la compra de Aseo Total S.A.S.", corto: "Quedó que llegó todo lo de Aseo Total.", etiqueta: "Deshacer", vencido: "Ya no se puede deshacer: pasaron los 5 segundos. Si te equivocaste, avísale a la auxiliar.", vencidoCorto: "Confirmado. Si te equivocaste, avísale a Natalia.", deshecho: "Se deshizo. La compra sigue por confirmar.", deshechoCorto: "Deshecho.", deshace: () => { delete ms().hechos.llego; } }); return { arriba: true }; };
ACC.msCopiar = (d) => { ms().copiado = d.i; };
ACC.msPaso = (d) => { ms().paso = Number(d.n); return { arriba: true }; };
ACC.msTipo = (d) => { ms().tipo = d.t; };
ACC.msEnviar = () => { const m = ms(); m.paso = 4; m.enviado = true; m.hechos = Object.assign({}, m.hechos, { dev: true }); conDeshacer({ largo: "", corto: "", etiqueta: "Deshacer", vencido: "Ya no se puede deshacer: pasaron los 5 segundos. Si no era ese recibo, avísale a la auxiliar.", vencidoCorto: "Si no era ese recibo, avísale a Natalia.", deshecho: "Se deshizo. El recibo no se envió.", deshechoCorto: "Deshecho. No se envió.", deshace: () => { m.paso = 3; m.enviado = false; } }); return { arriba: true }; };
ACC.msOtro = () => { ms().paso = 1; E.deshacer = null; E.aviso = null; return { arriba: true }; };
ACC.msCaja = () => { const m = ms(); m.caja = true; m.hechos = Object.assign({}, m.hechos, { caja: true }); E.deshacer = null; E.aviso = null; return { arriba: true }; };
ACC.msCajaOtra = () => { ms().caja = false; return { arriba: true }; };
ACC.msGuardaLlego = () => { ms().hechos = Object.assign({}, ms().hechos, { llego: true }); E.guardaAviso = true; location.hash = "#misede"; sAviso("Quedó lo que llegó de Aseo Total S.A.S. Natalia lo ve como «Recibido distinto a lo facturado».", "Guardado. Natalia lo revisa."); };
ACC.msConteo = () => { E.guardaAviso = true; location.hash = "#misede"; sAviso("<b>Recibido, sin procesar.</b> Quedó el conteo del 10 de noviembre.", "Conteo guardado. Queda «Recibido, sin procesar»."); };
alLlegar.push((p, sub) => { if (p === "misede" && sub === "subir" && ms().paso === 4) ms().paso = 1; });
const volverMS = () => volverA("misede", "Mi sede");

// ----- Mi sede -----
function miSedeAntes() {
  const ps = PEND(), mand = MANDASTE();
  const tarj = (p, i) => `<li class="caja a-tar" style="${p.tono ? `border-color:var(--${p.tono}-b)` : ""}"><p style="font-weight:600">${p.t}</p><p class="sub">${p.por}</p><div>${p.e || est("transito", p.plazo, { quieto: true })}</div>${p.dos ? `<div style="display:flex;gap:8px"><button type="button" class="btn prim ancho" data-a="msLlego">Llegó todo</button><a class="btn ancho" href="#misede/llego">Llegó distinto</a></div>` : `<a class="btn ancho${i === 0 ? " prim" : ""}" href="${p.boton[1]}">${p.boton[0]}</a>`}</li>`;
  return `<div><h1 class="titulo">Hola, Luz Dary</h1><p class="sub">Sede Circunvalar · hoy es ${D.hoy}</p></div>${avisosHTML("antes")}
    <a class="btn ancho" href="#misede/subir" style="white-space:normal">${ic("paperclip")}Subir un recibo o una factura en papel</a>
    ${E.primera ? `<details class="a-det"><summary><span style="color:var(--accion);display:inline-flex">${ic("compass")}</span><span style="font-weight:500">Tus primeros pasos · paso 1 de 3</span><span class="der">Ver el paso ${ic("chev-d")}</span></summary><div><p>${PASOS_COL[0]}</p></div></details>` : ""}
    <section class="b-sec" data-ancla="falta"><h2 class="sec">${ps.length ? `Te falta hoy <span class="sec-n num" style="background:var(--texto);color:#fff">${ps.length}</span>` : "No te falta nada hoy"}</h2><ul style="display:flex;flex-direction:column;gap:10px">${ps.map(tarj).join("")}${PLAZO.map((p) => tarj(p, 9)).join("")}</ul></section>
    <section class="b-sec"><h2 class="sec">Lo que te toca pedir esta semana</h2><p class="sub">Por proveedor, con lo que se consumió en las últimas semanas y lo que hay en la sede. El costo es el promedio: el precio lo confirma el proveedor. Calculado el 10 de noviembre de 2026, 6:30 a. m.</p><p>3 proveedores · total estimado $ 1.842.000</p>
      ${PEDIR.map(([prov, n, tot, items], i) => `<details class="a-det"><summary><span><b>${prov}</b><br><span class="sub" style="font-weight:400">${n} · total estimado ${pesos(tot)}</span></span></summary><div><ul>${items.map(([c, pr, v]) => `<li>${c} de ${pr} · ${pesos(v)}</li>`).join("")}</ul><div><button type="button" class="btn chico" data-a="msCopiar" data-i="${i}">Copiar el pedido</button></div>${ms().copiado === String(i) ? `<p role="status" style="color:var(--bien-t)">Pedido copiado. Pégalo en WhatsApp.</p>` : ""}</div></details>`).join("")}</section>
    <section class="b-sec"><div class="fila-t"><h2 class="sec">Lo que mandaste hace poco</h2><a class="enl enl-t" href="#misede/cargaste">Ver todo</a></div><ul class="a-lista">${mand.slice(0, 3).map(([t, f, d, e]) => `<li><p style="font-weight:600">${t} · ${f}</p><p class="sub">${d}</p>${est("transito", e, { quieto: true })}</li>`).join("")}</ul></section>
    <p class="mini" style="font-weight:400">Octubre de 2026: en cierre. Lo cierra el contador cuando las 7 partes estén listas.</p>`;
}
AY.miSede = { t: "Mi sede", h: `<p>«Te falta hoy» es tu lista corta, con lo más urgente arriba. Lo que tiene plazo va debajo.</p><p class="sub">Octubre de 2026: en cierre. Lo cierra el contador cuando las 7 partes estén listas.</p>` };
AY.pedir = { t: "Lo que te toca pedir esta semana", h: `<p>Por proveedor, con lo que se consumió en las últimas semanas y lo que hay en la sede. El costo es el promedio: el precio lo confirma el proveedor.</p><p class="sub">Calculado el 10 de noviembre de 2026, 6:30 a. m.</p>` };
CAPAS.msPor = (i) => { const p = PEND().concat(PLAZO)[Number(i)]; return { t: p.t, h: `<p>${p.por}</p>` }; };
CAPAS.msPedido = (i) => { const [prov, n, tot, items] = PEDIR[Number(i)]; return { t: prov, sub: `${n} · total estimado ${pesos(tot)}`, h: `<ul class="filas">${items.map(([c, pr, v]) => `<li class="f" style="padding:6px 0;min-height:40px"><span class="n"><b class="num">${c}</b> de ${pr}</span><span class="v">${pesos(v)}</span></li>`).join("")}</ul>${ms().copiado === String(i) ? `<p role="status" style="color:var(--bien-t);font-weight:600">Pedido copiado. Pégalo en WhatsApp.</p>` : ""}`, pie: `<button type="button" class="btn prim" data-a="msCopiar" data-i="${i}">${ic("copy")}Copiar el pedido</button>` }; };
function miSedeDespues() {
  const ps = PEND(), mand = MANDASTE(), pz = abierto("ms-plazo"), pd = abierto("ms-pedir"), mn = abierto("ms-mand"), tel = modo() === "tel";
  const subir = `<a class="btn${tel && !ps.length ? " prim" : ""} ancho" href="#misede/subir" style="white-space:normal">${ic("paperclip")}Subir un recibo o una factura en papel</a>`;
  return `<div class="fila-t"><div><h1 class="titulo">Hola, Luz Dary ${q("miSede")}</h1><p class="sub">Circunvalar · ${D.hoyCorto}</p></div>${tel ? "" : `<div style="max-width:340px">${subir}</div>`}</div>${avisosHTML("despues")}${guiaRol(GUIAS.colaborador)}
    <section class="b-sec" data-ancla="falta"><h2 class="sec">${ps.length ? `Te falta hoy <span class="sec-n num" style="background:var(--texto);color:#fff">${ps.length}</span>` : `${ic("circle-check")}No te falta nada hoy`}</h2>
      <ul class="pend">${ps.map((p, i) => `<li class="caja${i === 0 ? " en-foco" : ""}"><div class="pend-c"><p><b>${p.t}</b></p><p class="mini">${p.corto}</p>${p.e}</div>${p.dos ? `<div class="pend-b"><button type="button" class="btn${i === 0 ? " prim" : ""}" data-a="msLlego">Llegó todo</button><a class="btn" href="#misede/llego">Llegó distinto</a></div>` : `<div class="pend-b"><a class="btn${i === 0 ? " prim" : ""}" href="${p.boton[1]}">${p.boton[0]}</a></div>`}</li>`).join("")}</ul></section>
    <section class="caja"><button type="button" class="pleg-cab" data-a="plegar" data-id="ms-plazo" aria-expanded="${pz}"><span class="t">Con plazo</span><span class="res"><b class="num">${PLAZO.length}</b> · el más cercano, 25 nov.</span>${ic("chev-d", "giro")}</button>
      ${pz ? `<div class="filas${ap("ms-plazo")}" style="border-top:1px solid var(--borde)">${PLAZO.map((p) => `<a class="f" href="${p.boton[1]}"><span class="n">${p.t}<small>${p.plazo}</small></span><span class="cambiar">${p.boton[0]}</span></a>`).join("")}</div>` : ""}</section>
    <section class="caja"><div class="coin" style="padding-right:8px"><button type="button" class="pleg-cab" style="flex:1;width:auto" data-a="plegar" data-id="ms-pedir" aria-expanded="${pd}"><span class="t">Lo que te toca pedir esta semana</span><span class="res"><b class="num">3</b> proveedores</span>${ic("chev-d", "giro")}</button>${q("pedir")}</div>
      ${pd ? `<div class="filas${ap("ms-pedir")}" style="border-top:1px solid var(--borde)">${PEDIR.map(([prov, n, tot], i) => `<button type="button" class="f" data-a="capa" data-c="msPedido" data-arg="${i}"><span class="n">${prov}<small>${n}</small></span><span class="v"><b>${pesos(tot)}</b></span>${ic("chev-r")}</button>`).join("")}</div>` : ""}</section>
    <section class="caja"><button type="button" class="pleg-cab" data-a="plegar" data-id="ms-mand" aria-expanded="${mn}"><span class="t">Lo que mandaste hace poco</span><span class="res"><b class="num">${mand.length}</b></span>${ic("chev-d", "giro")}</button>
      ${mn ? `<div class="filas${ap("ms-mand")}" style="border-top:1px solid var(--borde)">${mand.slice(0, 3).map(([t, f, d, e]) => `<div class="f"><span class="n">${t}<small>${f} · ${d}</small></span>${est("transito", e, { quieto: true })}</div>`).join("")}<a class="f" href="#misede/cargaste"><span class="n" style="color:var(--accion)">Ver todo</span>${ic("chev-r")}</a></div>` : ""}</section>
    ${tel ? `<div class="barra-fija" style="padding:8px">${subir}</div>` : ""}`;
}

// ----- Subir un recibo: tres pasos -----
const TIPOS = [["factura", "Factura en papel de un proveedor", "Un proveedor que no da factura electrónica"], ["caja", "Recibo de caja menor", "Un pago pequeño en efectivo: un domicilio, un repuesto"], ["nose", "No sé", "Natalia lo decide"]];
function subirPantalla(antes) {
  const m = ms(), n = m.paso;
  const puntos = antes ? `<p class="sub">Paso ${n} de 3</p>` : `<p class="pasos-n" aria-label="Paso ${n} de 3">${[1, 2, 3].map((k) => `<span class="${k === n ? "act" : k < n ? "ok" : ""}">${k < n ? ic("check") : k}</span>${k < 3 ? "<i></i>" : ""}`).join("")}</p>`;
  if (n === 4) return `<section class="caja forma" style="align-items:flex-start"><h1 class="titulo" style="font-size:20px">${antes ? "" : `<span style="color:var(--bien-t);display:inline-flex">${ic("circle-check", "g")}</span>`}Listo. Lo recibió Natalia Restrepo${antes ? ", la auxiliar contable" : ""}.</h1>
      ${antes ? `<p>Ahora dice «Por revisar». Si le falta algo, te lo devuelve y te aparece arriba en Mi sede, con lo que tienes que hacer.</p>` : ""}<div>${est("revisar", "Por revisar")}</div>
      ${E.deshacer ? `<button type="button" class="btn" data-a="deshacer">${ic("undo")}Deshacer (<span data-seg class="num">5</span>${antes ? " s" : ""})</button>` : E.aviso ? `<p class="sub">${antes ? E.aviso.largo : E.aviso.corto}</p>` : ""}
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="msOtro">Subir otro</button><a class="btn prim" href="#misede">Volver a Mi sede</a></div></section>`;
  if (n === 1) return `${volverMS()}<div>${puntos}<h1 class="titulo">Tómale una foto al recibo</h1><p class="sub">Que se lean el nombre, la fecha y el valor.</p></div>
    <button type="button" class="btn prim ancho" style="min-height:56px" data-a="msPaso" data-n="2">${ic("paperclip", "g")}Tomar la foto</button><button type="button" class="btn ancho" data-a="msPaso" data-n="2">Elegir una foto que ya tengo</button>`;
  if (n === 2) return `${volverMS()}<div>${puntos}<h1 class="titulo">¿Qué es?${antes ? "" : " " + q("queEs")}</h1></div>
    ${TIPOS.map(([k, t, a]) => `<label class="opcion"><input type="radio" name="tipo" ${m.tipo === k ? "checked" : ""} data-a="msTipo" data-t="${k}"><span><b>${t}</b>${antes ? `<small>${a}</small>` : ""}</span></label>`).join("")}
    <div style="display:flex;gap:8px"><button type="button" class="btn" data-a="msPaso" data-n="1">${ic("chev-l")}Atrás</button><button type="button" class="btn prim" style="flex:1" data-a="msPaso" data-n="3">Seguir</button></div>`;
  return `${volverMS()}<div>${puntos}<h1 class="titulo">¿A quién le pagaste y cuánto?${antes ? "" : " " + q("cuanto")}</h1></div>
    <div><label class="et" for="s-q">A quién (opcional)</label><input class="campo" id="s-q" autocomplete="off"></div><div><label class="et" for="s-c">Cuánto (opcional)</label><input class="campo" id="s-c" inputmode="numeric" placeholder="$">${antes ? `<p class="mini" style="font-weight:400;margin-top:4px">Escríbelo como quieras: 45000, 45.000 o $ 45.000. Si no lo sabes, déjalo vacío: Natalia lo completa.</p>` : ""}</div>
    <div style="display:flex;gap:8px"><button type="button" class="btn" data-a="msPaso" data-n="2">${ic("chev-l")}Atrás</button><button type="button" class="btn prim" style="flex:1" data-a="msEnviar">Enviar el soporte</button></div>`;
}
AY.queEs = { t: "¿Qué es?", h: `<dl class="dl" style="grid-template-columns:1fr">${TIPOS.map(([, t, a]) => `<dt>${t}</dt><dd>${a}</dd>`).join("")}</dl>` };
AY.cuanto = { t: "A quién y cuánto", h: `<p>Escríbelo como quieras: 45000, 45.000 o $ 45.000. Si no lo sabes, déjalo vacío: Natalia lo completa.</p>` };

// ----- Cuadrar la caja -----
const DIAS_CAJA = Array.from({ length: 13 }, (_, i) => (i < 4 ? `${28 + i} de octubre` : `${i - 3} de noviembre`));
const TXT_CAJA = "Cuenta el efectivo de cada día y escribe cuánto había. Al guardar, la plataforma lo compara con lo que vendió en efectivo y te dice si cuadra; si un día no lo contaste todavía, déjalo vacío.";
const TXT_CAJA2 = "Si no cuadra, puedes contarlo otra vez: el último conteo es el que vale y la auxiliar ve los dos. Las ventas de tu sede salen del archivo de tu punto de venta, que cargas en Inventarios.";
AY.caja = { t: "Cuadrar la caja", h: `<p>${TXT_CAJA}</p><p class="sub">En pesos, como quieras: 84760 u 84.760.</p><p class="sub">${TXT_CAJA2}</p>` };
function cajaPantalla(antes) {
  const m = ms();
  const resultado = `<section class="caja" style="border-color:var(--atencion-b);background:var(--atencion-f);padding:14px 16px;display:flex;flex-direction:column;gap:8px"><p style="font-weight:600;color:var(--atencion-t)">Contaste $ 640.000: faltan $ 12.400.</p><p>${antes ? "Queda anotado y lo revisa Natalia, la auxiliar. No tienes que hacer nada más, salvo que encuentres el dinero." : "Lo revisa Natalia. No tienes que hacer nada más."}</p><div><button type="button" class="btn" data-a="msCajaOtra">Contar otra vez</button></div></section>`;
  const filas = `<section class="caja"><ul class="filas">${DIAS_CAJA.map((d, i) => `<li class="f" style="min-height:52px"><label class="n" for="cj-${i}">${d}</label><input class="campo" id="cj-${i}" inputmode="numeric" placeholder="$" style="width:140px;text-align:right" ${i === 0 ? 'value="640.000"' : ""}></li>`).join("")}</ul></section>`;
  if (antes) return `${volverMS()}<div><h1 class="titulo" style="white-space:normal">Cuadrar la caja de 13 días</h1><p class="sub">${TXT_CAJA}</p></div>
    ${m.caja ? `<div class="aviso bien">${ic("circle-check")}<span class="txt"><b>Listo.</b> Listo: quedó la caja del 2026-10-28 con $ 640.000 contados.</span></div><h2 class="sec">Lo que contaste</h2>${resultado}` : ""}
    ${filas}<p class="mini" style="font-weight:400">En pesos, como quieras: 84760 u 84.760.</p><div><label class="et" for="cj-n">Nota (opcional)</label><textarea class="campo" id="cj-n" rows="2" placeholder="Por ejemplo: se pagó el hielo con la caja…"></textarea></div>
    <button type="button" class="btn prim ancho" data-a="msCaja">Guardar los 13 días</button><p class="mini" style="font-weight:400">${TXT_CAJA2}</p>`;
  return `${volverMS()}<div class="fila-t"><h1 class="titulo">Cuadrar la caja ${q("caja")}</h1>${m.caja ? "" : est("problema", "13 días")}</div>
    ${m.caja ? `${resultado}<a class="btn prim ancho" href="#misede">Volver a Mi sede</a>` : `<p class="sub">Cuánto efectivo había cada día. Si no lo contaste, déjalo vacío.</p>${filas}
    <details class="a-txt"><summary>Agregar una nota</summary><textarea class="campo" rows="2" aria-label="Nota" placeholder="Por ejemplo: se pagó el hielo con la caja…"></textarea></details>
    <div class="barra-fija" style="padding:8px"><button type="button" class="btn prim ancho" data-a="msCaja">Guardar los 13 días</button></div>`}`;
}

// ----- Recibir un pedido (llegó distinto) -----
const ITEMS_LLEGO = [["Desengrasante industrial", "12 gal."], ["Jabón líquido", "6 gal."], ["Bolsas de basura", "10 paq."]];
AY.llego = { t: "Qué pasa después", h: `<p>La auxiliar lo ve como «Recibido distinto a lo facturado» y decide con el contador si se pide una nota crédito.</p>` };
function llegoPantalla(antes) {
  return `${volverMS()}<div><h1 class="titulo" style="white-space:normal">Lo que llegó de Aseo Total S.A.S.${antes ? "" : " " + q("llego")}</h1><p class="sub">Compra del 23 de octubre de 2026 · ${antes ? "factura FV-2291 · " : ""}$ 1.239.700</p></div>
    <p>${antes ? "Escribe lo que de verdad llegó. Lo demás déjalo igual." : "Cambia solo lo que llegó distinto."}</p>
    <section class="caja"><ul class="filas">${ITEMS_LLEGO.map(([d, c], i) => `<li class="f" style="min-height:56px"><label class="n" for="ll-${i}">${d}<small>${antes ? "Dice la factura: " : "Factura: "}${c}</small></label><input class="campo" id="ll-${i}" inputmode="decimal" value="${c.split(" ")[0]}" style="width:96px;text-align:right"></li>`).join("")}</ul></section>
    ${antes ? `<div><label class="et" for="ll-n">¿Qué pasó? (opcional)</label><textarea class="campo" id="ll-n" rows="2" placeholder="Por ejemplo: dos galones llegaron rotos…"></textarea></div>` : `<details class="a-txt"><summary>Contar qué pasó</summary><textarea class="campo" rows="2" aria-label="¿Qué pasó?" placeholder="Por ejemplo: dos galones llegaron rotos…"></textarea></details>`}
    <button type="button" class="btn prim ancho" data-a="msGuardaLlego">Guardar lo que llegó</button>${antes ? `<p class="mini" style="font-weight:400">La auxiliar lo ve como «Recibido distinto a lo facturado» y decide con el contador si se pide una nota crédito.</p>` : ""}`;
}

// ----- Conteo de inventario -----
const CONTEO = [["Materia prima", [["Arroz", "kg"], ["Papa", "kg"], ["Pollo", "kg"], ["Res", "kg"], ["Cerdo", "kg"], ["Tomate", "kg"], ["Cebolla", "kg"], ["Aguacate", "und"], ["Plátano", "und"], ["Queso", "kg"], ["Leche", "l"], ["Huevos", "und"], ["Aceite", "l"], ["Harina", "kg"], ["Azúcar", "kg"], ["Sal", "kg"], ["Café", "kg"], ["Fríjol", "kg"], ["Limón", "kg"], ["Cilantro", "atado"]]], ["Aseo", [["Desengrasante", "gal."], ["Jabón líquido", "gal."], ["Cloro", "gal."], ["Bolsas de basura", "paq."], ["Esponjas", "und"], ["Guantes", "par"], ["Papel higiénico", "rollo"], ["Toallas de papel", "rollo"]]], ["Empaques", [["Caja para llevar", "und"], ["Vaso 12 oz", "und"], ["Tapa de vaso", "und"], ["Servilletas", "paq."], ["Bolsa de papel", "und"], ["Cubiertos desechables", "paq."]]]];
const TXT_CONTEO = "Cuenta lo que hay en la sede Circunvalar y escribe cuánto, en la unidad que dice cada producto. Primero la materia prima, después el aseo y al final los empaques. Lo que no contaste, déjalo vacío.";
const TXT_CONTEO2 = "El contador lo compara con lo que dicen las ventas, las compras y el conteo anterior. Si cuentas otra vez el mismo día, vale el último.";
AY.conteo = { t: "Conteo de inventario", h: `<p>${TXT_CONTEO}</p><p class="sub">Con coma para los decimales: 14,5. Sin puntos de miles.</p><p class="sub">${TXT_CONTEO2}</p>` };
const filasConteo = (items, g) => `<ul class="filas">${items.map(([p, u], i) => `<li class="f" style="min-height:52px"><label class="n" for="ct-${g}-${i}">${p}<small>en ${u}</small></label><input class="campo" id="ct-${g}-${i}" inputmode="decimal" style="width:96px;text-align:right"></li>`).join("")}</ul>`;
function conteoPantalla(antes) {
  if (antes) return `${volverMS()}<div><h1 class="titulo">Conteo de inventario</h1><p class="sub">${TXT_CONTEO}</p></div><div><label class="et" for="ct-d">Día del conteo (noviembre de 2026)</label><input class="campo" id="ct-d" type="date" value="2026-11-10" style="width:auto"></div><p class="mini" style="font-weight:400">Con coma para los decimales: 14,5. Sin puntos de miles.</p>
    ${CONTEO.map(([g, items], k) => `<section class="caja"><h2 class="sec" style="padding:12px 16px 4px">${g} (${items.length})</h2>${filasConteo(items, k)}</section>`).join("")}<button type="button" class="btn prim ancho" data-a="msConteo">Guardar el conteo</button><p class="mini" style="font-weight:400">${TXT_CONTEO2}</p>`;
  return `${volverMS()}<div class="fila-t"><h1 class="titulo">Conteo de inventario ${q("conteo")}</h1><input class="campo" type="date" value="2026-11-10" aria-label="Día del conteo" style="width:auto"></div>
    <p class="sub">Lo que no contaste, déjalo vacío.</p>
    ${CONTEO.map(([g, items], k) => { return `<details class="a-det" ${k === 0 ? "open" : ""}><summary>${g}<span class="der"><b class="num">${items.length}</b> productos ${ic("chev-d")}</span></summary><div style="padding:0">${filasConteo(items, k)}</div></details>`; }).join("")}
    <div class="barra-fija" style="padding:8px"><button type="button" class="btn prim ancho" data-a="msConteo">Guardar el conteo</button></div>`;
}

// ----- Lo que cargaste -----
const ARCHIVOS = [["ventas-circunvalar-octubre.csv", "Inventarios · 9 de noviembre, 4:12 p. m.", est("transito", "Recibido, sin procesar", { quieto: true })], ["conteo-circunvalar-octubre.csv", "Inventarios · 31 de octubre, 6:40 p. m.", est("bien", "Procesado", { quieto: true })], ["extracto-circunvalar-octubre.csv", "Conciliación bancaria · 3 de noviembre, 9:05 a. m.", est("problema", "Con error: necesita atención", { icono: "circle-x" })]];
const SOPORTES = [["Recibo de la ferretería · Ferretería La 23", "Subido 10 de noviembre, 8:20 a. m.", "Por revisar"], ["Soporte sin concepto todavía", "Subido 8 de noviembre, 5:02 p. m.", "Le faltan datos: los completa el contador"]];
function cargastePantalla(antes) {
  const mand = MANDASTE();
  const l1 = mand.map(([t, f, d, e]) => [`${t} · ${f}`, d, est("transito", e, { quieto: true })]), l3 = SOPORTES.map(([t, f, e]) => [t, f, est("transito", e, { quieto: true, cls: "parte" })]);
  const lista3 = (xs) => `<ul class="${antes ? "a-lista" : "filas"}">${xs.map(([t, d, e]) => (antes ? `<li><p style="font-weight:600">${t}</p><p class="sub">${d}</p>${e}</li>` : `<li class="f"><span class="n">${t}<small>${d}</small></span>${e}</li>`)).join("")}</ul>`;
  if (antes) return `<div><h1 class="titulo">Lo que cargaste</h1><p class="sub">Sede Circunvalar · ${mesLargo()}</p></div>${mesesHTML()}
    <section class="b-sec"><h2 class="sec">Lo que mandaste, con quién lo tiene</h2>${lista3(l1)}</section><section class="b-sec"><h2 class="sec">Archivos de tu sede</h2>${lista3(ARCHIVOS)}<p class="sub">El extracto no trae la columna de fecha. Sácalo otra vez y cárgalo en su módulo.</p></section>
    <section class="b-sec"><h2 class="sec">Tus soportes en papel</h2>${lista3(l3)}</section><section class="b-sec"><h2 class="sec">Cargar otro archivo</h2><div style="display:flex;gap:8px;flex-wrap:wrap">${["Compras", "Inventarios", "Conciliación bancaria"].map((m) => `<a class="btn chico" href="#modulos">Cargar en ${m}</a>`).join("")}</div></section>`;
  const sec = (id, t, xs, def) => { const ab = abierto(id, def); return `<section class="caja"><button type="button" class="pleg-cab" data-a="plegar" data-id="${id}" data-def="${def ? 1 : 0}" aria-expanded="${ab}"><span class="t">${t}</span><span class="res"><b class="num">${xs.length}</b></span>${ic("chev-d", "giro")}</button>${ab ? `<div style="border-top:1px solid var(--borde)">${lista3(xs)}</div>` : ""}</section>`; };
  return `<div class="cab"><div><h1 class="titulo">Lo que cargaste</h1><p class="sub">Circunvalar</p></div>${mesesHTML()}</div>
    <p class="veredicto problema" style="font-size:14px">${ic("circle-x")}<span><b>1 archivo con error.</b> Sácalo otra vez y cárgalo en Conciliación bancaria.</span></p>
    ${sec("cg-1", "Lo que mandaste", l1, true)}${sec("cg-2", "Archivos de tu sede", ARCHIVOS, false)}${sec("cg-3", "Tus soportes en papel", l3, false)}
    <section class="b-sec"><h2 class="sec">Cargar otro archivo</h2><div class="chips">${["Compras", "Inventarios", "Conciliación bancaria"].map((m) => `<a class="chip" href="#modulos">${m}</a>`).join("")}</div></section>`;
}
const MS_SUB = { subir: subirPantalla, caja: cajaPantalla, llego: llegoPantalla, conteo: conteoPantalla, cargaste: cargastePantalla };
const miSedePantalla = (antes) => (!E.sub ? (antes ? miSedeAntes() : miSedeDespues()) : MS_SUB[E.sub] ? MS_SUB[E.sub](antes) : `${volverMS()}${noCambia("Esta pantalla")}`);
P.misede = { antes: () => miSedePantalla(true), despues: () => miSedePantalla(false) };
