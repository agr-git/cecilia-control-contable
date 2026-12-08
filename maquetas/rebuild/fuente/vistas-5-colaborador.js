// COLABORADOR DE SEDE (DR-18): Brayan (Cable), Luz Dary (Circunvalar) y Yuliana (Centro). En el teléfono. Mi sede ya
// llevaba el trabajo en su estructura (I-A18): se conserva y se le suma lo que llega de otros (lo devuelto con su
// motivo, las preguntas), el archivo con error (issue #1) y las novedades de nómina (I-A19, [S]).
const col = () => DATOS.colaboradores[Q.yo];
const T = DATOS.traspasos;

// Lo que le falta hoy a cada persona, en orden de urgencia. Cada fila: icono, título, porqué, estado y un solo botón
// (dos solo en «Lo que llegó», como hoy).
function tareasDe(yo2) {
  const novedad = { i: "users", t: "Novedades de nómina de noviembre", x: "Horas extra, incapacidades o ausencias de tu sede. Plazo: 25 de noviembre.", e: ["transito", "Plazo 25 nov."], b: ["Reportar", ir("novedad")], quieto: true, s: true };
  if (yo2 === "luzdary") return [
    { i: "corner-up-left", t: "Te devolvieron un recibo de caja menor", x: `${T.reciboDevuelto.de}, la auxiliar, ${T.reciboDevuelto.cuando}: «${T.reciboDevuelto.motivo}». ${T.reciboDevuelto.pide}`, e: ["atencion", "Te lo devolvieron"], b: ["Completarlo", ir("subir", { va: "devuelto" })], devuelto: true },
    { i: "wallet", t: "Cuadrar la caja de 4 días", x: "28, 29, 30 y 31 de octubre. Por esto Circunvalar lleva 12 días de atraso.", e: ["problema", "Atrasado 12 días"], b: ["Cuadrar", ir("caja", { va: "dias" })] },
    { i: "file-warning", t: "El archivo de ventas del 31 de octubre tiene un error", x: "Le falta la columna «forma de pago». Sácalo otra vez del punto de venta y cárgalo. [maqueta: el detalle del error]", e: ["problema", "Con error"], b: ["Cargarlo otra vez", ir("subir", { va: "archivo" })] },
    { i: "package-check", t: "Confirmar lo que llegó de Aseo Total S.A.S.", x: "Compra a crédito del 30 de octubre, $ 1.284.000. Sin tu confirmación, Natalia no puede aprobarla.", e: ["revisar", "Por confirmar"], b: ["Llegó todo", aqui({ e: "deshacer" })], b2: ["Llegó distinto", ir("recibido", { va: "distinto" })] },
    novedad,
  ];
  if (yo2 === "yuliana") return [
    { i: "wallet", t: "Cuadrar la caja de ayer", x: "Lunes 9 de noviembre. Plazo: hoy.", e: ["revisar", "Hoy"], b: ["Cuadrar", ir("caja")] },
    novedad,
  ];
  return [
    { i: "message-circle", t: "Natalia te hizo una pregunta", x: `${T.pregunta.doc}: «${T.pregunta.texto}»`, e: ["revisar", "Por responder"], b: ["Responder", ir("comentario")] },
    { i: "camera", t: "Completar 2 soportes", x: "Subiste las fotos el 8 de noviembre; falta a quién le pagaste y cuánto.", e: ["revisar", "Por completar"], b: ["Completar", ir("subir", { va: "paso3" })] },
    { i: "wallet", t: "Cuadrar la caja de ayer", x: "Lunes 9 de noviembre. Plazo: hoy.", e: ["revisar", "Hoy"], b: ["Cuadrar", ir("caja")] },
    novedad,
  ];
}
// Lo que mandó hace poco, con quién lo tiene ahora (el colaborador ve en qué estado quedó lo que cargó: flujo 8).
function mandadoDe(yo2, mes) {
  if (mes === "2026-10") return [
    ["Recibo de la papelería", "28 oct.", ["bien", "En World Office"], "Lo aprobó Natalia el 29 de octubre"],
    ["Conteo de inventario", "31 oct.", ["bien", "Recibido"], "Lo revisa Hernán, el contador, en el cierre"],
    ["Caja del 1 al 31 de octubre", "", yo2 === "luzdary" ? ["problema", "Faltan 4 días"] : ["bien", "Cuadró"], yo2 === "luzdary" ? "28 a 31 de octubre sin cuadrar" : "Todos los días"],
  ];
  if (yo2 === "luzdary") return [
    ["Recibo de caja menor", "9 nov.", ["atencion", "Te lo devolvió Natalia"], `«${T.reciboDevuelto.motivo}»`],
    ["Archivo de ventas del 31 de octubre", "1 nov.", ["problema", "Con error"], "Falta la columna «forma de pago»"],
    ["Caja del 1 al 9 de noviembre", "", ["bien", "Cuadró"], "9 de 9 días"],
  ];
  if (yo2 === "yuliana") return [
    ["Recibo de la recarga del extintor", "8 nov.", ["revisar", "Por revisar"], "Lo tiene Natalia, la auxiliar"],
    ["Caja del 1 al 8 de noviembre", "", ["bien", "Cuadró"], "8 de 8 días"],
  ];
  return [
    ["Lo que llegó de Frutas del Quindío", "hoy", ["atencion", "Llegó distinto"], `Dijiste: «faltaron 3 kg de mora». Lo tiene Hernán, el contador`],
    ["Recibo de Ferretería El Tornillo", "9 nov.", ["revisar", "Con una pregunta"], "Natalia te preguntó algo"],
    ["2 fotos de soportes", "8 nov.", ["revisar", "Por completar"], "Falta a quién y cuánto"],
    ["Caja del 1 al 8 de noviembre", "", ["bien", "Cuadró"], "8 de 8 días"],
  ];
}
const filaTarea = (x, i) => `<li class="tarea${x.devuelto ? " devuelta" : ""}">${ic(x.i)}<div class="tarea-txt"><b>${esc(x.t)}</b><p>${esc(x.x)}${x.s ? ' <span class="tenue">[S: no existe hoy]</span>' : ""}</p></div>
    ${est(x.e, !!x.quieto)}<span class="acciones-toca"><a class="btn${!x.quieto && i === 0 ? " prim" : ""}" href="${x.b[1]}">${esc(x.b[0])}</a>${x.b2 ? `<a class="btn" href="${x.b2[1]}">${esc(x.b2[0])}</a>` : ""}</span></li>`;

