// AUXILIAR CONTABLE (DR-19): Natalia. En escritorio, con teclado. Su día dejaba de ser un texto en la ayuda (I-A16,
// I-A13, I-A21): ahora es la estructura de su inicio. Las pantallas que solo le decían «no» salen del menú (I-A17,
// I-A27). Todo el journey es [S] (D78).
const PASOS_DIA = [
  { n: 1, t: "Leer lo nuevo", x: "De World Office y del buzón", hecho: "Hecho a las 7:02 a. m.", href: () => ir("modulo", { m: "compras" }) },
  { n: 2, t: "Aprobar lo que coincide", x: "Con su regla, en lote", hecho: "Aprobaste 12 de Cable a las 8:40 a. m.", href: () => ir("bandeja") },
  { n: 3, t: "Revisar lo distinto", x: "6 en la bandeja", ahora: true, href: () => ir("bandeja") },
  { n: 4, t: "Lo que mandan las sedes", x: "2 soportes y 1 caja", href: () => ir("de-sedes") },
  { n: 5, t: "Enviar a World Office", x: "Nada por enviar · quedan 46 de 100", href: () => ir("salida") },
];
function pasosDia() {
  return `<ol class="pasos-dia" aria-label="Tu día, en orden">${PASOS_DIA.map((p) => `<li ${p.ahora ? 'aria-current="step"' : ""} class="${p.hecho ? "hecho" : p.ahora ? "ahora" : ""}">
    <a href="${p.href()}"><span class="num-paso" aria-hidden="true">${p.hecho ? ic("check") : p.n}</span><span><b>${p.t}</b><small>${p.hecho || p.x}</small></span></a></li>`).join("")}</ol>`;
}
function tablaDistintos(limite) {
  const filas = DATOS.distintos.slice(0, limite).map((d) => {
    const e = d.id === "frutas" ? ["transito", "Lo tiene Hernán"] : d.e;
    return `<tr><td><a class="enlace" href="${ir("documento", { va: d.id })}">${esc(d.prov)}</a><span class="tenue chico bloque-tel">${esc(d.por)}</span></td><td>${esc(d.sede)}</td><td class="ocultar-tel">${esc(d.por)}</td><td class="n">${esc(d.total)}</td><td>${est(e, e[0] === "transito")}</td></tr>`;
  }).join("");
  return `<table class="t apilar distintos-t"><caption class="sr">Lo distinto, por revisar</caption><thead><tr><th scope="col">Proveedor</th><th scope="col">Sede</th><th scope="col" class="ocultar-tel">Por qué está aquí</th><th scope="col" class="n">Total</th><th scope="col">Estado</th></tr></thead><tbody>${filas}</tbody></table>`;
}
function esperandoAux() {
  return `<section class="bloque" aria-labelledby="t-esp"><div class="cabeza"><h2 id="t-esp">${ic("clock")}Esperando a otros</h2></div>
    <ul class="partes">
      <li><span><b>Recibo de caja menor · Circunvalar</b><br><span class="tenue chico">Se lo devolviste a Luz Dary ${T.reciboDevuelto.cuando}: «${T.reciboDevuelto.motivo}»</span></span>${est(["atencion", "Espera a la sede"])}</li>
      <li><span><b>Frutas del Quindío · Cable</b><br><span class="tenue chico">Se lo pasaste a Hernán, el contador, ${T.frutas.paso}</span></span>${est(["transito", "Lo tiene Hernán"], true)}</li>
      <li><span><b>Aseo Total S.A.S. · Circunvalar</b><br><span class="tenue chico">Falta que Luz Dary confirme lo que llegó; lo ve en Mi sede.</span></span>${est(["transito", "Espera a la sede"], true)}</li>
      <li><span><b>Ferretería El Tornillo · Cable</b><br><span class="tenue chico">Le preguntaste a Brayan ${T.pregunta.cuando}: «${T.pregunta.texto}»</span></span>${est(["transito", "Espera a la sede"], true)}</li>
    </ul></section>`;
}
function vistaTuDia() {
  if (Q.e === "cargando") return marco(cargando("Tu día"), { titulo: "Tu día" });
  if (Q.e === "error") return marco(errorLeer("Tu día", "lo nuevo de World Office"), { titulo: "Tu día" });
  const cuerpo = `<div><h1 class="titulo">Hola, Natalia</h1><p class="sub">Tu día, en orden · todas las sedes · hoy es 10 de noviembre</p></div>
    ${pasosDia()}
    <div class="rejilla-inicio ancha"><div class="col">
      <section class="bloque" aria-labelledby="t-paso3"><div class="cabeza"><h2 id="t-paso3">${ic("circle-dot")}Paso 3 · Revisar lo distinto</h2><a class="ver" href="${ir("bandeja")}">Abrir la bandeja</a></div>
        ${tablaDistintos(4)}
        <p class="tenue chico teclas ocultar-tel">${ic("keyboard")}En la bandeja: J y K para moverte, A aprueba, D devuelve a la sede, P pasa al contador.</p></section>
    </div><div class="col">
      ${esperandoAux()}
      <section class="bloque" aria-labelledby="t-wo"><div class="cabeza"><h2 id="t-wo">${ic("send")}Devuelto por World Office</h2></div><div class="cuerpo-b"><p>Nada devuelto. Si World Office devuelve algo, llega aquí con su código y lo que hay que hacer.</p><p><a class="enlace" href="${ir("salida", { va: "devuelto" })}">Ver cómo se ve uno devuelto</a></p></div></section>
    </div></div>`;
  return marco(cuerpo, { titulo: "Tu día" });
}
INICIO.auxiliar = vistaTuDia;

