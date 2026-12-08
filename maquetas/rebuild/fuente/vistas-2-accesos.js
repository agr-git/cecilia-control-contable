// PERSONAS Y ACCESOS (DR-06 a DR-09, DR-13). Absorbe la vista Accesos de hoy y el issue #2.
const ESTADO_PERSONA = {
  activo: ["bien", "Activo"], pendiente: ["transito", "Invitación pendiente"], vencida: ["atencion", "Invitación vencida"], sin: ["transito", "Sin acceso"],
};
const pestanasAccesos = () => "";
const cabeceraAccesos = (activa, boton = true) => `<div class="cabecera"><div><h1 class="titulo">Personas y accesos</h1><p class="sub">Solo tú das y quitas accesos. Cada cambio queda en la bitácora.</p></div>
  ${boton ? `<a class="btn prim" href="${ir("invitar")}">${ic("user-plus")}Invitar a una persona</a>` : ""}</div>${pestanasAccesos(activa)}`;

// Lo que ve quien no es la dueña al abrir Personas y accesos (por «Ir a…» o por un enlace): su propio marco, sin
// permiso. No está en su menú ni en sus ajustes (DR-15).
function sinPermisoAccesos() {
  return marco(sinPermiso("Personas y accesos", "Solo la dueña da y quita accesos."), { titulo: "Personas y accesos" });
}

function vistaAccesos() {
  if (Q.e === "cargando") return marco(cargando("Personas y accesos"));
  if (Q.e === "error") return marco(errorLeer("Personas y accesos", "la lista de personas"));
  if (Q.e === "vacio") {
    return marco(`${cabeceraAccesos("personas", false)}
      <div class="aviso info">${ic("users")}<div><b>Por ahora solo estás tú.</b><p>Invita al contador, a la auxiliar contable o a quien atiende cada sede. Cada persona ve solo lo que le des.</p><p style="margin-top:8px"><a class="btn prim" href="${ir("invitar")}">Invitar a una persona</a></p></div></div>`);
  }
  const inv = Q.va === "inv";
  const lista = DATOS.personas.filter((p) => !(Q.e === "deshacer" && p.clave === (inv ? "jhon" : "brayan")));
  const filas = (Q.e === "deshacer" && !inv ? [...lista, { ...DATOS.personas[3], estado: "sin", ultimo: "10 de noviembre" }] : lista).map((p) => `<li>
      <div class="quien"><b>${esc(p.nombre)}${p.tu ? " (tú)" : ""}</b><small>${esc(p.rol)} · ${esc(p.sedes)}</small><small>${esc(p.correo)}</small></div>
      <div class="acc">${est(ESTADO_PERSONA[p.estado], p.estado === "activo")}${p.vence ? `<span class="chico tenue">vence el ${p.vence}</span>` : ""}
        <span class="chico tenue">Último ingreso: ${esc(p.ultimo)}</span>
        <a class="btn" href="${ir("persona", { p: p.clave })}" aria-label="Ver a ${esc(p.nombre)}">Ver</a></div></li>`).join("");
  return marco(`${cabeceraAccesos("personas")}
    <section class="bloque" aria-labelledby="t-pers"><div class="cabeza"><h2 id="t-pers">${ic("users")}${DATOS.personas.length} personas</h2></div><ul class="personas">${filas}</ul></section>
    <p class="tenue chico">«Último ingreso» lo ves solo tú, como fecha y sin hora.</p>
    ${Q.e === "deshacer" ? barraDeshacer(Q.va === "inv" ? "Eliminaste la invitación de Jhon Fredy Ríos." : "Le quitaste el acceso a Brayan Giraldo.") : ""}`);
}

