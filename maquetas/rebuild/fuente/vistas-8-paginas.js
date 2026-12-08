// Páginas de la maqueta (cambio 5 de la fase 3): «Quién hace qué» y «Cómo responde al brief». No son pantallas del
// producto, salvo «Quién hace qué», que en el producto iría dentro de Ayuda, sin los enlaces que cambian de rol.
// Cada enlace abre la pantalla como la ve esa persona (cambia el rol de la maqueta).
const como = (rol, v, extra = {}) => h({ v, rol, yo: rol === "colaborador" ? extra.yo || "luzdary" : "", mes: "", ...extra, ...(rol === "colaborador" ? { yo: extra.yo || "luzdary" } : {}) });
const pant = (rol, v, texto, extra) => `<a href="${como(rol, v, extra)}">${texto}</a>`;
const CHIP = { colaborador: ["col", "Colaborador de sede"], auxiliar: ["aux", "Auxiliar contable"], contador: ["cont", "Contador"], dueno: ["due", "Dueña"], wo: ["wo", "World Office"] };
const chip = (r) => `<span class="quien-chip ${CHIP[r][0]}">${CHIP[r][1]}</span>`;

function vistaQuien() {
  const pasos = [
    { r: "wo", t: "Causa sola las compras con factura electrónica (desde la DIAN) y las ventas de su punto de venta. La plataforma no las crea: las lee.", d: pant("auxiliar", "inicio", "Tu día de Natalia, paso 1 «Leer lo nuevo»") },
    { r: "colaborador", t: "Sube la foto de lo que no es factura electrónica, confirma lo que llegó a la sede y cuadra la caja. Si hace falta, la auxiliar puede decir qué llegó y la oficina puede cuadrar la caja por ella (D96).", d: `${pant("colaborador", "subir", "Subir un soporte")} · ${pant("colaborador", "inicio", "Mi sede de Luz Dary")}`,
      vuelta: [["Si le falta algo", "la auxiliar se lo devuelve con su motivo; le aparece arriba en Mi sede", pant("colaborador", "inicio", "lo devuelto en Mi sede")]] },
    { r: "auxiliar", t: "Lee lo nuevo, aprueba en lote lo que coincide, revisa lo distinto y completa lo que mandan las sedes. Lo aprobado va a «Por enviar a World Office».", d: `${pant("auxiliar", "inicio", "Tu día")} · ${pant("auxiliar", "de-sedes", "De las sedes")} · ${pant("auxiliar", "documento", "un documento", { va: "frutas" })}`,
      vuelta: [["Si no sirve", "lo devuelve a la sede con un motivo", pant("auxiliar", "devolver", "Devolver a la sede")], ["Si no puede decidir", "lo pasa al contador con una nota; le aparece en «Te toca a ti»", pant("auxiliar", "documento", "Pasar al contador", { va: "frutas", e: "pasado" })]] },
    { r: "contador", t: "Resuelve lo que necesita atención, valida la nómina de cada sede, revisa el ICA y cierra el mes de cada sede cuando sus 7 partes están listas.", d: `${pant("contador", "inicio", "Inicio de Hernán")} · ${pant("contador", "caso", "un caso que le pasaron")} · ${pant("contador", "nomina-c", "Nómina")} · ${pant("contador", "sede", "Cierre por sede", { s: "centro" })}`,
      vuelta: [["Si falta algo de la auxiliar", "se lo devuelve con una nota", pant("contador", "caso", "Devolvérselo a Natalia", { e: "devuelto" })], ["Si hay que corregir un mes cerrado", "lo reabre con un motivo y la dueña recibe el aviso", pant("contador", "cierre", "Reabrir", { s: "centro" })]] },
    { r: "dueno", t: "Autoriza la nómina validada, activa lo que el contador propone que se apruebe solo y ve cada sede «Cerró el mes». Da y quita los accesos.", d: `${pant("dueno", "inicio", "Te toca a ti")} · ${pant("dueno", "inicio", "una propuesta del contador", { va: "propuesta" })} · ${pant("dueno", "accesos", "Personas y accesos")}`,
      vuelta: [["[S] Si no está de acuerdo con una nómina", "se la devuelve al contador con un motivo (D88)", pant("contador", "nomina-c", "nómina devuelta", { va: "devuelta" })]] },
    { r: "wo", t: "Recibe lo aprobado: correcciones, soportes, cajas menores, nómina e ICA. Cada documento cuenta contra los 100 del mes.", d: pant("dueno", "salida", "Por enviar a World Office"),
      vuelta: [["Si lo devuelve", "vuelve a la auxiliar con el código y lo que hay que hacer; no se duplica", pant("auxiliar", "salida", "Devuelto por World Office", { va: "devuelto" })]] },
  ];
  // Acción × rol. «Su sede»: solo la sede del colaborador. «Si se lo dan»: lo habilita la dueña en Personas y accesos.
  const S = "Sí", N = "No";
  const filas = [
    ["Ver el estado de las sedes", S, S, S, "Su sede", "El rol"],
    ["Subir un soporte o una foto", S, N, S, "Su sede", "El rol; la dueña lo afina por módulo y sede"],
    ["Decir qué llegó de una compra", S, N, S, "Su sede", "El rol; la auxiliar puede decirlo por la sede (D96)"],
    ["Cuadrar la caja", S, S, S, "Su sede", "El rol; la oficina puede cuadrarla por la sede (D96)"],
    ["Reportar novedades de nómina [S]", S, N, N, "Su sede", "El rol (D87)"],
    ["Revisar y aprobar compras, soportes, egresos y datáfonos", S, S, S, N, "El rol; la dueña lo afina por módulo y sede"],
    ["Devolver a la sede, con motivo", N, S, S, N, "El rol"],
    ["Pasar al contador, con una nota", N, "—", S, N, "El rol"],
    ["Ver la nómina y los salarios", S, "Si se lo dan", N, N, "La dueña, con «Puede ver la nómina»"],
    ["Validar la nómina", N, "Si se lo dan", N, N, "La dueña, con el permiso de nómina"],
    ["Autorizar la nómina", S, N, N, N, "Solo la dueña; nunca quien la validó"],
    ["Cerrar y reabrir el mes de una sede", "No en pantalla [S]", S, N, N, "El rol (la base también se lo permite a la dueña: I-A8)"],
    ["Cambiar tarifas (Parámetros)", N, S, N, N, "El rol"],
    ["Proponer «Se aprueba solo»", N, S, N, N, "El rol"],
    ["Activar o apagar «Se aprueba solo»", S, N, N, N, "Solo la dueña"],
    ["Dar, cambiar y quitar accesos", S, N, N, N, "Solo la dueña"],
    ["Abrir una sede", S, N, N, N, "Solo la dueña"],
    ["Encender el modelo de lenguaje", S, N, N, N, "Solo la dueña"],
    ["Ver la bitácora", S, S, S, N, "El rol"],
    ["Ver como otra persona", S, N, N, N, "Solo la dueña, de solo lectura"],
  ];
  const celda = (x) => `<td class="${x === S ? "si" : x === N ? "no" : "medio"}">${x}</td>`;
  const avisos = [
    ["colaborador", "Lo que le devolvieron, con el motivo y qué hacer", "Auxiliar", pant("colaborador", "inicio", "Mi sede, arriba")],
    ["colaborador", "Una pregunta en un documento", "Auxiliar o contador", pant("colaborador", "comentario", "Mi sede → Responder", { yo: "brayan" })],
    ["colaborador", "Una compra que llegó y espera su confirmación", "World Office (la compra causada)", pant("colaborador", "inicio", "Mi sede")],
    ["auxiliar", "Lo que suben y confirman las sedes", "Colaboradores", pant("auxiliar", "de-sedes", "De las sedes")],
    ["auxiliar", "Lo que le devuelve el contador, con su nota", "Contador", pant("auxiliar", "bandeja", "Bandeja")],
    ["auxiliar", "Lo devuelto por World Office, con su código", "World Office", pant("auxiliar", "salida", "Tu día y Por enviar", { va: "devuelto" })],
    ["contador", "Lo que le pasa la auxiliar, con su nota", "Auxiliar", pant("contador", "inicio", "Te toca a ti")],
    ["contador", "Las novedades de nómina de cada sede [S]", "Colaboradores", pant("contador", "nomina-c", "Nómina", { va: "porvalidar" })],
    ["contador", "Lo que espera a otra persona", "—", pant("contador", "inicio", "Esperando a otros")],
    ["dueno", "Las nóminas validadas", "Contador", pant("dueno", "inicio", "Te toca a ti")],
    ["dueno", "Las propuestas de «Se aprueba solo»", "Contador", pant("dueno", "inicio", "Te toca a ti", { va: "propuesta" })],
    ["dueno", "Un mes reabierto, con el motivo", "Contador", pant("dueno", "inicio", "Lo que debes saber", { va: "reabierto" })],
  ];
  return `<div class="escena"><main class="doc" id="contenido">
    <h1>Quién hace qué</h1>
    <p>Las cuatro personas, lo que puede cada una y cómo se pasan el trabajo. Cada enlace abre la pantalla <b>como la ve esa persona</b> (cambia el rol de la maqueta). En el producto, esta página va dentro de Ayuda, sin esos enlaces. Lo del contador y la auxiliar es [S]: ningún contador lo ha validado (D78).</p>
    <h2>El camino de un documento</h2>
    <ol class="camino">${pasos.map((p) => `<li>${chip(p.r)}<div><p>${p.t}</p><p class="donde">Dónde: ${p.d}</p>
      ${p.vuelta ? `<ul class="vueltas">${p.vuelta.map(([cuando, que, enl]) => `<li><span aria-hidden="true">↩</span> <b>${cuando}:</b> ${que}. ${enl}</li>`).join("")}</ul>` : ""}</div></li>`).join("")}</ol>
    <h2>Lo que puede cada uno</h2>
    <div class="tabla-ancha"><table class="matriz-roles"><thead><tr><th scope="col">Acción</th><th scope="col">Dueña</th><th scope="col">Contador</th><th scope="col">Auxiliar contable</th><th scope="col">Colaborador de sede</th><th scope="col">Quién lo habilita</th></tr></thead>
      <tbody>${filas.map(([a, ...r]) => `<tr><th scope="row">${a}</th>${r.slice(0, 4).map(celda).join("")}<td>${r[4]}</td></tr>`).join("")}</tbody></table></div>
    <p class="chico">«Su sede»: solo la sede que la dueña le dio. «Si se lo dan»: lo marca la dueña en la ficha de la persona (Ajustes → Personas y accesos). El rol pone lo de arriba por omisión; la dueña lo afina por módulo y sede, nunca más allá del rol. Lo hace cumplir la base, no la pantalla.</p>
    <h2>Lo que le llega a cada uno</h2>
    <div class="tabla-ancha"><table><thead><tr><th scope="col">Quién</th><th scope="col">Qué le llega</th><th scope="col">De quién</th><th scope="col">Dónde lo ve</th></tr></thead>
      <tbody>${avisos.map(([r, q, de, d]) => `<tr><td>${chip(r)}</td><td>${q}</td><td>${de}</td><td>${d}</td></tr>`).join("")}</tbody></table></div>
    <p class="chico">No hay avisos por correo ni por WhatsApp en la versión 1 (D82): cada persona ve lo suyo al entrar, arriba de su inicio.</p>
  </main></div>`;
}

