// INGRESAR (DR-10, DR-13, DR-14). Sin barra: la identidad va a la izquierda en escritorio y arriba en el teléfono.
function identidad(texto) {
  return `<div class="identidad">
    <span class="marca"><span class="marca-signo" aria-hidden="true">C</span><span><b>Restaurantes Cecilia</b><small style="color:var(--identidad-tenue)">Control contable de las sedes</small></span></span>
    <p class="ocultar-tel" style="font-size:20px;line-height:1.35;color:var(--identidad-texto);font-weight:600;max-width:420px;margin-top:24px">${texto || "Cómo va cada sede, qué te toca y qué ya está en World Office."}</p>
  </div>`;
}
const campoClave = (id, etiqueta, auto, ayuda) => `<div class="campo"><label for="${id}">${etiqueta}</label>
  <div style="display:flex;gap:8px"><input id="${id}" name="${id}" type="password" autocomplete="${auto}" style="flex:1" ${ayuda ? `aria-describedby="${id}-a"` : ""}><button type="button" class="btn" onclick="const i=document.getElementById('${id}');i.type=i.type==='password'?'text':'password';this.textContent=i.type==='text'?'Ocultar':'Mostrar'" aria-controls="${id}">Mostrar</button></div>
  ${ayuda ? `<p class="ayuda" id="${id}-a">${ayuda}</p>` : ""}</div>`;

// Usuarios de prueba, uno por rol y aparte (cambio 3 de la fase 3): cada botón lleva al inicio de ese rol.
function usuariosDePrueba() {
  const entrar = (rol, yo2) => h({ v: "inicio", rol, yo: yo2 || "", mes: "", s: "", m: "" });
  const grupos = [
    ["Dueña", [["Cecilia Marulanda", "Todas las sedes", entrar("dueno")]]],
    ["Contador", [["Hernán Ospina", "Todas las sedes", entrar("contador")]]],
    ["Auxiliar contable", [["Natalia Restrepo", "Todas las sedes, sin nómina", entrar("auxiliar")]]],
    ["Colaborador de sede", Object.entries(DATOS.colaboradores).map(([k, c]) => [c.nombre, c.nombreSede, entrar("colaborador", k)])],
  ];
  return `<section class="prueba" aria-labelledby="t-prueba"><h2 class="sec" id="t-prueba">Usuarios de prueba</h2>
    <p class="tenue chico">Solo en la versión de prueba: entra sin contraseña con una persona ficticia. Cada una llega a su propio inicio.</p>
    ${grupos.map(([rol, ps]) => `<div class="prueba-rol"><h3>${rol}</h3>${ps.map(([n, d, href]) => `<a class="btn" href="${href}"><span>${esc(n)}</span><small>${esc(d)}</small></a>`).join("")}</div>`).join("")}</section>`;
}