function vistaMiSede() {
  const c = col();
  if (Q.e === "cargando") return marco(cargando(`Mi sede: ${c.nombreSede}`), { titulo: "Mi sede" });
  if (Q.e === "error") return marco(errorLeer(`Mi sede: ${c.nombreSede}`, "lo que te falta hoy"), { titulo: "Mi sede" });
  const nada = Q.va === "nada";
  let tareas = nada ? [] : tareasDe(Q.yo);
  if (Q.e === "deshacer") tareas = tareas.filter((x) => !x.b2);
  const urgentes = tareas.filter((x) => !x.quieto);
  const sede = DATOS.sedes.find((s) => s.clave === c.sede);
  const octubre = sede.cerrada
    ? `${est(["bien", "Octubre cerrado"], true, "lock")}<span class="tenue chico">Lo cerró Hernán, el contador, el 9 de noviembre.</span>`
    : `${est(sede.estado, sede.estado[0] !== "problema")}<span class="tenue chico">Octubre: ${sede.listas} de 7 partes listas. Lo cierra el contador.</span>`;
  const cuerpo = `<div><h1 class="titulo">Hola, ${esc(c.corto)}</h1><p class="sub">${esc(c.nombreSede)} · hoy es 10 de noviembre</p></div>
    <a class="btn ancho grande" href="${ir("subir")}">${ic("camera")}Subir un recibo o una factura en papel</a>
    <section class="${urgentes.length ? "toca" : "toca vacia"}" aria-labelledby="t-falta">
      <h2 id="t-falta">${urgentes.length ? `${ic("list-checks")}Te falta hoy <span class="n">${urgentes.length}</span>` : `${ic("circle-check")}No te falta nada hoy`}</h2>
      ${tareas.length ? `<ul class="tareas">${tareas.map((x, i) => filaTarea(x, i)).join("")}</ul>` : `<p>Cuando llegue una compra a tu sede o alguien te pregunte algo, aparece aquí.</p>`}
    </section>
    <section class="bloque" aria-labelledby="t-mand"><div class="cabeza"><h2 id="t-mand">${ic("history")}Lo que mandaste hace poco</h2><a class="ver" href="${ir("cargado")}">Ver todo</a></div>
      <ul class="partes">${mandadoDe(Q.yo).slice(0, 3).map(([q, f, e, d]) => `<li><span><b>${esc(q)}</b>${f ? ` · <span class="tenue">${f}</span>` : ""}<br><span class="tenue chico">${esc(d)}</span></span>${est(e, e[0] === "bien")}</li>`).join("")}</ul></section>
    <p class="estado-mes">${octubre}</p>
    ${Q.e === "deshacer" ? barraDeshacer("Confirmaste que llegó todo de Aseo Total S.A.S. Natalia ya puede aprobarla.") : ""}`;
  return marco(cuerpo, { titulo: "Mi sede" });
}
INICIO.colaborador = vistaMiSede;

