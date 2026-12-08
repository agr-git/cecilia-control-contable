// ---------- Bandeja (app/(privado)/bandeja/page.tsx) ----------
// La dueña ve la misma bandeja de trabajo del contador. Datos ficticios: 47 por revisar (39 coinciden con su regla,
// en cuatro grupos, y 8 traen algo distinto, dos de ellos las nóminas que le tocan a ella), 1 devuelto y 1 sin confirmar.
D.grupos = [
  { id: "g1", prov: "Distribuidora La Vega", item: "Verduras y frutas", cuenta: "6135 05", modulo: "Compras", n: 14, base: 386400, tipo: "Factura de compra", pre: "LV-10" },
  { id: "g2", prov: "Carnes del Otún", item: "Res y cerdo", cuenta: "6135 10", modulo: "Compras", n: 11, base: 1284000, tipo: "Factura de compra", pre: "FC-87" },
  { id: "g3", prov: "Redeban", item: "Depósito de datáfono", cuenta: "1110 05", modulo: "Conciliación bancaria", n: 9, base: 2046000, tipo: "Depósito de datáfono", pre: "DD-09" },
  { id: "g4", prov: "Gas Natural del Centro", item: "Gas", cuenta: "5135 55", modulo: "Egresos", n: 5, base: 398200, tipo: "Egreso", pre: "CE-04" },
];
const filasDeGrupo = (g) => Array.from({ length: g.n }, (_, i) => ({ t: `${g.tipo} ${g.pre}${String(11 + i * 3).padStart(2, "0")}`, prov: g.prov, sede: i % 3 === 2 ? "Circunvalar" : "Cable", fecha: `${2 + i * 2} de octubre de 2026`, total: g.base + i * 13700 }));
D.docs = [
  { id: "nom-cable", clase: "distinto", tu: "cable", tipo: "Nómina", sop: "de octubre", prov: "14 personas", sede: "Cable", fecha: "31 de octubre de 2026", total: 19600000, modulo: "Nómina", distinto: "Pide dos pasos: ya está validada, falta que la dueña la autorice" },
  { id: "nom-circunvalar", clase: "distinto", tu: "circunvalar", tipo: "Nómina", sop: "de octubre", prov: "13 personas", sede: "Circunvalar", fecha: "31 de octubre de 2026", total: 18820000, modulo: "Nómina", distinto: "Pide dos pasos: ya está validada, falta que la dueña la autorice" },
  { id: "fv2291", clase: "distinto", tipo: "Factura de compra", sop: "FV-2291", prov: "Aseo Total S.A.S.", sede: "Circunvalar", fecha: "23 de octubre de 2026", total: 1239700, modulo: "Compras", distinto: "Ninguna regla cubre el renglón «Desengrasante industrial»", falta: "Falta que la sede confirme lo que llegó",
    sug: { cuenta: "5195 25 · Elementos de aseo y cafetería", nivel: "baja", porque: "Solo 1 documento parecido se aprobó con esta cuenta." } },
  { id: "fc8842", clase: "distinto", tipo: "Factura de compra", sop: "FC-8842", prov: "Carnes del Otún", sede: "Cable", fecha: "27 de octubre de 2026", total: 3412000, modulo: "Compras", distinto: "Precio fuera de tolerancia: 18 % más que la última compra" },
  { id: "lv1093", clase: "distinto", tipo: "Factura de compra", sop: "LV-1093", prov: "Distribuidora La Vega", sede: "Cable", fecha: "29 de octubre de 2026", total: 684500, modulo: "Compras", distinto: "Recibido distinto a lo facturado: llegaron 3 cajas menos" },
  { id: "ai0077", clase: "distinto", tipo: "Ajuste de inventario", sop: "AI-0077", prov: "Conteo de fin de mes", sede: "Circunvalar", fecha: "31 de octubre de 2026", total: 486300, modulo: "Inventarios", distinto: "Diferencia fuera de tolerancia" },
  { id: "dd0931", clase: "distinto", tipo: "Depósito de datáfono", sop: "DD-0931", prov: "Redeban", sede: "Cable", fecha: "30 de octubre de 2026", total: 2184500, modulo: "Conciliación bancaria", distinto: "Depósito con diferencia de $ 36.000" },
  { id: "ce0417", clase: "distinto", tipo: "Egreso", sop: "CE-0417", prov: "Gas Natural del Centro", sede: "Circunvalar", fecha: "28 de octubre de 2026", total: 412800, modulo: "Egresos", distinto: "Total distinto a la suma de renglones" },
  { id: "fv3310", clase: "devuelto", tipo: "Factura de compra", sop: "FV-3310", prov: "Lácteos El Pomar", sede: "Cable", fecha: "14 de octubre de 2026", total: 842600, modulo: "Compras", frase: "World Office no encontró al proveedor", hacer: "créalo en World Office y vuelve a enviar el documento" },
  { id: "ce0402", clase: "sinconf", tipo: "Egreso", sop: "CE-0402", prov: "Aguas de Manizales", sede: "Cable", fecha: "20 de octubre de 2026", total: 318400, modulo: "Egresos" },
];
D.casos = [
  ["Compras", 11, [["Total distinto a la suma de renglones", "Circunvalar", "corregir el documento o descartarlo"], ["Factura duplicada", "Cable", "descartar la que sobra"], ["Recibido distinto a lo facturado", "Cable", "confirmar con la sede lo que llegó"]]],
  ["Inventarios", 7, [["Receta sin ingrediente", "Circunvalar", "completar la receta en World Office"], ["Diferencia fuera de tolerancia", "Cable", "revisar el conteo con la sede"]]],
  ["Conciliación bancaria", 6, [["Venta con forma de pago desconocida", "Cable", "asignar la forma de pago"], ["Depósito de datáfono con diferencia", "Cable", "comparar con el extracto"]]],
  ["Nómina", 1, [["Novedad incompleta", "Circunvalar", "pedir a la sede las horas que faltan"]]],
];
const bDocs = (clase) => D.docs.filter((d) => d.clase === clase && !E.b.fuera?.[d.id] && !(d.tu && (E.rol !== "dueno" || !nomPend().includes(d.tu))));
const bGrupos = () => D.grupos.filter((g) => !E.b.gFuera?.[g.id]);
const nCoinciden = () => bGrupos().reduce((a, g) => a + g.n, 0);
const nPorRevisar = () => nCoinciden() + bDocs("distinto").length;
const nPorEnviar = () => D.grupos.filter((g) => E.b.gFuera?.[g.id]).reduce((a, g) => a + g.n, 0) + D.docs.filter((d) => d.clase === "distinto" && !d.tu && E.b.fuera?.[d.id]).length + (2 - nomPend().length);
const bMarcados = () => bDocs("distinto").filter((d) => !d.tu && E.b.marcados?.[d.id]);
const nombreDoc = (d) => `${d.tipo} ${d.sop}`;