const PUEDE = {
  "Colaborador de sede": [["Ver y cargar en su sede: compras, inventarios y conciliación bancaria", "Subir soportes y confirmar lo recibido"], ["Ver otras sedes", "Aprobar, cerrar el mes o ver la nómina"]],
  Contador: [["Ver, aprobar y cerrar el mes en todas las sedes", "Validar la nómina (si le das el permiso)"], ["Dar accesos", "Autorizar la nómina", "Activar lo que se aprueba solo"]],
  "Auxiliar contable": [["Ver, cargar y aprobar en compras, egresos, conciliación, inventarios e impuestos, en todas las sedes"], ["Cerrar el mes", "Ver la nómina", "Dar accesos"]],
  Dueña: [["Todo, en todas las sedes", "Dar y quitar accesos", "Autorizar la nómina"], ["Validar la nómina que ella misma autoriza"]],
};
const MODULOS_PERSONA = {
  brayan: [["Compras", "Ver y cargar", "Cable"], ["Inventarios", "Ver y cargar", "Cable"], ["Conciliación bancaria", "Ver y cargar", "Cable"]],
  hernan: [["Compras, Egresos, Inventarios, Conciliación bancaria, Impuestos, Planeación y Migración", "Ver, aprobar y cerrar el mes", "Todas las sedes"]],
  natalia: [["Compras, Egresos, Conciliación bancaria, Inventarios e Impuestos", "Ver, cargar y aprobar", "Todas las sedes"]],
  cecilia: [["Todos los módulos", "Todo", "Todas las sedes"]],
  jhon: [["Compras", "Ver y cargar", "Cable"]],
};

