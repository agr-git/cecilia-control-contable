// Páginas de la maqueta que no son producto: «Color» (DR-12, B62) y «Cómo usar esta maqueta».
const PARES = [
  ["Texto del menú sobre la barra", "#E3F3F7", "#0D5361", "7,59", "4,5", "Sí"],
  ["Entrada activa (texto blanco)", "#FFFFFF", "#1D6878", "6,36", "4,5", "Sí"],
  ["Entrada activa contra la barra", "#1D6878", "#0D5361", "1,36", "3", "No: lleva raya blanca (8,65) y letra gruesa"],
  ["Foco blanco sobre la barra", "#FFFFFF", "#0D5361", "8,65", "3", "Sí"],
  ["Foco índigo sobre la barra (no se usa)", "#5753C6", "#0D5361", "1,42", "3", "No: ahí el foco es blanco"],
  ["Título de bloque sobre su franja", "#0D5361", "#D4EDF4", "7,09", "4,5", "Sí"],
  ["Texto sobre el fondo", "#202020", "#E9F7FB", "14,87", "4,5", "Sí"],
  ["Texto tenue sobre el fondo", "#646464", "#E9F7FB", "5,40", "4,5", "Sí"],
  ["Foco índigo sobre el fondo", "#5753C6", "#E9F7FB", "5,54", "3", "Sí"],
  ["Foco índigo sobre la franja", "#5753C6", "#D4EDF4", "4,98", "3", "Sí"],
  ["Borde de bloque (decorativo)", "#AAD3DD", "#FFFFFF", "1,61", "—", "Decorativo"],
  ["Botón principal", "#FFFFFF", "#5753C6", "6,07", "4,5", "Sí (igual que C)"],
];
const ESTADOS_TIRA = [["revisar", "Por revisar", "circle-dot"], ["atencion", "Necesita atención", "triangle-alert"], ["sugerido", "Sugerido", "sparkles"], ["bien", "En World Office", "circle-check"], ["problema", "Devuelto por World Office", "circle-x"], ["transito", "Por enviar a World Office", "clock"]];
function tira(color, filtro) {
  return `<div data-color="${color}" class="tira-estados ${filtro ? "deuter" : ""}" style="background:var(--app-fondo);border:1px solid #d4d4d8">
    <span style="background:var(--barra-fondo);color:var(--barra-texto-fuerte);padding:2px 10px;border-radius:6px;font-weight:600">Marca</span>
    <span style="background:var(--bloque-cabeza);color:var(--bloque-cabeza-texto);padding:2px 10px;border-radius:6px;font-weight:600">Título de bloque</span>
    ${ESTADOS_TIRA.map(([t, n, i]) => est([t, n], false, i)).join("")}
    <span class="btn prim" style="min-height:28px;padding:0 10px">Acción</span></div>`;
}
function vistaColor() {
  return `<div class="escena"><main class="doc" id="contenido">
    <h1>Color: actual (C) y propuesta</h1>
    <p>La propuesta suma <b>un solo color de marca, petróleo</b>, solo en la estructura: la barra, la identidad del ingreso, el título y la franja de cada bloque, y el fondo. La acción sigue en índigo y los seis colores de estado no cambian. Decisión DR-12 y decisión 0008 en borrador (pregunta D84). Para ver una pantalla con las dos paletas, usa «Lado a lado» arriba.</p>
    <h2>Por qué estas referencias</h2>
    <table><thead><tr><th scope="col">Referencia</th><th scope="col">Lo que se toma, en palabras sencillas</th></tr></thead><tbody>
      <tr><td>GOV.UK (servicios del gobierno británico)<br><a href="https://design-system.service.gov.uk/styles/colour/">design-system.service.gov.uk/styles/colour</a></td><td>El color de la marca va arriba y en la identidad; el trabajo, sobre blanco. Cada color de función (error, éxito, foco) se usa solo para eso, siempre igual: así se aprende qué significa.</td></tr>
      <tr><td>Wise (transferencias de dinero)<br><a href="https://medium.com/transferwise-design/the-web-marketing-system-526f939a828c">medium.com/transferwise-design</a> (fuente indirecta)</td><td>Una superficie de marca oscura para la identidad y una clara para trabajar. Lo que no se lee bien sobre un fondo no se pone ahí.</td></tr>
      <tr><td>Bancolombia y Nubank<br><a href="https://expertosenmarca.com/evolucion-de-la-marca-bancolombia/">expertosenmarca.com</a> y <a href="https://www.fastcompany.com/91631436/purple-is-everywhere-in-fintech-nu-bank-redesign">fastcompany.com</a> (indirectas)</td><td>Un solo color de firma sobre blanco y negro; los demás no compiten. Y el morado ya está en todas las finanzas: no conviene otro violeta junto al índigo de la acción.</td></tr>
    </tbody></table>
    <p class="tenue">No se copia ninguna paleta, logo ni captura: la marca es propia.</p>
    <h2>Los seis estados en las dos paletas</h2>
    <p><b>Actual (C)</b></p>${tira("c")}
    <p><b>Propuesta</b></p>${tira("p")}
    <h2>Con simulación de deuteranopia (Machado 2009)</h2>
    <p>Así lo ve una persona que no distingue el verde del rojo (uno de cada doce hombres, aproximadamente). Cada estado lleva además icono y palabra.</p>
    <p><b>Actual (C)</b></p>${tira("c", true)}
    <p><b>Propuesta</b></p>${tira("p", true)}
    <h2>Pares medidos (WCAG 2.x)</h2>
    <table><thead><tr><th scope="col">Par</th><th scope="col">Muestra</th><th scope="col">Contraste</th><th scope="col">Mínimo</th><th scope="col">Cumple</th></tr></thead><tbody>
      ${PARES.map(([n, a, b, c, m, s]) => `<tr><td>${n}</td><td><span style="background:${b};color:${a};padding:2px 8px;border-radius:4px;border:1px solid #8d8d8d">Aa ${a} sobre ${b}</span></td><td>${c}:1</td><td>${m}</td><td>${s}</td></tr>`).join("")}
    </tbody></table>
  </main></div>`;
}
function vistaAcerca() {
  return `<div class="escena"><main class="doc" id="contenido">
    <h1>Cómo usar esta maqueta</h1>
    <p>Rediseño UX, fases 2 y 3: los cuatro roles. Abre en «Ingresar»: entra con un usuario de prueba y llegas al inicio de su rol. Solo datos ficticios del demo; lo que no sale del demo dice «[maqueta]», y lo que no existe hoy en la plataforma, «[S]». No es la aplicación: ningún botón guarda nada.</p>
    <ul>
      <li><b>Rol</b>: Cecilia (dueña), Hernán (contador), Natalia (auxiliar) y tres colaboradores, uno por sede: Brayan (Cable), Luz Dary (Circunvalar, atrasada) y Yuliana (Centro, cerrada).</li>
      <li><b>Pantalla</b>: las vistas de todos los roles. Las que no son del rol elegido dicen «(sin permiso)» y muestran lo que vería esa persona.</li>
      <li><b>Estado</b> y <b>Variante</b> (la franja gris): vacío, cargando, error, deshacer, mes cerrado, 1 u 8 sedes…</li>
      <li><b>Teléfono / Escritorio</b>: 390 × 844 o 1360 × 900. La raya roja marca el fin del primer pantallazo.</li>
      <li><b>Color actual (C) / Propuesta</b>, y <b>Lado a lado</b>.</li>
    </ul>
    <h2>Lo nuevo de la fase 3</h2>
    <ul><li><b>Ajustes</b>: el engranaje abajo, junto al nombre (DR-15). La auxiliar y el colaborador no lo tienen: no administran nada.</li>
      <li><b>Meses por trimestre</b> (DR-16): prueba «T3», «2025» y un mes viejo en el inicio.</li>
      <li><b>Los otros tres roles</b> (DR-18 a DR-20) y los traspasos entre ellos (DR-21): lo que manda uno aparece en la pantalla del otro.</li>
      <li>Las páginas <a href="${h({ v: "quien" })}">«Quién hace qué»</a> y <a href="${h({ v: "brief" })}">«Cómo responde al brief»</a>.</li></ul>
    <h2>Lo que te toca decidir</h2>
    <ul><li>B58 (los cuatro roles) y B63 a B66 (en <code>docs/pruebas.md</code>). B60, B61 y B62 siguen abiertas.</li>
      <li>Preguntas D80 a D88 (en <code>docs/preguntas.md</code>), cada una con mi recomendación, que es la que está dibujada.</li></ul>
    <p>Documentos: <code>docs/diseno/rebuild/</code> (decisiones, journeys, arquitectura, medida y revisión).</p>
  </main></div>`;
}
Object.assign(VISTAS, {
  acerca: { nombre: "· Cómo usar esta maqueta", fn: vistaAcerca, meta: true },
  color: { nombre: "· Color: actual y propuesta", fn: vistaColor, meta: true },
});