function vistaBandejaAux() {
  if (Q.e === "vacio") return marco(`${titulo("Bandeja")}<div class="aviso bien">${ic("circle-check")}<div><b>La bandeja está vacía.</b><p>Lo nuevo llega a las 7:00 a. m. y cada vez que oprimes «Leer lo nuevo».</p></div></div>`, { titulo: "Bandeja" });
  return marco(`${titulo("Bandeja", "Lo que revisas tú: compras, soportes, datáfonos y egresos de todas las sedes")}
    <section class="bloque" aria-labelledby="t-coin"><div class="cabeza"><h2 id="t-coin">${ic("check-check")}Coinciden con su regla</h2></div><div class="cuerpo-b">
      <p>${Q.e === "deshacer" ? "Aprobaste las 7." : "7 compras de Circunvalar coinciden con su regla y no traen nada distinto."}</p>
      ${Q.e === "deshacer" ? "" : `<p><a class="btn prim" href="${aqui({ e: "deshacer" })}">Aprobar las 7</a></p>`}</div></section>
    <section class="bloque" aria-labelledby="t-dist"><div class="cabeza"><h2 id="t-dist">${ic("circle-dot")}Distintas: una por una (${DATOS.distintos.length})</h2></div>${tablaDistintos()}
      <p class="tenue chico teclas ocultar-tel">${ic("keyboard")}J y K para moverte, A aprueba, D devuelve a la sede, P pasa al contador.</p></section>
    ${Q.e === "deshacer" ? barraDeshacer("Aprobaste 7 compras de Circunvalar. Van a la cola; solo salen a World Office las que tienen corrección.") : ""}`, { titulo: "Bandeja" });
}

