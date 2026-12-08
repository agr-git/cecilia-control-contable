// El resto de las vistas de la dueña (DR-11). Lectura casi todas; los textos protegidos, visibles.
const titulo = (t, sub) => `<div><h1 class="titulo">${t}</h1>${sub ? `<p class="sub">${sub}</p>` : ""}</div>`;

function vistaAprobacion() {
  if (Q.e === "cargando") return marco(cargando("Se aprueba solo"));
  if (Q.e === "error") return marco(errorLeer("Se aprueba solo", "las reglas"));
  const propuesta = Q.va === "propuesta" || Q.e === "deshacer";
  const activa = Q.e === "deshacer";
  const cuerpo = `${titulo("Se aprueba solo", "El contador propone qué se aprueba sin pasar por una persona. Solo tú lo activas o lo apagas.")}
    ${!propuesta ? `<div class="aviso info">${ic("shield-check")}<div><b>Nada se aprueba solo todavía.</b><p>Cuando el contador proponga una regla, te aparece en «Te toca a ti» con lo que cambiaría.</p></div></div>` : ""}
    ${propuesta ? `<section class="bloque" aria-labelledby="t-prop"><div class="cabeza"><h2 id="t-prop">${ic("shield-check")}Compras de Cable con regla y sin diferencia</h2>${activa ? est(["bien", "Activa"], true) : est(["revisar", "Te toca a ti"])}</div><div class="cuerpo-b">
      <p>Propuesta de Hernán Ospina, el contador, el 9 de noviembre. Se aprueban solas las compras de Cable que coinciden con su regla, sin diferencia de precio ni de cantidad.</p>
      <p><b>Si la activas, ahora mismo se aprueban 12 compras</b> que ya cumplen la condición. Las verás en la bitácora como «Se aprobó solo».</p>
      ${activa ? `<p><a class="btn" href="${h({ v: "aprobacion", va: "propuesta" })}">Apagar</a></p>` : `<div class="acciones-toca"><a class="btn prim" href="${h({ v: "aprobacion", e: "deshacer" })}">Activar y aprobar las 12</a><a class="btn" href="${h({ v: "aprobacion", va: "propuesta" })}">Ver las 12 compras</a></div>`}
    </div></section>` : ""}
    <section class="bloque" aria-labelledby="t-mes"><div class="cabeza"><h2 id="t-mes">${ic("calendar")}Se aprobó solo en octubre de 2026</h2></div><div class="cuerpo-b"><p>${activa ? "12 compras de Cable, por $ 3.402.100." : "Nada: todo lo aprobado este mes lo aprobó una persona."}</p></div></section>
    ${activa ? barraDeshacer("Activaste la regla y se aprobaron 12 compras.") : ""}`;
  return marco(cuerpo);
}

function vistaBitacora() {
  if (Q.e === "cargando") return marco(cargando("Bitácora"));
  if (Q.e === "error") return marco(errorLeer("Bitácora", "la bitácora"));
  if (Q.e === "vacio") return marco(`${titulo("Bitácora")}<div class="aviso info">${ic("scroll-text")}<div><b>Nada con ese filtro.</b><p>Prueba con otra persona o con «Todo».</p></div></div>`);
  const dias = {};
  for (const r of DATOS.bitacora) (dias[r[0].split(",")[0]] ||= []).push(r);
  const cuerpo = `${titulo("Bitácora", "Quién hizo qué y cuándo. Nadie la puede editar.")}
    <div class="acciones-toca"><div class="campo"><label for="f-quien">Persona</label><select id="f-quien"><option>Todas</option>${DATOS.personas.map((p) => `<option>${p.nombre}</option>`).join("")}</select></div>
      <div class="campo"><label for="f-tipo">Tipo</label><select id="f-tipo"><option>Todo</option><option>Accesos</option><option>Cierre</option><option>Nómina</option><option>Compras</option></select></div></div>
    ${Object.entries(dias).map(([d, rs]) => `<section class="bloque" aria-label="${d}"><div class="cabeza"><h2>${d === "10 nov." ? "Hoy, 10 de noviembre" : d === "9 nov." ? "Ayer, 9 de noviembre" : "8 de noviembre"}</h2></div>
      <ul class="partes">${rs.map(([f, q, que, t]) => `<li><span><b>${esc(q)}</b> · ${esc(que)}</span><span class="chico tenue num">${f.split(", ")[1]}</span><span class="quien">${esc(t)}</span></li>`).join("")}</ul></section>`).join("")}
    <p><button class="btn" type="button">Ver 50 más</button></p>`;
  return marco(cuerpo);
}

