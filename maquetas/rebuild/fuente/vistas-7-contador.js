// CONTADOR (DR-20): Hernán. En escritorio. Supervisa, valida, cierra (I-A15 [S]). Su inicio junta lo que le pasaron,
// lo que necesita atención agrupado por motivo, el cierre por sede con su botón, y lo que espera a otros. Cerrar y
// reabrir viven en el mismo lugar (I-A14). Todo el journey es [S] (D78).
function cierreContador() {
  const k = mesSel();
  const cerradoMes = estadoMes(k) === "cerrado";
  return `<section class="bloque" aria-labelledby="t-cierre"><div class="cabeza"><h2 id="t-cierre">${ic("calendar-check")}Cierre de ${nombreMes(k)}</h2><a class="ver" href="${ir("sede")}">Ver por sede</a></div>
    <ul class="sedes">${DATOS.sedes.map((s) => {
      const cerrada = s.cerrada || cerradoMes;
      return `<li><a href="${ir("sede", { s: s.clave })}"><span class="nombre">${s.nombre}</span>${cerrada ? est(["transito", "Cerró el mes"], true, "lock") : est(s.estado, s.estado[0] !== "problema")}<span class="flecha">${ic("chevron-right")}</span>
        <span class="det">${cerrada ? "Cerrada · puedes reabrirla con un motivo" : `${s.listas} de 7 partes listas · ${s.clave === "cable" ? "te toca: inventario" : "falta la caja de la sede"}`}</span>${marcasDe(cerrada ? 7 : s.listas)}</a></li>`;
    }).join("")}</ul></section>`;
}
function vistaInicioContador() {
  if (Q.e === "cargando") return marco(cargando("Hola, Hernán"), { titulo: "Inicio" });
  if (Q.e === "error") return marco(errorLeer("Hola, Hernán", "lo que necesita atención"), { titulo: "Inicio" });
  const f = T.frutas;
  const total = DATOS.atencion.reduce((a, x) => a + x.n, 0);
  const tuyos = DATOS.atencion.filter((x) => !x.espera);
  const cuerpo = `<div class="cabecera con-meses"><div><h1 class="titulo">Hola, Hernán</h1><p class="sub ocultar-tel">Hoy es 10 de noviembre · todas las sedes</p></div>${selectorMes({ v: "inicio" })}</div>
    ${avisoMes()}
    <div class="rejilla-inicio ancha"><div class="col">
      <section class="toca" aria-labelledby="t-toca"><h2 id="t-toca">${ic("hand")}Te toca a ti <span class="n">2</span></h2><ul>
        <li><p><b>Te lo pasó Natalia: ${f.que}</b> (${f.sede}, ${f.total}). «${esc(f.nota)}»</p><span class="acciones-toca"><a class="btn prim" href="${ir("caso")}">Resolverlo</a></span></li>
        <li><p><b>Revisar el ICA de octubre</b> de Cable y Circunvalar. <span class="estado atencion">${ic("triangle-alert")}Cálculo sin validar por un contador</span></p><span class="acciones-toca"><a class="btn" href="${ir("modulo", { m: "impuestos" })}">Revisarlo</a></span></li>
      </ul></section>
      <section class="bloque" aria-labelledby="t-at"><div class="cabeza"><h2 id="t-at">${ic("triangle-alert")}Necesita atención · ${total}</h2><a class="ver" href="${ir("bandeja")}">Abrir la bandeja</a></div>
        <p class="tenue chico" style="padding:8px 16px 0">Agrupado por motivo: ${tuyos.reduce((a, x) => a + x.n, 0)} casos son tuyos y ${total - tuyos.reduce((a, x) => a + x.n, 0)} esperan a la sede. Arriba, en «Te toca a ti», solo lo que te pasaron y lo que tiene plazo.</p>
        <table class="t apilar atencion-t"><caption class="sr">Necesita atención, por motivo</caption><thead><tr><th scope="col">Motivo</th><th scope="col">Sede</th><th scope="col" class="n">Casos</th><th scope="col">Quién actúa</th></tr></thead><tbody>
        ${DATOS.atencion.map((x) => `<tr><td>${x.pasado ? `<a class="enlace" href="${ir("caso")}">${esc(x.motivo)}</a>` : esc(x.motivo)}${x.detalle ? `<span class="tenue chico bloque-tel"> · ${x.detalle}</span>` : ""}</td><td>${esc(x.sede)}</td><td class="n">${x.n}<span class="sr"> casos</span><span class="solo-tel" aria-hidden="true"> casos</span></td><td>${x.espera ? est(["transito", x.quien], true) : `<span class="chico">${esc(x.quien)}</span>`}</td></tr>`).join("")}
        </tbody></table></section>
    </div><div class="col">
      ${cierreContador()}
      <section class="bloque" aria-labelledby="t-esp"><div class="cabeza"><h2 id="t-esp">${ic("clock")}Esperando a otros</h2></div>
        <ul class="partes">
          <li><span><b>Nóminas de ${T.nominas.sedes}</b><br><span class="tenue chico">Las validaste el ${T.nominas.validadas}; espera a Cecilia, la dueña, para autorizarlas.</span></span>${est(["transito", "Espera a la dueña"], true)}</li>
          <li><span><b>Caja de Circunvalar, 4 días</b><br><span class="tenue chico">La cuadra Luz Dary desde Mi sede. Sin eso, Circunvalar no cierra.</span></span>${est(["transito", "Espera a la sede"], true)}</li>
          <li><span><b>Recibo de caja menor de Circunvalar</b><br><span class="tenue chico">Natalia se lo devolvió a Luz Dary: «${T.reciboDevuelto.motivo}»</span></span>${est(["transito", "Espera a la sede"], true)}</li>
        </ul></section>
    </div></div>`;
  return marco(cuerpo, { titulo: "Inicio" });
}
INICIO.contador = vistaInicioContador;

