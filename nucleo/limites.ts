// Límites declarados de la versión 1 (docs/prd.md, «Límites declarados»; docs/estado.md, «Límites para declarar
// en /limites»). Lo que /limites muestra a los tres roles, con las palabras de la pantalla. Texto fijo.
import { NOMBRE_MODULO, type ClaveModulo, type Rol } from "./permisos";

export interface LimiteDeModulo {
  modulo: ClaveModulo;
  siHace: string[];
  noHace: string[];
}

export type EstadoDeLoQueSabemos = "Verificado en la especificación" | "Verificado en la documentación pública" | "Inferido" | "Supuesto" | "Contradictorio" | "Desconocido";

export interface LoQueSabemos {
  tema: string;
  loQueSabemos: string;
  estado: EstadoDeLoQueSabemos;
}

// R28: lo que todavía no existe y ya tiene su bloque en la versión 3 (docs/v3.md). Cada bloque quita su línea al
// construirlo.
export interface Pendiente {
  modulo: ClaveModulo;
  texto: string;
  bloque: string;
}

// R47 (D142, Alejo, 27/11/2026): lo que todavía no existe dice en pantalla solo esto; el código del bloque va en el
// atributo `data-bloque` del elemento, no en el texto visible.
export const TEXTO_PENDIENTE = "Llega en una próxima versión.";

// R41.5: sale de /limites cuando la tarjeta del buzón ya dice «Se lee sola» (una lectura sola reciente, anotada).
// D157: la lectura diaria se activa con un buzón real. #63: el código no va en pantalla.
export const LINEA_BUZON_A_MANO = "El buzón se lee a mano hasta que se active la lectura diaria.";