function vistaSedeNueva() {
  const paso2 = Q.va === "paso2";
  const hecha = Q.e === "deshacer" || Q.va === "hecha";
  if (hecha) return marco(`${titulo("Abrir una sede")}
    <div class="aviso bien" role="status">${ic("circle-check")}<div><b>Abriste Norte.</b><p>Ya aparece en tu inicio, todavía sin movimientos. Falta que alguien de la sede pueda cargar, y que el contador ponga la tarifa de ICA de Armenia.</p></div></div>
    <div class="acciones-toca"><a class="btn prim" href="${ir("invitar")}">Invitar a una persona de Norte</a><a class="btn" href="${ir("inicio")}">Ir al inicio</a></div>`);
  const err = Q.e === "error";
  const cuerpo = `${titulo("Abrir una sede", paso2 ? "Paso 2 de 2 · lo que hereda" : "Paso 1 de 2 · la sede")}
    ${err ? `<div class="aviso problema" role="alert">${ic("circle-x")}<div><b>Hay 1 cosa por corregir</b><p><a href="#cc">Ese centro de costo ya es de Cable.</a></p></div></div>` : ""}
    <form style="display:flex;flex-direction:column;gap:16px;max-width:560px" onsubmit="event.preventDefault();location.hash='${h({ v: "sede-nueva", va: paso2 ? "hecha" : "paso2" })}'">
    ${paso2 ? `<fieldset class="campo"><legend>¿De qué sede copia las reglas?</legend><div class="opciones">${["Centro", "Cable", "Circunvalar", "Ninguna: empieza vacía"].map((s, i) => `<label class="opcion"><input type="radio" name="hereda" ${i === 0 ? "checked" : ""}><span>${s}${i < 3 ? `<small>Reglas de cuenta, proveedores frecuentes y recetas de ${s}</small>` : ""}</span></label>`).join("")}</div></fieldset>
      <fieldset class="campo"><legend>¿Cómo llegan sus ventas?</legend><div class="opciones"><label class="opcion"><input type="radio" name="v" checked><span>Del punto de venta de World Office</span></label><label class="opcion"><input type="radio" name="v"><span>De otro punto de venta, por archivo</span></label></div></fieldset>`
    : `<div class="campo"><label for="sn-n">Nombre de la sede</label><input id="sn-n" value="Norte"></div>
      <div class="campo"><label for="sn-m">Municipio</label><select id="sn-m"><option>Armenia (63001)</option><option>Manizales (17001)</option></select></div>
      <div class="campo"><label for="cc">Centro de costo en World Office</label><input id="cc" value="${err ? "CC-02" : "CC-04"}" ${err ? 'aria-invalid="true" aria-describedby="cc-e"' : ""}>${err ? `<p class="error" id="cc-e">${ic("circle-x")}Ese centro de costo ya es de Cable.</p>` : ""}</div>
      <div class="campo"><label for="bo">Bodega en World Office</label><input id="bo" value="BOD-04"></div>`}
    <div class="acciones-toca"><button class="btn prim" type="submit">${paso2 ? "Abrir la sede" : "Seguir"}</button>${paso2 ? `<a class="btn" href="${h({ v: "sede-nueva" })}">Volver</a>` : ""}</div></form>`;
  return marco(cuerpo);
}