function vistaPersona() {
  const vencida = Q.p === "jhonv";
  const p = DATOS.personas.find((x) => x.clave === (vencida ? "jhon" : Q.p)) || DATOS.personas[3];
  if (Q.e === "cargando") return marco(cargando(p.nombre));
  const [puede, nopuede] = PUEDE[p.rol];
  const mods = MODULOS_PERSONA[p.clave] || MODULOS_PERSONA.brayan;
  const nominaSi = p.clave === "hernan" || p.tu;
  const volver = `<a class="enlace" href="${ir("accesos")}">${ic("chevron-left")}Personas y accesos</a>`;
  const esPendiente = p.estado === "pendiente";
  const quitada = Q.e === "deshacer";
  const matriz = Q.e === "matriz";
  const ultimaDuena = p.tu;
  const acciones = ultimaDuena
    ? `<div class="aviso info">${ic("lock")}<div><b>Eres la única dueña.</b><p>No puedes quitarte el acceso ni cambiar tu rol. Para hacerlo, primero nombra a otra persona como dueña.</p></div></div>
       <p><button class="btn" type="button" aria-disabled="true" aria-describedby="porque-duena">Quitar el acceso</button> <span id="porque-duena" class="chico tenue">No disponible: eres la única dueña.</span></p>`
    : esPendiente
    ? `<div class="aviso atencion">${ic("clock")}<div><b>${vencida ? "La invitación venció el 9 de noviembre." : "Todavía no ha entrado. La invitación vence el 17 de noviembre."}</b><p>Copia un enlace nuevo y mándaselo por WhatsApp. El anterior deja de servir.</p></div></div>
       <div class="acciones-toca"><button class="btn prim" type="button" onclick="avisar('Enlace copiado. Pégalo en WhatsApp.')">${ic("copy")}Copiar un enlace nuevo</button><a class="btn peligro" href="${h({ v: "accesos", e: "deshacer", va: "inv" })}">Eliminar la invitación</a></div>`
    : quitada
    ? `<div class="aviso info">${ic("lock")}<div><b>Brayan Giraldo ya no puede entrar.</b><p>Lo que hizo sigue en la bitácora. Puedes devolverle el acceso cuando quieras.</p></div></div><p><a class="btn" href="${ir("persona", { p: p.clave })}">Devolver el acceso</a></p>`
    : `<div class="acciones-toca"><a class="btn" href="${ir("inicio", { va: "vercomo" })}">${ic("eye")}Ver como esta persona</a>
        <button class="btn" type="button" onclick="avisar('Enlace copiado. Su contraseña de hoy sigue sirviendo hasta que use el enlace.')" aria-describedby="enl-ay">${ic("copy")}Copiar un enlace nuevo para entrar</button>
        <a class="btn peligro" href="${h({ v: "persona", p: p.clave, e: "deshacer" })}">Quitar el acceso</a></div>
       <p class="tenue chico" id="enl-ay">El enlace nuevo sirve si olvidó su contraseña. Vence en 24 horas.</p>`;
  const permisos = matriz
    ? `<section class="bloque" aria-labelledby="t-matriz"><div class="cabeza"><h2 id="t-matriz">${ic("sliders-horizontal")}Cambiar por sede</h2></div>
        <p class="tenue" style="padding:8px 16px 0">Marca qué puede hacer en cada sede. Lo que no marques, no lo ve.</p>
        <ul class="matriz">${["Compras", "Inventarios", "Conciliación bancaria", "Egresos"].map((m, i) => `<li><fieldset><legend class="mod">${m}</legend>
          ${["Cable", "Centro", "Circunvalar"].map((s) => `<div style="margin-top:8px"><p class="chico tenue" style="margin-bottom:4px">${s}</p><div class="chips">${["Ver", "Cargar", "Aprobar"].map((a) => `<label class="chip"><input type="checkbox" ${s === "Cable" && i < 3 && a !== "Aprobar" ? "checked" : ""}>${a}</label>`).join("")}</div></div>`).join("")}</fieldset></li>`).join("")}</ul>
        <div class="pie acciones-toca"><button class="btn prim" type="button">Guardar los permisos</button><a class="btn" href="${ir("persona", { p: p.clave })}">Cancelar</a></div></section>`
    : `<section class="bloque" aria-labelledby="t-mods"><div class="cabeza"><h2 id="t-mods">${ic("layers")}Módulos y sedes</h2>${p.tu ? "" : `<a class="ver" href="${h({ v: "persona", p: p.clave, e: "matriz" })}">Cambiar por sede</a>`}</div>
        <ul class="partes">${mods.map(([m, a, s]) => `<li><span><b>${m}</b><br><span class="tenue">${a} · ${s}</span></span></li>`).join("")}</ul></section>
      <section class="bloque" aria-labelledby="t-nom"><div class="cabeza"><h2 id="t-nom">${ic("lock")}Nómina</h2></div><div class="cuerpo-b">
        ${p.rol === "Colaborador de sede" || p.rol === "Auxiliar contable"
          ? `<p><b>No ve la nómina ni los salarios.</b></p><p class="tenue">Un ${p.rol.toLowerCase()} no puede tener ese permiso. La nómina solo la ven quienes tienen su permiso: la dueña y el contador, si se lo das.</p>`
          : `<label class="opcion"><input type="checkbox" ${nominaSi ? "checked" : ""} ${p.tu ? "disabled" : ""} onchange="avisar('${p.tu ? "" : "Cambiaste el permiso de nómina de " + esc(p.nombre) + ". Puedes deshacerlo en la bitácora durante 5 s."}')"><span>Puede ver la nómina y los salarios<small>La nómina solo la ven quienes tienen este permiso. El cambio se guarda al marcar.</small></span></label>`}</div></section>`;
  const cuerpo = `${volver}
    <div class="cabecera"><div><h1 class="titulo">${esc(p.nombre)}${p.tu ? " (tú)" : ""}</h1><p class="sub">${esc(p.correo)} · Último ingreso: ${esc(p.ultimo)}</p></div>${est(ESTADO_PERSONA[quitada ? "sin" : vencida ? "vencida" : p.estado])}</div>
    ${Q.e === "error" ? `<div class="aviso problema" role="alert">${ic("circle-x")}<div><b>No se guardaron los permisos.</b><p>No se pudo conectar. Lo que marcaste sigue aquí: vuelve a intentarlo.</p></div></div>` : ""}
    ${Q.e === "rol" ? `<section class="bloque" aria-labelledby="t-rol"><div class="cabeza"><h2 id="t-rol">${ic("user")}Cambiar el rol</h2></div><div class="cuerpo-b">
      <fieldset class="campo"><legend class="sr">Rol</legend><div class="opciones">${Object.keys(PUEDE).map((r) => `<label class="opcion"><input type="radio" name="rol-p" ${r === p.rol ? "checked" : ""}><span>${r}<small>${PUEDE[r][0][0]}</small></span></label>`).join("")}</div></fieldset>
      <p class="tenue">Al cambiar el rol, sus permisos pasan a los del rol nuevo. Lo que ya hizo no cambia.</p>
      <div class="acciones-toca"><a class="btn prim" href="${ir("persona", { p: p.clave })}">Guardar el rol</a><a class="btn" href="${ir("persona", { p: p.clave })}">Cancelar</a></div></div></section>` : ""}
    <section class="bloque" ${Q.e === "rol" ? 'aria-label="Rol actual"' : 'aria-labelledby="t-rol"'}><div class="cabeza"><h2 ${Q.e === "rol" ? "" : 'id="t-rol"'}>${ic("user")}${esc(p.rol)}</h2>${p.tu ? "" : `<a class="ver" href="${h({ v: "persona", p: p.clave, e: "rol" })}">Cambiar el rol</a>`}</div>
      <div class="cuerpo-b partes-dos"><div><p><b>Puede</b></p><ul style="margin:4px 0 0;padding-left:18px">${puede.map((x) => `<li>${x}</li>`).join("")}</ul></div>
      <div><p><b>No puede</b></p><ul style="margin:4px 0 0;padding-left:18px">${nopuede.map((x) => `<li>${x}</li>`).join("")}</ul></div></div></section>
    ${permisos}
    ${acciones}
    ${quitada ? barraDeshacer("Le quitaste el acceso a Brayan Giraldo.") : ""}`;
  return marco(cuerpo);
}

