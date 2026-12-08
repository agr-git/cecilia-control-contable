// Datos de la maqueta: los de `pnpm demo` (R10, base del 23/11/2026, «hoy» es el 10 de noviembre de 2026), leídos de
// las capturas de docs/diseno/capturas/reorientacion/. Todo es ficticio y los correos son .test. Lo que no sale del demo
// (las variantes de 1 y 8 sedes, la invitación pendiente, las fechas de último ingreso) va marcado con «[maqueta]».
const DATOS = {
  empresa: "Restaurantes Cecilia S.A.S.",
  hoy: "10 de noviembre de 2026",
  mes: "octubre de 2026",
  mesAnterior: "septiembre de 2026",
  cupo: { usados: 54, tope: 100 },
  cifras: { porRevisar: 54, atencion: 25, porEnviar: 0 },
  // Las siete partes del cierre de cada sede, en el orden de la grilla de hoy.
  partes: ["Compras causadas y recibidas", "Soportes no electrónicos", "Ventas y caja", "Datáfonos", "Nómina", "Inventario", "ICA de la sede"],
  sedes: [
    {
      clave: "circunvalar", nombre: "Circunvalar", estado: ["problema", "Atrasada 12 días"], listas: 0,
      corto: "0 de 7 partes listas · lo más urgente: la caja",
      responsable: "Luz Dary Henao",
      partes: [
        { p: "Ventas y caja", e: ["problema", "Atrasado 12 días"], quien: "Le toca a Luz Dary Henao (sede)", lineas: ["Falta cuadrar la caja del 28 de octubre y 3 días más"], modulo: "conciliacion" },
        { p: "Nómina", e: ["revisar", "Te toca a ti"], quien: "Te toca a ti: el contador ya la validó", lineas: ["Falta que la autorices"], at: ["Necesita atención: novedad incompleta"], modulo: "nomina" },
        { p: "Compras causadas y recibidas", e: ["transito", "Con pendientes"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: ["8 compras sin revisar", "1 compra a crédito sin confirmar lo que llegó: Aseo Total S.A.S."], at: ["Necesita atención: total distinto a la suma de renglones; cuenta distinta a la regla"], modulo: "compras" },
        { p: "Soportes no electrónicos", e: ["transito", "Con pendientes"], quien: "Le toca a Luz Dary Henao (sede)", lineas: ["1 recibo de caja menor por completar"], modulo: "compras" },
        { p: "Datáfonos", e: ["transito", "Con pendientes"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: ["5 por revisar"], modulo: "conciliacion" },
        { p: "Inventario", e: ["transito", "Con pendientes"], quien: "Le toca a Hernán Ospina (contador)", lineas: ["20 por revisar", "El conteo se compara contra el consumo teórico"], at: ["Necesita atención: receta sin ingrediente"], modulo: "inventarios" },
        { p: "ICA de la sede", e: ["transito", "Con pendientes"], quien: "Le toca a Hernán Ospina (contador)", lineas: ["El ICA del mes espera revisión"], modulo: "impuestos" },
      ],
    },
    {
      clave: "cable", nombre: "Cable", estado: ["transito", "Con pendientes, sin atraso"], listas: 1,
      corto: "1 de 7 partes listas · nada atrasado",
      responsable: "Brayan Giraldo",
      partes: [
        { p: "Nómina", e: ["revisar", "Te toca a ti"], quien: "Te toca a ti: el contador ya la validó", lineas: ["Falta que la autorices"], modulo: "nomina" },
        { p: "Compras causadas y recibidas", e: ["atencion", "Necesita atención"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: ["1 compra sin revisar"], at: ["Recibido distinto a lo facturado", "Factura duplicada", "Precio o cantidad fuera de tolerancia"], modulo: "compras" },
        { p: "Ventas y caja", e: ["atencion", "Necesita atención"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: [], at: ["Venta con forma de pago desconocida"], modulo: "conciliacion" },
        { p: "Datáfonos", e: ["atencion", "Necesita atención"], quien: "Le toca a Natalia Restrepo (auxiliar contable)", lineas: [], at: ["Depósito de datáfono con diferencia"], modulo: "conciliacion" },
        { p: "Soportes no electrónicos", e: ["transito", "Con pendientes"], quien: "Le toca a Brayan Giraldo (sede)", lineas: ["2 soportes sin completar", "1 por registrar a mano en World Office", "1 espera la factura electrónica que se le pidió al proveedor"], modulo: "compras" },
        { p: "Inventario", e: ["atencion", "Necesita atención"], quien: "Le toca a Hernán Ospina (contador)", lineas: ["11 por revisar", "El conteo se compara contra la existencia de World Office"], at: ["Receta sin ingrediente", "Diferencia fuera de tolerancia"], modulo: "inventarios" },
        { p: "ICA de la sede", e: ["bien", "Lista"], quien: "", lineas: [], modulo: "impuestos" },
      ],
    },
    {
      clave: "centro", nombre: "Centro", estado: ["transito", "Cerró el mes"], cerrada: true, listas: 7,
      corto: "7 de 7 partes listas · cerrada por Hernán Ospina",
      responsable: "Yuliana Cardona",
      partes: [],
    },
  ],
  // [maqueta] Variante de 8 sedes: nombres ficticios para ver la lista larga en 390 px.
  ochoSedes: [
    ["Circunvalar", "problema", "Atrasada 12 días", 0], ["Chipre", "problema", "Atrasada 3 días", 2], ["Cable", "transito", "Con pendientes, sin atraso", 1],
    ["Palermo", "transito", "Con pendientes, sin atraso", 4], ["Milán", "transito", "Con pendientes, sin atraso", 5], ["La Enea", "transito", "Con pendientes, sin atraso", 6],
    ["Centro", "transito", "Cerró el mes", 7], ["Villamaría", "transito", "Cerró el mes", 7],
  ],
  soportes: [["Cable", "6 soportes", "$ 370.700"], ["Centro", "3 soportes", "$ 35.600"], ["Circunvalar", "1 soporte", "$ 0"]],
  semana: [
    "Sedes al día: 2 de 3 (Cable y Centro). Circunvalar lleva 12 días de atraso.",
    "Enviado a World Office en los últimos 7 días: 54 documentos por $ 275.134.743.",
    "Se aprobó solo: nada. Ningún módulo se aprueba solo todavía.",
    "Necesita atención: 25 casos abiertos.",
    "Espera tu decisión: 2 nóminas por autorizar.",
  ],
  personas: [
    { clave: "cecilia", nombre: "Cecilia Marulanda", correo: "duena@cecilia.test", rol: "Dueña", sedes: "Todas las sedes", modulos: "Todo", estado: "activo", ultimo: "Hoy", tu: true },
    { clave: "hernan", nombre: "Hernán Ospina", correo: "contador@cecilia.test", rol: "Contador", sedes: "Todas las sedes", modulos: "8 módulos", estado: "activo", ultimo: "9 de noviembre" },
    { clave: "natalia", nombre: "Natalia Restrepo", correo: "auxiliar@cecilia.test", rol: "Auxiliar contable", sedes: "Todas las sedes", modulos: "5 módulos, sin nómina", estado: "activo", ultimo: "10 de noviembre" },
    { clave: "brayan", nombre: "Brayan Giraldo", correo: "cable@cecilia.test", rol: "Colaborador de sede", sedes: "Cable", modulos: "3 módulos", estado: "activo", ultimo: "10 de noviembre" },
    { clave: "luzdary", nombre: "Luz Dary Henao", correo: "circunvalar@cecilia.test", rol: "Colaborador de sede", sedes: "Circunvalar", modulos: "3 módulos", estado: "activo", ultimo: "27 de octubre" },
    { clave: "yuliana", nombre: "Yuliana Cardona", correo: "centro@cecilia.test", rol: "Colaborador de sede", sedes: "Centro", modulos: "3 módulos", estado: "activo", ultimo: "8 de noviembre" },
    // [maqueta] Invitación pendiente, para el estado.
    { clave: "jhon", nombre: "Jhon Fredy Ríos", correo: "jhon@cecilia.test", rol: "Colaborador de sede", sedes: "Cable", modulos: "Compras", estado: "pendiente", ultimo: "Nunca ha ingresado", vence: "17 de noviembre" },
  ],
  modulos: [
    ["compras", "Compras"], ["egresos", "Egresos"], ["nomina", "Nómina"], ["planeacion", "Planeación de compras"],
    ["inventarios", "Inventarios"], ["conciliacion", "Conciliación bancaria"], ["impuestos", "Impuestos"], ["migracion", "Migración"],
  ],
  bitacora: [
    ["10 nov., 9:12 a. m.", "Cecilia Marulanda", "Vio la plataforma como Brayan Giraldo", "Accesos"],
    ["10 nov., 8:40 a. m.", "Natalia Restrepo", "Aprobó 12 compras de Cable", "Compras"],
    ["9 nov., 6:05 p. m.", "Hernán Ospina", "Cerró Centro, octubre de 2026", "Cierre"],
    ["9 nov., 5:51 p. m.", "Hernán Ospina", "Validó la nómina de Cable y de Circunvalar", "Nómina"],
    ["9 nov., 11:20 a. m.", "Cecilia Marulanda", "Apagó el modelo de lenguaje", "Accesos"],
    ["8 nov., 4:02 p. m.", "Yuliana Cardona", "Cargó el recibo de caja menor de la recarga del extintor", "Compras"],
  ],
};

// Fase 3: los otros tres roles. Las tres personas que entran como colaborador de sede, una por sede.
DATOS.colaboradores = {
  brayan: { nombre: "Brayan Giraldo", corto: "Brayan", iniciales: "BG", sede: "cable", nombreSede: "Cable", modulos: ["compras", "inventarios", "conciliacion"], pendientes: 4 },
  luzdary: { nombre: "Luz Dary Henao", corto: "Luz Dary", iniciales: "LH", sede: "circunvalar", nombreSede: "Circunvalar", modulos: ["compras", "inventarios", "conciliacion"], pendientes: 4 },
  yuliana: { nombre: "Yuliana Cardona", corto: "Yuliana", iniciales: "YC", sede: "centro", nombreSede: "Centro", modulos: ["compras", "inventarios", "conciliacion"], pendientes: 1 },
};
// Los traspasos: lo mismo visto desde quien lo manda y desde quien lo recibe. Cada uno aparece en las dos pantallas
// (Quién hace qué los enlaza). Lo que sale del demo de R10 va sin marca; lo inventado para la maqueta, con [maqueta].
DATOS.traspasos = {
  // Natalia → Luz Dary: el recibo que Luz Dary subió sin proveedor ni valor (demo R10), devuelto con su motivo.
  reciboDevuelto: { que: "Recibo de caja menor", sede: "Circunvalar", de: "Natalia Restrepo", para: "Luz Dary Henao", cuando: "hoy, 8:55 a. m.",
    motivo: "No se ve el valor en la foto", pide: "Escribe cuánto fue y a quién le pagaste, o sube otra foto donde se lea." },
  // Brayan → Natalia → Hernán: lo que llegó distinto de Frutas del Quindío (demo R10: «Recibido distinto a lo facturado»).
  frutas: { que: "Frutas del Quindío", sede: "Cable", total: "$ 486.300", dijo: "Llegó distinto: faltaron 3 kg de mora", quien: "Brayan Giraldo", cuando: "hoy, 7:40 a. m.",
    nota: "Brayan dice que faltaron 3 kg de mora ($ 27.000). ¿Pedimos nota crédito o la aprobamos con lo recibido?", paso: "hoy, 9:20 a. m." },
  // Natalia → Brayan: una pregunta en un documento (I-A20). [maqueta]
  pregunta: { doc: "Ferretería El Tornillo · $ 45.000", de: "Natalia Restrepo", para: "Brayan Giraldo", texto: "¿Este recibo es del candado de la bodega o de la bombilla del baño? Cambia la cuenta.", cuando: "ayer, 4:10 p. m." },
  // Hernán → Cecilia: las nóminas validadas (demo R10).
  nominas: { sedes: "Cable y Circunvalar", validadas: "9 de noviembre, 5:51 p. m." },
};
// Lo que necesita atención, agrupado por motivo (auditoría de R10: «agrupar los casos repetidos»). Suman 25, como el demo;
// el reparto por motivo es [maqueta].
DATOS.atencion = [
  { motivo: "Te lo pasó Natalia: recibido distinto a lo facturado", sede: "Cable", n: 1, quien: "Tú", pasado: true, caso: "frutas" },
  { motivo: "Caja sin cuadrar", sede: "Circunvalar", n: 4, detalle: "28 a 31 de octubre", quien: "Espera a Luz Dary Henao (sede)", espera: true },
  { motivo: "Precio o cantidad fuera de tolerancia", sede: "Cable y Circunvalar", n: 6, quien: "Tú" },
  { motivo: "Receta sin ingrediente", sede: "Cable y Circunvalar", n: 3, quien: "Tú" },
  { motivo: "Cuenta distinta a la regla", sede: "Circunvalar", n: 3, quien: "Tú" },
  { motivo: "Diferencia de inventario fuera de tolerancia", sede: "Cable", n: 2, quien: "Tú" },
  { motivo: "Depósito de datáfono con diferencia", sede: "Cable", n: 2, quien: "Tú" },
  { motivo: "Factura duplicada", sede: "Cable", n: 1, quien: "Tú" },
  { motivo: "Venta con forma de pago desconocida", sede: "Cable", n: 1, quien: "Tú" },
  { motivo: "Novedad de nómina incompleta", sede: "Circunvalar", n: 1, quien: "Tú" },
  { motivo: "Total distinto a la suma de renglones", sede: "Circunvalar", n: 1, quien: "Tú" },
];
// La bandeja de la auxiliar: lo distinto, después de aprobar en lote lo que coincide. Proveedores [maqueta] salvo los
// tres del demo (Frutas del Quindío, Ferretería El Tornillo, Aseo Total S.A.S.).
// Documentos que se abren desde «De las sedes» y no están en la tabla de lo distinto.
DATOS.documentosExtra = [
  { id: "extintor", prov: "Recarga del extintor (recibo de caja menor)", sede: "Centro", total: "$ 38.000", por: "Lo subió Yuliana Cardona el 8 de noviembre, con proveedor y valor", e: ["revisar", "Por revisar"], de: "sede" },
];
// A quién se devuelve cada cosa (DR-21): siempre a quien la subió o la confirmó en la sede.
DATOS.devoluciones = {
  recibo: { a: "Luz Dary Henao", sede: "Circunvalar", que: "Recibo de caja menor", sub: "subido ayer sin proveedor ni valor", mot: ["No se ve el valor en la foto", "Falta a quién se le pagó", "No es de esta sede", "Otro"], pide: "Escribe cuánto fue y a quién le pagaste, o sube otra foto donde se lea." },
  frutas: { a: "Brayan Giraldo", sede: "Cable", que: "Frutas del Quindío", sub: "dijo que llegó distinto: faltaron 3 kg de mora", mot: ["Falta la foto de la remisión firmada", "Las cantidades no coinciden con la remisión", "No es de esta sede", "Otro"], pide: "Sube la foto de la remisión firmada por el proveedor, donde se vea lo que llegó." },
};
DATOS.distintos = [
  { id: "frutas", prov: "Frutas del Quindío", sede: "Cable", total: "$ 486.300", por: "Recibido distinto: Brayan dice que faltaron 3 kg de mora", e: ["atencion", "Necesita atención"], de: "sede" },
  { id: "tornillo", prov: "Ferretería El Tornillo", sede: "Cable", total: "$ 45.000", por: "Cuenta del historial de lo aprobado · confianza media", e: ["sugerido", "Sugerido"] },
  { id: "aseo", prov: "Aseo Total S.A.S.", sede: "Circunvalar", total: "$ 1.284.000", por: "A crédito: falta que la sede confirme lo que llegó (Luz Dary)", e: ["transito", "Espera a la sede"] },
  { id: "montana", prov: "Distribuidora La Montaña [maqueta]", sede: "Circunvalar", total: "$ 912.450", por: "El total no es la suma de los renglones", e: ["atencion", "Necesita atención"] },
  { id: "llano", prov: "Carnes El Llano [maqueta]", sede: "Circunvalar", total: "$ 2.140.000", por: "Cuenta distinta a la regla del proveedor", e: ["atencion", "Necesita atención"] },
  { id: "datafono", prov: "Liquidación de datáfono [maqueta]", sede: "Circunvalar", total: "5 días", por: "Comisión y retenciones por revisar", e: ["revisar", "Por revisar"] },
];