function vistaLimites() {
  const puntos = [["La PILA", "Se sigue haciendo en el operador de PILA."], ["Provisiones, depreciación y diferidos", "Los lleva el contador en World Office."], ["El balance de prueba y el bloqueo del periodo en World Office", "Se hacen en World Office."], ["Exógena, renta y declaraciones", "Las presenta el contador."], ["Eventos RADIAN", "World Office los maneja; su API no los expone."], ["Causar las facturas electrónicas", "World Office las causa solo desde la DIAN; la plataforma las lee y corrige."], ["Conciliar el extracto", "Lo hace World Office con su conciliación bancaria."], ["Más de 100 documentos al mes", "World Office procesa 100 al mes de lo que le envía la plataforma. Quedan N de 100 documentos este mes."]];
  return marco(`<a class="enlace" href="${ir("ayuda")}">${ic("chevron-left")}Ayuda</a>${titulo("Límites", "Lo que la plataforma no hace, dicho sin letra pequeña.")}
    <section class="bloque" aria-labelledby="t-no"><div class="cabeza"><h2 id="t-no">${ic("info")}Lo que no entra</h2></div>
      ${puntos.map(([p, d]) => `<details class="plegable" style="border-top:1px solid var(--borde)"><summary>${p}</summary><div><p>${d} <span class="tenue">[maqueta: el porqué completo de hoy se conserva aquí]</span></p></div></details>`).join("")}</section>`);
}

// Ayuda (DR-15): queda en el menú de los cuatro roles, al final. «Límites» vive aquí adentro, no en el menú.
const AYUDA = {
  dueno: ["Lo que haces tú, en tres momentos.", [["hand", "Cuando entras", "Mira «Te toca a ti» y cómo va cada sede. Toca una sede para ver qué le falta y quién actúa."], ["calendar", "Al cierre del mes", "Autoriza las nóminas que el contador validó. El contador cierra cada sede cuando sus 7 partes están listas."], ["settings", "Cuando llega alguien nuevo", "Abre «Ajustes», abajo junto a tu nombre, y entra a «Personas y accesos». Invítalo y mándale el enlace."]]],
  contador: ["Lo que haces tú, en tres momentos.", [["triangle-alert", "Cada semana", "Resuelve lo que necesita atención, empezando por lo que te pasó Natalia. Lo que espera a otra persona dice a quién."], ["banknote", "Al cierre", "Valida la nómina de cada sede: pasa a la dueña para que la autorice. Revisa el ICA y cierra cada sede cuando sus 7 partes estén listas."], ["settings", "Cuando cambia una tarifa", "Abre «Ajustes», abajo junto a tu nombre: Parámetros, Se aprueba solo y Migración."]]],
  auxiliar: ["Tu día, en el orden de «Tu día».", [["list-ordered", "Cada mañana", "Sigue los pasos de «Tu día»: leer lo nuevo, aprobar lo que coincide, revisar lo distinto, atender lo de las sedes y enviar."], ["corner-up-left", "Si algo de una sede no sirve", "Devuélvelo con su motivo: le aparece en Mi sede a quien lo subió."], ["forward", "Si no puedes resolverlo", "Pásalo al contador con una nota: le aparece en su inicio."]]],
  colaborador: ["Lo que haces tú en tu sede.", [["store", "Cada día", "Mira «Te falta hoy» en Mi sede y haz lo de arriba primero."], ["camera", "Cuando pagas algo sin factura electrónica", "Toca «Subir un recibo o una factura en papel» y tómale una foto."], ["corner-up-left", "Si te devuelven algo", "Aparece arriba en Mi sede con el motivo y lo que tienes que hacer."]]],
};
function vistaAyuda() {
  const [sub, momentos] = AYUDA[Q.rol];
  return marco(`${titulo("Ayuda", sub)}
    ${momentos.map(([i, t, x], n) => `<section class="bloque" aria-labelledby="t-a${n}"><div class="cabeza"><h2 id="t-a${n}">${ic(i)}${t}</h2></div><div class="cuerpo-b"><p>${x}</p></div></section>`).join("")}
    <section class="bloque" aria-labelledby="t-quien"><div class="cabeza"><h2 id="t-quien">${ic("users")}Quién hace qué</h2></div><div class="cuerpo-b"><p>Qué puede hacer cada persona y a quién le llega lo que haces.</p><p><a class="enlace" href="${ir("quien")}">Ver quién hace qué</a></p></div></section>
    <section class="bloque" aria-labelledby="t-lim"><div class="cabeza"><h2 id="t-lim">${ic("info")}Lo que la plataforma no hace</h2></div><div class="cuerpo-b"><p>La PILA, las provisiones, las declaraciones y lo que ya hace World Office.</p><p><a class="enlace" href="${ir("limites")}">Ver los límites</a></p></div></section>
    <details class="plegable pasos"><summary>${ic("footprints")}Tus primeros pasos</summary><div><p>Cuatro pasos cortos. Cada uno se marca solo cuando haces la tarea (I-A28).</p></div></details>`, { titulo: "Ayuda" });
}