function vistaInvitar() {
  const enlace = Q.e === "enlace";
  const usado = Q.e === "error";
  if (enlace) {
    return marco(`<a class="enlace" href="${ir("accesos")}">${ic("chevron-left")}Personas y accesos</a>
      <h1 class="titulo">Invitación lista</h1>
      <div class="aviso bien" role="status">${ic("circle-check")}<div><b>Invitaste a Jhon Fredy Ríos como Colaborador de sede en Cable.</b><p>Copia este enlace y mándaselo, por ejemplo por WhatsApp. Sirve una sola vez y vence en 24 horas.</p></div></div>
      <div class="campo"><label for="enl">Enlace para entrar</label><input id="enl" readonly value="https://…/entrar#invitacion-de-prueba"></div>
      <div class="acciones-toca"><button class="btn prim" type="button" onclick="avisar('Enlace copiado. Pégalo en WhatsApp.')">${ic("copy")}Copiar el enlace</button><a class="btn" href="${ir("accesos")}">Listo</a></div>
      <p class="tenue chico">En la versión de prueba los correos terminan en .test y no reciben nada: por eso el enlace se copia.</p>`);
  }
  const rol = Q.va || "colaborador";
  const roles = [["colaborador", "Colaborador de sede", "Carga soportes y confirma lo recibido en su sede"], ["auxiliar", "Auxiliar contable", "Revisa y aprueba cada día, sin cerrar el mes ni ver la nómina"], ["contador", "Contador", "Aprueba, valida la nómina y cierra el mes"], ["dueno", "Dueña", "Todo, también dar y quitar accesos"]];
  const cuerpo = `<a class="enlace" href="${ir("accesos")}">${ic("chevron-left")}Personas y accesos</a>
    <h1 class="titulo">Invitar a una persona</h1>
    ${usado ? `<div class="aviso problema" role="alert" tabindex="-1">${ic("circle-x")}<div><b>Hay 1 cosa por corregir</b><p><button type="button" class="btn fant" style="padding:0" onclick="document.getElementById('correo-inv').focus()">Ese correo ya es de Brayan Giraldo.</button></p></div></div>` : ""}
    <form style="display:flex;flex-direction:column;gap:20px;max-width:640px" onsubmit="event.preventDefault();location.hash='${h({ v: "invitar", e: "enlace" })}'">
      <div class="campo"><label for="nombre-inv">Nombre</label><input id="nombre-inv" autocomplete="off" value="Jhon Fredy Ríos"></div>
      <div class="campo"><label for="correo-inv">Correo</label><input id="correo-inv" type="email" spellcheck="false" value="${usado ? "cable@cecilia.test" : "jhon@cecilia.test"}" ${usado ? 'aria-invalid="true" aria-describedby="correo-err"' : 'aria-describedby="correo-ay"'}>
        ${usado ? `<p class="error" id="correo-err">${ic("circle-x")}Ese correo ya es de Brayan Giraldo. Usa otro o abre su ficha.</p>` : `<p class="ayuda" id="correo-ay">En la versión de prueba, solo correos que terminan en .test.</p>`}</div>
      <fieldset class="campo"><legend>Rol</legend><div class="opciones">${roles.map(([k, n, d]) => `<label class="opcion"><input type="radio" name="rol" ${k === rol ? "checked" : ""} onchange="location.hash='${h({ v: "invitar", va: k })}'"><span>${n}<small>${d}</small></span></label>`).join("")}</div>${rol === "dueno" ? `<p class="aviso atencion" style="margin-top:8px">${ic("triangle-alert")}<span>Otra dueña puede hacer todo lo que haces tú, también quitarte el acceso.</span></p>` : ""}</fieldset>
      ${rol === "colaborador" ? `<fieldset class="campo"><legend>Sede</legend><div class="chips">${["Cable", "Centro", "Circunvalar"].map((s, i) => `<label class="chip"><input type="checkbox" ${i === 0 ? "checked" : ""}>${s}</label>`).join("")}</div></fieldset>
      <fieldset class="campo"><legend>Módulos</legend><p class="ayuda">Marcamos los de su rol. Desmarca lo que no necesite.</p><div class="chips">${["Compras", "Inventarios", "Conciliación bancaria"].map((s, i) => `<label class="chip"><input type="checkbox" ${i === 0 ? "checked" : ""}>${s}</label>`).join("")}</div></fieldset>` : `<p class="tenue">Recibe ${rol === "contador" ? "ver, aprobar y cerrar el mes" : rol === "auxiliar" ? "ver, cargar y aprobar en sus cinco módulos" : "todo"} en todas las sedes. Puedes afinarlo después en su ficha.</p>`}
      ${rol === "contador" ? `<label class="opcion"><input type="checkbox"><span>Puede ver la nómina y los salarios<small>La nómina solo la ven quienes tienen este permiso.</small></span></label>` : ""}
      <div class="acciones-toca"><button class="btn prim" type="submit">Crear la invitación</button><a class="btn" href="${ir("accesos")}">Cancelar</a></div>
    </form>`;
  return marco(cuerpo);
}

