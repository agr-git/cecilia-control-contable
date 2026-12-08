// ---------- Datos de demostración (ficticios; los mismos en todas las pantallas) ----------
const D = {
  hoy: "10 de noviembre de 2026",
  hoyCorto: "10 de noviembre",
  cupo: { usados: 54, tope: 100 },
  porRevisar: 47, atencion: 25, porEnviar: 0, sinSede: 2,
  nominas: { cuantas: 2, sedes: "Cable y Circunvalar", valor: 38420000 },
  propuesta: { texto: "Compras de proveedor conocido, hasta $ 500.000", quien: "Hernán Ospina" },
  modulo: { compras: "Compras", conciliacion: "Conciliación bancaria", nomina: "Nómina", inventarios: "Inventarios", impuestos: "Impuestos" },
  partes: ["Compras causadas y recibidas", "Soportes no electrónicos", "Ventas y caja", "Datáfonos", "Nómina", "Inventario", "ICA de la sede"],
  sedes: [
    {
      clave: "circunvalar", nombre: "Circunvalar", estado: ["problema", "Atrasada 12 días"], listas: 0, responsable: "Luz Dary Henao",
      corto: "0 de 7 partes listas · lo más urgente: la caja", resumen: "0 de 7 partes listas",
      cifras: { ventas: 74300000, compras: 28700000, nomina: 18820000, ica: 743000, docs: 2 },
      partes: [
        { p: "Ventas y caja", e: ["problema", "Atrasado 12 días"], quien: "Le toca a Luz Dary Henao (sede)", lineas: ["Falta cuadrar la caja del 28 de octubre y 3 días más"], at: [], modulo: "conciliacion" },
        { p: "Nómina", e: ["revisar", "Te toca a ti"], antes: ["transito", "Con pendientes"], quien: "Te toca a ti: el contador ya la validó", tu: true, lineas: ["Falta que la autorices"], at: ["Necesita atención: novedad incompleta"], modulo: "nomina" },
        { p: "Compras causadas y recibidas", e: ["atencion", "Necesita atención"], antes: ["transito", "Con pendientes"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: ["8 compras sin revisar", "1 compra a crédito sin confirmar lo que llegó: Aseo Total S.A.S."], at: ["Necesita atención: total distinto a la suma de renglones; cuenta distinta a la regla"], modulo: "compras" },
        { p: "Inventario", e: ["atencion", "Necesita atención"], antes: ["transito", "Con pendientes"], quien: "Le toca a Hernán Ospina (contador)", lineas: ["20 por revisar", "El conteo se compara contra el consumo teórico"], at: ["Necesita atención: receta sin ingrediente"], modulo: "inventarios" },
        { p: "Soportes no electrónicos", e: ["transito", "Con pendientes"], quien: "Le toca a Luz Dary Henao (sede)", lineas: ["1 recibo de caja menor por completar"], at: [], modulo: "compras" },
        { p: "Datáfonos", e: ["transito", "Con pendientes"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: ["5 por revisar"], at: [], modulo: "conciliacion" },
        { p: "ICA de la sede", e: ["transito", "Con pendientes"], quien: "Le toca a Hernán Ospina (contador)", lineas: ["El ICA del mes espera revisión"], at: [], modulo: "impuestos" },
      ],
    },
    {
      clave: "cable", nombre: "Cable", estado: ["transito", "Con pendientes, sin atraso"], listas: 1, responsable: "Brayan Giraldo",
      corto: "1 de 7 partes listas · nada atrasado", resumen: "1 de 7 partes listas",
      cifras: { ventas: 126900000, compras: 44150000, nomina: 19600000, ica: 1269000, docs: 21 },
      partes: [
        { p: "Nómina", e: ["revisar", "Te toca a ti"], antes: ["transito", "Con pendientes"], quien: "Te toca a ti: el contador ya la validó", tu: true, lineas: ["Falta que la autorices"], at: [], modulo: "nomina" },
        { p: "Compras causadas y recibidas", e: ["atencion", "Necesita atención"], antes: ["transito", "Con pendientes"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: ["1 compra sin revisar"], at: ["Necesita atención: recibido distinto a lo facturado; factura duplicada; precio o cantidad fuera de tolerancia"], modulo: "compras" },
        { p: "Ventas y caja", e: ["atencion", "Necesita atención"], antes: ["transito", "Con pendientes"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: [], at: ["Necesita atención: venta con forma de pago desconocida"], modulo: "conciliacion" },
        { p: "Datáfonos", e: ["atencion", "Necesita atención"], antes: ["transito", "Con pendientes"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: [], at: ["Necesita atención: depósito de datáfono con diferencia"], modulo: "conciliacion" },
        { p: "Inventario", e: ["atencion", "Necesita atención"], antes: ["transito", "Con pendientes"], quien: "Le toca a Hernán Ospina (contador)", lineas: ["11 por revisar", "El conteo se compara contra la existencia de World Office"], at: ["Necesita atención: receta sin ingrediente; diferencia fuera de tolerancia"], modulo: "inventarios" },
        { p: "Soportes no electrónicos", e: ["transito", "Con pendientes"], quien: "Le toca a Brayan Giraldo (sede)", lineas: ["2 soportes sin completar", "1 por registrar a mano en World Office", "1 espera la factura electrónica que se le pidió al proveedor"], at: [], modulo: "compras" },
        { p: "ICA de la sede", e: ["bien", "Lista"], quien: "", lineas: [], at: [], modulo: "impuestos" },
      ],
    },
    {
      clave: "centro", nombre: "Centro", estado: ["transito", "Cerró el mes"], cerrada: true, listas: 7, responsable: "Yuliana Cardona",
      corto: "7 de 7 partes listas · cerrada por Hernán Ospina", resumen: "Cerrada por Hernán Ospina",
      cifras: { ventas: 182450000, compras: 61300000, nomina: 24800000, ica: 1824500, docs: 31 },
      partes: [],
    },
  ],
  papel: [
    ["Cable", "6 soportes", 370700, "Caja menor: 4 ($ 250.700) · Por registrar a mano en World Office: 1 ($ 120.000) · Espera la factura electrónica: 1 ($ 0)"],
    ["Centro", "3 soportes", 35600, "Caja menor: 3 ($ 35.600)"],
    ["Circunvalar", "1 soporte", 0, "Caja menor por completar: 1 ($ 0)"],
  ],
  semana: [
    "Sedes al día: 2 de 3 (Cable y Centro). Circunvalar lleva 12 días de atraso.",
    "Enviado a World Office en los últimos 7 días: 54 documentos por $ 275.134.743.",
    "Se aprobó solo: nada. Ningún módulo se aprueba solo todavía.",
    "Necesita atención: 25 casos abiertos.",
    "Espera tu decisión: 2 nóminas por autorizar.",
  ],
};

// Las sedes del mes que se mira. Octubre es el mes de trabajo; noviembre va en curso; lo anterior ya cerró.
function sedesDelMes() {
  const tipo = tipoDeMes();
  if (tipo === "trabajo") {
    return D.sedes.map((s) => {
      if (s.cerrada) return Object.assign({}, s, { partes: D.partes.map((p) => ({ p, e: ["transito", "Cerrado"], cerrado: true, quien: "", lineas: [], at: [] })) });
      if (!E.autorizado && !E.aut[s.clave]) return s;
      const partes = s.partes.map((x) => (x.p === "Nómina" ? Object.assign({}, x, { e: ["bien", "Lista"], antes: null, tu: false, quien: "", lineas: [], at: [] }) : x));
      partes.sort((a, b) => (a.e[1] === "Lista") - (b.e[1] === "Lista"));
      const listas = s.listas + 1;
      return Object.assign({}, s, { partes, listas, corto: s.corto.replace(/^\d/, listas), resumen: s.resumen.replace(/^\d/, listas) });
    });
  }
  if (tipo === "curso") {
    const nueva = E.s.nueva ? [{ clave: "nueva", nombre: E.s.nueva.nombre, responsable: "", estado: ["transito", "Sin movimientos"], listas: 0, corto: "Abrió hoy · todavía sin movimientos", resumen: "Abrió hoy", cifras: null,
      partes: D.partes.map((p) => ({ p, e: ["transito", "Sin movimientos"], quien: "", lineas: ["La sede abrió hoy: todavía no tiene movimientos."], at: [], modulo: "compras" })) }] : [];
    return nueva.concat(D.sedes).map((s) => s.clave === "nueva" ? s : ({ clave: s.clave, nombre: s.nombre, responsable: s.responsable, estado: ["transito", "En curso, sin atraso"], listas: 0, corto: "0 de 7 partes listas · nada atrasado", resumen: "0 de 7 partes listas", cifras: null,
      partes: D.partes.map((p) => ({ p, e: ["transito", "Con pendientes"], quien: "Va en curso: todavía está en plazo", lineas: ["El mes no ha terminado"], at: [], modulo: "compras" })) }));
  }
  const f = 0.9 + (Number(E.mes.slice(5)) % 5) * 0.02;
  return D.sedes.map((s) => ({ clave: s.clave, nombre: s.nombre, responsable: s.responsable, estado: ["transito", "Cerró el mes"], cerrada: true, listas: 7, corto: "7 de 7 partes listas · cerrada por Hernán Ospina", resumen: "Cerrada por Hernán Ospina",
    cifras: { ventas: Math.round((s.cifras.ventas * f) / 1000) * 1000, compras: Math.round((s.cifras.compras * f) / 1000) * 1000, nomina: s.cifras.nomina, ica: Math.round((s.cifras.ventas * f) / 100000) * 1000, docs: s.cifras.docs + 9 },
    partes: D.partes.map((p) => ({ p, e: ["transito", "Cerrado"], cerrado: true, quien: "", lineas: [], at: [] })) }));
}
function cifrasDeLaEmpresa(sedes) {
  if (sedes.some((s) => !s.cifras)) return null;
  const suma = (k) => sedes.reduce((a, s) => a + s.cifras[k], 0);
  return { ventas: suma("ventas"), compras: suma("compras"), nomina: suma("nomina"), ica: suma("ica"), docs: suma("docs") };
}
const estSede = (s) => (s.estado[0] === "problema" ? est("problema", s.estado[1]) : est("transito", s.estado[1], { quieto: true, icono: s.cerrada ? "lock" : "clock" }));
// El estado de una parte: en el «después» lo que necesita atención y lo que le toca a la dueña se ven en la píldora.
const estParte = (x, lado) => {
  const e = lado === "antes" && x.antes ? x.antes : x.e;
  if (x.cerrado) return est("transito", "Cerrado", { quieto: true, icono: "lock" });
  if (E.rol === "contador" && lado !== "antes") { if (x.tu) return est("transito", "Espera a la dueña", { quieto: true }); if (/Hernán/.test(x.quien)) return est("revisar", "Te toca a ti"); }
  if (e[0] === "problema") return est("problema", e[1]);
  if (e[0] === "revisar") return est("revisar", e[1]);
  if (e[0] === "atencion") return est("atencion", e[1]);
  if (e[0] === "bien") return est("bien", e[1], { quieto: true });
  return est("transito", e[1], { quieto: true });
};
const marcas = (s) => `<span class="marcas" aria-hidden="true">${s.partes.length
  ? s.partes.map((x) => `<i class="${x.cerrado ? "bien" : x.e[0]}"></i>`).join("")
  : Array.from({ length: 7 }, (_, i) => `<i class="${i < s.listas ? "bien" : ""}"></i>`).join("")}</span>`;
const marcasDeHoy = (s) => `<span class="marcas" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<i class="${i < s.listas ? "bien" : ""}"></i>`).join("")}</span>`;

const nomPend = () => (E.autorizado ? [] : ["cable", "circunvalar"].filter((k) => !E.aut[k]));
AY.sinValidar = { t: SIN_VALIDAR, h: `<p>La plataforma calcula la nómina y el ICA, pero ese cálculo no lo ha validado un contador.</p><p>Revisa las cifras con Hernán antes de autorizar. Este aviso no se quita.</p><p><a class="enl" href="#limites">Ver lo que la plataforma no hace</a></p>` };
