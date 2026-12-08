// La ayuda de cada rol: qué hace cada día, cada semana y en cada cierre, qué significa cada palabra de la
// pantalla y a quién acudir. Solo texto, en lenguaje llano y con las palabras de «Palabras en pantalla» del PRD.
// La prueba (nucleo/ayuda.test.ts) no deja pasar los términos internos ni una pantalla que el rol no tenga.
import type { Rol } from "./permisos";

export interface Paso {
  que: string;
  ruta?: string; // la pantalla donde se hace
  pantalla?: string; // cómo se llama esa pantalla en el menú
}

export interface PaginaDeAyuda {
  titulo: string;
  paraQue: string;
  // R16: lo que hace la persona, en pocos momentos, arriba de todo (la maqueta, vista «Ayuda»). Por ahora, la dueña.
  momentos?: (Paso & { titulo: string })[];
  primerosPasos: Paso[];
  // R49 · «Por dónde empiezo» (regla 10 de la limpieza): tres pasos cortos, a la vista en su inicio, que llevan al
  // lugar real. La dueña y el contador (R59); la auxiliar no lo lleva (M2, A); R61 agrega el de la colaboradora.
  porDondeEmpiezo?: { titulo: string; ruta: string }[];
  cadaDia: Paso[];
  cadaSemana: Paso[];
  enElCierre: Paso[];
  aQuienAcudir: { caso: string; quien: string }[];
  ojo: string[];
}

// R44 · El manual de uso de cada rol, en cinco partes, para leer en «Tu manual» (/ayuda/manual), imprimir o guardar
// como PDF, y para `pnpm manual`, que le pone las capturas. Cada paso dice en qué pantalla se hace (su nombre en el
// menú, en el registro de módulos o en PANTALLAS_HIJAS) o que se hace en World Office. La prueba
// (nucleo/ayuda.test.ts) no deja pasar términos internos, códigos ni una pantalla que el rol no abre.
export const PARTES_DEL_MANUAL = ["Qué haces", "Tu primer día", "Cada semana", "Cada mes", "Si algo no cuadra"] as const;

export interface PasoDelManual {
  que: string;
  ruta?: string;
  pantalla?: string;
  enWorldOffice?: boolean; // se hace en World Office, no aquí
}

export interface TareaDelManual {
  titulo: string;
  cuando: string;
  pasos: PasoDelManual[];
}

export interface Manual {
  titulo: string;
  paraQuien: string;
  queHace: { resumen: string; puntos: string[] };
  primerDia: PasoDelManual[];
  cadaSemana: TareaDelManual[];
  cadaMes: TareaDelManual[];
  siAlgoNoCuadra: { si: string; haz: string; pregunta: string }[];
  avisos: string[]; // arriba de todo, visibles: lo que no se quita (nómina e impuestos sin validar por un contador)
  tenPresente: string[];
}

// Las pantallas que no están en el menú pero se abren desde una que sí, con el nombre de su título.
export const PANTALLAS_HIJAS: Record<string, string> = {
  "/mi-sede/caja": "Cuadrar la caja",
  "/mi-sede/conteo": "Conteo de inventario",
  "/mi-sede/subir": "Subir un soporte",
  "/mi-sede/novedades": "Novedades de nómina",
  "/sedes/nueva": "Abrir una sede",
  "/ayuda/manual": "Tu manual",
};