function vistaModelo() {
  const activo = Q.va === "activo";
  return marco(`<div><h1 class="titulo">Modelo de lenguaje</h1><p class="sub">Solo tú lo enciendes o lo apagas. Viene apagado.</p></div>
    <section class="bloque" aria-labelledby="t-mod"><div class="cabeza"><h2 id="t-mod">${ic("sparkles")}Modelo de lenguaje: ${activo ? "activo" : "apagado"}</h2></div><div class="cuerpo-b">
      <p>${activo ? "Sugiere la cuenta de lo que no tiene regla ni historial. Nunca fija un monto y todo lo que sugiere queda marcado «Sugerido»." : "Está apagado. La plataforma sugiere cuentas con reglas y con el historial de lo aprobado, sin modelo."}</p>
      ${activo ? `<p class="tenue">Llave terminada en …k9z3 · la puso Cecilia Marulanda el 9 de noviembre</p>` : ""}
      <div class="acciones-toca">${activo ? `<a class="btn" href="${h({ v: "modelo" })}">Apagar el modelo</a>` : `<a class="btn prim" href="${h({ v: "modelo", va: "activo" })}">Poner una llave y activarlo</a>`}</div>
      <details class="plegable pasos"><summary>Cómo se leen las fotos de los soportes</summary><div><p>Hoy: en la plataforma, sin llave. Con el modelo activo, puedes elegir que las lea el modelo.</p></div></details>
      <details class="plegable pasos"><summary>Qué proveedores sirven</summary><div><p>Anthropic u otro proveedor compatible. La llave (la clave que te da el proveedor) se prueba antes de guardarla y nunca se muestra entera.</p></div></details>
    </div></section>`);
}

Object.assign(NOMBRE_ESTADO, { matriz: "Cambiar por sede abierto", rol: "Cambiar el rol", enlace: "Enlace listo" });
Object.assign(VISTAS, {
  accesos: { nombre: "Personas y accesos", fn: vistaAccesos, roles: ["dueno"], sinPermiso: sinPermisoAccesos, estados: ["contenido", "cargando", "error", "vacio", "deshacer"], nota: "Elige otro rol arriba para ver «sin permiso»." },
  persona: { nombre: "Personas y accesos · ficha", fn: vistaPersona, roles: ["dueno"], sinPermiso: sinPermisoAccesos, estados: ["contenido", "cargando", "error", "matriz", "rol", "deshacer"], variantes: [["brayan", "Colaborador (Brayan)"], ["hernan", "Contador (Hernán)"], ["jhon", "Invitación pendiente"], ["jhonv", "Invitación vencida"], ["cecilia", "Tú, la única dueña"]], varEs: "p" },
  invitar: { nombre: "Personas y accesos · invitar", fn: vistaInvitar, roles: ["dueno"], sinPermiso: sinPermisoAccesos, estados: ["contenido", "error", "enlace"], variantes: [["colaborador", "Colaborador de sede"], ["auxiliar", "Auxiliar contable"], ["contador", "Contador"]], nota: "«Error» = correo ya usado." },
  modelo: { nombre: "Modelo de lenguaje", fn: vistaModelo, roles: ["dueno"], sinPermiso: sinPermisoAccesos, estados: ["contenido"], variantes: [["apagado", "Apagado"], ["activo", "Activo"]] },
});