function vistaIngreso() {
  const e = Q.e;
  let forma;
  const avisoArriba = (tipo, titulo, texto) => `<div class="aviso ${tipo}" role="alert" tabindex="-1">${ic(tipo === "problema" ? "circle-x" : tipo === "atencion" ? "triangle-alert" : "info")}<div><b>${titulo}</b><p>${texto}</p></div></div>`;
  const formulario = (aviso = "", correo = "") => `${aviso}
      <form class="forma-ingreso" style="display:flex;flex-direction:column;gap:16px" onsubmit="event.preventDefault();location.hash='${h({ v: "inicio", rol: "dueno", yo: "" })}'">
        <div class="campo"><label for="correo">Correo</label><input id="correo" name="correo" type="email" autocomplete="username" spellcheck="false" value="${correo}" ${aviso.includes("no coinciden") ? 'aria-invalid="true"' : ""}></div>
        ${campoClave("clave", "Contraseña", "current-password")}
        <button class="btn prim ancho" type="submit">Ingresar</button>
      </form>
      <a class="enlace" href="${h({ v: "ingreso", e: "olvide" })}">¿Olvidaste tu contraseña?</a>`;
  if (e === "cargando") {
    forma = `<h1>Ingresar</h1><p class="sr" role="status">Ingresando…</p><div class="esqueleto" style="height:44px"></div><div class="esqueleto" style="height:44px"></div><button class="btn prim ancho" type="button" aria-disabled="true">Ingresando…</button>`;
  } else if (e === "error") {
    forma = `<h1>Ingresar</h1>${formulario(avisoArriba("problema", "El correo o la contraseña no coinciden.", "Revisa los dos y vuelve a intentarlo. Te quedan 3 intentos antes de esperar 15 minutos."), "cecilia@cecilia.test")}`;
  } else if (e === "intentos") {
    forma = `<h1>Ingresar</h1>${avisoArriba("atencion", "Hiciste 5 intentos.", "Por seguridad, espera 15 minutos para volver a intentar. Si no recuerdas la contraseña, pídele a la dueña un enlace nuevo.")}
      <a class="btn ancho" href="${h({ v: "ingreso", e: "olvide" })}">No recuerdo mi contraseña</a>`;
  } else if (e === "sin-acceso") {
    forma = `<h1>No tienes acceso</h1>${avisoArriba("info", "La dueña te quitó el acceso a Restaurantes Cecilia.", "Lo que hiciste sigue guardado. Si crees que es un error, habla con Cecilia Marulanda: ella te lo puede devolver.")}
      <a class="btn ancho" href="${h({ v: "ingreso" })}">Ingresar con otra cuenta</a>`;
  } else if (e === "sesion-vencida") {
    forma = `<h1>Ingresa otra vez</h1>${avisoArriba("info", "Tu sesión se cerró porque pasó mucho tiempo sin uso.", "Al ingresar vuelves a Personas y accesos, con lo que estabas escribiendo.")}${formulario("", "duena@cecilia.test")}`;
  } else if (e === "olvide") {
    forma = `<h1>¿Olvidaste tu contraseña?</h1>
      <p>Pídele a <b>Cecilia Marulanda</b>, la dueña, un enlace nuevo. Ella lo copia desde «Personas y accesos» y te lo manda, por ejemplo por WhatsApp. El enlace sirve una sola vez y vence en 24 horas.</p>
      <details class="plegable pasos"><summary>¿Y si la que olvidó es la dueña?</summary><div><p>Escríbele a soporte por WhatsApp o a soporte@plataforma.test [maqueta: el contacto real lo define Alejo]. Te genera el enlace después de comprobar quién eres.</p></div></details>
      <a class="btn ancho" href="${h({ v: "ingreso" })}">Volver a ingresar</a>`;
  } else if (e === "invitacion") {
    forma = `<h1>Te invitaron a Restaurantes Cecilia</h1>
      <p>Cecilia Marulanda te invitó como <b>Colaborador de sede</b> en <b>Cable</b>. Crea tu contraseña para entrar.</p>
      <form style="display:flex;flex-direction:column;gap:16px" onsubmit="event.preventDefault();location.hash='${h({ v: "inicio", rol: "colaborador", yo: "brayan" })}'">
        <div class="campo"><label for="correo-i">Tu correo</label><input id="correo-i" type="email" autocomplete="username" value="jhon@cecilia.test" readonly></div>
        ${campoClave("nueva", "Crea tu contraseña", "new-password", "Mínimo 8 caracteres. Puedes pegarla desde tu gestor de contraseñas.")}
        <details class="plegable pasos"><summary>Cómo usamos tus datos</summary><div>
          <p class="tenue chico">[maqueta: texto en borrador, sin revisión legal (D85)]</p><p>Restaurantes Cecilia S.A.S. guarda tu nombre, tu correo y lo que haces en la plataforma para llevar la contabilidad de las sedes. Lo ven la dueña y quienes ella autorice. No lo vendemos ni lo usamos para otra cosa. Puedes pedir que lo corrijamos escribiendo a la dueña.</p></div></details>
        <label class="opcion"><input type="checkbox" required><span>Leí cómo se usan mis datos</span></label>
        <button class="btn prim ancho" type="submit">Crear mi contraseña y entrar</button>
      </form>`;
  } else if (e === "vencido") {
    forma = `<h1>Este enlace ya no sirve</h1>${avisoArriba("atencion", "El enlace venció o ya se usó.", "Los enlaces sirven una sola vez y duran 24 horas. Pídele a Cecilia Marulanda, la dueña, uno nuevo.")}
      <a class="btn ancho" href="${h({ v: "ingreso" })}">Ya tengo contraseña: ingresar</a>`;
  } else if (e === "empresa") {
    forma = `<p class="estado transito" style="align-self:flex-start">${ic("clock")}[maqueta] Más adelante</p><h1>¿A qué empresa quieres entrar?</h1>
      <p class="tenue">Para quien lleva varias empresas, como un contador externo.</p>
      <div class="opciones">${[["Restaurantes Cecilia S.A.S.", "Contador"], ["Panadería La Esquina S.A.S. (ficticia)", "Contador"], ["Cafés del Ruiz S.A.S. (ficticia)", "Auxiliar contable"]].map(([n, r]) => `<a class="opcion" href="${h({ v: "inicio", rol: r === "Contador" ? "contador" : "auxiliar" })}" style="text-decoration:none"><span>${n}<small>Entras como ${r}</small></span></a>`).join("")}</div>`;
  } else {
    forma = `<h1>Ingresar</h1>${formulario()}${usuariosDePrueba()}`;
  }
  return `<div class="ingreso">${identidad()}<main class="forma" id="contenido">${forma}</main></div>`;
}

Object.assign(NOMBRE_ESTADO, { olvide: "Olvidé mi contraseña", invitacion: "Primer ingreso por invitación", vencido: "Enlace vencido o usado", "sin-acceso": "Sin acceso", intentos: "Demasiados intentos", "sesion-vencida": "Sesión vencida", empresa: "Elegir empresa (más adelante)" });
VISTAS.ingreso = { nombre: "Ingresar (aquí abre la maqueta)", fn: vistaIngreso, estados: ["contenido", "cargando", "error", "intentos", "olvide", "invitacion", "vencido", "sin-acceso", "sesion-vencida", "empresa"], nota: "«Usuarios de prueba» solo existe en el entorno de pruebas (D83). Cada persona lleva al inicio de su rol." };