function vistaMigracion() {
  return marco(`${titulo("Migración", "Pasar lo que ya tienes a la plataforma.")}
    <section class="bloque" aria-labelledby="t-mg"><div class="cabeza"><h2 id="t-mg">${ic("folder-input")}Cómo va</h2></div>
      <ul class="partes"><li><span>Catálogo de cuentas y terceros</span>${est(["bien", "Leído de World Office"], true)}</li><li><span>Reglas de cuenta por proveedor</span>${est(["transito", "Lo hace el contador"], true)}</li><li><span>Saldos iniciales</span>${est(["transito", "Vienen de World Office"], true)}</li></ul></section>`);
}

const MODS = { compras: "Compras", egresos: "Egresos", nomina: "Nómina", planeacion: "Planeación de compras", inventarios: "Inventarios", conciliacion: "Conciliación bancaria", impuestos: "Impuestos" };
function vistaModulo() {
  // La auxiliar ve solo sus cinco módulos (sin nómina ni planeación); el contador y la auxiliar actúan, la dueña lee.
  const mods = Q.rol === "auxiliar" ? Object.fromEntries(Object.entries(MODS).filter(([k]) => !["nomina", "planeacion"].includes(k))) : MODS;
  const m = mods[Q.m] ? Q.m : Q.rol === "auxiliar" ? "compras" : "nomina";
  if (Q.e === "cargando") return marco(cargando(MODS[m]), { titulo: "Módulos" });
  if (Q.e === "error") return marco(errorLeer(MODS[m], MODS[m].toLowerCase()), { titulo: "Módulos" });
  const fila = `<nav class="pestanas" aria-label="Módulos">${Object.entries(mods).map(([k, n]) => `<a href="${ir("modulo", { m: k })}" ${k === m ? 'aria-current="page"' : ""}>${n}</a>`).join("")}</nav>`;
  const cerrado = estadoMes(mesSel()) === "cerrado";
  const mesN = nombreMes(mesSel());
  let cuerpo;
  if (Q.e === "sin-permiso") cuerpo = sinPermiso(MODS[m], "No tienes permiso para ver la nómina. La nómina solo la ven quienes tienen ese permiso.");
  else if (m === "nomina" && Q.rol === "contador") cuerpo = `${titulo("Nómina")}<p><a class="btn prim" href="${ir("nomina-c")}">Abrir la nómina para validarla</a></p>`;
  else if (m === "nomina") cuerpo = `<div class="cabecera con-meses">${titulo("Nómina", cerrado ? mesN + " · cerrado" : mesN)}${selectorMes({ v: "modulo" })}</div>
    <div class="aviso atencion">${ic("triangle-alert")}<div><b>Cálculo sin validar por un contador.</b><p>La plataforma calcula la nómina con reglas; un contador de verdad no las ha revisado.</p></div></div>
    <p class="tenue chico">${ic("lock")} La nómina solo la ven quienes tienen su permiso.</p>
    ${avisoMes()}
    <section class="bloque" aria-labelledby="t-nm"><div class="cabeza"><h2 id="t-nm">${ic("users")}Por sede</h2></div><ul class="partes">
      ${[["Cable", ["revisar", "Te toca a ti"], "Validada por Hernán Ospina"], ["Circunvalar", ["revisar", "Te toca a ti"], "Validada por Hernán Ospina"], ["Centro", ["bien", "En World Office"], "Autorizada por ti el 31 de octubre"]].map(([s, e, d]) => `<li><span><b>${s}</b><br><span class="tenue">${d}</span></span>${est(cerrado ? ["transito", "Cerrado"] : e, (cerrado || e[0] === "bien"), cerrado ? "lock" : undefined)}</li>`).join("")}</ul>
      ${cerrado ? "" : `<div class="pie acciones-toca"><a class="btn prim" href="${h({ v: "inicio", e: "deshacer" })}">Autorizar las 2 nóminas</a></div>`}</section>`;
  else cuerpo = `<div class="cabecera con-meses">${titulo(MODS[m], mesN + (Q.rol === "dueno" ? " · solo lectura para ti" : Q.rol === "auxiliar" ? " · puedes ver, cargar y aprobar" : " · puedes ver, aprobar y cerrar"))}${selectorMes({ v: "modulo" })}</div>${avisoMes()}
    ${m === "compras" && Q.rol === "auxiliar" && !cerrado ? `<div class="acciones-toca"><a class="btn prim" href="${ir("inicio")}">${ic("rotate-ccw")}Leer lo nuevo de World Office y del buzón</a><span class="tenue chico">Última lectura: hoy, 7:02 a. m. Primero Compras, después Egresos y después Conciliación.</span></div>` : ""}
    ${m === "impuestos" ? `<div class="aviso atencion">${ic("triangle-alert")}<div><b>Cálculo sin validar por un contador.</b><p>El ICA se calcula con reglas que un contador no ha revisado.</p></div></div>` : ""}
    <section class="bloque" aria-labelledby="t-md"><div class="cabeza"><h2 id="t-md">${ic("layers")}Por sede</h2></div><ul class="partes">
      ${DATOS.sedes.map((s) => { const p = s.partes.find((x) => x.modulo === m); return `<li><span><b>${s.nombre}</b><br><span class="tenue">${p ? esc(p.lineas[0] || (p.at || [""])[0]) : "Cerrado"}</span></span>${est(cerrado || !p ? ["transito", "Cerrado"] : p.e, true, cerrado || !p ? "lock" : undefined)}</li>`; }).join("")}</ul></section>`;
  return marco(`${fila}${cuerpo}`, { titulo: "Módulos" });
}