// UN CASO QUE LE PASÓ LA AUXILIAR: lo resuelve, lo devuelve a la auxiliar o le pregunta a la sede.
function vistaCaso() {
  const f = T.frutas;
  const hecho = Q.e === "deshacer";
  const devuelto = Q.e === "devuelto";
  const cuerpo = `<a class="enlace" href="${ir("inicio")}">${ic("chevron-left")}Inicio</a>
    <div class="cabecera"><div><h1 class="titulo">${f.que}</h1><p class="sub">${f.sede} · ${f.total} · Recibido distinto a lo facturado</p></div>${est(hecho ? ["bien", "Resuelto"] : devuelto ? ["transito", "Lo tiene Natalia"] : ["atencion", "Necesita atención"])}</div>
    <ol class="hilo-pasos" aria-label="Cómo llegó aquí">
      <li><span class="quien-chip col">Sede</span><span><b>${f.quien}</b>, ${f.cuando}: «${f.dijo}»</span></li>
      <li><span class="quien-chip aux">Auxiliar</span><span><b>Natalia Restrepo</b>, ${f.paso}, te lo pasó: «${esc(f.nota)}»</span></li>
      <li><span class="quien-chip cont">Tú</span><span>${hecho ? "Lo aprobaste con lo que llegó." : devuelto ? "Se lo devolviste a Natalia." : "Decides."}</span></li>
    </ol>
    ${hecho || devuelto ? "" : `<form class="pregunta" onsubmit="event.preventDefault();location.hash='${aqui({ e: "deshacer" })}'">
      <fieldset class="campo"><legend>¿Qué hacemos?</legend><div class="opciones">
        <label class="opcion"><input type="radio" name="dec" checked><span>Aprobarla con lo que llegó<small>Sale una corrección a World Office por $ 27.000 menos. Usa 1 de los 46 documentos que quedan este mes.</small></span></label>
        <label class="opcion"><input type="radio" name="dec"><span>Esperar la nota crédito del proveedor<small>Queda en «Necesita atención» hasta que llegue por el buzón. [S]</small></span></label></div></fieldset>
      <div class="acciones-toca"><button class="btn prim" type="submit">Hacerlo</button><a class="btn" href="${aqui({ e: "devuelto" })}">${ic("corner-up-left")}Devolvérselo a Natalia</a></div></form>`}
    ${devuelto ? `<div class="aviso info">${ic("corner-up-left")}<div><b>Se lo devolviste a Natalia con tu nota.</b><p>«Pídele a Brayan la foto de la remisión firmada y apruébala con lo recibido.» Le aparece en su bandeja.</p></div></div>` : ""}
    ${hecho ? barraDeshacer("Aprobaste la compra con lo que llegó. Natalia y Brayan lo ven resuelto; la corrección va a «Por enviar a World Office».") : ""}`;
  return marco(cuerpo, { titulo: "Necesita atención" });
}