// SUBIR UN SOPORTE: una pregunta por pantalla (I-D5). Menos de un minuto (aceptación «Colaborador de sede», 2).
function vistaSubir() {
  const va = Q.va || "paso1";
  const volver = `<a class="enlace" href="${ir("inicio")}">${ic("chevron-left")}Mi sede</a>`;
  const paso = (n, total = 3) => `<p class="tenue chico">Paso ${n} de ${total}</p>`;
  let cuerpo;
  if (va === "archivo") {
    cuerpo = `${volver}<h1 class="titulo">Cargar otra vez las ventas del 31 de octubre</h1>
      <div class="aviso problema">${ic("file-warning")}<div><b>El archivo anterior tiene un error.</b><p>Le falta la columna «forma de pago». Sácalo otra vez del punto de venta con esa columna. [maqueta]</p></div></div>
      <div class="campo"><label for="arch">El archivo de ventas</label><input id="arch" type="file"><p class="ayuda">Va un archivo a la vez. Lo que ya estaba bien no se pierde.</p></div>
      <div class="acciones-toca"><a class="btn prim" href="${ir("inicio")}">Cargar el archivo</a><a class="btn" href="${ir("inicio")}">Cancelar</a></div>`;
  } else if (va === "listo" || Q.e === "deshacer") {
    cuerpo = `<div class="aviso bien" role="status">${ic("circle-check")}<div><b>Listo. Lo recibió Natalia Restrepo, la auxiliar.</b><p>Ahora dice «Por revisar». Si le falta algo, te lo devuelve y te aparece arriba en Mi sede, con lo que tienes que hacer.</p></div></div>
      ${est(["revisar", "Por revisar"])}
      <div class="acciones-toca"><a class="btn prim" href="${ir("subir")}">Subir otro</a><a class="btn" href="${ir("inicio")}">Volver a Mi sede</a></div>`;
  } else if (va === "paso2") {
    cuerpo = `${volver}${paso(2)}<form class="pregunta" onsubmit="event.preventDefault();location.hash='${ir("subir", { va: "paso3" })}'">
      <fieldset class="campo"><legend><h1 class="titulo">¿Qué es?</h1></legend><div class="opciones">
        <label class="opcion"><input type="radio" name="que" checked><span>Factura en papel de un proveedor<small>Un proveedor que no da factura electrónica</small></span></label>
        <label class="opcion"><input type="radio" name="que"><span>Recibo de caja menor<small>Un pago pequeño en efectivo: un domicilio, un repuesto</small></span></label>
        <label class="opcion"><input type="radio" name="que"><span>No sé<small>Natalia lo decide</small></span></label></div></fieldset>
      <button class="btn prim" type="submit">Seguir</button></form>`;
  } else if (va === "paso3" || va === "devuelto") {
    const dev = va === "devuelto";
    cuerpo = `${volver}${dev ? "" : paso(3)}
      ${dev ? `<div class="aviso atencion">${ic("corner-up-left")}<div><b>${T.reciboDevuelto.de} te lo devolvió: «${T.reciboDevuelto.motivo}».</b><p>${T.reciboDevuelto.pide}</p></div></div><div class="foto-mini" aria-hidden="true">${ic("receipt")}</div>` : ""}
      <form class="pregunta" onsubmit="event.preventDefault();location.hash='${ir("subir", { va: "listo" })}'">
      <h1 class="titulo">¿A quién le pagaste y cuánto?</h1>
      ${Q.e === "error" ? `<div class="aviso problema" role="alert">${ic("circle-x")}<div><b>No se pudo enviar.</b><p>La foto y lo que escribiste siguen aquí. Revisa la señal y vuelve a intentarlo.</p></div></div>` : ""}
      <div class="campo"><label for="aquien">A quién (opcional)</label><input id="aquien" autocomplete="off" value="${dev ? "" : "Ferretería El Tornillo"}"></div>
      <div class="campo"><label for="cuanto">Cuánto (opcional)</label><input id="cuanto" inputmode="decimal" autocomplete="off" aria-describedby="cuanto-a" value="${dev ? "" : "45.000"}"><p class="ayuda" id="cuanto-a">Escríbelo como quieras: 45000, 45.000 o $ 45.000. Si no lo sabes, déjalo vacío: Natalia lo completa.</p></div>
      ${dev ? `<a class="btn" href="${ir("subir")}">${ic("camera")}Tomar otra foto</a>` : ""}
      <button class="btn prim" type="submit">${dev ? "Mandárselo otra vez a Natalia" : "Enviar el soporte"}</button></form>`;
  } else {
    cuerpo = `${volver}${paso(1)}<h1 class="titulo">Tómale una foto al recibo</h1>
      <p>Que se lean el nombre, la fecha y el valor.</p>
      <a class="btn prim ancho grande" href="${ir("subir", { va: "paso2" })}">${ic("camera")}Tomar la foto</a>
      <a class="btn ancho" href="${ir("subir", { va: "paso2" })}">Elegir una foto que ya tengo</a>`;
  }
  return marco(cuerpo, { titulo: "Subir un soporte" });
}