export const LIMITES: { modulos: LimiteDeModulo[]; pendientes: Pendiente[]; worldOffice: LoQueSabemos[]; supuestos: string[]; fueraDelCierre: string[] } = {
  // R8 (decisión 0005, i): lo que no entra en el cierre por sede ni en la plataforma. Lo hace el contador en World
  // Office o fuera de él.
  fueraDelCierre: [
    "La planilla de seguridad social (PILA) se liquida y se paga con el operador de PILA. La nómina se liquida y se valida aquí, y en Nómina, «Seguridad social», se cruza la planilla contra lo que calculó la nómina.",
    "Los ajustes de cierre que no son de la nómina (depreciación, diferidos y otras provisiones): van en World Office. Las provisiones de prestaciones sociales (cesantías, intereses, prima y vacaciones) sí las causa la nómina de cada sede, cada mes.",
    "El balance de prueba y el bloqueo del periodo en World Office: cerrar una sede aquí no bloquea el mes allá.",
    "La exógena, la renta y las declaraciones de impuestos. «Impuestos de la empresa» muestra cifras del mes; no declara ni calcula vencimientos.",
    "Los eventos RADIAN (acuse, recibo del bien y aceptación) los emite World Office. Aquí la sede solo confirma lo que llegó.",
    "Causar las facturas electrónicas de compra: las causa World Office desde la DIAN. Aquí se leen, se asignan a su sede y se corrigen.",
    "Conciliar el extracto bancario y causar sus gastos: World Office causa y concilia; la plataforma controla que esté bien. Aquí se cruzan los datáfonos con las ventas, y se ve cada línea del extracto y los gastos bancarios contra lo que causó World Office.",
    "Más de 100 documentos al mes por la API de World Office: lo que pase del cupo queda por enviar, con un archivo para digitarlo a mano.",
  ],
  modulos: [
    {
      modulo: "compras",
      siHace: [
        "Lee de World Office las facturas de compra que ya causó desde la DIAN y les asigna sede, centro de costo y bodega: por una regla de sede, por el centro de costo que trae World Office o por lo que personas aprobaron antes. Lee también las notas crédito de compra, con un aviso: World Office no causa notas crédito desde la DIAN, así que llegan digitadas.",
        "Avisa de la compra sin sede, el proveedor que World Office creó solo, la factura repetida, el producto que se contabiliza en otra cuenta que la regla, el precio o la cantidad fuera de tolerancia y el total que no cuadra con sus renglones.",
        "Aprobar una compra que World Office trajo bien no escribe nada allá; solo la que cambia de sede sale como corrección, y gasta cupo.",
        "Un renglón sin cuenta conocida llega con la cuenta que sugiere el historial de lo aprobado (o el modelo de lenguaje, si la empresa lo activó con su llave), marcado «Sugerido»; una persona lo revisa. Sin candidato, queda sin regla.",
        "La corrección del contador se puede guardar como regla.",
        "Recibo del bien: la sede confirma en «Mi sede» lo que llegó de cada compra («Llegó todo» o «Llegó distinto», con la cantidad por renglón). Una compra a crédito sin recibo a los 3 días necesita atención; lo que llegó distinto a lo facturado, también.",
        "Lo que no es factura electrónica (recibos, cuentas de cobro, servicios públicos, caja menor), desde el buzón o una foto en «Mi sede»: lo propone como documento soporte por proveedor y semana, o como nota de contabilidad por sede y semana, y lo envía a World Office por la cola, con cupo.",
        "Buzón de recepción: lee el correo de recepción de la empresa, guarda cada correo una vez y lo clasifica (factura electrónica, soporte sin factura electrónica, planilla de seguridad social u otro). La factura del buzón que World Office no causó a los 3 días queda «No llegó a World Office»; se cierra sola cuando aparece. El correo del operador de seguridad social no es un soporte: de él solo queda si es la confirmación o el pago, el número de la planilla y la fecha, y en Nómina, «Seguridad social», avisa que llegó. Se lee cuando alguien oprime «Leer el buzón» o, desde que se active la lectura diaria, cada día a las 6:00 a. m.; la tarjeta dice cómo se leyó la última vez.",
      ],
      noHace: [
        "Crear en World Office una compra con factura electrónica: las causa World Office. Aquí solo se escriben el documento soporte, la nota de contabilidad de los soportes y las correcciones.",
        "Ver ni manejar los eventos RADIAN ante la DIAN (acuse, recibo del bien, aceptación): los maneja World Office, y su API no los expone. La plataforma solo sabe si la sede confirmó lo que llegó.",
        "Crear la nota crédito cuando algo llegó distinto: World Office no causa notas crédito desde la DIAN; la digita el contador en World Office.",
        "Leer «Error al crear» ni los eventos RADIAN: la API de World Office no los expone. Lo que no llegó se ve por el cruce con el buzón, no por World Office.",
        "Distinguir la compra que World Office creó desde la DIAN y dejó sin contabilizar («Documento creado», a la espera de que alguien la revise allá): se lee como las demás.",
        "Leer el informe «Comparación Documentos DIAN vs Contabilidad» de World Office, que se exporta a Excel: lo que falta por causar se ve por el cruce con el buzón.",
        "Causar la factura electrónica que llega al buzón: la causa World Office; aquí solo sirve para ver lo que no llegó. Solo se probó contra un buzón simulado, no contra el correo real.",
        "Cambiar en World Office la cuenta de una compra: allá la cuenta sale del producto. Si la regla dice otra, la compra queda en «Necesita atención».",
        LINEA_BUZON_A_MANO,
      ],
    },
    {
      modulo: "egresos",
      siHace: [
        "Cruza cada pago contra sus facturas, también contra las facturas abiertas que dejó la migración.",
        "Marca el anticipo y el pago sin factura.",
        "No propone pagarle al proveedor una factura que ya pagó la tarjeta de crédito de la empresa: la marca «Pagada con la tarjeta».",
        "Cruza el anticipo pagado a un proveedor con su factura cuando llega, con el saldo que queda: si el anticipo es mayor, su resto sigue abierto; si es menor, la factura queda con su saldo por pagar. El cruce sale a World Office como una nota de contabilidad, aprobada y con cupo.",
        "Antes de proponer un pago, lee los comprobantes de egreso que World Office ya tiene en el mes: si uno es del mismo proveedor, por el mismo valor y de fecha cercana, no lo propone otra vez y lo muestra «Ya está en World Office».",
      ],
      noHace: [
        "World Office no recibe por la API a qué factura se cruza el anticipo: el asiento no lleva documento cruce. Si su cartera por documento lo pide, el contador lo cruza allá con los datos que deja la plataforma (la factura y el comprobante del anticipo).",
        "Si el anticipo no nombra su factura y dos del mismo proveedor pueden ser la suya, no escoge: queda en «Necesita atención».",
        "Un abono parcial no se arma solo.",
        "El cruce por valor no mira una ventana de días, y el pago y la factura deben ser de la misma sede.",
        "Una factura reversada todavía puede cruzar con un pago posterior.",
      ],
    },
    {
      modulo: "nomina",
      siHace: [
        "Salario, auxilio de transporte, horas extras, recargos, aportes y provisiones de prestaciones, por sede, con el desprendible de cada empleado.",
        "Paga las horas extra y los recargos de domingo o festivo con el porcentaje que regía ese día (el recargo dominical sube cada 1 de julio hasta el 100 % en 2027), y la explicación de cada valor dice qué porcentaje y por qué.",
        "La sede dice en «Mi sede» si las horas fueron de día o de noche; si fue domingo o festivo lo sabe la plataforma por la fecha, con el calendario de festivos de cada año, y la novedad dice cómo se va a pagar.",
        "Liquida la prima de junio y diciembre, los intereses sobre las cesantías en enero y las cesantías del año en febrero, por persona y contra lo provisionado cada mes: la base es el promedio del periodo (sueldo, extras y auxilio de transporte para quien lo recibe), y la diferencia va al gasto. Propone un documento por sede, del débito a la provisión al crédito de la cuenta por pagar; el pago lo hace tesorería.",
        "Pide dos pasos: el contador la valida y la dueña la autoriza. También el documento de las prestaciones.",
        "Cruza la planilla PILA que liquidó el operador, persona por persona y subsistema por subsistema (pensión, salud, riesgos laborales, caja, SENA e ICBF), contra lo que calculó la nómina, con el redondeo de la PILA (el IBC al peso superior y cada aporte al múltiplo de 100 superior). Cada diferencia dice su razón probable (IBC, días, persona que falta o sobra, tarifa de riesgo o la exoneración de quien gana 10 salarios mínimos o más) y qué hacer. La planilla la ven y la cargan solo la dueña y el contador.",
      ],
      noHace: [
        "Las vacaciones disfrutadas y la liquidación por retiro: solo se provisionan las vacaciones, y quien se retira se liquida en World Office.",
        "Las cesantías se liquidan con el promedio del año aunque el salario no haya cambiado en los últimos tres meses. Los meses que la plataforma no tiene (antes de septiembre de 2025) cuentan como trabajados, sin lo que se provisionó entonces, y la liquidación lo avisa.",
        "No lee la hora de entrada y de salida: la sede dice si las horas fueron de día o de noche. Un año sin calendario de festivos se liquida solo con los domingos, y la nómina lo avisa.",
        "Incapacidades, licencias, liquidación definitiva, salario integral, aprendices ni transmisión a la DIAN.",
        "Tiempo parcial, retención en la fuente por salarios, fondo de solidaridad, embargos ni libranzas.",
        "A World Office va un comprobante por sede con totales, no el detalle por empleado.",
        // D159: el PDF del operador no se abre. #63: el código no va en pantalla.
        "La plataforma reconoce el pago de la planilla en el correo, pero todavía no abre el PDF del operador: la planilla se carga como archivo.",
        "No lee el archivo plano de posiciones fijas que entrega el operador de PILA: la planilla se carga en CSV con los campos del cruce. La razón de una diferencia es probable, no cierta.",
        "Cálculo sin validar por un contador.",
      ],
    },
    {
      modulo: "planeacion",
      siHace: [
        "Sugiere qué comprar por sede a partir de ventas, recetas e inventario. Es una herramienta de operación: está en el menú todo el mes.",
        "Dice a qué proveedor pedir cada producto: al proveedor de la última compra de ese producto en la sede (la que World Office causó cuenta aunque nadie la haya revisado: la sede sale de su bodega o su centro de costo) o, si la sede nunca lo compró, al habitual del catálogo. Agrupa por proveedor, con su total estimado.",
        "Lleva el aseo (por lo que se gastó en los meses anteriores) y los empaques (por los platos para llevar), además de la materia prima.",
        "La sede ve lo suyo en «Mi sede», en «Lo que te toca pedir esta semana», si tiene el permiso de ver Planeación en su sede; la de otra sede no la ve.",
        "«Copiar el pedido» deja el texto de cada proveedor listo para pegar en WhatsApp.",
      ],
      noHace: [
        "Es una sugerencia, no un pedido: no conoce pedidos en camino, temporadas ni promociones, y no guarda la historia de sugerencias.",
        "No envía el pedido ni lo registra en World Office: lo manda quien compra, por su cuenta.",
        "No es parte del cierre del mes: calcularla o no, no impide cerrar una sede.",
      ],
    },
    {
      modulo: "inventarios",
      siHace: [
        "Compara el conteo físico contra la existencia que da World Office en las sedes con World Office POS, y contra el consumo teórico por recetas en las demás; arma el ajuste dentro de la tolerancia.",
        "Avisa de la diferencia fuera de tolerancia y del plato vendido sin receta.",
        "Lleva el aseo y los empaques como inventario, cada uno con su clase: el empaque se gasta con los platos para llevar (los empaques de cada plato están en el catálogo) y se compara con el conteo; el aseo se mide por conteo, y lo que se gastó en el mes se compara con el promedio de los tres meses anteriores.",
        "La sede cuenta materia prima, aseo y empaques desde «Mi sede», en el teléfono.",
        "Lo que falta sale a World Office como una salida de almacén por sede y conteo, con un renglón por producto: gasta un documento del cupo, no uno por producto.",
      ],
      noHace: [
        "Los productos de aseo y empaques tienen que estar creados en World Office como productos de inventario, con su bodega. Esa configuración se hace en World Office y la plataforma no la cambia: si se llevan como gasto directo, el conteo queda solo como control.",
        "El sobrante no tiene ruta en la API de World Office. Se descarga y se digita como entrada de almacén en World Office; la plataforma lo da por hecho cuando World Office muestra la existencia o cuando quien aprueba inventarios oprime «Ya lo digité en World Office» (no escribe nada allá y queda en la bitácora). No gasta cupo.",
        "El consumo del aseo de un mes sin conteos anteriores no se compara con nada: se propone con un aviso.",
        "Un faltante fuera de tolerancia no se vuelve ajuste desde la pantalla.",
        "El costo promedio es el del catálogo; no se recalcula.",
        "Las cuentas del ajuste no las validó un contador.",
      ],
    },
    {
      modulo: "conciliacion",
      siHace: ["Arma el cierre de caja diario de cada sede con sus ventas (de World Office POS por la API, o del archivo de otro punto de venta) y el efectivo que cuenta la sede.", "Cruza cada liquidación de datáfono con las ventas con tarjeta del día y, si se carga el extracto, con su depósito, y la propone en una nota por sede y semana.", "Lee el extracto de la tarjeta de crédito de la empresa y cruza cada compra con la factura que World Office ya causó, por valor, fecha y comercio; la que no cruza queda «Sin factura», para pedirla o hacer un documento soporte.", "Propone la nota del mes de la tarjeta: cada compra cruzada pasa de deberse al proveedor a deberse a la tarjeta, y entran los intereses y la cuota de manejo, con su cuenta y su centro de costo. Sale a World Office aprobada y con cupo.", "Lleva cada crédito bancario dado de alta (banco, valor, tasa, plazo y fecha): propone la nota del desembolso, una sola vez, y la de la cuota de cada mes (capital a la obligación, intereses al gasto financiero y el total contra bancos), cada una cruzada con la línea del extracto que la abona o la debita.", "Recalcula la tabla de amortización del banco con cuota fija y la tasa del alta, y si el banco cobró distinto en más de $ 1 lo muestra en «Créditos» con su cálculo y lo deja por revisar para reclamarlo.", "World Office causa y concilia; la plataforma controla que esté bien: en «Extracto del banco», cada línea del extracto de la sede con su estado («Cruzó la plataforma», «La concilia World Office» o «Sin cruzar») y con qué cruzó, y los totales por estado, que suman el movimiento del extracto.", "En «Gastos bancarios», los gastos bancarios del extracto (cuota de manejo, comisiones y 4×1000) contra lo que causó World Office en el mes, leído por la API, con la diferencia y qué hacer: pedirle a World Office que lo concilie o corregirlo allá."],
      noHace: ["No causa los gastos bancarios del extracto (4×1000, comisiones, cuota de manejo) ni concilia por World Office: los causa y concilia World Office; aquí solo se comparan.", "«La concilia World Office» es lo que se lee por la API (los gastos que causó su conciliación y los egresos registrados allá); lo que World Office concilia por dentro y la API no expone queda «Sin cruzar».", "Los gastos bancarios se reconocen por la descripción del extracto (cuota de manejo, comisión, GMF o 4×1000); un banco que los nombre distinto no se reconoce todavía.", "El extracto no trae saldo: los totales cuadran con la suma de sus líneas, no con el saldo inicial y final.", "Escribir ventas en World Office, ni enviarle el cierre de caja: las ventas ya están allá.", "Turnos de caja ni pagos con dos formas en una venta: la API no los trae.", "Conexión en línea con los bancos.", "Más de un banco y una cuenta de bancos por empresa.", "Un depósito de datáfono debe ser exacto: una diferencia necesita atención.", "El pago de la tarjeta no va en su nota: lo trae el extracto del banco de la cuenta que la paga.", "El extracto de la tarjeta se lee en un formato propio (fecha, comercio, valor, cuotas y tipo), no en el archivo de un banco en particular.", "Las cuentas de la tarjeta, sus intereses y su cuota de manejo son de ejemplo y no las validó un contador.", "La tabla del banco se lee en un formato propio (cuota, fecha, valor de la cuota, capital, interés y saldo), no en el archivo de un banco en particular; solo cuota fija, sin periodos de gracia, abonos extraordinarios ni tasa variable.", "Una cuota sin su línea en el extracto no se propone; las cuotas de meses sin extracto cargado tampoco.", "Las cuentas del crédito (obligación financiera e intereses) son de ejemplo y no las validó un contador.", "El alta de un crédito no se corrige ni se borra desde la pantalla."],
    },
    {
      modulo: "impuestos",
      siHace: [
        "Causación mensual del ICA por sede con la tarifa de su municipio: es la única parte de impuestos en el cierre de cada sede.",
        "La causación suma avisos y tableros, al 15 % del ICA del mes, en la sede que tiene aviso, en una línea con su cálculo. La sede dice si tiene aviso al abrirse y se cambia en Sedes.",
        "Concilia la retención de ICA que la empresa practicó a sus proveedores, por municipio y mes: lo que World Office llevó a la cuenta de retención de ICA por pagar, según su auxiliar por cuenta, contra la tarifa del municipio de la sede que compró, con la diferencia de cada compra y el total a declarar.",
        "Cruza la retención en la fuente de las compras, por concepto (compras y servicios), contra lo que World Office contabilizó en las cuentas de retención, factura por factura, con la compra que explica cada diferencia.",
        "Cruza el impuesto al consumo que dicen las ventas del punto de venta, día por día y por sede, contra lo que World Office contabilizó en la cuenta del impuesto: ya no solo contra su tarifa.",
        "Lo contabilizado sale del auxiliar por cuenta que exporta World Office, que se carga en Impuestos (de toda la empresa); el cruce toma el último que se cargó para cada mes.",
        "Impuestos de la empresa: la retención en la fuente del mes, la retención de ICA practicada a proveedores y, aparte, la que le practicaron los datáfonos, el impuesto al consumo del mes y del bimestre, y las diferencias de retenciones de todas las sedes juntas.",
      ],
      noHace: [
        "Declaraciones, calendario de vencimientos ni medios magnéticos.",
        "Sobretasas o descuentos del ICA.",
        "La retención de ICA se practica solo a los proveedores que ya llevan retención en la fuente, sobre la base sin IVA y desde la base mínima: es una regla de ejemplo, igual en todos los municipios. Una diferencia se corrige en World Office, que causó la compra.",
        "El 15 % sobre el ICA de la sede con aviso es el de la norma nacional, igual en todos los municipios; el acuerdo de cada municipio no se revisó.",
        "La API no trae las retenciones de una compra causada ni el saldo de una cuenta: sin el auxiliar por cuenta cargado, lo contabilizado no se sabe y no hay diferencia. El formato del auxiliar es el de la exportación de movimiento, sin verificar con una cuenta real.",
        "Las tarifas de ICA y de retención de ICA son de ejemplo. Cálculo sin validar por un contador.",
      ],
    },
    {
      modulo: "migracion",
      siHace: [
        "Muestra el plan de seis pasos.",
        "Carga la exportación del escritorio (el movimiento contable, los saldos al corte y las partidas abiertas) con las columnas acordadas: revisa cada documento, aparta los que no cuadran diciendo por qué y guarda los demás por lotes, sin repetir los que ya están.",
        "Un archivo histórico de solo lectura, con búsqueda por tercero, documento, fechas y sede, y cada documento con sus renglones.",
        "El control de saldos con su diferencia y las partidas abiertas al corte, con datos de prueba.",
        "Carga los saldos iniciales de la nube y los cuadra contra el histórico por cuenta y tercero; cuenta los documentos por tipo y mes y dice qué número falta. Cada diferencia sale con su razón probable: un documento que no vino, un tercero con otro NIT o una cuenta reclasificada.",
      ],
      noHace: [
        "No se ha probado con una exportación real del escritorio de World Office ni con los saldos que World Office cargue en la nube: sus columnas son supuesto y se traducirán el día que lleguen. El cuadre se probó con una exportación de prueba que trae tres diferencias a propósito.",
        "El histórico no se sube a World Office Cloud: queda en la plataforma, para consultar.",
        "El archivo no enlaza soportes y solo trae cuentas por pagar a proveedores, no cartera de clientes.",
      ],
    },
  ],
  pendientes: [
  ],
  worldOffice: [
    { tema: "Sobrante de inventario", loQueSabemos: "La API de World Office tiene salida de almacén y no tiene entrada de almacén: el sobrante de un conteo se digita allá. Que la existencia de la bodega muestre lo digitado es un supuesto, y solo se lee en las sedes con World Office POS. Lo que no se lee (el aseo, los empaques, la sede sin World Office POS) se marca a mano con «Ya lo digité en World Office».", estado: "Verificado en la especificación" },
    { tema: "Dirección de la API", loQueSabemos: "La API vive en api.worldoffice.cloud y habla JSON.", estado: "Verificado en la documentación pública" },
    { tema: "Autenticación", loQueSabemos: "Un token con el prefijo WO en el encabezado, de una cuenta de servicio con rol Api.", estado: "Verificado en la documentación pública" },
    { tema: "Duplicados", loQueSabemos: "World Office responde DUPLICATE_KEY si ya tiene un documento con el mismo número, prefijo, empresa y tipo.", estado: "Verificado en la documentación pública" },
    { tema: "Centro de costo y bodega", loQueSabemos: "Cada renglón de una compra lleva su centro de costo y su bodega; la cuenta no va en el renglón, sale del producto.", estado: "Verificado en la especificación" },
    { tema: "Rutas para crear y consultar documentos", loQueSabemos: "Salen de la especificación completa de la API (101 rutas), leída el 21 de noviembre de 2026.", estado: "Verificado en la especificación" },
    { tema: "Cuerpo de cada documento", loQueSabemos: "Los campos de cada documento salen de la especificación. Lo que ella no dice (qué filtros funcionan, en qué campo llega cada error) es supuesto.", estado: "Verificado en la especificación" },
    { tema: "Comprobante contable para nómina, datáfonos e ICA", loQueSabemos: "Existe: un comprobante contable genérico con su lista de asientos. El número lo pone World Office.", estado: "Verificado en la especificación" },
    { tema: "Cómo responde de verdad", loQueSabemos: "Nada se probó contra la API real: no hay acceso ni ambiente de pruebas. Cómo responde a un duplicado o al pasarse del cupo es supuesto.", estado: "Supuesto" },
    { tema: "Al pasar el cupo", loQueSabemos: "World Office no publica qué responde su API al pasar los 100 documentos del mes. La plataforma lleva su propio contador y no deja salir el documento 101. Si World Office lo rechaza antes, el código que se toma por «sin cupo» es configuración de la conexión; mientras no se conozca, es MAXIMO_ALCANZADO, que su guía usa para otra cosa (borrar más de 5 registros en una petición).", estado: "Supuesto" },
    { tema: "Cómo se reconoce lo que causó World Office", loQueSabemos: "Su documentación dice que cada compra traída de la DIAN «se identifica por su prefijo», y que cada cuenta bancaria de la conciliación tiene su propio prefijo. Esos prefijos los configura la empresa en World Office y se escriben en Parámetros; sin ellos, la plataforma busca el modo AUTOMATICO, que es supuesto. Solo causa facturas desde la DIAN: las notas crédito llegan digitadas.", estado: "Verificado en la documentación pública" },
    { tema: "Extracto de la tarjeta de crédito", loQueSabemos: "World Office no recibe el extracto de la tarjeta por la API. La nota del mes sale por crearDocContable, como las demás; que el contador la vea junto a la factura que la tarjeta pagó es supuesto, a probar con una cuenta real.", estado: "Supuesto" },
    { tema: "Gastos bancarios que causa la conciliación de World Office", loQueSabemos: "Se leen con listarDocContable (tipo NC) y los asientos de cada documento con contabilidad/asientos/{documentoId}: las dos rutas, verificadas en la especificación. Se reconocen por el prefijo de la cuenta bancaria, si está en Parámetros, o por el modo AUTOMATICO. Que la conciliación de World Office los cause como una NC, una por sede y mes en el centro de costo de la sede, y qué líneas del extracto concilió por dentro, es supuesto, a probar con una cuenta real.", estado: "Supuesto" },
    { tema: "Crédito bancario", loQueSabemos: "World Office no recibe la tabla de amortización por la API. Las notas del desembolso y de cada cuota salen por crearDocContable, como las demás; que el contador las vea contra la obligación del banco en World Office es supuesto, a probar con una cuenta real.", estado: "Supuesto" },
    { tema: "Cruce del anticipo con su factura", loQueSabemos: "El asiento de crearDocContable trae cuenta, tercero, débito, crédito, centro de costo, vencimiento, retención y forma de pago, pero no documento cruce. La nota deja bien el saldo de la cuenta y del proveedor; que la cartera por documento de World Office siga mostrando la factura por pagar y el anticipo abierto es supuesto, a probar con una cuenta real.", estado: "Supuesto" },
    { tema: "Comprobantes de egreso que ya tiene World Office", loQueSabemos: "Se leen con listarDocContable y el tipo CE (la ruta y el tipo, verificados en la especificación). Que filtre por fecha, que lo hecho a mano llegue con el modo MANUAL y que lo enviado por la plataforma se reconozca por su marca en el concepto es supuesto.", estado: "Supuesto" },
    { tema: "Reverso de un documento", loQueSabemos: "Sale como un comprobante contable con débitos y créditos cambiados.", estado: "Supuesto" },
    { tema: "Cupo de documentos", loQueSabemos: "La API procesa 100 documentos al mes. Qué cuenta como documento (una corrección, una anulación) es supuesto: la plataforma cuenta todo lo que escribe.", estado: "Verificado en la documentación pública" },
    { tema: "Eventos RADIAN", loQueSabemos: "Se automatizan en World Office, por empresa o sucursal, hasta el evento que se elija (acuse de recibo, recibo del bien o aceptación expresa). Se le pide a la empresa dejar «Acuse de Recibo» como evento máximo, para que el recibo del bien lo confirme la sede. La API no los expone.", estado: "Verificado en la documentación pública" },
    { tema: "Versión de la API", loQueSabemos: "La conexión está hecha sobre la versión 1, la que tiene documentación pública abierta. World Office avisa que dejará de estar disponible y que lo nuevo debe hacerse sobre la versión 2, sin fecha; la documentación de la versión 2 pide autenticación. Qué cambia se sabrá con la cuenta real, antes de salir a producción.", estado: "Verificado en la documentación pública" },
    { tema: "Ambiente de pruebas", loQueSabemos: "World Office no tiene. Todo lo que ves sale hacia un servidor doble de esta misma plataforma, no hacia World Office.", estado: "Verificado en la documentación pública" },
  ],
  supuestos: [
    "Qué forma de pago es de contado (no pide recibo del bien) y cuántos días espera la plataforma el recibo de la sede (3): son parámetros sin validar por un contador.",
    "Cuántos días espera una factura del buzón antes de «No llegó a World Office» (3, desde que llegó al correo): parámetro con vigencia, fijado por Alejo y sin validar por un contador. Que el buzón reciba todas las facturas que recibe la DIAN es supuesto.",
    "Ningún cálculo contable lo validó un contador: plan de cuentas, tipos de documento, IVA de la compra, tarifas, nómina e ICA.",
    "Los valores de nómina (salario mínimo y auxilio de transporte) están por confirmar contra sus decretos.",
    "Las tarifas de ICA y las bases mínimas de retención son de ejemplo.",
    "Los días de corte de cada fuente, que deciden cuándo una sede va atrasada, son un supuesto.",
    "Lo que se aprueba solo exige una regla aprobada a mano al menos las veces que diga el contador y un proveedor al que una persona ya le aprobó un documento.",
    "Tras una falla de red se espera treinta segundos, el doble cada vez hasta una hora, y tras cuatro fallas seguidas se avisa que World Office no responde. Nadie reintenta solo: se pregunta desde «Por enviar a World Office».",
    "Todos los datos son de prueba: una empresa ficticia de octubre de 2026.",
    // D167: la compilada la corre Alejo. #63: el código no va en pantalla.
    "Cuánto tarda cada pantalla: la velocidad está medida en desarrollo; la compilada espera a que Alejo la corra. Los números son del servidor de pruebas, no de Vercel.",
    "Con World Office POS, el conteo de inventario se compara contra la existencia que World Office da por bodega; la forma de esa respuesta no está en la especificación. El impuesto de las ventas se toma como impuesto al consumo, no como IVA, hasta conocer el régimen de Cecilia.",
  ],
};