export const AYUDA: Record<Rol, PaginaDeAyuda> = {
  dueno: {
    titulo: "Ayuda para la dueña",
    paraQue: "Saber si cada sede está al día sin tener que entender contabilidad, decidir quién puede hacer qué y abrir una sede cuando haga falta. World Office sigue siendo el libro oficial: aquí se prepara y se revisa lo que va para allá.",
    momentos: [
      { titulo: "Cuando entras", que: "Mira «Te toca a ti» y cómo va cada sede. Toca una sede para ver qué le falta y a quién le toca cada cosa.", ruta: "/panel", pantalla: "Inicio" },
      { titulo: "Al cierre del mes", que: "Autoriza las nóminas que el contador validó, desde «Te toca a ti». El contador cierra cada sede cuando sus 7 partes están listas.", ruta: "/cierre", pantalla: "Cierre por sede" },
      { titulo: "Cuando llega alguien nuevo", que: "Abre «Ajustes», junto a tu nombre, y entra a «Personas y accesos». Invítalo y mándale el enlace por WhatsApp.", ruta: "/accesos", pantalla: "Personas y accesos" },
    ],
    primerosPasos: [
      { que: "Mira «Te toca a ti» y tus sedes: una línea por sede con su estado en palabras. Toca una para ver qué le falta y quién actúa.", ruta: "/panel", pantalla: "Inicio" },
      { que: "Mira el cierre del mes: una tarjeta por sede con sus siete partes (compras, soportes, ventas y caja, datáfonos, nómina, inventario e ICA), cada una con su estado escrito en palabras.", ruta: "/cierre", pantalla: "Cierre por sede" },
      { que: "Revisa quién tiene acceso a qué: abre la ficha de cada persona. Un cambio rige desde ya.", ruta: "/accesos", pantalla: "Personas y accesos" },
      { que: "Si vas a abrir una sede, ten a la mano su municipio, su centro de costo y su bodega en World Office, sus cuentas bancarias y sus datáfonos.", ruta: "/sedes/nueva", pantalla: "Abrir una sede" },
    ],
    porDondeEmpiezo: [
      { titulo: "Autoriza lo que te toca", ruta: "/panel#te-toca" },
      { titulo: "Mira cómo va cada sede", ruta: "/cierre" },
      { titulo: "Revisa quién tiene acceso", ruta: "/accesos" },
    ],
    cadaDia: [
      { que: "Mira si alguna sede dice «Atrasada»: le falta algo y ya pasó la fecha. Los días de atraso están escritos al lado; toca la sede para ver a quién le toca.", ruta: "/panel", pantalla: "Inicio" },
      { que: "Si el contador validó una nómina, autorízala desde «Te toca a ti», con 5 segundos para deshacer. La nómina pide dos personas: quien la valida no puede autorizarla.", ruta: "/panel", pantalla: "Inicio" },
      { que: "Si alguien te dejó una pregunta en un documento, respóndela ahí mismo, en «Comentarios», en lugar de hacerlo por WhatsApp.", ruta: "/bandeja", pantalla: "Bandeja" },
    ],
    cadaSemana: [
      { que: "Mira «Lo que debes saber» en tu inicio: cuánto queda del cupo de World Office, cuánto hay por revisar y cuánto necesita atención. Si crecen de una semana a otra, pregunta por qué.", ruta: "/panel", pantalla: "Inicio" },
      { que: "Lee el resumen de la semana, plegado en tu inicio: cinco líneas con las sedes al día, lo enviado a World Office, lo que se aprobó solo, lo más viejo que necesita atención y lo que espera tu decisión. Las cifras salen de la plataforma; un modelo de lenguaje solo las redacta.", ruta: "/panel", pantalla: "Inicio" },
      { que: "Mira qué se aprueba solo y decide sobre lo que propuso el contador. Solo tú lo activas o lo apagas, y el cierre te dice cuánto se aprobó solo en el mes.", ruta: "/aprobacion", pantalla: "Se aprueba solo" },
      { que: "Si quieres comprobar qué ve un contador o un colaborador, usa «Ver como esta persona» desde su ficha. En esa vista no se puede actuar, y queda en la bitácora.", ruta: "/accesos", pantalla: "Personas y accesos" },
      { que: "Lee la bitácora: quién aprobó, quién corrigió y quién cambió un permiso o un parámetro.", ruta: "/bitacora", pantalla: "Bitácora" },
      { que: "Revisa la sugerencia de compra de la semana de cada sede. Es una sugerencia, no un pedido.", ruta: "/modulos/planeacion", pantalla: "Planeación de compras" },
    ],
    enElCierre: [
      { que: "Espera a que la sede diga «Cerró el mes». El contador la cierra cuando sus siete partes están listas; planeación de compras no cuenta. Los impuestos nacionales los ves en Impuestos, «Impuestos de la empresa».", ruta: "/cierre", pantalla: "Cierre por sede" },
      { que: "Autoriza la nómina del mes de cada sede después de que el contador la valide, desde «Te toca a ti». Lleva al lado el aviso «Cálculo sin validar por un contador»: nadie externo ha revisado esas cuentas.", ruta: "/panel", pantalla: "Inicio" },
      { que: "Confirma que no quedó nada por enviar a World Office ni devuelto sin corregir.", ruta: "/salida", pantalla: "Por enviar a World Office" },
      { que: "Si el contador reabre un mes ya cerrado, te llega un aviso en tu inicio, con su motivo, mientras siga abierto. También queda en la bitácora.", ruta: "/panel", pantalla: "Inicio" },
    ],
    aQuienAcudir: [
      { caso: "Un número no cuadra o no entiendes un documento", quien: "Al contador. Escríbele en «Comentarios», dentro del documento: la pregunta queda junto a lo que se pregunta." },
      { caso: "Una sede lleva días atrasada", quien: "Al colaborador de esa sede. Su pantalla «Mi sede» le dice qué le falta cargar." },
      { caso: "Alguien no puede entrar o no ve lo que debería", quien: "Lo resuelves tú, en «Personas y accesos». Nadie más da permisos." },
      { caso: "La plataforma falla o World Office devuelve todo", quien: "A quien implementó la plataforma. Dile qué pantalla era y qué decía el mensaje." },
    ],
    ojo: [
      "Los datos que ves son de prueba: una empresa inventada, con octubre de 2026.",
      "Nómina e impuestos están sin validar por un contador. El aviso de la pantalla no se quita hasta que alguien los revise.",
      "Todavía no hay conexión con el World Office real: lo que se envía llega a una copia de pruebas hecha a partir de su documentación pública.",
    ],
  },

  contador: {
    titulo: "Ayuda para el contador",
    paraQue: "Supervisar: atender lo que la plataforma no supo resolver, conciliar, validar la nómina y cerrar el mes de cada sede. La bandeja de cada día la trabaja el auxiliar contable; tú entras a ella cuando haga falta. La plataforma te explica de dónde salió cada valor; tú decides qué va para World Office.",
    primerosPasos: [
      { que: "Abre tu inicio: arriba, «Te toca a ti» (lo que te pasó la auxiliar con su nota, la nómina que te devolvió la dueña, las novedades de las sedes y el ICA); debajo, el cierre del mes por sede; «Necesita atención», plegado, con cuántos casos son tuyos, de la sede y de la auxiliar (al abrirlo, una fila por motivo con quién actúa), y lo que espera a otros.", ruta: "/inicio", pantalla: "Inicio" },
      { que: "Mira la bandeja de cada día. Arriba está lo que trae algo distinto; abajo, lo que coincide con una regla, agrupado para aprobar en lote. La trabaja el auxiliar contable; tú puedes aprobar también.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Entra a un módulo y mira sus tres pestañas: los archivos que cargó cada sede, lo que quedó por revisar y lo que necesita atención. Cada pestaña empieza con una frase que dice lo que hay.", ruta: "/modulos/compras", pantalla: "Compras" },
      { que: "Abre un documento: arriba, la cuenta, el centro de costo, la sede y el total, cada uno con de dónde salió debajo: «De World Office», «De una regla», «Corregido a mano»…", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Mira los parámetros: tarifas y valores legales, con la fecha desde la que rigen y la norma que los respalda.", ruta: "/parametros", pantalla: "Parámetros" },
    ],
    // R59 (M3, A): tres pasos a la vista en su inicio; los cinco de arriba siguen en Ayuda y en el manual.
    porDondeEmpiezo: [
      { titulo: "Resuelve lo que te toca", ruta: "/inicio#te-toca" },
      { titulo: "Mira la bandeja", ruta: "/bandeja" },
      { titulo: "Revisa el cierre por sede", ruta: "/cierre" },
    ],
    cadaDia: [
      { que: "Procesa los archivos nuevos de cada módulo. El orden importa: primero Compras, después Egresos y después Conciliación bancaria.", ruta: "/modulos/compras", pantalla: "Compras" },
      { que: "En Compras, toca «Buzón de recepción» y oprime «Leer el buzón»: trae los correos nuevos del buzón de recepción de la empresa. Una factura que llegó al correo y que World Office no causó en 3 días aparece como «No llegó a World Office»: hay que reprocesarla allá.", ruta: "/modulos/compras", pantalla: "Compras" },
      { que: "Aprueba en lote lo que coincide con su regla y abre uno por uno lo que viene distinto. Con el teclado: J y K para moverte, X para marcar, A para aprobar.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Atiende lo que necesita atención. Cada caso es una fila: al tocarla dice por qué quedó ahí y qué sigue; uno solo no detiene a los demás.", ruta: "/modulos/compras", pantalla: "Compras" },
      { que: "Abre lo que diga «Sugerido»: ninguna regla cubría un renglón y la plataforma eligió su cuenta con el historial de lo aprobado (o, si la empresa lo activó, un modelo de lenguaje), entre las del catálogo. No fija ningún monto. Revísala antes de aprobar: la marca no se quita.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Si corriges la cuenta o el centro de costo con «Cambiar», junto a cada uno, el mismo documento te ofrece guardarlo como regla y te dice a cuántos documentos por revisar aplicaría.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Envía lo aprobado y revisa lo que World Office devolvió: el motivo viene en una frase, con lo que hay que corregir.", ruta: "/salida", pantalla: "Por enviar a World Office" },
      { que: "Si algo quedó «Sin confirmar», oprime «Preguntar a World Office por los sin confirmar»: lo que World Office ya tenía queda allá sin enviarse dos veces, y lo que no, sale otra vez con el mismo número.", ruta: "/salida", pantalla: "Por enviar a World Office" },
      { que: "Si un documento que ya está en World Office tiene un error, ábrelo, toca Más y usa «Corregir con un reverso…», con el motivo. El reverso queda por revisar y sale como cualquier otro.", ruta: "/salida", pantalla: "Por enviar a World Office" },
    ],
    cadaSemana: [
      { que: "Procesa Inventarios con las ventas, las entradas y el conteo de cada sede. Lo que cae dentro de la tolerancia queda como ajuste por revisar; lo que no, necesita atención.", ruta: "/modulos/inventarios", pantalla: "Inventarios" },
      { que: "Calcula la sugerencia de compra de la semana. Es un reporte por sede; no va a World Office.", ruta: "/modulos/planeacion", pantalla: "Planeación de compras" },
      { que: "Mira el cierre de caja de cada sede y cruza las liquidaciones de datáfono con las ventas con tarjeta. World Office causa y concilia; la plataforma controla que esté bien: en «Por revisar», el extracto entero con el estado de cada línea y los gastos bancarios contra lo que causó World Office.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
      { que: "Responde los comentarios que te dejaron la dueña o una sede dentro de un documento.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Si una regla ya la has aprobado a mano muchas veces sin corregirla, propón que lo que salga de ella se apruebe solo, con un tope de valor. La dueña decide si lo activa.", ruta: "/aprobacion", pantalla: "Se aprueba solo" },
      { que: "Oprime «Revisar en World Office lo que ya recibió»: compara lo que World Office tiene con lo que se envió. Si alguien cambió o borró algo a mano allá, aparece en «Necesita atención» como «Cambiado en World Office».", ruta: "/salida", pantalla: "Por enviar a World Office" },
    ],
    enElCierre: [
      { que: "Liquida la nómina del mes de cada sede y valídala. Después la dueña la autoriza: son dos pasos y dos personas. Lleva el aviso «Cálculo sin validar por un contador».", ruta: "/modulos/nomina", pantalla: "Nómina" },
      { que: "Calcula Impuestos cuando Compras, Egresos y Conciliación bancaria estén procesados: causa el ICA de cada sede y deja el reporte de diferencias de retenciones. Antes, carga allí el auxiliar por cuenta que exportas de World Office: con él cruza la retención en la fuente y el impuesto al consumo contra lo contabilizado. También va sin validar por un contador.", ruta: "/modulos/impuestos", pantalla: "Impuestos" },
      { que: "Si una sede queda en un municipio sin tarifa de ICA, agrégala aquí con su fecha de inicio y la norma, y calcula Impuestos otra vez.", ruta: "/parametros", pantalla: "Parámetros" },
      { que: "Valida la nómina de cada sede en Nómina: primero decide las novedades que reportó la sede («Incluir», «Preguntarle a la sede» o «Descartar»); las que incluyes entran a la liquidación como si vinieran en el archivo. Si la dueña te devuelve una, dice por qué; al validarla otra vez, vuelve a ella.", ruta: "/modulos/nomina", pantalla: "Nómina" },
      { que: "Cierra cada sede al pie de su tarjeta en «Cierre por sede», cuando sus siete partes están listas: compras causadas y recibidas, soportes, ventas y caja, datáfonos, nómina, inventario e ICA. Mientras falte una, «Cerrar» está inactivo y dice cuántas faltan. Ahí mismo está «Fuera de la plataforma» (la PILA, las provisiones, el balance de prueba y bloquear el periodo en World Office): la plataforma no lo hace ni lo comprueba, solo te lo recuerda. Los impuestos nacionales los revisas en Impuestos, «Impuestos de la empresa».", ruta: "/cierre", pantalla: "Cierre por sede" },
      { que: "Si hay que corregir algo de un mes ya cerrado, reábrelo al pie de la tarjeta de la sede, con «Reabrir…» y el motivo. La dueña recibe el aviso en su inicio y queda en la bitácora. Sin reabrirlo, un reverso va al siguiente mes abierto.", ruta: "/cierre", pantalla: "Cierre por sede" },
      { que: "En Migración se carga la exportación del escritorio con «Cargar al histórico» y se busca en ella por tercero, documento, fechas y sede; ahí están también el control de saldos con la diferencia que encontró y las partidas abiertas al corte. Lo cargado solo se consulta.", ruta: "/migracion", pantalla: "Migración" },
    ],
    aQuienAcudir: [
      { caso: "Falta un archivo de una sede o llegó mal", quien: "Al colaborador de esa sede. Si es sobre un documento, escríbele en «Comentarios»." },
      { caso: "Necesitas un permiso, o hay que dar de alta a alguien", quien: "A la dueña. Solo ella da accesos." },
      { caso: "Una tarifa o un valor legal cambió", quien: "Lo resuelves tú, en Parámetros: se agrega el valor nuevo con su fecha de inicio. Los documentos anteriores no cambian." },
      { caso: "World Office devuelve un documento y el mensaje no alcanza", quien: "A quien implementó la plataforma, con el mensaje tal como salió. En el documento está lo que se envió y lo que respondió." },
    ],
    ojo: [
      "Ninguna cuenta, tarifa ni cálculo de esta versión fue revisado por un contador: revisa antes de confiar.",
      "Un valor de parámetro no se edita ni se borra: se agrega otro con su fecha de inicio.",
      "Después de enviado, un documento no se edita aquí. Si World Office lo devuelve, se corrige y sale otra vez sin duplicarse. Si World Office ya lo tiene, se corrige con un reverso.",
    ],
  },

  auxiliar: {
    titulo: "Ayuda para el auxiliar contable",
    paraQue: "Trabajar la bandeja de cada día: revisar, corregir y aprobar las compras que World Office ya causó, los soportes en papel, las ventas y la caja, los egresos y los datáfonos de todas las sedes. El contador atiende lo difícil y cierra el mes; la dueña autoriza.",
    primerosPasos: [
      { que: "Abre «Tu día»: es tu pantalla de inicio. Son cinco pasos en orden: leer lo nuevo, aprobar lo que coincide, revisar lo distinto, lo que mandan las sedes y enviar a World Office.", ruta: "/tu-dia", pantalla: "Tu día" },
      { que: "En la bandeja, arriba está lo que coincide con su regla, para aprobar en lote con «Aprobar las N»; debajo, lo distinto, uno por uno, con su porqué.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Aprueba un grupo y mira el aviso de abajo: durante 5 segundos puedes oprimir «Deshacer» y todo vuelve a «Por revisar», sin que nada salga hacia World Office.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Abre un documento: arriba, la cuenta, el centro de costo, la sede y el total, cada uno con de dónde salió debajo: «De World Office», «De una regla», «Corregido a mano»…", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Entra a Compras y mira sus pestañas: lo que leyó de World Office, lo que quedó por revisar, lo que necesita atención y los soportes en papel.", ruta: "/modulos/compras", pantalla: "Compras" },
    ],
    cadaDia: [
      { que: "En Compras, oprime «Leer de World Office y procesar»; después toca «Buzón de recepción» y oprime «Leer el buzón». Una factura que llegó al correo y que World Office no causó en 3 días aparece como «No llegó a World Office»: hay que reprocesarla allá.", ruta: "/modulos/compras", pantalla: "Compras" },
      { que: "Aprueba en lote lo que coincide con su regla y abre uno por uno lo que viene distinto. Con el teclado: J y K para moverte, X para marcar, A para aprobar.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Abre lo que diga «Sugerido» antes de aprobarlo: ninguna regla cubría un renglón. La marca no se quita. Si corriges la cuenta o el centro de costo con «Cambiar», el documento te ofrece guardarlo como regla.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Abre «De las sedes»: los soportes en papel que subieron (recibos, cuentas de cobro y caja menor, con su foto), lo que dijeron que llegó distinto, sus cajas y lo que les devolviste.", ruta: "/de-las-sedes", pantalla: "De las sedes" },
      { que: "Mira el cierre de caja de cada sede del día anterior: lo que contó la sede contra lo que vendió en efectivo. Si no cuadra, aparece en «Necesita atención» con la diferencia.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
      { que: "Envía lo aprobado y revisa lo que World Office devolvió: el motivo viene en una frase, con lo que hay que corregir.", ruta: "/salida", pantalla: "Por enviar a World Office" },
    ],
    cadaSemana: [
      { que: "Procesa los egresos de la semana: los pagos a proveedores de cada sede.", ruta: "/modulos/egresos", pantalla: "Egresos" },
      { que: "Cruza la liquidación de cada datáfono con las ventas con tarjeta de la sede. Lo que no cruza queda en «Necesita atención» con la diferencia y qué sigue.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
      { que: "Procesa Inventarios con las ventas, las entradas y el conteo de cada sede.", ruta: "/modulos/inventarios", pantalla: "Inventarios" },
      { que: "Lee la bitácora si necesitas saber quién aprobó o corrigió algo.", ruta: "/bitacora", pantalla: "Bitácora" },
    ],
    enElCierre: [
      { que: "Deja la bandeja vacía: nada por revisar, nada devuelto sin corregir y nada por enviar. Con eso el contador puede cerrar el mes de cada sede.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Calcula Impuestos cuando Compras, Egresos y Conciliación bancaria estén procesados. Va sin validar por un contador.", ruta: "/modulos/impuestos", pantalla: "Impuestos" },
      { que: "Lo que se aprueba solo y los parámetros no son de tu rol: los propone y los agrega el contador, y la dueña activa lo que se aprueba solo. Si una tarifa o una regla te parece mal, díselo al contador en «Comentarios»." },
    ],
    aQuienAcudir: [
      { caso: "Algo no tiene cómo resolverse en la bandeja, o una tarifa cambió", quien: "Al contador. Escríbele en «Comentarios», dentro del documento." },
      { caso: "Falta un soporte de una sede, o la caja no cuadra", quien: "Al colaborador de esa sede. Su pantalla «Mi sede» le dice qué le falta." },
      { caso: "Necesitas un permiso, por ejemplo sobre la nómina", quien: "A la dueña. Solo ella da accesos." },
    ],
    ojo: [
      "No cierras ni reabres un mes, no validas la nómina y no propones qué se aprueba solo: eso es del contador. Si lo intentas, la pantalla te dice quién lo hace.",
      "La nómina no la ves, salvo que la dueña te dé ese permiso.",
      "Ninguna cuenta, tarifa ni cálculo de esta versión fue revisado por un contador: revisa antes de confiar.",
    ],
  },

  colaborador: {
    titulo: "Ayuda para el colaborador de sede",
    paraQue: "Cuadrar la caja de cada día y cargar a tiempo los soportes de tu sede: el conteo del inventario y los datáfonos. Las facturas electrónicas de compra ya no se cargan: World Office las recibe de la DIAN. Con eso el contador puede revisar y la sede queda al día.",
    primerosPasos: [
      { que: "Abre «Mi sede»: «Te falta hoy» es tu lista corta, con lo más urgente arriba. Debajo, plegado, «Lo que mandaste hace poco» dice quién lo tiene ahora.", ruta: "/mi-sede", pantalla: "Mi sede" },
      { que: "Para cargar, entra al módulo, elige el tipo de archivo, búscalo en el teléfono o el computador y oprime «Cargar». Va un archivo a la vez.", ruta: "/modulos/inventarios", pantalla: "Inventarios" },
      { que: "Abre «Lo que cargaste» y confirma que el archivo aparece, con su estado.", ruta: "/mi-sede/cargaste", pantalla: "Lo que cargaste" },
    ],
    // R61 (M3, A): tres pasos a la vista en Mi sede, la primera vez; los tres de arriba siguen en Ayuda y en el manual.
    porDondeEmpiezo: [
      { titulo: "Haz lo que te falta hoy", ruta: "/mi-sede#te-falta" },
      { titulo: "Sube un recibo en papel", ruta: "/mi-sede/subir" },
      { titulo: "Mira lo que cargaste", ruta: "/mi-sede/cargaste" },
    ],
    cadaDia: [
      { que: "Cuadra la caja de ayer desde «Mi sede», con «Cuadrar»: cuenta el efectivo y escribe cuánto hay. Si se te atrasaron varios días, salen todos en la misma pantalla. Al guardar te dice si cuadra o cuánto falta o sobra; si no cuadra, puedes contarlo otra vez: el último conteo es el que vale y la auxiliar ve los dos.", ruta: "/mi-sede/caja", pantalla: "Cuadrar la caja" },
      { que: "Cuando llegue un pedido, confirma en «Mi sede» lo que llegó: «Llegó todo», en un toque, o «Llegó distinto», con lo que de verdad llegó de cada cosa y, en «Contar qué pasó», una nota. Si te equivocas, tienes 5 segundos para deshacerlo.", ruta: "/mi-sede", pantalla: "Mi sede" },
      { que: "Si te devolvieron algo o te hicieron una pregunta, sale primero en «Te falta hoy», con quién fue y qué necesita. «Completarlo» o «Responder» lo resuelve ahí mismo.", ruta: "/mi-sede", pantalla: "Mi sede" },
      { que: "Un archivo con error sale en rojo en «Te falta hoy», con lo que hay que hacer; casi siempre es cargarlo otra vez. Para un recibo o una factura en papel, «Subir un recibo o una factura en papel»: tres preguntas, y lo que no sepas lo completa la auxiliar.", ruta: "/mi-sede", pantalla: "Mi sede" },
    ],
    cadaSemana: [
      { que: "Cuenta el inventario y carga el conteo, junto con las ventas y las entradas de mercancía de la semana.", ruta: "/modulos/inventarios", pantalla: "Inventarios" },
      { que: "Reporta las novedades de nómina de tu sede antes del 25: horas extra, recargos, incapacidades, ausencias o vacaciones; quién, qué día y cuántas horas o días. No ves salarios, y en una incapacidad no escribas el diagnóstico.", ruta: "/mi-sede/novedades", pantalla: "Novedades de nómina" },
    ],
    enElCierre: [
      { que: "Carga la liquidación de los datáfonos del mes. Tiene fecha de corte: después de ese día la sede aparece atrasada. El extracto del banco ya no se carga: lo importa World Office.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
      { que: "Revisa que en «Te falta hoy» no quede nada «Atrasado» antes de que el contador cierre el mes.", ruta: "/mi-sede", pantalla: "Mi sede" },
      { que: "Haz el conteo de inventario de fin de mes y cárgalo el mismo día.", ruta: "/modulos/inventarios", pantalla: "Inventarios" },
    ],
    aQuienAcudir: [
      { caso: "No sabes qué archivo cargar o el archivo no entra", quien: "Al contador. Dile qué mensaje salió en la pantalla." },
      { caso: "No puedes entrar, o no ves un módulo que necesitas", quien: "A la dueña. Solo ella da accesos." },
      { caso: "Cargaste un archivo equivocado", quien: "Al contador, cuanto antes, para que no lo apruebe: él descarta lo que haya salido de ese archivo. Tú cargas el correcto." },
    ],
    ojo: [
      "Solo ves lo de tu sede, y solo los módulos donde cargas.",
      "Tú cargas; revisar y aprobar es del contador. Lo que cargas no va a World Office hasta que él lo apruebe.",
    ],
  },
};

export const MANUAL: Record<Rol, Manual> = {
  dueno: {
    titulo: "Manual de la dueña",
    paraQuien: "para Cecilia Marulanda, la dueña",
    queHace: {
      resumen: "Tú no haces la contabilidad: miras si cada sede está al día, autorizas la nómina que validó el contador, decides quién entra y qué puede hacer, y abres, editas o dejas de operar una sede. World Office sigue siendo el libro oficial: la plataforma controla lo que World Office causa y te lo dice en palabras.",
      puntos: [
        "Ves cómo va cada sede en tu inicio: qué le falta, a quién le toca y sus cifras del mes (ventas, compras, nómina, ICA y lo que ya está en World Office).",
        "Autorizas la nómina de cada sede después de que el contador la valida: son dos personas y dos pasos.",
        "Das y quitas accesos, por persona y por sede. Nadie más lo hace.",
        "Decides qué se aprueba solo, con un tope de valor, a partir de lo que propone el contador.",
        "Abres una sede nueva, cambias sus datos o la dejas de operar desde una fecha.",
      ],
    },
    primerDia: [
      { que: "Entra con tu correo y tu contraseña: escríbelos en «Correo» y «Contraseña» y oprime «Ingresar». Si la olvidas, quien implementó la plataforma te da un enlace nuevo.", ruta: "/panel", pantalla: "Inicio" },
      { que: "Lee «Te toca a ti»: lo que espera tu decisión. Debajo, «Tus sedes» trae una línea por sede con su estado escrito y sus cifras del mes; «Toda la empresa» las suma.", ruta: "/panel", pantalla: "Inicio" },
      { que: "Mira el cierre: una tarjeta por sede con lo que le falta escrito y sus siete partes (compras, soportes, ventas y caja, datáfonos, nómina, inventario e ICA). Toca una parte para ver qué falta y a quién le toca.", ruta: "/cierre", pantalla: "Cierre por sede" },
      { que: "Abre «Ajustes», junto a tu nombre, y entra a «Personas y accesos». Abre la ficha de cada persona y revisa sus sedes y sus permisos. Un cambio rige desde ya.", ruta: "/accesos", pantalla: "Personas y accesos" },
      { que: "En «Ajustes», abre «Sedes» y revisa el municipio de cada una (cuenta para el ICA) y si tiene aviso a la calle.", ruta: "/sedes", pantalla: "Sedes" },
      { que: "Vuelve a Ayuda cuando quieras: ahí están «Quién hace qué», el significado de cada palabra y este manual.", ruta: "/ayuda", pantalla: "Ayuda" },
    ],
    cadaSemana: [
      {
        titulo: "Mirar cómo van las sedes",
        cuando: "Cada día, al entrar. Toma un par de minutos.",
        pasos: [
          { que: "En tu inicio, busca una sede que diga «Atrasada»: le falta algo y ya pasó la fecha. Al lado dice cuántos días lleva.", ruta: "/panel", pantalla: "Inicio" },
          { que: "Tócala: se abre en «Cierre por sede» con lo que le falta; toca una parte para ver a quién le toca. Si es de la sede, su colaborador lo ve en «Mi sede»; no tienes que avisarle tú.", ruta: "/cierre", pantalla: "Cierre por sede" },
          { que: "Si alguien te dejó una pregunta en un documento, respóndela ahí mismo, en «Comentarios», y no por WhatsApp.", ruta: "/bandeja", pantalla: "Bandeja" },
        ],
      },
      {
        titulo: "Revisar la semana",
        cuando: "Una vez por semana, por ejemplo el lunes.",
        pasos: [
          { que: "En tu inicio, lee «Lo que debes saber»: cuánto queda del cupo de 100 documentos de World Office, cuánto hay por revisar y cuánto necesita atención. Si crece de una semana a otra, pregunta por qué.", ruta: "/panel", pantalla: "Inicio" },
          { que: "Lee el resumen de la semana, plegado en tu inicio. Las cifras salen de la plataforma.", ruta: "/panel", pantalla: "Inicio" },
          { que: "Abre la bitácora: quién aprobó, quién corrigió y quién cambió un permiso o un parámetro.", ruta: "/bitacora", pantalla: "Bitácora" },
          { que: "Abre la sugerencia de compra de la semana de cada sede, con su proveedor. Es una sugerencia, no un pedido: la sede la ve en «Mi sede».", ruta: "/modulos/planeacion", pantalla: "Planeación de compras" },
        ],
      },
      {
        titulo: "Dar acceso a una persona nueva",
        cuando: "Cuando llega alguien nuevo.",
        pasos: [
          { que: "En «Personas y accesos», oprime «Invitar a una persona», elige su rol y sus sedes, y oprime «Crear la invitación».", ruta: "/accesos", pantalla: "Personas y accesos" },
          { que: "Copia el enlace y mándaselo por WhatsApp. Con él crea su contraseña y entra. Si se le vence o la olvida, en su ficha está «Copiar un enlace nuevo» (si ya entró, en «Más acciones»).", ruta: "/accesos", pantalla: "Personas y accesos" },
          { que: "Si quieres ver lo que ve esa persona, en su ficha oprime «Ver como esta persona». En esa vista no se puede actuar, y queda en la bitácora.", ruta: "/accesos", pantalla: "Personas y accesos" },
          { que: "Si alguien se va, en su ficha oprime «Quitar el acceso» (se puede devolver) o, en «Más acciones», «Eliminar» (tienes 5 segundos para deshacer). Lo que hizo sigue en la bitácora.", ruta: "/accesos", pantalla: "Personas y accesos" },
        ],
      },
      {
        titulo: "Decidir qué se aprueba solo",
        cuando: "Cuando el contador lo propone.",
        pasos: [
          { que: "Abre «Se aprueba solo» en «Ajustes»: cada propuesta del contador dice de qué regla sale, cuántas veces se aprobó a mano y con qué tope de valor.", ruta: "/aprobacion", pantalla: "Se aprueba solo" },
          { que: "Actívala o déjala apagada. Solo tú la activas o la apagas, y el cierre del mes te dice cuánto se aprobó solo.", ruta: "/aprobacion", pantalla: "Se aprueba solo" },
        ],
      },
    ],
    cadaMes: [
      {
        titulo: "Autorizar la nómina de cada sede",
        cuando: "Al final del mes, cuando el contador la valida.",
        pasos: [
          { que: "En «Te toca a ti» aparece la nómina validada de cada sede. Ábrela y lee el total, las prestaciones y la seguridad social contra la planilla.", ruta: "/panel", pantalla: "Inicio" },
          { que: "Autorízala. Tienes 5 segundos para deshacer. Si algo no te cuadra, devuélvesela al contador con el motivo: le llega con tu nota.", ruta: "/panel", pantalla: "Inicio" },
          { que: "En Nómina, la línea «Llegó el pago de la planilla…» te dice que el pago de la seguridad social llegó al correo de la empresa.", ruta: "/modulos/nomina", pantalla: "Nómina" },
        ],
      },
      {
        titulo: "Ver cerrar el mes",
        cuando: "En los primeros días del mes siguiente.",
        pasos: [
          { que: "Espera a que cada sede diga «Cerró el mes». El contador la cierra cuando sus siete partes están listas.", ruta: "/cierre", pantalla: "Cierre por sede" },
          { que: "Mira «Por enviar a World Office»: no debe quedar nada por enviar ni devuelto sin corregir.", ruta: "/salida", pantalla: "Por enviar a World Office" },
          { que: "En Impuestos, abre «Impuestos de la empresa»: la retención en la fuente, la retención de ICA, el impuesto al consumo y las diferencias contra lo que tiene World Office, por sede. Va sin validar por un contador.", ruta: "/modulos/impuestos", pantalla: "Impuestos" },
          { que: "Si el contador reabre un mes ya cerrado, te llega un aviso en tu inicio con su motivo. También queda en la bitácora.", ruta: "/panel", pantalla: "Inicio" },
        ],
      },
      {
        titulo: "Abrir, editar o dejar de operar una sede",
        cuando: "Cuando cambia una sede.",
        pasos: [
          { que: "Para abrir una, en «Sedes» oprime «Abrir una sede». Ten a la mano su municipio, su centro de costo y su bodega en World Office, sus cuentas bancarias, sus datáfonos y si tiene aviso a la calle.", ruta: "/sedes/nueva", pantalla: "Abrir una sede" },
          { que: "Para cambiar sus datos, abre la sede en «Sedes» y oprime «Cambiar» en el nombre, el municipio (cuenta para el ICA) o el aviso a la calle; cambia el dato y oprime «Guardar».", ruta: "/sedes", pantalla: "Sedes" },
          { que: "Para dejarla de operar, abre la sede y oprime «Dejar de operar la sede»; elige «Desde el día», oprime «Ver lo que queda pendiente» y después «Dejar de operar». Se deshace con «Volver a operar».", ruta: "/sedes", pantalla: "Sedes" },
        ],
      },
      {
        titulo: "Consultar los años del escritorio",
        cuando: "Cuando necesites un documento de antes de la plataforma.",
        pasos: [
          { que: "En «Ajustes», abre «Migración». Si el contador ya cargó la exportación del escritorio, usa «Buscar en el histórico» por tercero, documento, fechas o sede.", ruta: "/migracion", pantalla: "Migración" },
          { que: "Lee el «Cuadre»: dice si los saldos del escritorio coinciden con los de la nube por cuenta y tercero, y cada diferencia trae su razón y qué hacer.", ruta: "/migracion", pantalla: "Migración" },
        ],
      },
    ],
    siAlgoNoCuadra: [
      { si: "Una cifra de una sede te parece rara", haz: "Toca la cifra: te lleva al módulo de esa sede, con los documentos que la forman. Cada documento dice de dónde salió cada valor.", pregunta: "Al contador, en «Comentarios» del documento." },
      { si: "Una sede lleva días atrasada", haz: "Toca la sede en tu inicio: dice qué le falta y a quién le toca. Si es de la sede, su colaborador lo ve en «Mi sede».", pregunta: "Al colaborador de esa sede." },
      { si: "La nómina no te cuadra", haz: "No la autorices: devuélvela con el motivo. Vuelve al contador con tu nota y, cuando la valide otra vez, vuelve a ti.", pregunta: "Al contador." },
      { si: "Alguien no puede entrar o no ve lo que debería", haz: "Abre su ficha en «Personas y accesos»: revisa sus sedes y sus permisos, o cópiale un enlace nuevo para entrar.", pregunta: "Lo resuelves tú; nadie más da permisos." },
      { si: "La plataforma falla o World Office devuelve todo", haz: "Anota en qué pantalla estabas y qué decía el mensaje.", pregunta: "A quien implementó la plataforma." },
    ],
    avisos: [
      "Nómina e impuestos están sin validar por un contador. El aviso de la pantalla no se quita hasta que alguien los revise.",
    ],
    tenPresente: [
      "Los datos son de prueba: una empresa inventada, con octubre de 2026.",
      "Todavía no hay conexión con el World Office real: lo que se envía llega a una copia de pruebas hecha a partir de su documentación pública.",
    ],
  },

  contador: {
    titulo: "Manual del contador",
    paraQuien: "para Hernán Ospina, el contador",
    queHace: {
      resumen: "Supervisas: atiendes lo que la plataforma no supo resolver, revisas la conciliación, liquidas y validas la nómina, calculas los impuestos y cierras el mes de cada sede. La bandeja de cada día la trabaja el auxiliar contable; tú entras cuando haga falta. World Office causa; la plataforma te muestra de dónde salió cada valor y tú decides qué va para allá.",
      puntos: [
        "Atiendes «Necesita atención»: cada caso dice por qué quedó ahí y qué sigue.",
        "Revisas la conciliación bancaria: el extracto, los gastos bancarios, la tarjeta de crédito de la empresa y los créditos bancarios.",
        "Liquidas la nómina con sus horas extra, prestaciones y seguridad social, y la validas para que la dueña la autorice.",
        "Calculas Impuestos y cruzas las retenciones y el impuesto al consumo contra lo que contabilizó World Office.",
        "Mantienes los parámetros, propones qué se aprueba solo y cierras o reabres el mes de cada sede.",
      ],
    },
    primerDia: [
      { que: "Entra con tu correo y tu contraseña en «Ingresar». Si la olvidas, pídele a la dueña un enlace nuevo.", ruta: "/inicio", pantalla: "Inicio" },
      { que: "Lee tu inicio: arriba, «Te toca a ti» (lo que te pasó la auxiliar con su nota, la nómina que te devolvió la dueña y las novedades de las sedes); debajo, el cierre por sede; y «Necesita atención», plegado, con cuántos casos son tuyos, de la sede y de la auxiliar.", ruta: "/inicio", pantalla: "Inicio" },
      { que: "Abre la bandeja: arriba, lo que coincide con su regla, para aprobar en lote; abajo, lo distinto, uno por uno.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "En «Módulos», entra a Compras y mira sus pestañas: «Fuentes», «Por revisar», «Necesita atención» y «Soportes».", ruta: "/modulos/compras", pantalla: "Compras" },
      { que: "Abre un documento: arriba, la cuenta, el centro de costo, la sede y el total, cada uno con de dónde salió debajo: «De World Office», «De una regla», «Corregido a mano»…", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "En «Ajustes», abre «Parámetros»: cada tarifa y valor legal con la fecha desde la que rige y la norma que lo respalda.", ruta: "/parametros", pantalla: "Parámetros" },
    ],
    cadaSemana: [
      {
        titulo: "Atender lo que necesita atención",
        cuando: "Cada día, después de que la auxiliar procesa.",
        pasos: [
          { que: "En tu inicio, abre «Necesita atención» y toca el grupo más grande. Cada caso dice por qué quedó ahí y qué sigue; uno solo no detiene a los demás.", ruta: "/inicio", pantalla: "Inicio" },
          { que: "Revisa lo que diga «Sugerido»: ninguna regla cubría un renglón y la plataforma eligió la cuenta con el historial de lo aprobado. No fija ningún monto.", ruta: "/bandeja", pantalla: "Bandeja" },
          { que: "Si corriges la cuenta o el centro de costo con «Cambiar», el documento te ofrece guardarlo como regla y te dice a cuántos documentos por revisar aplicaría.", ruta: "/bandeja", pantalla: "Bandeja" },
          { que: "En «Por enviar a World Office», revisa lo devuelto (el motivo viene en una frase) y, si algo quedó «Sin confirmar», oprime «Preguntar a World Office por los sin confirmar».", ruta: "/salida", pantalla: "Por enviar a World Office" },
        ],
      },
      {
        titulo: "Revisar egresos y anticipos",
        cuando: "Una vez por semana.",
        pasos: [
          { que: "En Egresos, abre «Por revisar»: los pagos a proveedores de cada sede, cruzados con su factura.", ruta: "/modulos/egresos", pantalla: "Egresos" },
          { que: "En la sección «Anticipos a proveedores», mira los que dicen «Esperando su factura» o «Dos facturas pueden ser la suya», y oprime «Proponer los cruces listos» para cruzar el anticipo con la factura que llegó después.", ruta: "/modulos/egresos", pantalla: "Egresos" },
        ],
      },
      {
        titulo: "Revisar la conciliación bancaria",
        cuando: "Una vez por semana.",
        pasos: [
          { que: "En Conciliación bancaria, abre «Por revisar»: el extracto del banco con el estado de cada línea («Cruzó la plataforma», «La concilia World Office» o «Sin cruzar») y los gastos bancarios contra lo que causó World Office.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
          { que: "Mira el cierre de caja de cada sede y las liquidaciones de los datáfonos contra las ventas con tarjeta. Lo que no cruza queda en «Necesita atención» con la diferencia.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
          { que: "Oprime «Revisar en World Office lo que ya recibió»: si alguien cambió o borró algo a mano allá, aparece como «Cambiado en World Office».", ruta: "/salida", pantalla: "Por enviar a World Office" },
        ],
      },
      {
        titulo: "Inventarios y la sugerencia de compra",
        cuando: "Una vez por semana.",
        pasos: [
          { que: "En Inventarios, mira el conteo de cada sede contra las ventas y las entradas. Filtra por clase: «Materia prima», «Aseo» o «Empaques». Lo que cae dentro de la tolerancia queda como un solo ajuste agrupado por revisar.", ruta: "/modulos/inventarios", pantalla: "Inventarios" },
          { que: "Un sobrante no se envía: va a «Por digitar en World Office». Oprime «Descargar la entrada de almacén», digítala en World Office y oprime «Ya lo digité en World Office».", ruta: "/salida", pantalla: "Por enviar a World Office" },
          { que: "Calcula la sugerencia de compra de la semana, por sede y con su proveedor. La sede la ve en «Mi sede» como «Lo que te toca pedir esta semana».", ruta: "/modulos/planeacion", pantalla: "Planeación de compras" },
        ],
      },
    ],
    cadaMes: [
      {
        titulo: "La tarjeta de crédito y los créditos bancarios",
        cuando: "Cuando llega el extracto de la tarjeta y la cuota de cada crédito.",
        pasos: [
          { que: "En Conciliación bancaria, «Fuentes», carga el extracto de la tarjeta de crédito de la empresa. El reporte «Tarjeta de crédito» sale en «Por revisar», con cada compra contra su factura.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
          { que: "Para un crédito bancario nuevo, toca «Créditos bancarios» en «Por revisar» y abre «Dar de alta un crédito», y después carga su tabla de amortización en «Fuentes». Cada cuota se compara con el banco y se separa en capital e intereses.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
        ],
      },
      {
        titulo: "Liquidar y validar la nómina",
        cuando: "Antes del cierre, después del 25, cuando las sedes reportaron sus novedades.",
        pasos: [
          { que: "En Nómina, toca cada novedad que reportó la sede (horas extra, recargos, dominicales y festivos, incapacidades) y decide en su panel: «Incluir», «Preguntarle a la sede» o «Descartar».", ruta: "/modulos/nomina", pantalla: "Nómina" },
          { que: "En el mes que tocan, lee «Prestaciones»: una fila por la prima, las cesantías y sus intereses, con lo que falta o sobra; tócala para ver la cuenta de cada persona. Oprime «Validar y pasar a la dueña».", ruta: "/modulos/nomina", pantalla: "Nómina" },
          { que: "Toca «Seguridad social»: carga la planilla de cada sede con «Cargar la planilla» y mira si la fila dice «Cuadra». Si el pago de la planilla llegó al correo, se lee con «Leer el buzón» en Compras.", ruta: "/modulos/nomina", pantalla: "Nómina" },
          { que: "Valida la nómina de cada sede. Después la dueña la autoriza: son dos pasos y dos personas. Lleva el aviso «Cálculo sin validar por un contador».", ruta: "/modulos/nomina", pantalla: "Nómina" },
        ],
      },
      {
        titulo: "Calcular los impuestos",
        cuando: "Al cierre, cuando Compras, Egresos y Conciliación bancaria están procesados.",
        pasos: [
          { que: "Exporta de World Office el auxiliar por cuenta del mes.", enWorldOffice: true },
          { que: "En Impuestos, «Fuentes», toca «Auxiliar por cuenta de World Office» y súbelo con «Cargar el auxiliar».", ruta: "/modulos/impuestos", pantalla: "Impuestos" },
          { que: "Calcula Impuestos: causa el ICA de cada sede, con avisos y tableros si la sede tiene aviso, y la retención de ICA practicada a proveedores.", ruta: "/modulos/impuestos", pantalla: "Impuestos" },
          { que: "Abre «Impuestos de la empresa»: arriba, cuántas diferencias hay contra World Office; cada bloque (retención en la fuente, retención de ICA, impuesto al consumo y «Diferencias de toda la empresa») dice su cifra y su diferencia, y al tocarlo, lo calculado contra lo que tiene World Office y las compras que explican cada diferencia.", ruta: "/modulos/impuestos", pantalla: "Impuestos" },
          { que: "Si una sede queda en un municipio sin tarifa, agrégala en Parámetros con su fecha de inicio y su norma, y calcula otra vez.", ruta: "/parametros", pantalla: "Parámetros" },
        ],
      },
      {
        titulo: "Cerrar el mes de cada sede",
        cuando: "En los primeros días del mes siguiente.",
        pasos: [
          { que: "En «Cierre por sede», abre la tarjeta de la sede. Cuando sus siete partes están listas, oprime al pie «Cerrar …» con el mes y la sede. Mientras falte una, el botón está inactivo y dice cuántas faltan.", ruta: "/cierre", pantalla: "Cierre por sede" },
          { que: "Revisa «Fuera de la plataforma», al pie de la misma tarjeta: lo que se hace en World Office, como bloquear el periodo.", ruta: "/cierre", pantalla: "Cierre por sede" },
          { que: "Bloquea el periodo en World Office.", enWorldOffice: true },
          { que: "Si hay que corregir algo de un mes cerrado, oprime «Reabrir…» al pie de la tarjeta de la sede y escribe el motivo. La dueña recibe el aviso.", ruta: "/cierre", pantalla: "Cierre por sede" },
        ],
      },
      {
        titulo: "Traer los años del escritorio",
        cuando: "Una vez, al empezar, y cuando haga falta consultar.",
        pasos: [
          { que: "Exporta del World Office de escritorio el movimiento, los saldos al corte y las partidas abiertas, y de la nube los saldos iniciales.", enWorldOffice: true },
          { que: "En Migración, sube cada archivo con «Cargar al histórico». Lo cargado solo se consulta; cargarlo dos veces no lo repite.", ruta: "/migracion", pantalla: "Migración" },
          { que: "Lee el «Cuadre»: los saldos del escritorio contra los iniciales de la nube por cuenta y tercero. Cada diferencia dice su razón y qué hacer.", ruta: "/migracion", pantalla: "Migración" },
        ],
      },
    ],
    siAlgoNoCuadra: [
      { si: "Un documento trae una cuenta o un valor que no esperabas", haz: "Ábrelo: arriba, cada valor dice de dónde salió. Corrígelo con «Cambiar», junto a la cuenta o al centro de costo, y, si se repite, guárdalo como regla.", pregunta: "A la auxiliar, si fue ella quien lo aprobó; en «Comentarios» del documento." },
      { si: "Un documento ya está en World Office y tiene un error", haz: "Ábrelo, toca Más y usa «Corregir con un reverso…», con el motivo. El reverso pasa por revisión y sale como cualquier otro.", pregunta: "Lo resuelves tú." },
      { si: "Un impuesto calculado no coincide con World Office", haz: "En «Impuestos de la empresa», abre la diferencia: dice qué compras la explican. Corrige en World Office lo que esté mal allá y calcula otra vez.", pregunta: "A quien implementó la plataforma, si la tarifa parece mal: ninguna tarifa fue revisada por un contador externo." },
      { si: "La planilla de seguridad social no cuadra con la nómina", haz: "En «Seguridad social», cada sede dice qué persona difiere y en qué subsistema (salud, pensión, riesgos…), con lo que dice la planilla y lo que calculó la nómina. Revisa la novedad o la planilla.", pregunta: "Al operador de la planilla o a la sede, según dónde esté el error." },
      { si: "World Office devuelve un documento y el mensaje no alcanza", haz: "En el documento están lo que se envió y lo que respondió World Office.", pregunta: "A quien implementó la plataforma, con el mensaje tal como salió." },
    ],
    avisos: [
      "Ninguna cuenta, tarifa ni cálculo de esta versión fue revisado por un contador externo: revisa antes de confiar.",
    ],
    tenPresente: [
      "Un valor de parámetro no se edita ni se borra: se agrega otro con su fecha de inicio.",
      "World Office procesa 100 documentos al mes: la plataforma lleva la cuenta y te dice cuántos quedan.",
    ],
  },

  auxiliar: {
    titulo: "Manual del auxiliar contable",
    paraQuien: "para Natalia Restrepo, la auxiliar contable",
    queHace: {
      resumen: "Trabajas la bandeja de cada día: lees lo que World Office causó y lo que llegó al correo, revisas, corriges y apruebas las compras, los soportes en papel, las ventas y la caja, los egresos y los datáfonos de todas las sedes, y envías lo aprobado. El contador atiende lo difícil y cierra el mes; la dueña autoriza.",
      puntos: [
        "Empiezas cada día en «Tu día»: cinco pasos en orden.",
        "Apruebas en lote lo que coincide con su regla y revisas uno por uno lo distinto.",
        "Atiendes lo que mandan las sedes en «De las sedes»: recibos en papel, lo que llegó distinto y sus cajas.",
        "Cargas el extracto de la tarjeta de crédito de la empresa y revisas los egresos con sus anticipos.",
        "No cierras el mes, no validas la nómina y no propones qué se aprueba solo: eso es del contador.",
      ],
    },
    primerDia: [
      { que: "Entra con tu correo y tu contraseña en «Ingresar». Si la olvidas, pídele a la dueña un enlace nuevo.", ruta: "/tu-dia", pantalla: "Tu día" },
      { que: "Lee «Tu día»: leer lo nuevo, aprobar lo que coincide, revisar lo distinto, lo que mandan las sedes y enviar a World Office.", ruta: "/tu-dia", pantalla: "Tu día" },
      { que: "Abre la bandeja. Aprueba un grupo con «Aprobar las N» y mira el aviso de abajo: durante 5 segundos puedes oprimir «Deshacer».", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Abre un documento: arriba, la cuenta, el centro de costo, la sede y el total dicen de dónde salieron.", ruta: "/bandeja", pantalla: "Bandeja" },
      { que: "Abre «De las sedes»: lo que subieron y confirmaron las sedes, y lo que les devolviste.", ruta: "/de-las-sedes", pantalla: "De las sedes" },
    ],
    cadaSemana: [
      {
        titulo: "Leer y aprobar lo del día",
        cuando: "Cada día, en la mañana.",
        pasos: [
          { que: "En Compras, «Fuentes», oprime «Leer de World Office y procesar»; después toca «Buzón de recepción» y oprime «Leer el buzón». Una factura que llegó al correo y que World Office no causó en 3 días sale como «No llegó a World Office»: hay que reprocesarla allá.", ruta: "/modulos/compras", pantalla: "Compras" },
          { que: "En la bandeja, aprueba en lote lo que coincide con su regla. Con el teclado: J y K para moverte, X para marcar, A para aprobar.", ruta: "/bandeja", pantalla: "Bandeja" },
          { que: "Abre uno por uno lo distinto. Lo que diga «Sugerido» se revisa antes de aprobar: la marca no se quita. Si corriges la cuenta con «Cambiar», el documento te ofrece guardarlo como regla.", ruta: "/bandeja", pantalla: "Bandeja" },
          { que: "En «De las sedes», revisa los recibos y cuentas de cobro en papel (con su foto), lo que llegó distinto y las cajas. Completa lo que la sede no supo o devuélveselo con una nota.", ruta: "/de-las-sedes", pantalla: "De las sedes" },
          { que: "Envía lo aprobado desde «Por enviar a World Office» y revisa lo que World Office devolvió: el motivo viene en una frase.", ruta: "/salida", pantalla: "Por enviar a World Office" },
        ],
      },
      {
        titulo: "La caja y los datáfonos",
        cuando: "Cada día la caja; cada semana los datáfonos.",
        pasos: [
          { que: "En Conciliación bancaria, mira el cierre de caja de ayer de cada sede: lo que contó la sede contra lo que vendió en efectivo. Si no cuadra, sale en «Necesita atención» con la diferencia.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
          { que: "Cruza la liquidación de cada datáfono con las ventas con tarjeta de la sede. Los gastos bancarios los concilia World Office; aquí ves si coinciden.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
        ],
      },
      {
        titulo: "Egresos y anticipos",
        cuando: "Una vez por semana.",
        pasos: [
          { que: "Procesa los egresos de la semana: los pagos a proveedores de cada sede, cada uno con su factura.", ruta: "/modulos/egresos", pantalla: "Egresos" },
          { que: "Un pago sin factura puede ser un anticipo: queda «Esperando su factura». Cuando la factura llega, oprime «Proponer los cruces listos».", ruta: "/modulos/egresos", pantalla: "Egresos" },
        ],
      },
      {
        titulo: "Inventarios",
        cuando: "Una vez por semana, cuando las sedes cargan su conteo.",
        pasos: [
          { que: "Procesa Inventarios con el conteo, las ventas y las entradas de cada sede. El aseo y los empaques se cuentan como la materia prima; filtra por clase si necesitas.", ruta: "/modulos/inventarios", pantalla: "Inventarios" },
          { que: "Lo que cae dentro de la tolerancia queda como un ajuste agrupado por revisar; lo que no, necesita atención y lo ve el contador.", ruta: "/modulos/inventarios", pantalla: "Inventarios" },
        ],
      },
    ],
    cadaMes: [
      {
        titulo: "La tarjeta de crédito de la empresa",
        cuando: "Cuando llega el extracto de la tarjeta.",
        pasos: [
          { que: "En Conciliación bancaria, «Fuentes», carga el extracto de la tarjeta de crédito (toda la empresa).", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
          { que: "En «Por revisar», el reporte «Tarjeta de crédito» trae cada compra con su factura. Lo que no tiene factura queda en «Necesita atención».", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
        ],
      },
      {
        titulo: "Dejar el mes listo para cerrar",
        cuando: "En los últimos días del mes.",
        pasos: [
          { que: "Deja la bandeja vacía: nada por revisar, nada devuelto sin corregir y nada por enviar.", ruta: "/bandeja", pantalla: "Bandeja" },
          { que: "Calcula Impuestos cuando Compras, Egresos y Conciliación bancaria estén procesados. Va sin validar por un contador.", ruta: "/modulos/impuestos", pantalla: "Impuestos" },
          { que: "Lee la bitácora si necesitas saber quién aprobó o corrigió algo.", ruta: "/bitacora", pantalla: "Bitácora" },
        ],
      },
    ],
    siAlgoNoCuadra: [
      { si: "La caja de una sede no cuadra", haz: "Abre la caja en «De las sedes»: ves los dos conteos si la sede contó otra vez. Pregúntale a la sede en el documento.", pregunta: "Al colaborador de esa sede, en «Comentarios»." },
      { si: "Un recibo en papel no se ve o le falta un dato", haz: "Complétalo tú si puedes, o devuélveselo a la sede con el motivo: le sale primero en «Mi sede».", pregunta: "Al colaborador de esa sede." },
      { si: "Algo no tiene cómo resolverse en la bandeja, o una tarifa parece mal", haz: "Déjalo en «Necesita atención» con una nota: lo ve el contador en su inicio.", pregunta: "Al contador, en «Comentarios» del documento." },
      { si: "Necesitas un permiso, por ejemplo sobre la nómina", haz: "No hay cómo dártelo tú.", pregunta: "A la dueña: solo ella da accesos." },
    ],
    avisos: [
      "Ninguna cuenta, tarifa ni cálculo de esta versión fue revisado por un contador externo: revisa antes de confiar.",
    ],
    tenPresente: [
      "La nómina no la ves, salvo que la dueña te dé ese permiso.",
    ],
  },

  colaborador: {
    titulo: "Manual de la sede",
    paraQuien: "para quien atiende una sede (por ejemplo, Brayan Giraldo en Cable)",
    queHace: {
      resumen: "Cuadras la caja de cada día, confirmas lo que llega de cada pedido, subes los recibos en papel, cuentas el inventario y reportas las novedades de nómina de tu sede. Todo desde el teléfono, en «Mi sede». Las facturas electrónicas de compra no se cargan: World Office las recibe de la DIAN.",
      puntos: [
        "«Te falta hoy» es tu lista corta, con lo más urgente arriba.",
        "Solo ves lo de tu sede. No ves salarios.",
        "Tú cargas; revisar y aprobar es de la auxiliar contable y del contador.",
        "Lo que te toca pedir esta semana lo ves en «Mi sede», con su proveedor.",
      ],
    },
    primerDia: [
      { que: "Abre el enlace que te mandó la dueña, crea tu contraseña y oprime «Crear mi contraseña y entrar». La próxima vez entras con tu correo y esa contraseña.", ruta: "/mi-sede", pantalla: "Mi sede" },
      { que: "Lee «Te falta hoy»: lo más urgente arriba. Debajo, plegado, «Lo que mandaste hace poco» dice quién lo tiene ahora.", ruta: "/mi-sede", pantalla: "Mi sede" },
      { que: "Prueba «Cuadrar»: cuenta el efectivo de ayer, escribe cuánto hay y guarda. Te dice si cuadra o cuánto falta o sobra.", ruta: "/mi-sede/caja", pantalla: "Cuadrar la caja" },
      { que: "Abre «Lo que cargaste» y mira lo que ya subiste, con su estado.", ruta: "/mi-sede/cargaste", pantalla: "Lo que cargaste" },
    ],
    cadaSemana: [
      {
        titulo: "Cuadrar la caja",
        cuando: "Cada día, con la caja de ayer.",
        pasos: [
          { que: "En «Mi sede», oprime «Cuadrar». Si se te atrasaron varios días, salen todos en la misma pantalla.", ruta: "/mi-sede", pantalla: "Mi sede" },
          { que: "Cuenta el efectivo y escribe cuánto hay. Al guardar te dice si cuadra. Si no, puedes contar otra vez: el último conteo es el que vale y la auxiliar ve los dos.", ruta: "/mi-sede/caja", pantalla: "Cuadrar la caja" },
        ],
      },
      {
        titulo: "Recibir un pedido",
        cuando: "Cada vez que llega mercancía.",
        pasos: [
          { que: "En «Mi sede», busca la compra que llegó y oprime «Llegó todo», en un toque.", ruta: "/mi-sede", pantalla: "Mi sede" },
          { que: "Si llegó algo de menos o de más, oprime «Llegó distinto», escribe lo que de verdad llegó de cada cosa y, en «Contar qué pasó», una nota. Tienes 5 segundos para deshacerlo.", ruta: "/mi-sede", pantalla: "Mi sede" },
        ],
      },
      {
        titulo: "Subir un recibo o una factura en papel",
        cuando: "Cada vez que pagas algo con un recibo, una cuenta de cobro o la caja menor.",
        pasos: [
          { que: "En «Mi sede», oprime «Subir un recibo o una factura en papel».", ruta: "/mi-sede", pantalla: "Mi sede" },
          { que: "Toma la foto del recibo y responde las tres preguntas. Lo que no sepas lo completa la auxiliar.", ruta: "/mi-sede/subir", pantalla: "Subir un soporte" },
          { que: "Si te lo devuelven o te preguntan algo, sale primero en «Te falta hoy», con quién fue. «Completarlo» o «Responder» lo resuelve ahí mismo.", ruta: "/mi-sede", pantalla: "Mi sede" },
        ],
      },
      {
        titulo: "Contar el inventario y hacer el pedido",
        cuando: "Una vez por semana.",
        pasos: [
          { que: "En «Mi sede», oprime «Contar» (está en «Con plazo» mientras no venza). Cuenta la materia prima, el aseo y los empaques (cada grupo se abre al tocarlo) y oprime «Guardar el conteo».", ruta: "/mi-sede/conteo", pantalla: "Conteo de inventario" },
          { que: "Lee «Lo que te toca pedir esta semana»: lo que sugiere la plataforma, por proveedor. Ábrelo, toca un proveedor, oprime «Copiar el pedido» y mándaselo. Es una sugerencia: tú decides.", ruta: "/mi-sede", pantalla: "Mi sede" },
        ],
      },
    ],
    cadaMes: [
      {
        titulo: "Reportar las novedades de nómina",
        cuando: "Antes del 25 de cada mes.",
        pasos: [
          { que: "En «Mi sede», abre «Con plazo» y oprime «Reportar», o abre «Novedades de nómina».", ruta: "/mi-sede", pantalla: "Mi sede" },
          { que: "Elige quién y qué: horas extra, recargo nocturno, recargo dominical o festivo, incapacidad, ausencia o permiso, o vacaciones. Para horas extra y el dominical, di «¿De día o de noche?». En una incapacidad no escribas el diagnóstico.", ruta: "/mi-sede/novedades", pantalla: "Novedades de nómina" },
          { que: "Oprime «Mandársela al contador». Si te pregunta algo, sale en «Te falta hoy».", ruta: "/mi-sede/novedades", pantalla: "Novedades de nómina" },
        ],
      },
      {
        titulo: "Cerrar el mes de tu sede",
        cuando: "El último día del mes.",
        pasos: [
          { que: "Carga la liquidación de los datáfonos del mes. Tiene fecha de corte: después de ese día la sede aparece atrasada.", ruta: "/modulos/conciliacion", pantalla: "Conciliación bancaria" },
          { que: "Haz el conteo de fin de mes con «Contar» y guárdalo el mismo día.", ruta: "/mi-sede/conteo", pantalla: "Conteo de inventario" },
          { que: "Revisa que en «Te falta hoy» no quede nada «Atrasado» antes de que el contador cierre el mes.", ruta: "/mi-sede", pantalla: "Mi sede" },
        ],
      },
    ],
    siAlgoNoCuadra: [
      { si: "La caja no cuadra", haz: "Cuenta otra vez y guarda: el último conteo es el que vale. Si sigue sin cuadrar, déjalo así: la auxiliar ve la diferencia.", pregunta: "A la auxiliar contable, que te escribe en «Te falta hoy» si necesita algo." },
      { si: "Llegó un pedido distinto a lo que pediste", haz: "Oprime «Llegó distinto» y escribe lo que de verdad llegó, con una nota.", pregunta: "A la auxiliar contable, si no sabes qué poner." },
      { si: "Un archivo sale en rojo o no entra", haz: "Lee lo que dice en «Te falta hoy»: casi siempre es cargarlo otra vez.", pregunta: "Al contador, con el mensaje que salió en la pantalla." },
      { si: "Cargaste algo equivocado", haz: "Avisa cuanto antes, para que no lo aprueben, y carga el correcto.", pregunta: "Al contador." },
      { si: "No puedes entrar o no ves algo que necesitas", haz: "Pide un enlace nuevo para entrar.", pregunta: "A la dueña: solo ella da accesos." },
    ],
    avisos: [],
    tenPresente: [
      "Lo que cargas no va a World Office hasta que alguien lo apruebe.",
      "Los datos son de prueba: una empresa inventada, con octubre de 2026.",
    ],
  },
};

// Las palabras que usa la pantalla, las mismas para todos los roles.
export const ESTADOS_EN_PALABRAS: { palabra: string; significa: string; donde: string }[] = [
  { palabra: "Por revisar", significa: "La plataforma armó el documento a partir de un archivo y espera a que el contador lo apruebe, lo corrija o lo descarte.", donde: "Bandeja y cada módulo" },
  { palabra: "Sugerido", significa: "Ninguna regla cubría un renglón, y la plataforma eligió su cuenta y su centro de costo entre los del catálogo: con lo que personas ya aprobaron para uno igual o parecido, o, si la empresa activó el modelo de lenguaje, con él. No fija ningún monto. La marca no se quita al aprobar, y un documento así nunca se aprueba solo.", donde: "Bandeja y el documento" },
  { palabra: "Se aprobó solo", significa: "Nadie lo revisó: salió de una regla que ya se había aprobado a mano varias veces, de un proveedor conocido y por debajo del tope que la dueña activó. El documento dice bajo qué condición.", donde: "El documento, el cierre por sede y Se aprueba solo" },
  { palabra: "Necesita atención", significa: "La plataforma no supo qué hacer con algo y lo dice: por qué quedó ahí y qué sigue. No detiene lo demás.", donde: "Cada módulo" },
  { palabra: "Por enviar a World Office", significa: "Ya está aprobado y falta enviarlo. Ahí se ve exactamente lo que va a salir.", donde: "Por enviar a World Office" },
  { palabra: "En World Office", significa: "World Office lo recibió y devolvió su número. Ya no se edita aquí.", donde: "El documento" },
  { palabra: "Devuelto por World Office", significa: "World Office no lo aceptó. Vuelve a la bandeja con el motivo en una frase y lo que hay que corregir.", donde: "Bandeja" },
  { palabra: "Sin confirmar", significa: "Se envió y no llegó respuesta. No se sabe si World Office lo recibió. Antes de reintentar, la plataforma le pregunta si ya lo tiene: si lo tiene, queda en World Office sin enviarlo otra vez; si no, sale otra vez con el mismo número. No se duplica.", donde: "Bandeja y Por enviar a World Office" },
  { palabra: "World Office no responde", significa: "Se preguntó varias veces, cada vez esperando más, y World Office no contestó. La plataforma deja de insistir hasta que alguien lo revise.", donde: "Necesita atención, en el módulo del documento" },
  { palabra: "Cambiado en World Office", significa: "Un documento que World Office ya tenía fue cambiado o borrado a mano allá. La plataforma conserva lo que envió y lo avisa para que alguien lo revise.", donde: "Necesita atención, en el módulo del documento" },
  { palabra: "Reversado", significa: "Estaba en World Office y se corrigió con un documento de reverso: las mismas líneas con el débito y el crédito cambiados, que pasa por revisión y sale como cualquier otro.", donde: "El documento y Por enviar a World Office" },
  { palabra: "Al día", significa: "A esa sede no le falta nada en ese módulo: ni cargar, ni revisar, ni atender.", donde: "Cierre por sede" },
  { palabra: "Con pendientes", significa: "Hay algo por cargar, revisar o atender, y todavía está en plazo.", donde: "Cierre por sede" },
  { palabra: "Atrasado", significa: "Falta cargar algo y ya pasó su fecha de corte. Al lado dice cuántos días lleva.", donde: "Cierre por sede y Mi sede" },
  { palabra: "Cerrado", significa: "El contador cerró el mes de ese módulo en esa sede. Un mes cerrado no recibe más documentos.", donde: "Cierre por sede" },
];
