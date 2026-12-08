// ---------- Cierre por sede (app/(privado)/cierre/page.tsx y cierre/[sede]/page.tsx) ----------
const totalesHTML = () => [[nPorRevisar(), "por revisar"], [D.atencion, "necesitan atención"], [nPorEnviar(), "por enviar a World Office"]];
const lineasDe = (x) => x.lineas.map((l) => `<li>${l}</li>`).concat(x.at.map((l) => `<li class="at">${ic("triangle-alert")}${l}</li>`)).join("");

// ----- Antes -----
function cierreAntes() {
  if (E.sub) return cierreSedeAntes(E.sub);
  const sedes = sedesDelMes();
  const esc_ = modo() === "esc";
  const porNombre = [...sedes].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const celda = (s, nombre) => {
    const x = s.partes.find((y) => y.p === nombre);
    if (!x) return `<span class="sub">Sin datos</span>`;
    return `<div style="display:flex;flex-direction:column;align-items:flex-start;gap:4px">${estParte(x, "antes")}${x.lineas.length + x.at.length ? `<ul>${lineasDe(x)}</ul>` : ""}</div>`;
  };
  const tabla = `<div class="a-tabla-c" role="region" aria-label="Cierre por sede y parte del cierre" tabindex="0"><table class="a-tabla"><caption class="sr">Cierre de ${mesLargo()} por sede y parte del cierre</caption>
    <thead><tr><th scope="col">Sede</th>${D.partes.map((p) => `<th scope="col">${p}</th>`).join("")}</tr></thead>
    <tbody>${porNombre.map((s) => `<tr><th scope="row"><a href="#cierre/${s.clave}">${s.nombre}</a><p>${s.resumen}</p></th>${D.partes.map((p) => `<td>${celda(s, p)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const lista = `<ul class="a-lista" aria-label="Sedes">${sedes.map((s) => `<li style="padding:0"><a class="a-sede" href="#cierre/${s.clave}" style="padding:10px 12px"><span class="nombre">${s.nombre}</span>${estSede(s)}${ic("chev-r")}<span class="todo">${s.corto}</span></a></li>`).join("")}</ul>`;
  return `<div style="display:flex;flex-direction:column;gap:8px"><h1 class="titulo">Cierre por sede</h1><div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px"><p class="sub">Hoy es ${D.hoy}</p>${mesesHTML()}</div></div>
  <section style="display:flex;flex-direction:column;gap:12px"><div class="fila-t" style="align-items:baseline"><h2 class="sec">Las sedes en ${mesLargo()}</h2>
    <p class="sub" style="display:flex;flex-wrap:wrap;gap:0 16px">${totalesHTML().map(([n, t]) => `<a class="enl-t" href="#bandeja" style="text-decoration:none"><b class="num" style="color:var(--texto);margin-right:4px">${n}</b>${t}</a>`).join("")}</p></div>
    ${esc_ ? tabla : lista}
    <details class="a-txt"><summary>Qué significa cada estado</summary><p class="mini" style="font-weight:400;max-width:65ch;padding-top:4px">Cerrado: el contador cerró el mes de la sede. Lista: a esa parte no le falta nada. Con pendientes: hay algo por cargar, revisar o atender, todavía en plazo. Atrasado: falta algo y ya pasó su fecha de corte. El contador cierra la sede cuando sus siete partes están listas.</p></details>
    <p class="mini" style="font-weight:400">De toda la empresa, sin sede todavía: ${D.sinSede} compras necesitan atención. No frenan a ninguna sede. Planeación de compras no es parte del cierre: sigue en el menú, para planear lo que se compra. Los impuestos nacionales se ven en <a href="#modulos" style="text-decoration:underline">Impuestos de la empresa</a>.</p></section>
  <section class="a-sec"><h2 class="sec">Soportes en papel en ${mesLargo()}</h2>
    <ul class="a-lista" aria-label="Soportes en papel por sede">${D.papel.map(([s, n, v, t]) => `<li><p style="font-weight:500">${s}: ${n}, por ${pesos(v)}</p><p class="sub">${t}</p></li>`).join("")}</ul></section>
  <section class="a-sec"><h2 class="sec">Se aprobó solo en ${mesLargo()}</h2><p>Nada: todo lo aprobado de este mes lo aprobó una persona.</p><div><a class="btn" href="#aprobacion">Ver qué se aprueba solo</a></div></section>`;
}
function cierreSedeAntes(clave) {
  const sedes = sedesDelMes();
  const s = sedes.find((x) => x.clave === clave) || sedes[0];
  const pend = s.partes.filter((x) => !x.cerrado && x.e[1] !== "Lista");
  const listas = s.partes.filter((x) => x.cerrado || x.e[1] === "Lista");
  const nav = `<nav class="a-nav" aria-label="Sedes">${[...sedes].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map((x) => `<a class="btn" href="#cierre/${x.clave}" ${x.clave === s.clave ? 'aria-current="page"' : ""}>${x.nombre}</a>`).join("")}<a class="btn fant" href="#cierre">Todas, en la grilla</a></nav>`;
  const cuerpo = s.cerrada
    ? `<div class="aviso bien" style="align-items:flex-start">${ic("lock")}<div class="txt"><p style="font-weight:600;color:var(--bien-t)">${s.nombre} cerró ${mesLargo()}.</p><p>Las 7 partes quedaron listas y ya no se pueden cambiar. Si hay que corregir algo, el contador reabre el mes y te avisa.</p></div></div>`
    : `<section class="bloque"><div class="franja"><h2>${ic("list-checks")}Lo que falta para cerrar (${pend.length})</h2></div><ol class="a-pend">${pend.map((x) => `<li><div class="cabz"><h3>${x.p}</h3>${x.tu ? est("revisar", "Te toca a ti") : estParte(x, "antes")}</div>
        ${x.lineas.length + x.at.length ? `<div class="sub" style="display:flex;flex-direction:column;gap:2px">${x.lineas.map((l) => `<p>${l}</p>`).join("")}${x.at.map((l) => `<p class="linea-at">${ic("triangle-alert")}${l}</p>`).join("")}</div>` : ""}
        <p class="quien${x.tu ? " tu" : ""}">${ic("user")}${x.quien}</p>
        ${x.tu ? `<a class="enl enl-t" href="#inicio" style="width:fit-content">Autorizarla en tu inicio</a>` : `<a class="enl enl-t" href="#modulos" style="width:fit-content">Abrir ${D.modulo[x.modulo]}</a>`}</li>`).join("")}</ol></section>`;
  return `${nav}<div class="cab"><div style="display:flex;flex-direction:column;gap:4px"><h1 class="titulo">${s.nombre} · ${mesLargo()}</h1>
      <p class="sub" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">${estSede(s)}${s.cerrada ? "" : `<span>No ha cerrado el mes: ${s.listas} de 7 partes listas.</span>`}</p></div>${mesesHTML()}</div>
    ${cuerpo}
    ${listas.length ? `<details class="a-det"><summary>${s.cerrada ? `Ver las ${listas.length} partes` : `Listas (${listas.length}): ${listas.map((x) => x.p).join(", ")}`}</summary><ul class="filas" style="padding:0">${listas.map((x) => `<li class="f" style="min-height:40px"><span class="n" style="font-weight:400">${x.p}</span>${estParte(x, "antes")}</li>`).join("")}</ul></details>` : ""}
    ${E.rol === "contador" ? cierreDelContadorAntes(s, pend.length) : `<p class="mini" style="font-weight:400">El mes lo cierra el contador cuando las 7 partes están listas. Tú no tienes que hacer nada más que lo que dice «Te toca a ti».</p>`}`;
}

// ----- Después -----
const CORTO_PARTE = { "Compras causadas y recibidas": "Compras", "Soportes no electrónicos": "Soportes", "Ventas y caja": "Caja", "Datáfonos": "Datáfonos", "Nómina": "Nómina", "Inventario": "Inventario", "ICA de la sede": "ICA" };
AY.estados = {
  t: "Qué significa cada estado",
  h: `<dl class="dl"><dt>Cerrado</dt><dd>El contador cerró el mes de la sede.</dd><dt>Lista</dt><dd>A esa parte no le falta nada.</dd><dt>Con pendientes</dt><dd>Hay algo por cargar, revisar o atender, todavía en plazo.</dd><dt>Atrasado</dt><dd>Falta algo y ya pasó su fecha de corte.</dd></dl>
    <p>El mes lo cierra el contador cuando las 7 partes están listas. Tú no tienes que hacer nada más que lo que dice «Te toca a ti».</p>
    <details class="a-txt"><summary>Lo que no entra en el cierre</summary><p class="mini" style="font-weight:400">Planeación de compras no es parte del cierre: sigue en el menú, para planear lo que se compra. Los impuestos nacionales se ven en <a class="enl" href="#modulos">Impuestos de la empresa</a>.</p></details>`,
};
CAPAS.parte = (arg) => {
  const [clave, i] = arg.split("|");
  const s = sedesDelMes().find((x) => x.clave === clave);
  const x = s.partes[Number(i)];
  const lista = x.e[1] === "Lista";
  return {
    lado: true, t: x.p, sub: `${s.nombre} · ${mesLargo()}`,
    h: `<div>${estParte(x, "despues")}</div>
      ${x.cerrado ? `<p>Ya no se puede cambiar. Si hay que corregir algo, el contador reabre el mes y te avisa.</p>` : lista ? `<p>A esta parte no le falta nada.</p>` : ""}
      ${x.lineas.length ? `<ul style="display:flex;flex-direction:column;gap:4px">${x.lineas.map((l) => `<li>${l}</li>`).join("")}</ul>` : ""}
      ${x.at.map((l) => `<p class="linea-at">${ic("triangle-alert")}${l}</p>`).join("")}
      ${x.quien ? `<p class="quien${x.tu ? " tu" : ""}">${ic("user")}${x.quien}</p>` : ""}`,
    pie: x.cerrado || lista ? "" : x.tu && E.rol === "dueno" ? `<a class="btn prim" href="#inicio">Autorizarla en tu inicio</a>` : `<a class="btn" href="#modulos/${x.modulo}">Abrir ${D.modulo[x.modulo]}</a>`,
  };
};
CAPAS.papel = () => ({ t: `Soportes en papel en ${mesLargo()}`, h: `<ul class="filas">${D.papel.map(([s, n, v, t]) => `<li style="padding:8px 0"><p style="font-weight:600">${s}: ${n}, por ${pesos(v)}</p><p class="sub">${t}</p></li>`).join("")}</ul>` });
CAPAS.solo = () => ({ t: `Se aprobó solo en ${mesLargo()}`, h: `<p>Nada: todo lo aprobado de este mes lo aprobó una persona.</p>`, pie: `<a class="btn" href="#aprobacion">Ver qué se aprueba solo</a>` });
CAPAS.sinsede = () => ({ t: "Sin sede todavía", h: `<p>De toda la empresa, sin sede todavía: ${D.sinSede} compras necesitan atención. No frenan a ninguna sede.</p><p class="quien">${ic("user")}Las resuelve Hernán Ospina (contador)</p>`, pie: `<a class="btn" href="#bandeja">Abrir la bandeja</a>` });

function cierreDespues() {
  const sedes = sedesDelMes();
  const tipo = tipoDeMes();
  const esc_ = modo() === "esc";
  const listas = sedes.reduce((a, s) => a + s.listas, 0);
  const atrasada = sedes.find((s) => s.estado[0] === "problema");
  const veredicto = tipo === "curso"
    ? `<p class="veredicto transito">${ic("clock", "g")}<span><b>${mayus(mesSolo())} va en curso.</b> Nada atrasado.</span></p>`
    : listas === 21
      ? `<p class="veredicto bien">${ic("circle-check", "g")}<span><b>Las 3 sedes cerraron ${mesSolo()}.</b></span></p>`
      : `<p class="veredicto ${atrasada ? "problema" : "transito"}">${ic(atrasada ? "calendar-x" : "clock", "g")}<span><b>Faltan ${21 - listas} de 21 partes.</b>${atrasada ? ` ${atrasada.nombre} va atrasada 12 días.` : " Nada atrasado."}</span></p>`;
  const nm = nomTexto();
  const teToca = tipo === "trabajo" && nm.n && E.rol === "dueno"
    ? `<section class="toca linea-sola"><h2>${ic("hand", "g")}Te toca a ti</h2><span style="flex:1 1 140px">Autorizar ${plural(nm.n, "nómina", "nóminas")}</span><a class="btn chico" href="#inicio">${nm.n === 1 ? "Autorizarla" : "Autorizarlas"} en tu inicio</a></section>` : "";
  const tarjeta = (s, n) => {
    const id = "sede-" + s.clave;
    const ab = abierto(id, esc_ && !s.cerrada);
    const pend = s.partes.filter((x) => !x.cerrado && x.e[1] !== "Lista");
    const falta = s.cerrada ? "Cerrada por Hernán Ospina" : pend.length === 0 ? "Lista para que el contador la cierre"
      : `Falta: ${pend.slice(0, 2).map((x) => CORTO_PARTE[x.p]).join(", ")}${pend.length > 2 ? ` y ${pend.length - 2} más` : ""}`;
    return `<li class="sede-t sede-c${n === 0 && !s.cerrada && tipo === "trabajo" ? " en-foco" : ""}" data-ancla="${id}">
      <button type="button" class="sede-cab" data-a="plegar" data-id="${id}" data-def="${esc_ && !s.cerrada ? 1 : 0}" aria-expanded="${ab}"><span class="nombre">${s.nombre}</span>${estSede(s)}<span class="cuenta">${s.listas} de 7</span>${ic("chev-d", "giro")}
        ${marcas(s)}<span class="det">${falta}</span></button>
      ${ab ? `<ul class="partes${ap(id)}">${s.partes.map((x, i) => `<li><button type="button" class="parte" data-a="capa" data-c="parte" data-arg="${s.clave}|${i}"><span class="p">${x.p}</span>${estParte(x, "despues")}${ic("chev-r")}</button></li>`).join("")}</ul>${E.rol === "contador" ? cierreDelContador(s, pend.length) : ""}` : ""}</li>`;
  };
  const papel = D.papel.reduce((a, x) => a + x[2], 0);
  return `<div class="cab"><div><h1 class="titulo">Cierre por sede ${q("estados")}</h1><p class="sub">${D.hoyCorto}</p></div>${mesesHTML()}</div>
  ${avisosHTML("despues")}${veredicto}${teToca}
  ${tipo === "trabajo" ? `<div class="chips">${totalesHTML().map(([n, t], i) => `<a class="chip" href="${i === 2 ? "#salida" : "#bandeja"}" ${i === 1 ? 'data-a="bVista" data-v="atencion"' : ""}><b>${n}</b>${t}</a>`).join("")}</div>` : ""}
  <ul class="cierre-g">${sedes.map(tarjeta).join("")}</ul>
  ${tipo === "trabajo" ? `<section class="caja"><h2 class="sec" style="padding:12px 16px 4px">Más de ${mesSolo()}</h2><div class="filas">
    <button type="button" class="f" data-a="capa" data-c="papel"><span class="n">Soportes en papel</span><span class="v"><b>10</b> soportes · ${pesos(papel)}</span>${ic("chev-r")}</button>
    <button type="button" class="f" data-a="capa" data-c="solo"><span class="n">Se aprobó solo</span><span class="v">Nada</span>${ic("chev-r")}</button>
    <button type="button" class="f" data-a="capa" data-c="sinsede"><span class="n">Sin sede todavía</span><span class="v"><b>${D.sinSede}</b> compras</span>${ic("chev-r")}</button></div></section>` : ""}`;
}
P.cierre = { antes: cierreAntes, despues: cierreDespues };
ACC.bVista = (d) => { E.b.vista = d.v; };