// UN DOCUMENTO: la razón de cada valor y las tres salidas (aprobar, devolver a la sede, pasar al contador).
function vistaDocumento() {
  const d = [...DATOS.distintos, ...DATOS.documentosExtra].find((x) => x.id === Q.va) || DATOS.distintos[0];
  const esFrutas = d.id === "frutas";
  const pasado = Q.e === "pasado";
  const cuerpo = `<a class="enlace" href="${ir("bandeja")}">${ic("chevron-left")}Bandeja</a>
    <div class="cabecera"><div><h1 class="titulo">${esc(d.prov)}</h1><p class="sub">${esc(d.sede)} · ${esc(d.total)} · causada por World Office el 9 de noviembre</p></div>${est(pasado ? ["transito", "Lo tiene Hernán"] : d.e)}</div>
    ${esFrutas ? `<div class="aviso atencion">${ic("store")}<div><b>Lo que dijo la sede: «${T.frutas.dijo}».</b><p>${T.frutas.quien}, ${T.frutas.cuando}, desde Mi sede.</p></div></div>` : ""}
    ${pasado ? `<div class="aviso info">${ic("forward")}<div><b>Se lo pasaste a Hernán Ospina, el contador.</b><p>Tu nota: «${T.frutas.nota}». Le aparece en su inicio, arriba. Cuando lo resuelva, te llega aquí.</p></div></div>` : ""}
    <section class="bloque" aria-labelledby="t-por"><div class="cabeza"><h2 id="t-por">${ic("info")}Por qué tiene estos valores</h2></div>
      <ul class="partes"><li><span><b>Cuenta 613520 · Compras de alimentos</b><br><span class="tenue chico">${d.e[0] === "sugerido" ? "Sugerido: del historial de lo aprobado, confianza media" : "Regla del proveedor"}</span></span></li>
      <li><span><b>Sede ${esc(d.sede)} · centro de costo ${d.sede === "Cable" ? "CC-02" : "CC-03"}</b><br><span class="tenue chico">Regla de la sede</span></span></li>
      <li><span><b>Total ${esc(d.total)}</b><br><span class="tenue chico">De la factura electrónica</span></span></li></ul></section>
    ${pasado ? "" : `<div class="acciones-toca"><a class="btn prim" href="${aqui({ e: "deshacer" })}">Aprobar</a>
      ${d.sede ? `<a class="btn" href="${ir("devolver", { va: d.id === "frutas" ? "frutas" : "recibo" })}">${ic("corner-up-left")}Devolver a la sede</a>` : ""}
      <a class="btn" href="${aqui({ e: "pasado" })}">${ic("forward")}Pasar al contador</a></div>
      <p class="tenue chico">Devolver: a quien lo subió o lo confirmó en la sede, con tu motivo. Pasar al contador: lo que tú no puedes decidir.</p>`}
    ${Q.e === "deshacer" ? barraDeshacer(`Aprobaste ${esc(d.prov)}.`) : ""}`;
  return marco(cuerpo, { titulo: "Documento" });
}

// DEVOLVER A LA SEDE, con motivo: le llega a Mi sede (DR-21).
function vistaDevolver() {
  const k = DATOS.devoluciones[Q.va] ? Q.va : "recibo";
  const dv = DATOS.devoluciones[k];
  const hecho = Q.e === "deshacer";
  const corto = dv.a.split(" ")[0];
  const cuerpo = `<a class="enlace" href="${k === "frutas" ? ir("documento", { va: "frutas" }) : ir("de-sedes")}">${ic("chevron-left")}${k === "frutas" ? "Frutas del Quindío" : "De las sedes"}</a>
    <div><h1 class="titulo">Devolver a ${dv.a}</h1><p class="sub">${dv.que} · ${dv.sede} · ${dv.sub}</p></div>
    <form class="pregunta" onsubmit="event.preventDefault();location.hash='${aqui({ e: "deshacer" })}'">
      <fieldset class="campo"><legend>¿Por qué se lo devuelves?</legend><div class="opciones">
        ${dv.mot.map((m, n) => `<label class="opcion"><input type="radio" name="mot" ${n === 0 ? "checked" : ""}><span>${m}</span></label>`).join("")}</div></fieldset>
      <div class="campo"><label for="pide">Qué tiene que hacer</label><textarea id="pide" rows="2">${dv.pide}</textarea><p class="ayuda">${corto} lo ve arriba en Mi sede, con tu motivo y estas palabras.</p></div>
      ${hecho ? "" : `<div class="acciones-toca"><button class="btn prim" type="submit">Devolvérselo</button><a class="btn" href="${ir("de-sedes")}">Cancelar</a></div>`}</form>
    ${hecho ? barraDeshacer(`Se lo devolviste a ${corto}. Le aparece en Mi sede con tu motivo.`) : ""}`;
  return marco(cuerpo, { titulo: "Devolver" });
}