// LO QUE LLEGÓ (recibo del bien). «Llegó todo» se hace desde Mi sede en un toque; aquí, «Llegó distinto».
function vistaRecibido() {
  const renglones = [["Detergente industrial, galón", 6, 6], ["Desengrasante, galón", 4, 4], ["Bolsas de basura, paquete", 20, 20]];
  const cuerpo = `<a class="enlace" href="${ir("inicio")}">${ic("chevron-left")}Mi sede</a>
    <div><h1 class="titulo">Lo que llegó de Aseo Total S.A.S.</h1><p class="sub">Compra a crédito del 30 de octubre · $ 1.284.000</p></div>
    <form class="pregunta" onsubmit="event.preventDefault();location.hash='${ir("inicio", { e: "deshacer" })}'">
    <p>Escribe lo que de verdad llegó. Lo demás déjalo igual.</p>
    <ul class="renglones">${renglones.map(([n, f], i) => `<li><label for="r${i}"><b>${n}</b><small>Dice la factura: ${f}</small></label><input id="r${i}" inputmode="numeric" value="${i === 2 ? 15 : f}"></li>`).join("")}</ul>
    <div class="campo"><label for="nota-r">¿Qué pasó? (opcional)</label><input id="nota-r" value="Llegaron 5 paquetes de bolsas menos"></div>
    <button class="btn prim" type="submit">Guardar lo que llegó</button>
    <p class="tenue chico">Natalia, la auxiliar, lo ve en su bandeja como «Recibido distinto a lo facturado» y decide con el contador si se pide una nota crédito.</p></form>`;
  return marco(cuerpo, { titulo: "Lo que llegó" });
}