// NÓMINA DEL CONTADOR: valida y pasa a la dueña. El texto protegido no se quita.
function vistaNominaContador() {
  const va = Q.va || "demo";
  const k = mesSel();
  const cerrado = estadoMes(k) === "cerrado";
  const filas = va === "porvalidar"
    ? [["Cable", ["revisar", "Por validar"], "Liquidada con las novedades de la sede", `<a class="btn prim" href="${aqui({ va: "porvalidar", e: "deshacer" })}">Validar y pasar a la dueña</a>`],
       ["Circunvalar", ["atencion", "Necesita atención"], "Novedad incompleta: falta la fecha de una incapacidad", `<a class="btn" href="${aqui({ va: "porvalidar" })}">Preguntarle a Luz Dary</a>`],
       ["Centro", ["revisar", "Por validar"], "Liquidada con las novedades de la sede", `<a class="btn" href="${aqui({ va: "porvalidar", e: "deshacer" })}">Validar y pasar a la dueña</a>`]]
    : va === "devuelta"
    ? [["Cable", ["atencion", "Te la devolvió la dueña"], "Cecilia, hoy 10:05 a. m.: «Revisa las horas extra de Brayan; me parecen muchas». [S]", `<a class="btn prim" href="${aqui({ va: "porvalidar" })}">Revisarla</a>`],
       ["Circunvalar", ["transito", "Espera a la dueña"], `Validada el ${T.nominas.validadas}`, ""],
       ["Centro", ["bien", "En World Office"], "Autorizada por Cecilia el 31 de octubre", ""]]
    : [["Cable", ["transito", "Espera a la dueña"], `Validada por ti el ${T.nominas.validadas}`, ""],
       ["Circunvalar", ["transito", "Espera a la dueña"], `Validada por ti el ${T.nominas.validadas}`, ""],
       ["Centro", ["bien", "En World Office"], "Autorizada por Cecilia el 31 de octubre", ""]];
  const cuerpo = `<div class="cabecera con-meses">${titulo("Nómina", nombreMes(k))}${selectorMes({ v: "nomina-c" })}</div>
    <div class="aviso atencion">${ic("triangle-alert")}<div><b>Cálculo sin validar por un contador.</b><p>La plataforma calcula la nómina con reglas que un contador de verdad no ha revisado. Tú la validas; Cecilia, la dueña, la autoriza. No puede ser la misma persona.</p></div></div>
    ${avisoMes()}
    <section class="bloque" aria-labelledby="t-nc"><div class="cabeza"><h2 id="t-nc">${ic("users")}Por sede</h2></div><ul class="partes">
      ${filas.map(([s, e, d, b]) => `<li><span><b>${s}</b><br><span class="tenue chico">${d}</span></span>${est(cerrado ? ["transito", "Cerrado"] : e, cerrado || e[0] === "transito" || e[0] === "bien", cerrado ? "lock" : undefined)}${b && !cerrado ? `<span class="acciones-toca" style="grid-column:1/-1">${b}</span>` : ""}</li>`).join("")}
    </ul></section>
    <p class="tenue chico">${ic("lock")} La nómina solo la ven quienes tienen su permiso: la dueña y tú.</p>
    ${Q.e === "deshacer" ? barraDeshacer("Validaste la nómina de Cable. Le aparece a Cecilia en «Te toca a ti» para autorizarla.") : ""}`;
  return marco(cuerpo, { titulo: "Nómina" });
}