// Lo que ve cada rol en /limites. Desde R8 es lo mismo para los cuatro: nadie tiene que adivinar lo que no entra.
export function limitesPara(rol: Rol, hechos: { buzonSeLeeSolo?: boolean } = {}): typeof LIMITES {
  void rol;
  if (!hechos.buzonSeLeeSolo) return LIMITES;
  return { ...LIMITES, modulos: LIMITES.modulos.map((m) => ({ ...m, noHace: m.noHace.filter((t) => t !== LINEA_BUZON_A_MANO) })) };
}

// R54 · /limites en cuatro bloques plegados con su conteo (maquetas/limpieza/_partes/80-parametros.js, lado «después»).
// Cada módulo y cada tema de World Office abre su panel por dirección. Los textos son los de arriba, enteros: aquí solo
// se reparten y se cuentan.
export interface LineaDeLimite {
  texto: string;
  /** Lo que llega en un bloque próximo: el código va en un atributo, nunca en el texto (D142). */
  bloque?: string;
}

export interface PanelDeLimites {
  clave: string;
  titulo: string;
  resumen: string;
  estado?: EstadoDeLoQueSabemos;
  lineas: { titulo: string; lineas: LineaDeLimite[] }[];
}

export interface BloqueDeLimites {
  clave: "fuera" | "modulos" | "world-office" | "supuestos";
  titulo: string;
  resumen: string;
  nota: string;
  lineas: string[];
  paneles: PanelDeLimites[];
}