// CUADRAR LA CAJA. Uno o varios días atrasados, agrupados (auditoría de R10: los repetidos van juntos).
function vistaCaja() {
  const dias = Q.va === "dias";
  const filas = dias ? [["28 de octubre", "$ 1.402.300"], ["29 de octubre", "$ 1.118.900"], ["30 de octubre", "$ 1.530.000"], ["31 de octubre", "$ 1.987.650"]] : [["9 de noviembre", "$ 1.215.400"]];
  const dif = Q.e === "diferencia";
  const cuerpo = `<a class="enlace" href="${ir("inicio")}">${ic("chevron-left")}Mi sede</a>
    <h1 class="titulo">${dias ? "Cuadrar la caja de 4 días" : "Cuadrar la caja de ayer"}</h1>
    ${dif ? `<div class="aviso atencion" role="status">${ic("triangle-alert")}<div><b>Contaste $ 1.203.400: faltan $ 12.000.</b><p>Queda anotado y lo revisa Natalia, la auxiliar. No tienes que hacer nada más, salvo que encuentres el dinero.</p></div></div>
      <a class="btn" href="${ir("inicio")}">Volver a Mi sede</a>` : `
    <form class="pregunta" onsubmit="event.preventDefault();location.hash='${ir("caja", { va: Q.va, e: "diferencia" })}'">
    <p>Cuenta el efectivo de cada día y escribe cuánto había. La plataforma lo compara con las ventas en efectivo del punto de venta.</p>
    <ul class="renglones">${filas.map(([d, v], i) => `<li><label for="c${i}"><b>${d}</b><small>Ventas en efectivo: ${v}</small></label><input id="c${i}" inputmode="decimal" placeholder="$"></li>`).join("")}</ul>
    <button class="btn prim" type="submit">${dias ? "Guardar los 4 días" : "Guardar el conteo"}</button></form>`}`;
  return marco(cuerpo, { titulo: "Cuadrar la caja" });
}

// NOVEDADES DE NÓMINA (I-A19): el PRD se las pide al colaborador y hoy no hay dónde. [S] Pide construir (D87).
function vistaNovedad() {
  const c = col();
  if (Q.e === "deshacer") return marco(`<div class="aviso bien" role="status">${ic("circle-check")}<div><b>Le mandaste la novedad a Hernán Ospina, el contador.</b><p>Le aparece en su inicio. Si le falta algo, te pregunta aquí.</p></div></div><a class="btn" href="${ir("inicio")}">Volver a Mi sede</a>`, { titulo: "Novedades de nómina" });
  const cuerpo = `<a class="enlace" href="${ir("inicio")}">${ic("chevron-left")}Mi sede</a>
    <div><h1 class="titulo">Novedades de nómina de noviembre</h1><p class="sub">${esc(c.nombreSede)} · solo lo que cambió</p></div>
    <div class="aviso info">${ic("lock")}<div><b>Aquí no ves salarios.</b><p>Solo cuentas qué pasó: el contador hace la cuenta. [S: esta pantalla no existe hoy]</p></div></div>
    <form class="pregunta" onsubmit="event.preventDefault();location.hash='${ir("novedad", { e: "deshacer" })}'">
      <div class="campo"><label for="quien-n">¿Quién?</label><select id="quien-n"><option>Andrés Cárdenas, cocina [maqueta]</option><option>Paola Rincón, caja [maqueta]</option></select></div>
      <fieldset class="campo"><legend>¿Qué pasó?</legend><div class="opciones"><label class="opcion"><input type="radio" name="nov" checked><span>Horas extra</span></label><label class="opcion"><input type="radio" name="nov"><span>Incapacidad</span></label><label class="opcion"><input type="radio" name="nov"><span>Ausencia o permiso</span></label><label class="opcion"><input type="radio" name="nov"><span>Vacaciones</span></label></div></fieldset>
      <div class="campo"><label for="cuando-n">¿Qué día?</label><input id="cuando-n" type="date" value="2026-11-07"></div>
      <div class="campo"><label for="cuanto-n">¿Cuántas horas?</label><input id="cuanto-n" inputmode="numeric" value="3"></div>
      <button class="btn prim" type="submit">Mandársela al contador</button></form>`;
  return marco(cuerpo, { titulo: "Novedades de nómina" });
}