// EL CIERRE DE UNA SEDE, PARA EL CONTADOR: cerrar y reabrir en el mismo lugar (I-A14), y lo que se hace fuera (I-A15).
const FUERA = ["La PILA, en el operador de PILA", "Provisiones, depreciación y diferidos, en World Office", "El balance de prueba, en World Office", "Bloquear el periodo en World Office"];
function vistaSedeContador() {
  const s = DATOS.sedes.find((x) => x.clave === Q.s) || DATOS.sedes[0];
  if (Q.e === "cargando") return marco(cargando(s.nombre), { titulo: "Cierre por sede" });
  if (Q.e === "error") return marco(errorLeer(s.nombre, `el cierre de ${s.nombre}`), { titulo: "Cierre por sede" });
  const k = mesSel(); const em = estadoMes(k);
  const lista = Q.va === "lista";
  const cerrada = (s.cerrada || em === "cerrado") && !lista;
  const selector = `<div class="meses" role="group" aria-label="Sede">${DATOS.sedes.map((x) => `<a class="btn${x.clave === s.clave ? "" : " fant"}" ${x.clave === s.clave ? 'aria-current="page"' : ""} href="${ir("sede", { s: x.clave })}">${x.nombre}</a>`).join("")}</div>`;
  const fuera = `<section class="bloque" aria-labelledby="t-fuera"><div class="cabeza"><h2 id="t-fuera">${ic("clipboard-list")}Fuera de la plataforma</h2></div><div class="cuerpo-b">
      <p class="tenue">La plataforma no lo hace ni lo comprueba (ver Límites). Márcalo para no olvidarlo. [S]</p>
      ${FUERA.map((x, i) => `<label class="opcion"><input type="checkbox" ${cerrada ? "checked disabled" : ""}><span>${x}</span></label>`).join("")}</div></section>`;
  let cuerpo;
  if (cerrada) {
    cuerpo = `${selector}<div class="cabecera con-meses"><h1 class="titulo">${s.nombre} · ${nombreMes(k)}</h1>${selectorMes({ v: "sede" })}</div>
      <div class="aviso bien">${ic("lock")}<div><b>${s.nombre} cerró ${nombreMes(k).split(" ")[0]}.</b><p>La cerraste tú${em === "cerrado" ? "" : " el 9 de noviembre"}. No acepta documentos.</p></div></div>
      ${fuera}
      <section class="bloque" aria-labelledby="t-reab"><div class="cabeza"><h2 id="t-reab">${ic("lock-open")}Reabrir</h2></div><div class="cuerpo-b">
        <p>Si hay que corregir algo, reábrela con un motivo. Cecilia, la dueña, recibe el aviso en su inicio y queda en la bitácora.</p>
        <p><a class="btn" href="${ir("cierre", { s: s.clave })}">Reabrir ${nombreMes(k).split(" ")[0]} de ${s.nombre}</a></p></div></section>`;
  } else {
    const partes = lista ? DATOS.partes.map((p) => ({ p, e: ["bien", "Lista"] })) : s.partes;
    const pend = partes.filter((p) => p.e[0] !== "bien");
    cuerpo = `${selector}<div class="cabecera con-meses"><div><h1 class="titulo">${s.nombre} · ${nombreMes(k)}</h1><p class="sub">${lista ? "7 de 7 partes listas [maqueta]" : `${s.listas} de 7 partes listas`}</p></div>${selectorMes({ v: "sede" })}</div>
      ${pend.length ? `<section class="bloque" aria-labelledby="t-pc"><div class="cabeza"><h2 id="t-pc">${ic("list-checks")}Lo que falta (${pend.length})</h2></div><ul class="partes">
        ${pend.map((p) => `<li><span style="font-weight:650">${p.p}</span>${est(p.e, p.e[0] === "transito")}${p.quien ? `<span class="quien">${ic("user")}${esc(p.quien.replace("Le toca a Hernán Ospina (contador)", "Te toca a ti").replace("Te toca a ti: el contador ya la validó", "Espera a Cecilia, la dueña: la validaste tú"))}</span>` : ""}</li>`).join("")}</ul></section>` : ""}
      ${fuera}
      <div class="acciones-toca">${pend.length ? `<button class="btn" type="button" aria-disabled="true" aria-describedby="porque-c">Cerrar ${nombreMes(k).split(" ")[0]} de ${s.nombre}</button><span id="porque-c" class="chico tenue">Se puede cuando las 7 partes estén listas. Faltan ${pend.length}.</span>`
        : `<a class="btn prim" href="${ir("cierre", { s: s.clave, va: "cerrar" })}">Cerrar ${nombreMes(k).split(" ")[0]} de ${s.nombre}</a>`}</div>`;
  }
  return marco(cuerpo, { titulo: "Cierre por sede" });
}