// DE LAS SEDES: lo que cargan los colaboradores, y lo que les devolviste.
function vistaDeSedes() {
  const cuerpo = `${titulo("De las sedes", "Lo que subieron o confirmaron los colaboradores, y lo que les devolviste")}
    <section class="bloque" aria-labelledby="t-nue"><div class="cabeza"><h2 id="t-nue">${ic("camera")}Nuevo (2)</h2></div>
      <ul class="partes">
        <li><span><b>Recibo de la recarga del extintor · Centro</b><br><span class="tenue chico">Yuliana Cardona, 8 nov. · con proveedor y valor</span></span><a class="btn" href="${ir("documento", { va: "extintor" })}">Revisar</a></li>
        <li><span><b>2 fotos de soportes · Cable</b><br><span class="tenue chico">Brayan Giraldo, 8 nov. · sin proveedor ni valor</span></span><a class="btn" href="${ir("documento", { va: "tornillo" })}">Completar</a></li>
      </ul></section>
    <section class="bloque" aria-labelledby="t-devs"><div class="cabeza"><h2 id="t-devs">${ic("corner-up-left")}Devuelto, espera a la sede (1)</h2></div>
      <ul class="partes"><li><span><b>Recibo de caja menor · Circunvalar</b><br><span class="tenue chico">Se lo devolviste a Luz Dary ${T.reciboDevuelto.cuando}: «${T.reciboDevuelto.motivo}»</span></span><a class="btn" href="${ir("devolver", { va: "recibo", e: "deshacer" })}">Ver lo que le dijiste</a></li></ul></section>
    <section class="bloque" aria-labelledby="t-dij"><div class="cabeza"><h2 id="t-dij">${ic("package-check")}Lo que dijeron las sedes (1)</h2></div>
      <ul class="partes"><li><span><b>Frutas del Quindío · Cable</b><br><span class="tenue chico">${T.frutas.quien}, ${T.frutas.cuando}: «${T.frutas.dijo}»</span></span><a class="btn" href="${ir("documento", { va: "frutas" })}">Revisar</a></li></ul></section>
    <section class="bloque" aria-labelledby="t-cajas"><div class="cabeza"><h2 id="t-cajas">${ic("wallet")}Cajas</h2></div>
      <ul class="partes"><li><span><b>Circunvalar · 4 días sin cuadrar</b><br><span class="tenue chico">28 a 31 de octubre. Le toca a Luz Dary; lo ve en Mi sede.</span></span>${est(["problema", "Atrasado 12 días"])}</li>
      <li><span><b>Cable y Centro</b><br><span class="tenue chico">Cuadradas hasta el 8 de noviembre</span></span>${est(["bien", "Al día"], true)}</li></ul></section>`;
  return marco(cuerpo, { titulo: "De las sedes" });
}

Object.assign(NOMBRE_ESTADO, { pasado: "Pasado al contador" });
VISTAS.bandeja.porRol = { auxiliar: vistaBandejaAux };
VISTAS.bandeja.porRolInfo = { auxiliar: { estados: ["contenido", "vacio", "deshacer"], nota: "" } };
Object.assign(VISTAS, {
  documento: { nombre: "Auxiliar · un documento", fn: vistaDocumento, roles: ["auxiliar", "contador"], estados: ["contenido", "deshacer", "pasado"], variantes: [...DATOS.distintos, ...DATOS.documentosExtra].map((d) => [d.id, d.prov.replace(" [maqueta]", "")]) },
  devolver: { nombre: "Auxiliar · devolver a la sede", fn: vistaDevolver, roles: ["auxiliar", "contador"], estados: ["contenido", "deshacer"], variantes: [["recibo", "Recibo a Luz Dary"], ["frutas", "Frutas a Brayan"]] },
  "de-sedes": { nombre: "Auxiliar · de las sedes", fn: vistaDeSedes, roles: ["auxiliar", "contador"] },
});