// UNA PREGUNTA EN UN DOCUMENTO (I-A20): llega a Mi sede y se responde ahí mismo.
function vistaComentario() {
  const hecho = Q.e === "deshacer";
  const cuerpo = `<a class="enlace" href="${ir("inicio")}">${ic("chevron-left")}Mi sede</a>
    <div><h1 class="titulo">Natalia te hizo una pregunta</h1><p class="sub">${esc(T.pregunta.doc)} · ${T.pregunta.cuando}</p></div>
    <div class="hilo"><p class="msg"><b>${T.pregunta.de}, la auxiliar</b>${esc(T.pregunta.texto)}</p>
    ${hecho ? `<p class="msg mio"><b>Tú</b>Es del candado de la bodega.</p>` : ""}</div>
    ${hecho ? `<div class="aviso bien" role="status">${ic("circle-check")}<div><b>Natalia ya ve tu respuesta.</b><p>Le aparece en el documento y en su bandeja.</p></div></div><a class="btn" href="${ir("inicio")}">Volver a Mi sede</a>`
      : `<form class="pregunta" onsubmit="event.preventDefault();location.hash='${ir("comentario", { e: "deshacer" })}'"><div class="campo"><label for="resp">Tu respuesta</label><textarea id="resp" rows="3">Es del candado de la bodega.</textarea></div><button class="btn prim" type="submit">Responder</button></form>`}`;
  return marco(cuerpo, { titulo: "Pregunta" });
}

// LO QUE CARGASTE: el historial con el selector de mes (DR-16).
function vistaCargado() {
  const k = mesSel();
  const items = estadoMes(k) === "cerrado" ? [["Todo lo de " + nombreMes(k), "", ["bien", "En World Office"], "El mes está cerrado [maqueta]"]] : mandadoDe(Q.yo, k === MES_TRABAJO ? "2026-10" : "");
  const cuerpo = `<div class="cabecera con-meses"><div><h1 class="titulo">Lo que cargaste</h1><p class="sub">${esc(col().nombreSede)} · ${nombreMes(k)}</p></div>${selectorMes({ v: "cargado" })}</div>
    ${Q.e === "vacio" ? `<div class="aviso info">${ic("history")}<div><b>No cargaste nada en ${nombreMes(k)}.</b><p>Lo que subas desde Mi sede aparece aquí con quién lo tiene.</p></div></div>` : `
    <section class="bloque" aria-labelledby="t-carg"><div class="cabeza"><h2 id="t-carg">${ic("history")}${items.length} cosas</h2></div>
      <ul class="partes">${items.map(([q, f, e, d]) => `<li><span><b>${esc(q)}</b>${f ? ` · <span class="tenue">${f}</span>` : ""}<br><span class="tenue chico">${esc(d)}</span></span>${est(e, e[0] === "bien")}</li>`).join("")}</ul></section>`}`;
  return marco(cuerpo, { titulo: "Lo que cargaste" });
}