// CERRAR O REABRIR: confirmación con motivo (reabrir) y lo que pasa después.
function vistaCierre() {
  const s = DATOS.sedes.find((x) => x.clave === Q.s) || DATOS.sedes[2];
  const cerrar = Q.va === "cerrar";
  const hecho = Q.e === "deshacer";
  const cuerpo = `<a class="enlace" href="${ir("sede", { s: s.clave })}">${ic("chevron-left")}${s.nombre}</a>
    <h1 class="titulo">${cerrar ? `Cerrar octubre de ${s.nombre}` : `Reabrir octubre de ${s.nombre}`}</h1>
    ${hecho ? `<div class="aviso ${cerrar ? "bien" : "atencion"}" role="status">${ic(cerrar ? "lock" : "lock-open")}<div><b>${cerrar ? `Cerraste octubre de ${s.nombre}.` : `Reabriste octubre de ${s.nombre}.`}</b><p>${cerrar ? "Ya no acepta documentos. Cecilia lo ve como «Cerró el mes» en su inicio." : "Cecilia, la dueña, lo ve en su inicio con tu motivo. Ciérrala otra vez cuando termines."}</p></div></div><a class="btn" href="${ir("inicio")}">Volver al inicio</a>`
    : `<form class="pregunta" onsubmit="event.preventDefault();location.hash='${aqui({ e: "deshacer" })}'">
      ${cerrar ? `<p>Las 7 partes están listas. Al cerrar, octubre de ${s.nombre} no acepta más documentos. Se puede reabrir con un motivo.</p>`
        : `<div class="campo"><label for="mot-r">¿Por qué la reabres?</label><textarea id="mot-r" rows="3" aria-describedby="mot-a">Llegó una nota crédito de Frutas del Quindío fechada en octubre.</textarea><p class="ayuda" id="mot-a">Cecilia lo lee en su inicio. Queda en la bitácora.</p></div>`}
      <div class="acciones-toca"><button class="btn prim" type="submit">${cerrar ? "Cerrar el mes" : "Reabrir el mes"}</button><a class="btn" href="${ir("sede", { s: s.clave })}">Cancelar</a></div></form>`}`;
  return marco(cuerpo, { titulo: "Cerrar el mes" });
}