function bAprobar(docs, grupos) {
  const antes = { fuera: Object.assign({}, E.b.fuera), gFuera: Object.assign({}, E.b.gFuera), marcados: Object.assign({}, E.b.marcados) };
  E.b.fuera = Object.assign({}, E.b.fuera); E.b.gFuera = Object.assign({}, E.b.gFuera);
  docs.forEach((id) => (E.b.fuera[id] = true));
  grupos.forEach((id) => (E.b.gFuera[id] = true));
  E.b.marcados = {};
  const n = docs.length + D.grupos.filter((g) => grupos.includes(g.id)).reduce((a, g) => a + g.n, 0);
  E.capa = null;
  conDeshacer({
    largo: `<b>Listo.</b> ${plural(n, "documento aprobado: quedó", "documentos aprobados: quedaron")} por enviar a World Office.`, corto: `${plural(n, "documento aprobado", "documentos aprobados")}.`, etiqueta: "Deshacer",
    vencido: "Ya no se puede deshacer: pasaron los 5 segundos. Se envía desde «Por enviar a World Office».", vencidoCorto: "Aprobados. Se envían desde «Por enviar a World Office».",
    deshecho: "Se deshizo. Los documentos volvieron a «Por revisar».", deshechoCorto: "Deshecho. Volvieron a «Por revisar».",
    deshace: () => Object.assign(E.b, antes),
  });
  return { arriba: true };
}
ACC.bMarca = (d) => { E.b.marcados = Object.assign({}, E.b.marcados, { [d.id]: !E.b.marcados?.[d.id] }); };
ACC.bTodos = () => bAprobar([], bGrupos().map((g) => g.id));
ACC.bGrupo = (d) => bAprobar([], [d.id]);
ACC.bMarcados = () => bAprobar(bMarcados().map((d) => d.id), []);
ACC.bDoc = (d) => bAprobar([d.id], []);
ACC.bAutorizar = (d) => { E.capa = null; autorizarNominas([d.s]); return { arriba: true }; };
ACC.bPreguntar = (d) => { E.b.fuera = Object.assign({}, E.b.fuera, { [d.id]: true }); E.capa = null; E.deshacer = null; E.aviso = { largo: "<b>Listo.</b> World Office ya lo tenía: quedó confirmado y no se envió otra vez.", corto: "World Office ya lo tenía. Quedó confirmado.", icono: "circle-check" }; return { arriba: true }; };
ACC.bAbrir = (d) => { E.b.abierto = d.id; };
const bVistaDe = () => E.b.vista || "todo";
const PEST = () => [["todo", "Todo", null], ["revisar", "Por revisar", nPorRevisar()], ["atencion", "Necesita atención", D.atencion], ["devueltos", "Devueltos", bDocs("devuelto").length], ["sinconf", "Sin confirmar", bDocs("sinconf").length]];