function vistaSalida() {
  if (Q.e === "cargando") return marco(cargando("Por enviar a World Office"));
  const devuelto = Q.va === "devuelto";
  return marco(`${titulo("Por enviar a World Office")}
    <section class="bloque" aria-labelledby="t-cupo"><div class="cabeza"><h2 id="t-cupo">${ic("send")}Cupo del mes</h2></div><div class="cuerpo-b">
      <p><b>Quedan 46 de 100 documentos este mes.</b> World Office procesa 100 por mes; los usa lo que la plataforma le envía (correcciones, soportes, nómina).</p>
      <div class="barra-cupo" role="img" aria-label="54 de 100 usados"><i style="width:54%"></i></div></div></section>
    ${devuelto && Q.rol !== "dueno" ? `<div class="aviso problema">${ic("circle-x")}<div><b>Devuelto por World Office: corrección de Frutas del Quindío (Cable).</b><p>Código 409 · «El tercero no existe en World Office». Qué sigue: crea el tercero en World Office o corrige el NIT, y envíala otra vez. No se duplica: lleva la misma marca. [maqueta: el caso]</p><p style="margin-top:8px"><a class="btn prim" href="${ir("documento", { va: "frutas" })}">Corregir</a></p></div></div>`
      : devuelto ? `<div class="aviso problema">${ic("circle-x")}<div><b>Devuelto por World Office: nómina de Cable.</b><p>Código 409 · «El periodo contable está cerrado». Qué sigue: el contador la valida otra vez y tú la vuelves a autorizar.</p></div></div>`
      : `<div class="aviso info">${ic("circle-check")}<div><b>No hay nada por enviar.</b><p>Lo último se envió el 9 de noviembre: 54 documentos, todos en World Office.</p></div></div>`}`);
}