// PARÁMETROS Y SE APRUEBA SOLO, PARA EL CONTADOR (en sus Ajustes): los mantiene él.
function vistaParametrosContador() {
  const editar = Q.e === "editar";
  return marco(`${titulo("Parámetros", "Tarifas con fecha de inicio. Un cambio no toca los meses anteriores.")}
    ${editar ? `<section class="bloque" aria-labelledby="t-ed"><div class="cabeza"><h2 id="t-ed">${ic("sliders-horizontal")}Cambiar: ICA Manizales, restaurantes</h2></div><div class="cuerpo-b">
      <div class="campo"><label for="pv">Valor nuevo (por mil)</label><input id="pv" inputmode="decimal" value="7,5"></div>
      <div class="campo"><label for="pd">Desde</label><input id="pd" type="date" value="2027-01-01"></div>
      <p class="tenue chico">Octubre y noviembre siguen con 7 por mil. [maqueta: valores]</p>
      <div class="acciones-toca"><a class="btn prim" href="${h({ v: "parametros", e: "deshacer" })}">Guardar desde el 1 de enero de 2027</a><a class="btn" href="${h({ v: "parametros" })}">Cancelar</a></div></div></section>` : ""}
    <section class="bloque" aria-labelledby="t-par"><div class="cabeza"><h2 id="t-par">${ic("sliders-horizontal")}Vigentes</h2></div>
      <table class="t apilar"><caption class="sr">Parámetros vigentes</caption><thead><tr><th scope="col">Parámetro</th><th scope="col" class="n">Valor</th><th scope="col">Desde</th><th scope="col"><span class="sr">Acción</span></th></tr></thead><tbody>
      ${[["Salario mínimo", "$ 1.423.500"], ["ICA Manizales, restaurantes", "7 por mil"], ["Auxilio de transporte", "$ 200.000"]].map(([p, v]) => `<tr><td>${p}</td><td class="n">${v}</td><td>1 de enero de 2026</td><td><a class="btn" href="${h({ v: "parametros", e: "editar" })}" aria-label="Cambiar ${p}">Cambiar</a></td></tr>`).join("")}</tbody></table></section>
    ${Q.e === "deshacer" ? barraDeshacer("Guardaste el ICA de Manizales: 7,5 por mil desde el 1 de enero de 2027.") : ""}`, { titulo: "Parámetros" });
}
function vistaAprobacionContador() {
  const hecho = Q.e === "deshacer";
  return marco(`${titulo("Se aprueba solo", "Tú propones qué se aprueba sin pasar por una persona. Cecilia, la dueña, lo activa.")}
    ${hecho ? `<div class="aviso bien" role="status">${ic("circle-check")}<div><b>Se la propusiste a Cecilia.</b><p>Le aparece en «Te toca a ti» con lo que cambiaría: hoy se aprobarían 12 compras de Cable.</p></div></div>` : `
    <form class="pregunta" onsubmit="event.preventDefault();location.hash='${h({ v: "aprobacion", e: "deshacer" })}'">
      <div class="campo"><label for="ap-m">Módulo</label><select id="ap-m"><option>Compras</option><option>Egresos</option></select></div>
      <div class="campo"><label for="ap-s">Sede</label><select id="ap-s"><option>Cable</option><option>Todas</option></select></div>
      <fieldset class="campo"><legend>Se aprueba solo si…</legend><div class="opciones"><label class="opcion"><input type="checkbox" checked><span>Coincide con la regla del proveedor</span></label><label class="opcion"><input type="checkbox" checked><span>No trae diferencia de precio ni de cantidad</span></label><label class="opcion"><input type="checkbox" checked><span>Es de menos de $ 2.000.000</span></label></div></fieldset>
      <p class="tenue">Hoy cumplen la condición 12 compras de Cable.</p>
      <button class="btn prim" type="submit">Proponérsela a Cecilia</button></form>`}
    <section class="bloque" aria-labelledby="t-mes"><div class="cabeza"><h2 id="t-mes">${ic("calendar")}Se aprobó solo en octubre de 2026</h2></div><div class="cuerpo-b"><p>Nada: ningún módulo se aprueba solo todavía. Lo que se apruebe solo se muestrea en el cierre.</p></div></section>`, { titulo: "Se aprueba solo" });
}