// ----- Antes -----
function bFilaAntes(d, conDistinto) {
  const esc_ = modo() === "esc";
  return `<li class="a-doc${esc_ && E.b.abierto === d.id ? " abierta" : ""}"><input type="checkbox" ${E.b.marcados?.[d.id] ? "checked" : ""} data-a="bMarca" data-id="${d.id}" aria-label="Marcar ${nombreDoc(d)}">
    <div class="a-doc-c"><p><a class="enl" href="#documento">${nombreDoc(d)}</a> · ${d.prov} ${d.sug ? `${est("sugerido", "Sugerido")} ${est("atencion", "Confianza baja", { icono: null })}` : ""}</p>
      <p class="mini" style="font-weight:400">Sede ${d.sede} · ${d.fecha}${d.falta ? " · " + d.falta : ""}</p>${conDistinto && d.distinto ? `<p class="mini" style="color:var(--atencion-t)">${d.distinto}</p>` : ""}</div>
    <span class="num" style="font-weight:600;white-space:nowrap">${pesos(d.total)}</span>${esc_ ? `<button type="button" class="b-chev" style="margin:0" data-a="bAbrir" data-id="${d.id}" aria-label="Ver ${nombreDoc(d)} en la tarjeta">${ic("file-text")}</button>` : ""}</li>`;
}
const PARES = (d) => [["Proveedor · del archivo cargado", d.prov], ["Cuenta · " + (d.sug ? "sugerida por el modelo" : "de la regla del proveedor"), d.sug ? d.sug.cuenta : "6135 05 · Materia prima"], ["Centro de costo · de la sede que lo cargó", d.sede], ["Fecha · del archivo cargado", d.fecha], ["Subtotal · del archivo cargado", pesos(Math.round(d.total / 1.19))], ["IVA · del parámetro de la empresa", pesos(d.total - Math.round(d.total / 1.19))], ["Total · del archivo cargado", pesos(d.total)], ["Forma de pago · de la regla del proveedor", "Crédito a 30 días"]];
function bTarjetaAntes(d) {
  return `<aside class="caja en-foco a-tarjeta" aria-label="Documento abierto"><p class="mini" style="font-weight:400">${d.modulo} · Sede ${d.sede}</p><h2 class="sec">${nombreDoc(d)}</h2><p>${d.prov}</p>
    <p class="num" style="font-size:20px;font-weight:700">${pesos(d.total)}</p><p class="mini" style="font-weight:400">${d.fecha}</p>
    ${d.distinto ? `<div class="a-caja at">${d.distinto}</div>` : ""}
    ${d.sug ? `<div class="a-caja sug"><h3 style="display:flex;gap:6px;align-items:center;font-size:14px">${ic("sparkles")}Sugerido</h3><p>Cuenta: ${d.sug.cuenta}.</p><p>Origen: Sugerido por el modelo de lenguaje; no fijó ningún monto.</p><p>Confianza: ${est("atencion", "Confianza baja", { icono: null })} ${d.sug.porque}</p><p>Por qué: Ninguna regla cubre ese renglón.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn chico" data-a="bDoc" data-id="${d.id}">Usar esta cuenta y aprobar <span class="tecla">U</span></button><a class="btn chico" href="#documento">Elegir otra cuenta… <span class="tecla">E</span></a></div></div>` : ""}
    <dl style="display:flex;flex-direction:column;gap:6px">${PARES(d).map(([k, v]) => `<div><dt class="mini" style="font-weight:400">${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    <a class="btn fant" href="#documento" style="align-self:flex-start">Abrir el documento completo</a></aside>`;
}
function bandejaAntes() {
  const v = bVistaDe(), esc_ = modo() === "esc", todo = v === "todo";
  const dev = bDocs("devuelto"), sin = bDocs("sinconf"), dist = bDocs("distinto"), grupos = bGrupos(), coin = nCoinciden();
  const marc = bMarcados().length;
  const abierto = D.docs.find((d) => d.id === E.b.abierto) || dist[2] || dist[0];
  const pest = `<nav class="a-pest" aria-label="Vistas de la bandeja">${PEST().map(([k, t, n]) => `<button type="button" data-a="bVista" data-v="${k}" ${v === k ? 'aria-current="true"' : ""}>${t}${n === null ? "" : ` <span class="n num">${n}</span>`}</button>`).join("")}</nav>`;
  const bDev = dev.length ? `<section class="a-bloque rojo"><h2 class="sec" style="color:var(--problema-t)">${ic("circle-x")}Devuelto por World Office (${dev.length})</h2><p class="sub">World Office no los recibió. Cada uno dice por qué y qué hacer; al corregirlo sale otra vez con el mismo número, así que no se duplica.</p>
    <ul class="a-lista">${dev.map((d) => `<li style="display:flex;flex-direction:column;gap:4px;align-items:flex-start"><p><b>${nombreDoc(d)}</b> · ${d.prov} · Sede ${d.sede} · ${pesos(d.total)}</p><p style="color:var(--problema-t)">${d.frase}.</p><p class="sub">Qué hacer: ${d.hacer}.</p><a class="btn chico" href="#documento">Abrir y corregir</a></li>`).join("")}</ul></section>` : "";
  const bSin = sin.length ? `<section class="a-bloque ambar"><h2 class="sec" style="color:var(--atencion-t)">${ic("circle-help")}Sin confirmar (${sin.length})</h2><p class="sub">Se enviaron y World Office no alcanzó a responder: no se sabe si los recibió. Antes de reintentar se le pregunta si ya lo tiene; solo si no lo tiene sale otra vez, con el mismo número.</p>
    <ul class="a-lista">${sin.map((d) => `<li style="display:flex;flex-direction:column;gap:6px;align-items:flex-start"><p><a class="enl" href="#documento">${nombreDoc(d)}</a> · ${d.prov} · ${pesos(d.total)}</p><button type="button" class="btn chico" style="white-space:normal" data-a="bPreguntar" data-id="${d.id}">Preguntar a World Office y reintentar si hace falta</button></li>`).join("")}</ul></section>` : "";
  const cola = `<div class="a-col">
      ${coin ? `<div class="caja" style="padding:14px 16px;display:flex;flex-direction:column;gap:8px"><h3 style="font-size:14px;display:flex;gap:6px;align-items:center">${ic("list-checks")}Coinciden con su regla</h3><p>${coin} documentos coinciden con su regla y no traen nada distinto. Más abajo, agrupados por regla, por si quieres mirarlos.</p><div><button type="button" class="btn prim" data-a="bTodos">Aprobar las ${coin}</button></div></div>` : ""}
      ${dist.length ? `<div class="caja" style="border-color:var(--atencion-b)"><div style="padding:12px 16px 4px"><h3 style="font-size:14px;color:var(--atencion-t)">Distintos: conviene abrirlos (${dist.length})</h3><p class="mini" style="font-weight:400">Cada uno dice qué trae de distinto. No se marcan solos.</p></div><ul class="a-docs">${dist.map((d) => bFilaAntes(d, true)).join("")}</ul></div>` : ""}
      ${grupos.map((g) => `<details class="a-det"><summary>${ic("chev-r")}<span style="font-weight:500">${g.prov}, ítem «${g.item}» → cuenta ${g.cuenta}</span><span class="estado transito" style="margin-left:auto">${g.modulo}</span><span class="der" style="margin-left:0">${g.n} documentos</span></summary>
        <div><p class="sub">${g.n} documentos coinciden con esta regla, sin nada distinto.</p><ul class="a-docs">${filasDeGrupo(g).slice(0, 4).map((f, i) => bFilaAntes({ id: g.id + i, tipo: f.t, sop: "", prov: f.prov, sede: f.sede, fecha: f.fecha, total: f.total }, false)).join("")}</ul><p class="mini" style="font-weight:400">[maqueta] y ${g.n - 4} más.</p><div><button type="button" class="btn chico" data-a="bGrupo" data-id="${g.id}">Aprobar los ${g.n} de este grupo</button></div></div></details>`).join("")}
    </div>`;
  const bRev = nPorRevisar() ? `<section style="display:flex;flex-direction:column;gap:10px"><h2 class="sec">Por revisar (${nPorRevisar()})</h2><p class="sub">${coin} coinciden con su regla y ${dist.length} traen algo distinto.</p>
    ${esc_ ? `<p class="mini" style="font-weight:400">Con teclado: <span class="tecla">J</span> <span class="tecla">K</span> moverse, <span class="tecla">X</span> marcar, <span class="tecla">T</span> todos, <span class="tecla">A</span> aprobar los marcados, <span class="tecla">D</span> devolver a la sede el enfocado; en el documento abierto, <span class="tecla">U</span> usar la cuenta sugerida y <span class="tecla">E</span> elegir otra.</p>` : ""}
    ${esc_ && abierto ? `<div class="a-band">${cola}${bTarjetaAntes(abierto)}</div>` : cola}
    <div class="barra-fija"><span class="sub">${marc === 0 ? "Marca los que quieras aprobar" : marc === 1 ? "1 marcado" : marc + " marcados"}</span><button type="button" class="btn${marc ? " prim" : ""}" ${marc ? "" : 'aria-disabled="true"'} data-a="bMarcados">Aprobar los marcados</button></div></section>`
    : `<section><h2 class="sec">Por revisar (0)</h2><p class="sub">Nada espera revisión.</p></section>`;
  const sugeridos = dist.filter((d) => d.sug).length;
  const extra = `<section class="caja a-tar"><h2 class="sec">${ic("sparkles")}Lo que la plataforma hizo por su cuenta</h2><p class="sub">${plural(sugeridos, "documento por revisar trae", "documentos por revisar traen")} una cuenta sugerida por el modelo, marcada «Sugerido»: ninguna regla cubría ese renglón. El modelo solo eligió una cuenta y un centro de costo del catálogo; los montos salen del archivo. Aprobarlo no le quita la marca, y nunca se aprueba solo. 0 documentos se aprobaron solos y están por enviar a World Office: cumplen lo que la dueña activó.</p><div><a class="btn chico" href="#aprobacion">Ver qué se aprueba solo</a></div></section>
    <section class="caja a-tar"><h2 class="sec">Soportes en papel (10)</h2><p class="sub">3 por completar · 0 por decidir cómo se registran · 1 por registrar a mano en World Office · 0 traen CUFE: son facturas electrónicas. Recibos, cuentas de cobro y caja menor, con su foto.</p><div><a class="btn chico" href="#modulos">Ver los soportes</a></div></section>
    <section class="caja a-tar"><h2 class="sec">Por enviar a World Office (${nPorEnviar()})</h2><p class="sub">Ya están aprobados. Se envían desde «Por enviar a World Office», donde se ve el cuerpo exacto de cada uno.</p><div><a class="btn chico" href="#salida">Ir a enviarlos</a></div></section>
    <section class="caja a-tar"><h2 class="sec">Por módulo</h2><ul class="filas">${[["Compras", 30, 11, 2], ["Conciliación bancaria", 10, 6, 1], ["Egresos", 6, 0, 0], ["Inventarios", 1, 7, 0], ["Nómina", 0, 1, 0]].map(([m, r, a, f]) => `<li style="padding:8px 0;display:flex;flex-wrap:wrap;gap:4px 14px"><b style="min-width:150px">${m}</b><a class="enl" href="#modulos">${r} por revisar</a><a class="enl" href="#modulos">${a} necesitan atención</a><a class="enl" href="#modulos">${f} fuentes sin procesar</a></li>`).join("")}</ul><p class="mini" style="font-weight:400">Solo aparecen los módulos y las sedes sobre los que tienes permiso.</p></section>`;
  const atencion = `<section style="display:flex;flex-direction:column;gap:10px"><h2 class="sec" style="color:var(--atencion-t)">${ic("triangle-alert")}Necesita atención (${D.atencion})</h2><p class="sub">Cada caso dice por qué quedó ahí y qué sigue; uno solo no detiene a los demás. Se resuelve en su módulo.</p>
      ${D.casos.map(([m, n, cs]) => `<div class="caja a-tar"><div class="fila-t"><h3 style="font-size:14px">${m} · ${plural(n, "caso", "casos")}</h3><a class="btn chico" href="#modulos">Atender en ${m}</a></div><ul style="display:flex;flex-direction:column;gap:6px">${cs.map(([mot, sede, sig]) => `<li><b>${mot}</b> · Sede ${sede}. Qué sigue: ${sig}.</li>`).join("")}</ul><p class="mini" style="font-weight:400">[maqueta] ${n > cs.length ? `y ${n - cs.length} más.` : ""}</p></div>`).join("")}</section>
    <section style="display:flex;flex-direction:column;gap:10px"><h2 class="sec">Cierre del mes</h2><p class="sub">Octubre de 2026. Cada sede cierra cuando sus siete partes están listas: compras causadas y recibidas, soportes no electrónicos, ventas y caja, datáfonos, nómina, inventario e ICA de la sede. El auxiliar contable deja la bandeja vacía; el contador cierra la sede. Planeación de compras no cuenta.</p>
      ${sedesDelMes().map((s) => `<div class="caja a-tar"><h3 style="font-size:14px">Sede ${s.nombre}</h3><p class="sub">${s.resumen}</p><ul style="display:flex;flex-direction:column;gap:4px">${s.partes.map((x) => `<li><a class="enl" href="#modulos">${x.p}</a> ${x.cerrado ? "Cerrado" : (x.antes || x.e)[1]}${x.lineas.length ? ": " + x.lineas.join("; ") : ""}</li>`).join("")}</ul><div><a class="btn chico" href="#cierre/${s.clave}">Cerrar el mes de ${s.nombre}</a></div></div>`).join("")}</section>`;
  return `<div><h1 class="titulo">Bandeja</h1><p class="sub" style="max-width:75ch">${v === "atencion" ? "Lo que la plataforma no supo resolver, de todos los módulos, y lo que le falta a cada sede para cerrar el mes." : "Lo que espera revisión, de todos los módulos. La trabaja cada día el auxiliar contable: lo que coincide con su regla se aprueba en lote, arriba; lo distinto se abre uno por uno."}</p></div>
    ${avisosHTML("antes")}${pest}
    ${v === "atencion" ? atencion : `${todo ? teDevolvieron(true) : ""}${todo || v === "devueltos" ? bDev || (todo ? "" : `<p class="sub">Nada devuelto por World Office.</p>`) : ""}${todo || v === "sinconf" ? bSin || (todo ? "" : `<p class="sub">Nada sin confirmar.</p>`) : ""}${todo || v === "revisar" ? bRev : ""}${todo ? extra : ""}`}`;
}

// ----- Después -----
AY.bandeja = { t: "Bandeja", h: `<p>Lo que espera revisión, de todos los módulos. La trabaja cada día el auxiliar contable: lo que coincide con su regla se aprueba en lote; lo distinto se abre uno por uno.</p><p>A ti solo te toca lo que dice «Te toca a ti».</p>` };
AY.atajos = { t: "Atajos de teclado", h: `<dl class="dl">${[["J K", "Moverse"], ["X", "Marcar"], ["T", "Marcar todos los que coinciden"], ["A", "Aprobar los marcados"], ["D", "Devolver a la sede el enfocado"], ["U", "Usar la cuenta sugerida (documento abierto)"], ["E", "Elegir otra cuenta (documento abierto)"]].map(([k, v]) => `<dt>${k.split(" ").map((x) => `<span class="tecla">${x}</span>`).join(" ")}</dt><dd>${v}</dd>`).join("")}</dl>` };
AY.devueltos = { t: "Devuelto por World Office", h: `<p>World Office no los recibió. Cada uno dice por qué y qué hacer; al corregirlo sale otra vez con el mismo número, así que no se duplica.</p>` };
AY.sinconf = { t: "Sin confirmar", h: `<p>Se enviaron y World Office no alcanzó a responder: no se sabe si los recibió. Antes de reintentar se le pregunta si ya lo tiene; solo si no lo tiene sale otra vez, con el mismo número.</p>` };
AY.distintos = { t: "Distintos", h: `<p>Conviene abrirlos. Cada uno dice qué trae de distinto. No se marcan solos.</p>` };
AY.atencion = { t: "Necesita atención", h: `<p>Lo que la plataforma no supo resolver, de todos los módulos. Cada caso dice por qué quedó ahí y qué sigue; uno solo no detiene a los demás. Se resuelve en su módulo.</p>` };
CAPAS.doc = (id) => {
  const d = D.docs.find((x) => x.id === id);
  const tipo = d.clase === "devuelto" ? est("problema", "Devuelto por World Office", { icono: "circle-x" }) : d.clase === "sinconf" ? est("atencion", "Sin confirmar", { icono: "circle-help" }) : d.tu ? est("revisar", "Te toca a ti") : est("transito", "Por revisar", { icono: "circle-dot" });
  const cuerpo = d.tu ? `<p><b>Paso 2 de 2.</b> El contador ya la validó. Al autorizarla recibe su número y queda por enviar a World Office.</p><div>${est("atencion", SIN_VALIDAR)}</div>`
    : d.clase === "devuelto" ? `<p style="color:var(--problema-t);font-weight:600">${d.frase}.</p><p>Qué hacer: ${d.hacer}.</p>`
    : d.clase === "sinconf" ? `<p>Se envió y World Office no alcanzó a responder: no se sabe si lo recibió.</p>`
    : `<p class="linea-at">${ic("triangle-alert")}${d.distinto}</p>${d.falta ? `<p class="sub">${d.falta}</p>` : ""}`;
  const sug = d.sug ? `<div class="a-caja sug"><p style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${est("sugerido", "Sugerido")}${est("atencion", "Confianza baja", { icono: null })}</p><p><span class="sub">Cuenta</span><br><b>${d.sug.cuenta}</b></p>
      <details class="a-txt"><summary>Por qué esta cuenta</summary><p class="mini" style="font-weight:400">Ninguna regla cubre ese renglón. Sugerido por el modelo de lenguaje; no fijó ningún monto. ${d.sug.porque} La marca «Sugerido» no se quita al aprobarlo, y un documento así nunca se aprueba solo.</p></details></div>` : "";
  const pie = d.tu ? `<button type="button" class="btn prim" style="white-space:normal" data-a="bAutorizar" data-s="${d.tu}">Autorizar la nómina y dejarla por enviar</button>`
    : d.clase === "devuelto" ? `<a class="btn prim" href="#documento">Abrir y corregir</a>`
    : d.clase === "sinconf" ? `<button type="button" class="btn prim" style="white-space:normal" data-a="bPreguntar" data-id="${d.id}">Preguntar a World Office y reintentar si hace falta</button>`
    : d.sug ? `<button type="button" class="btn prim" data-a="bDoc" data-id="${d.id}">Usar esta cuenta y aprobar</button><a class="btn" href="#documento">Elegir otra cuenta…</a>`
    : `<button type="button" class="btn prim" data-a="bDoc" data-id="${d.id}">Aprobar este documento</button>`;
  return {
    lado: true, t: nombreDoc(d), sub: `${d.modulo} · Sede ${d.sede} · ${d.fecha}`,
    h: `<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><span>${d.prov}</span>${tipo}</div><p class="num" style="font-size:20px;font-weight:700">${pesos(d.total)}</p>${cuerpo}${sug}
      <details class="a-txt"><summary>De dónde salió cada valor</summary><dl style="display:flex;flex-direction:column;gap:6px;padding-top:4px">${PARES(d).map(([k, v]) => `<div><dt class="mini" style="font-weight:400">${k}</dt><dd>${v}</dd></div>`).join("")}</dl></details>
      <a class="enl enl-t" href="#documento" style="align-self:flex-start">Abrir el documento completo</a>`,
    pie,
  };
};
CAPAS.grupo = (id) => {
  const g = D.grupos.find((x) => x.id === id);
  return { lado: true, t: `${g.prov} · ${g.item}`, sub: `${g.modulo} · cuenta ${g.cuenta} · ${g.n} documentos`,
    h: `<p class="sub">Coinciden con esta regla, sin nada distinto.</p><ul class="filas">${filasDeGrupo(g).map((f) => `<li class="f" style="padding:6px 0;min-height:40px"><span class="n" style="font-weight:400">${f.t}<small>${f.sede} · ${f.fecha.replace(" de 2026", "")}</small></span><span class="v"><b>${pesos(f.total)}</b></span></li>`).join("")}</ul>`,
    pie: `<button type="button" class="btn prim" data-a="bGrupo" data-id="${g.id}">Aprobar los ${g.n} de este grupo</button>` };
};
CAPAS.porSuCuenta = () => ({ t: "Lo que la plataforma hizo por su cuenta", h: `<dl class="dl"><dt class="num">${bDocs("distinto").filter((d) => d.sug).length}</dt><dd>con una cuenta sugerida por el modelo, marcada «Sugerido»</dd><dt class="num">0</dt><dd>se aprobaron solos</dd></dl>
  <details class="a-txt"><summary>Qué hace y qué no hace el modelo</summary><p class="mini" style="font-weight:400">Ninguna regla cubría ese renglón. El modelo solo eligió una cuenta y un centro de costo del catálogo; los montos salen del archivo. Aprobarlo no le quita la marca, y nunca se aprueba solo. Lo que se aprueba solo cumple lo que la dueña activó.</p></details>`, pie: puedeAbrir("aprobacion") ? `<a class="btn" href="#aprobacion">Ver qué se aprueba solo</a>` : "" });
CAPAS.bSoportes = () => ({ t: "Soportes en papel (10)", h: `<p class="sub">Recibos, cuentas de cobro y caja menor, con su foto.</p><dl class="dl">${[[3, "por completar"], [0, "por decidir cómo se registran"], [1, "por registrar a mano en World Office"], [0, "traen CUFE: son facturas electrónicas"]].map(([n, t]) => `<dt class="num">${n}</dt><dd>${t}</dd>`).join("")}</dl>`, pie: `<a class="btn" href="#modulos">Ver los soportes</a>` });
CAPAS.porModulo = () => ({ t: "Por módulo", h: `<ul class="filas">${[["Compras", 30, 11, 2], ["Conciliación bancaria", 10, 6, 1], ["Egresos", 6, 0, 0], ["Inventarios", 1, 7, 0], ["Nómina", 0, 1, 0]].map(([m, r, a, f]) => `<li><a class="f" href="#modulos" style="padding:8px 0"><span class="n">${m}<small>${r} por revisar · ${a} necesitan atención · ${f} fuentes sin procesar</small></span>${ic("chev-r")}</a></li>`).join("")}</ul><p class="mini" style="font-weight:400">Solo aparecen los módulos y las sedes sobre los que tienes permiso.</p>` });
CAPAS.casos = (m) => {
  const [nombre, n, cs] = D.casos.find((x) => x[0] === m);
  return { lado: true, t: `${nombre} · ${plural(n, "caso", "casos")}`, sub: "Necesita atención", h: `<ul class="filas">${cs.map(([mot, sede, sig]) => `<li style="padding:10px 0"><p><b>${mot}</b> · Sede ${sede}</p><p class="sub">Qué sigue: ${sig}.</p></li>`).join("")}</ul>${n > cs.length ? `<p class="mini" style="font-weight:400">[maqueta] y ${n - cs.length} más.</p>` : ""}`, pie: `<a class="btn" href="#modulos">Atender en ${nombre}</a>` };
};
function bFila(d, conCasilla) {
  const marca = d.tu ? est("revisar", "Te toca a ti") : d.clase === "devuelto" ? "" : d.clase === "sinconf" ? "" : d.sug ? `${est("sugerido", "Sugerido")}${est("atencion", "Confianza baja", { icono: null })}` : "";
  const razon = d.tu ? "" : d.clase === "devuelto" ? `<span class="rz rojo">${d.frase}</span>` : d.clase === "sinconf" ? `<span class="rz">No se sabe si World Office lo recibió</span>` : `<span class="rz">${d.distinto}</span>`;
  return `<li class="doc-f">${conCasilla ? `<label class="doc-m"><input type="checkbox" ${E.b.marcados?.[d.id] ? "checked" : ""} data-a="bMarca" data-id="${d.id}"><span class="sr">Marcar ${nombreDoc(d)}</span></label>` : ""}
    <button type="button" class="doc-b" data-a="capa" data-c="doc" data-arg="${d.id}"><span class="d1"><b>${d.tu ? nombreDoc(d) : d.prov}</b><span class="tot num">${pesos(d.total)}</span></span>
    <span class="d2"><span>${d.sede}${d.tu ? "" : " · " + d.sop}</span>${marca}</span>${razon}</button>${ic("chev-r")}</li>`;
}
const tituloN = (t, n, extra = "") => `<h2 class="sec">${t} <span class="sec-n num">${n}</span>${extra}</h2>`;
function bandejaDespues() {
  const v = bVistaDe(), esc_ = modo() === "esc", todo = v === "todo";
  const dev = bDocs("devuelto"), sin = bDocs("sinconf"), dist = bDocs("distinto"), tuyos = dist.filter((d) => d.tu), otros = dist.filter((d) => !d.tu), grupos = bGrupos(), coin = nCoinciden();
  const marc = bMarcados().length;
  const pest = `<div class="chips" role="group" aria-label="Vistas de la bandeja">${PEST().map(([k, t, n]) => `<button type="button" class="chip" data-a="bVista" data-v="${k}" aria-pressed="${v === k}">${t}${n === null ? "" : `<b>${n}</b>`}</button>`).join("")}</div>`;
  const veredicto = E.rol !== "dueno" ? `<p class="veredicto transito">${ic("inbox", "g")}<span><b>${nPorRevisar()} por revisar.</b> ${coin} coinciden con su regla y ${otros.length} traen algo distinto.</span></p>` : tuyos.length ? `<p class="veredicto" style="color:var(--revisar-t)">${ic("hand", "g")}<span><b>${plural(tuyos.length, "espera", "esperan")} tu decisión.</b> <span style="color:var(--texto)">Lo demás lo lleva tu equipo.</span></span></p>` : `<p class="veredicto transito">${ic("circle-check", "g")}<span><b>Nada espera tu decisión.</b> Lo demás lo lleva tu equipo.</span></p>`;
  const sTuyos = tuyos.length ? `<section class="b-sec"><h2 class="sec" style="color:var(--revisar-t)">${ic("hand")}Te toca a ti <span class="sec-n num" style="background:var(--revisar-t);color:#fff">${tuyos.length}</span></h2><ul class="doc-l tuya">${tuyos.map((d) => bFila(d, false)).join("")}</ul></section>` : "";
  const sDev = dev.length ? `<section class="b-sec">${tituloN("Devuelto por World Office", dev.length, q("devueltos"))}<ul class="doc-l">${dev.map((d) => bFila(d, false)).join("")}</ul></section>` : todo ? "" : `<div class="vacio"><b>Nada devuelto por World Office.</b></div>`;
  const sSin = sin.length ? `<section class="b-sec">${tituloN("Sin confirmar", sin.length, q("sinconf"))}<ul class="doc-l">${sin.map((d) => bFila(d, false)).join("")}</ul></section>` : todo ? "" : `<div class="vacio"><b>Nada sin confirmar.</b></div>`;
  const gAb = abierto("b-coinciden");
  const sRev = nPorRevisar() ? `<section class="b-sec">${tituloN("Por revisar", nPorRevisar())}
      ${coin ? `<div class="caja"><div class="coin"><button type="button" class="pleg-cab" style="flex:1;width:auto;padding-right:0" data-a="plegar" data-id="b-coinciden" aria-expanded="${gAb}"><span class="t" style="font-size:14px">Coinciden con su regla</span><span class="res"><b class="num" style="color:var(--texto)">${coin}</b></span>${ic("chev-d", "giro")}</button><button type="button" class="btn chico${E.rol === "dueno" ? "" : " prim"}" data-a="bTodos">Aprobar las ${coin}</button></div>
        ${gAb ? `<div class="filas${ap("b-coinciden")}" style="border-top:1px solid var(--borde)">${grupos.map((g) => `<button type="button" class="f" data-a="capa" data-c="grupo" data-arg="${g.id}"><span class="n">${g.prov}<small>${g.item} → cuenta ${g.cuenta} · ${g.modulo}</small></span><span class="v"><b>${g.n}</b></span>${ic("chev-r")}</button>`).join("")}</div>` : ""}</div>` : ""}
      ${otros.length ? `<div><h3 class="sub-t">Distintos <span class="sec-n num">${otros.length}</span>${q("distintos")}</h3><ul class="doc-l">${otros.map((d) => bFila(d, true)).join("")}</ul></div>` : ""}
    </section>` : `<div class="vacio"><b>Nada espera revisión.</b></div>`;
  const sMas = `<section class="caja"><h2 class="sec" style="padding:12px 16px 4px">Lo demás</h2><div class="filas">
      ${E.rol === "dueno" ? "" : `<button type="button" class="f" data-a="capa" data-c="esperanDuena"><span class="n">Esperan a la dueña</span><span class="v"><b>2</b> nóminas</span>${ic("chev-r")}</button>`}<button type="button" class="f" data-a="capa" data-c="porSuCuenta"><span class="n">Lo que la plataforma hizo por su cuenta</span><span class="v"><b>${otros.filter((d) => d.sug).length}</b> sugerido</span>${ic("chev-r")}</button>
      <button type="button" class="f" data-a="capa" data-c="bSoportes"><span class="n">Soportes en papel</span><span class="v"><b>10</b></span>${ic("chev-r")}</button>
      <a class="f" href="#salida"><span class="n">Por enviar a World Office</span><span class="v"><b>${nPorEnviar()}</b></span>${ic("chev-r")}</a>
      <button type="button" class="f" data-a="capa" data-c="porModulo"><span class="n">Por módulo</span><span class="v">5 módulos</span>${ic("chev-r")}</button></div></section>`;
  const sAt = `<section class="b-sec">${tituloN("Necesita atención", D.atencion, q("atencion"))}<div class="caja"><div class="filas">${D.casos.map(([m, n]) => `<button type="button" class="f" data-a="capa" data-c="casos" data-arg="${m}"><span class="n">${m}</span><span class="v"><b>${n}</b> ${n === 1 ? "caso" : "casos"}</span>${ic("chev-r")}</button>`).join("")}</div></div></section>
    <section class="caja"><div class="filas"><a class="f" href="#cierre"><span class="n">Cierre del mes<small>Lo que le falta a cada sede</small></span><span class="v">Faltan <b>${21 - sedesDelMes().reduce((a, s) => a + s.listas, 0)}</b> de 21 partes</span>${ic("chev-r")}</a></div></section>`;
  return `<div class="fila-t"><h1 class="titulo">Bandeja ${q("bandeja")}</h1>${esc_ ? `<button type="button" class="btn chico fant" data-a="capa" data-c="ayuda" data-arg="atajos">Atajos de teclado</button>` : ""}</div>
    ${avisosHTML("despues")}${veredicto}${pest}
    ${v === "atencion" ? sAt : `${todo ? sTuyos + teDevolvieron(false) : ""}${todo || v === "devueltos" ? sDev : ""}${todo || v === "sinconf" ? sSin : ""}${todo || v === "revisar" ? sRev : ""}${todo ? sMas : ""}`}
    ${marc ? `<div class="barra-fija${ap("barra")}"><span><b class="num">${marc}</b> ${marc === 1 ? "marcado" : "marcados"}</span><button type="button" class="btn prim" data-a="bMarcados">Aprobar los marcados</button></div>` : ""}`;
}
P.bandeja = { antes: bandejaAntes, despues: bandejaDespues };
alLlegar.push((p) => { if (p !== "bandeja") E.b.vista = "todo"; });