function vistaParametros() {
  return marco(`${titulo("Parámetros", "Tarifas con fecha de inicio. Las mantiene el contador.")}
    <section class="bloque" aria-labelledby="t-par"><div class="cabeza"><h2 id="t-par">${ic("sliders-horizontal")}Vigentes</h2></div>
      <table class="t apilar"><caption class="sr">Parámetros vigentes</caption><thead><tr><th scope="col">Parámetro</th><th scope="col" class="n">Valor</th><th scope="col">Desde</th></tr></thead><tbody>
      <tr><td>Salario mínimo</td><td class="n">$ 1.423.500</td><td>1 de enero de 2026</td></tr><tr><td>ICA Manizales, restaurantes</td><td class="n">7 por mil</td><td>1 de enero de 2026</td></tr><tr><td>Auxilio de transporte</td><td class="n">$ 200.000</td><td>1 de enero de 2026</td></tr></tbody></table></section>`);
}

function vistaBandeja() {
  return marco(`${titulo("Bandeja", "Lo que revisan la auxiliar y el contador. Tú puedes mirar.")}
    <section class="bloque" aria-labelledby="t-bj"><div class="cabeza"><h2 id="t-bj">${ic("inbox")}Por revisar · 54</h2></div><ul class="partes">
      <li><span><b>Frutas del Quindío</b> · Cable<br><span class="tenue">Recibido distinto a lo facturado</span></span>${est(["atencion", "Necesita atención"])}</li>
      <li><span><b>Ferretería El Tornillo</b> · Cable<br><span class="tenue">Recarga del extintor: cuenta del historial de lo aprobado · Confianza media</span></span>${est(["sugerido", "Sugerido"])}</li>
      <li><span><b>Aseo Total S.A.S.</b> · Circunvalar<br><span class="tenue">Compra a crédito: falta que la sede confirme lo que llegó</span></span>${est(["transito", "Por revisar"], true, "circle-dot")}</li></ul></section>
    <p class="tenue chico">La bandeja completa es del contador y la auxiliar; se diseña después del punto de control.</p>`);
}

Object.assign(VISTAS, {
  aprobacion: { nombre: "Se aprueba solo", fn: vistaAprobacion, roles: ["dueno", "contador"], estados: ["contenido", "cargando", "error", "deshacer"], variantes: [["nada", "Nada propuesto (demo)"], ["propuesta", "Una propuesta del contador [maqueta]"]] },
  bitacora: { nombre: "Bitácora", fn: vistaBitacora, roles: ["dueno", "contador", "auxiliar"], estados: ["contenido", "cargando", "error", "vacio"] },
  "sede-nueva": { nombre: "Abrir una sede", fn: vistaSedeNueva, roles: ["dueno"], estados: ["contenido", "error"], variantes: [["paso1", "Paso 1"], ["paso2", "Paso 2"], ["hecha", "Hecha"]] },
  modulo: { nombre: "Módulos", fn: vistaModulo, roles: ["dueno", "contador", "auxiliar"], estados: ["contenido", "cargando", "error", "mes-cerrado", "sin-permiso"], variantes: Object.entries(MODS), varEs: "m", nota: "«Sin permiso» es lo que ve quien no tiene el permiso de nómina." },
  salida: { nombre: "Por enviar a World Office", fn: vistaSalida, roles: ["dueno", "contador", "auxiliar"], estados: ["contenido", "cargando"], variantes: [["nada", "Nada por enviar (demo)"], ["devuelto", "Con un devuelto [maqueta]"]] },
  bandeja: { nombre: "Bandeja", fn: vistaBandeja, roles: ["dueno", "contador", "auxiliar"], nota: "Proveedores [maqueta], ficticios." },
  parametros: { nombre: "Parámetros", fn: vistaParametros, roles: ["dueno", "contador"], nota: "Valores [maqueta]: los reales salen de la tabla de parámetros." },
  limites: { nombre: "Límites", fn: vistaLimites },
  ayuda: { nombre: "Ayuda", fn: vistaAyuda },
  migracion: { nombre: "Migración", fn: vistaMigracion, roles: ["dueno", "contador"] },
});