Object.assign(NOMBRE_ESTADO, { devuelto: "Devuelto a la auxiliar", editar: "Cambiar una tarifa" });
VISTAS.sede.porRol = { contador: vistaSedeContador };
VISTAS.sede.porRolInfo = { contador: { variantes: [["circunvalar", "Circunvalar"], ["cable", "Cable"], ["centro", "Centro (cerrada)"]], varEs: "s", nota: "Para ver una sede lista para cerrar, abre «Cerrar el mes»." } };
VISTAS.parametros.porRol = { contador: vistaParametrosContador };
VISTAS.parametros.porRolInfo = { contador: { estados: ["contenido", "editar", "deshacer"], nota: "" } };
VISTAS.aprobacion.porRol = { contador: vistaAprobacionContador };
VISTAS.aprobacion.porRolInfo = { contador: { estados: ["contenido", "deshacer"], variantes: null } };
Object.assign(VISTAS, {
  caso: { nombre: "Contador · un caso que le pasaron", fn: vistaCaso, roles: ["contador"], estados: ["contenido", "deshacer", "devuelto"] },
  "nomina-c": { nombre: "Contador · nómina", fn: vistaNominaContador, roles: ["contador"], estados: ["contenido", "deshacer"], variantes: [["demo", "Validadas (demo)"], ["porvalidar", "Por validar"], ["devuelta", "Devuelta por la dueña [S]"]] },
  cierre: { nombre: "Contador · cerrar o reabrir el mes", fn: vistaCierre, roles: ["contador"], estados: ["contenido", "deshacer"], variantes: [["", "Reabrir (Centro)"], ["cerrar", "Cerrar (sede lista)"]] },
});

// LA BANDEJA DEL CONTADOR: «Necesita atención» por motivo, con lo que puede hacer en cada grupo (hallazgo 2 de la
// revisión independiente: antes caía en la bandeja de lectura de la dueña).
const MODULO_MOTIVO = { "Caja sin cuadrar": "conciliacion", "Precio o cantidad fuera de tolerancia": "compras", "Receta sin ingrediente": "inventarios", "Cuenta distinta a la regla": "compras", "Diferencia de inventario fuera de tolerancia": "inventarios", "Depósito de datáfono con diferencia": "conciliacion", "Factura duplicada": "compras", "Venta con forma de pago desconocida": "conciliacion", "Novedad de nómina incompleta": "nomina", "Total distinto a la suma de renglones": "compras" };
function vistaBandejaContador() {
  if (Q.e === "vacio") return marco(`${titulo("Bandeja")}<div class="aviso bien">${ic("circle-check")}<div><b>Nada necesita atención.</b><p>Lo que la auxiliar no pueda resolver, o lo que no cruce, aparece aquí con su motivo.</p></div></div>`, { titulo: "Bandeja" });
  const filas = DATOS.atencion.map((x) => {
    const dest = x.pasado ? ir("caso") : MODULO_MOTIVO[x.motivo] === "nomina" ? ir("nomina-c", { va: "porvalidar" }) : ir("modulo", { m: MODULO_MOTIVO[x.motivo] || "compras" });
    return `<tr><td>${esc(x.motivo)}${x.detalle ? `<span class="tenue chico bloque-tel"> · ${x.detalle}</span>` : ""}</td><td>${esc(x.sede)}</td><td class="n">${x.n}<span class="sr"> casos</span><span class="solo-tel" aria-hidden="true"> casos</span></td>
      <td>${x.espera ? est(["transito", x.quien], true) : `<a class="btn" href="${dest}" aria-label="${x.pasado ? "Resolver" : "Abrir"}: ${esc(x.motivo)}">${x.pasado ? "Resolver" : "Abrir"}</a>`}</td></tr>`;
  }).join("");
  return marco(`${titulo("Bandeja", "Lo que necesita atención en todas las sedes, agrupado por motivo. Lo de cada día lo revisa Natalia.")}
    <section class="bloque" aria-labelledby="t-bc"><div class="cabeza"><h2 id="t-bc">${ic("triangle-alert")}Necesita atención · ${DATOS.atencion.reduce((a, x) => a + x.n, 0)}</h2></div>
      <table class="t apilar atencion-t"><caption class="sr">Necesita atención, por motivo</caption><thead><tr><th scope="col">Motivo</th><th scope="col">Sede</th><th scope="col" class="n">Casos</th><th scope="col">Qué haces</th></tr></thead><tbody>${filas}</tbody></table>
      <p class="tenue chico teclas ocultar-tel">${ic("keyboard")}J y K para moverte, Enter abre el grupo, D lo devuelve a la auxiliar.</p></section>`, { titulo: "Bandeja" });
}
VISTAS.bandeja.porRol.contador = vistaBandejaContador;
VISTAS.bandeja.porRolInfo.contador = { estados: ["contenido", "vacio"], nota: "" };