function vistaBrief() {
  // Etiquetas neutras: los seis colores de estado quedan reservados para el producto (DR-12).
  const E = { maq: ["", "En la maqueta"], hoy: ["", "Construido hoy"], doc: ["", "En documentos"] };
  const filas = [
    ["§6", "Panel central: la dueña ve y controla todas las sedes", [pant("dueno", "inicio", "Inicio de la dueña"), pant("dueno", "sede", "Detalle de una sede"), pant("dueno", "inicio", "8 sedes", { va: "ocho" })], ["hoy", "maq"], "Construir el rediseño (R11 en adelante). Nadie no técnico lo ha usado (D72)."],
    ["§6", "Accesos: el dueño crea, edita y elimina usuarios para su contador y colaboradores, con permisos por rol", [pant("dueno", "invitar", "Invitar"), pant("dueno", "persona", "Ficha y cambiar el rol"), pant("dueno", "persona", "Cambiar por sede", { e: "matriz" }), pant("dueno", "persona", "Quitar el acceso", { e: "deshacer" }), pant("dueno", "quien", "Quién hace qué")], ["hoy", "maq"], "«Eliminar» es «Quitar el acceso» (se puede deshacer; la bitácora se conserva) y borrar solo invitaciones sin usar: D81 sin responder. La invitación por enlace copiado (D82) no está construida."],
    ["§6", "Módulos 1 a 7 con datos de prueba", [pant("dueno", "modulo", "Módulos"), pant("auxiliar", "inicio", "Compras y conciliación: Tu día"), pant("contador", "nomina-c", "Nómina"), pant("contador", "modulo", "Impuestos", { m: "impuestos" }), pant("colaborador", "caja", "Caja"), pant("colaborador", "modulo-col", "Inventarios", { m: "inventarios" })], ["hoy"], "La maqueta no rediseña el interior de cada módulo: se conserva la pantalla genérica de hoy. Egresos y planeación de compras solo aparecen como lista. Siguen fuera los subpuntos de D69 (avisos y tableros, anticipos, reteICA, seguridad social, tarjetas, créditos, aseo y empaques)."],
    ["§6", "Causaciones listas para World Office con cuenta, centro de costo y sede", [pant("auxiliar", "documento", "Por qué tiene estos valores", { va: "tornillo" }), pant("auxiliar", "salida", "Por enviar y devuelto", { va: "devuelto" })], ["hoy", "maq"], "El cuerpo exacto que sale hacia World Office está en la aplicación (/salida), no en la maqueta."],
    ["§6", "Plan claro y viable de conexión por API", [`<code>docs/contrato-wo.md</code>`, `<code>docs/tecnico.md</code>`, pant("dueno", "salida", "Quedan N de 100")], ["doc"], "Se explica en el video. El cupo de 100 al sumar sedes no tiene respuesta (D70)."],
    ["§6", "Plan para lo que no pase en la migración (módulo 8)", [pant("dueno", "migracion", "Ajustes → Migración")], ["doc", "maq"], "La pantalla solo muestra cómo va; el plan se explica en el video."],
    ["§6", "Manual de onboarding para alguien no técnico, mostrado en el video", [pant("colaborador", "ayuda", "Ayuda por rol"), pant("dueno", "quien", "Quién hace qué"), pant("dueno", "ingreso", "Ingresar e invitación", { e: "invitacion" })], ["hoy", "maq"], "«Tus primeros pasos» no se marca al hacer la tarea (I-A28): dibujado como texto, no resuelto. Ninguna persona no técnica lo ha probado (D72, B59)."],
    ["§7", "Panel de control y roles: control y visibilidad, y manejo de accesos", [pant("dueno", "inicio", "Dueña"), pant("contador", "inicio", "Contador"), pant("auxiliar", "inicio", "Auxiliar"), pant("colaborador", "inicio", "Colaborador"), pant("dueno", "inicio", "Ajustes (engranaje)", { aj: "1" })], ["maq"], "El brief nombra tres roles y hay cuatro: la auxiliar se explica como un colaborador con permisos contables (D68)."],
    ["§7", "Cobertura y profundidad de los módulos", [pant("dueno", "modulo", "Módulos")], ["hoy"], "Igual que «Módulos 1 a 7»: el rediseño no agrega profundidad, la ordena."],
    ["§7", "Plan de integración con World Office", [pant("auxiliar", "salida", "Devuelto por World Office", { va: "devuelto" }), pant("auxiliar", "inicio", "Leer lo nuevo")], ["doc", "hoy"], "Sin cuenta real de World Office: el doble copia el OpenAPI; lo no documentado va como supuesto."],
    ["§7", "Experiencia de uso para alguien no técnico", [pant("colaborador", "subir", "Una pregunta por pantalla"), pant("dueno", "inicio", "Dueña en el teléfono"), `<code>docs/diseno/rebuild/journeys.md</code> (toques)`], ["maq"], "Medido por script (axe, desborde, toques), no con personas. Nadie la abrió en un teléfono de verdad."],
    ["§7", "Escalabilidad y documentación: sumar sedes y mantenerla sin el desarrollador", [pant("dueno", "sede-nueva", "Abrir una sede"), pant("dueno", "inicio", "8 sedes", { va: "ocho" }), pant("contador", "parametros", "Parámetros con fecha"), pant("dueno", "inicio", "Meses por trimestre", { mq: "2025" })], ["hoy", "maq"], "El cupo de 100 documentos no escala con las sedes (D70). La lista de sedes con más de 8 no está dibujada."],
  ];
  return `<div class="escena"><main class="doc" id="contenido">
    <h1>Cómo responde al brief</h1>
    <p>Cada criterio de éxito (<code>docs/brief.md</code>, sección 6) y de evaluación (sección 7), con la pantalla que lo cumple y lo que falta. «Construido hoy»: está en la aplicación de <code>v1</code> (R10). «En la maqueta»: solo diseñado. «En documentos»: se explica, no se ve.</p>
    <div class="tabla-ancha"><table class="brief"><thead><tr><th scope="col">Criterio</th><th scope="col">Dónde se cumple</th><th scope="col">Estado</th><th scope="col">Lo que falta</th></tr></thead><tbody>
      ${filas.map(([s, c, d, e, f]) => `<tr><th scope="row"><span class="chico">${s}</span><br>${c}</th><td>${d.join("<br>")}</td><td>${e.map((x) => `<span class="etq">${E[x][1]}</span>`).join("<br>")}</td><td>${f}</td></tr>`).join("")}
    </tbody></table></div>
    <h2>Lo que falta, sin adornos</h2>
    <ul>
      <li>Nada de este rediseño está construido. La aplicación de hoy cumple los criterios con la estructura anterior (R10: 30 de 34 preguntas de aceptación).</li>
      <li>Ninguna persona no técnica ni ningún contador ha visto la maqueta (D72, D78). Todo lo del contador y la auxiliar es supuesto.</li>
      <li>Tres cosas nuevas piden construir lógica y no solo pantalla: las novedades de nómina del colaborador (D87), devolver la nómina de la dueña al contador (D88) y la lista de preguntas sin responder (I-A20).</li>
      <li>El cupo de 100 documentos al mes no alcanza al sumar sedes (D70), y el video todavía no existe (preguntas 31 a 34).</li>
    </ul>
  </main></div>`;
}

Object.assign(VISTAS, {
  quien: { nombre: "· Quién hace qué", fn: vistaQuien, meta: true },
  brief: { nombre: "· Cómo responde al brief", fn: vistaBrief, meta: true },
});