export const esVerificado = (estado: EstadoDeLoQueSabemos): boolean => estado.startsWith("Verificado");

export function bloquesDeLimites(l: typeof LIMITES): BloqueDeLimites[] {
  const verificados = l.worldOffice.filter((w) => esVerificado(w.estado)).length;
  return [
    { clave: "fuera", titulo: "Lo que no entra", resumen: `${l.fueraDelCierre.length} cosas`, nota: "Ni en el cierre de cada sede ni en la plataforma. Lo hace el contador en World Office o fuera de él.", lineas: l.fueraDelCierre, paneles: [] },
    {
      clave: "modulos",
      titulo: "Por módulo",
      resumen: `${l.modulos.length} módulos`,
      nota: "Abre un módulo para ver lo que hace, lo que no hace y lo que está en camino.",
      lineas: [],
      paneles: l.modulos.map((m) => {
        const pendientes = l.pendientes.filter((p) => p.modulo === m.modulo);
        return {
          clave: `modulo-${m.modulo}`,
          titulo: NOMBRE_MODULO[m.modulo],
          resumen: `${m.siHace.length} sí · ${m.noHace.length} no${pendientes.length > 0 ? ` · ${pendientes.length} en camino` : ""}`,
          lineas: [
            { titulo: "Sí hace", lineas: m.siHace.map((texto) => ({ texto })) },
            { titulo: "No hace", lineas: m.noHace.map((texto) => ({ texto })) },
            ...(pendientes.length > 0 ? [{ titulo: "Todavía no, en camino", lineas: pendientes.map((p) => ({ texto: p.texto, bloque: p.bloque })) }] : []),
          ],
        };
      }),
    },
    {
      clave: "world-office",
      titulo: "Qué sabemos de World Office",
      resumen: `${verificados} verificados · ${l.worldOffice.length - verificados} sin verificar`,
      nota: "No hay acceso a la API real ni a un ambiente de pruebas. Cada tema dice si está verificado en la especificación de la API, en la documentación pública, o si es supuesto.",
      lineas: [],
      paneles: l.worldOffice.map((w, i) => ({ clave: `wo-${i}`, titulo: w.tema, resumen: w.estado, estado: w.estado, lineas: [{ titulo: "", lineas: [{ texto: w.loQueSabemos }] }] })),
    },
    { clave: "supuestos", titulo: "Supuestos abiertos", resumen: `${l.supuestos.length} por confirmar`, nota: "Lo que falta confirmar antes de usar la plataforma con datos reales.", lineas: l.supuestos, paneles: [] },
  ];
}