// UN MÓDULO DE SU SEDE (lectura y carga; solo su sede).
function vistaModuloCol() {
  const n = (DATOS.modulos.find((x) => x[0] === Q.m) || DATOS.modulos[0])[1];
  const c = col();
  const filas = { compras: [["Frutas del Quindío", "Causada por World Office", ["bien", "En World Office"]], ["Aseo Total S.A.S.", "A crédito: falta confirmar lo que llegó", ["revisar", "Por confirmar"]]], inventarios: [["Conteo de octubre", "Cargado el 31 de octubre", ["bien", "Recibido"]], ["Conteo de noviembre", "Plazo: 30 de noviembre", ["transito", "Por hacer"]]], conciliacion: [["Caja de ayer", "9 de noviembre", ["revisar", "Hoy"]], ["Liquidación del datáfono", "Se carga al cierre", ["transito", "Por hacer"]]] }[Q.m] || [];
  return marco(`<div class="cabecera con-meses"><div><h1 class="titulo">${n}</h1><p class="sub">Solo ${esc(c.nombreSede)}. Puedes ver y cargar.</p></div>${selectorMes({ v: "modulo-col" })}</div>${avisoMes(c.nombreSede)}
    <section class="bloque" aria-labelledby="t-mc"><div class="cabeza"><h2 id="t-mc">${ic("layers")}${n} de ${esc(c.nombreSede)}</h2></div>
      <ul class="partes">${filas.map(([q, d, e]) => `<li><span><b>${q}</b><br><span class="tenue chico">${d}</span></span>${est(e, e[0] === "bien")}</li>`).join("")}</ul></section>`, { titulo: n });
}

Object.assign(NOMBRE_ESTADO, { diferencia: "Con diferencia", nada: "Nada pendiente" });
VISTAS.inicio.porRolInfo.colaborador = { estados: ["contenido", "cargando", "error", "deshacer"], variantes: [["", "Con pendientes"], ["nada", "Nada pendiente"]], nota: "Cambia de persona en «Rol»: Brayan (Cable), Luz Dary (Circunvalar, atrasada) o Yuliana (Centro, cerrada)." };
VISTAS.inicio.porRolInfo.contador = { estados: ["contenido", "cargando", "error"], variantes: null };
VISTAS.inicio.porRolInfo.auxiliar = { estados: ["contenido", "cargando", "error"], variantes: null };
Object.assign(VISTAS, {
  subir: { nombre: "Colaborador · subir un soporte", fn: vistaSubir, roles: ["colaborador"], estados: ["contenido", "error"], variantes: [["paso1", "Paso 1: foto"], ["paso2", "Paso 2: qué es"], ["paso3", "Paso 3: a quién y cuánto"], ["listo", "Enviado"], ["devuelto", "Devuelto (Luz Dary)"], ["archivo", "Archivo con error"]], nota: "«Error» se ve en el paso 3." },
  recibido: { nombre: "Colaborador · llegó distinto", fn: vistaRecibido, roles: ["colaborador"] },
  caja: { nombre: "Colaborador · cuadrar la caja", fn: vistaCaja, roles: ["colaborador"], estados: ["contenido", "diferencia"], variantes: [["", "Ayer"], ["dias", "4 días atrasados (Luz Dary)"]] },
  novedad: { nombre: "Colaborador · novedades de nómina [S]", fn: vistaNovedad, roles: ["colaborador"], estados: ["contenido", "deshacer"] },
  comentario: { nombre: "Colaborador · responder una pregunta", fn: vistaComentario, roles: ["colaborador"], estados: ["contenido", "deshacer"] },
  cargado: { nombre: "Colaborador · lo que cargaste", fn: vistaCargado, roles: ["colaborador"], estados: ["contenido", "vacio"] },
  "modulo-col": { nombre: "Colaborador · un módulo de su sede", fn: vistaModuloCol, roles: ["colaborador"], variantes: [["compras", "Compras"], ["inventarios", "Inventarios"], ["conciliacion", "Conciliación bancaria"]], varEs: "m" },
});
