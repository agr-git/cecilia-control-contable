// R20 (DR-21, riesgo 14 de la fase 3): «Quién hace qué», dentro de Ayuda. La tabla rol × acción, el camino de un
// documento con sus vueltas y lo que le llega a cada uno. Es texto: quien hace cumplir cada «Sí» y cada «No» es la
// base (funciones y seguridad por fila), y tests/quien-hace-que.test.ts contrasta cada celda con lo que la base
// deja hacer a cada rol con las sesiones de la siembra. Si la base cambia, esa prueba falla antes que la ayuda mienta.
import type { Rol } from "./permisos";

export interface AccionDeQuienHaceQue {
  clave: string;
  que: string; // en palabras de pantalla
  quien: Record<Rol, boolean>;
  nota?: string; // la condición que la tabla no dice con un «Sí»
}

const R = (dueno: boolean, contador: boolean, auxiliar: boolean, colaborador: boolean): Record<Rol, boolean> => ({ dueno, contador, auxiliar, colaborador });

// El orden es el del camino: lo que nace en la sede, lo que revisa la oficina, la nómina, el cierre y los accesos.
export const QUIEN_HACE_QUE: readonly AccionDeQuienHaceQue[] = [
  { clave: "subir_soporte", que: "Subir un recibo o una factura en papel", quien: R(true, false, true, true), nota: "La sede, en su sede." },
  { clave: "confirmar_recibo", que: "Decir qué llegó de una compra", quien: R(true, false, true, true), nota: "Lo dice quien recibe en la sede; la auxiliar puede decirlo por ella." },
  { clave: "cuadrar_caja", que: "Cuadrar la caja", quien: R(true, true, true, true), nota: "La cuadra la sede: al guardar ve si cuadra o cuánto falta, y si cuenta otra vez la auxiliar ve los dos conteos; la oficina puede cuadrarla por ella." },
  { clave: "reportar_novedad", que: "Reportar novedades de nómina", quien: R(false, false, false, true), nota: "En horas o días, nunca un monto." },
  { clave: "aprobar", que: "Aprobar compras y egresos", quien: R(true, true, true, false) },
  { clave: "devolver_a_la_sede", que: "Devolverle algo a la sede, con su motivo", quien: R(false, true, true, false), nota: "Vuelve a quien lo subió o lo confirmó." },
  { clave: "pasar_al_contador", que: "Pasarle un caso al contador, con una nota", quien: R(false, false, true, false) },
  { clave: "devolver_a_la_auxiliar", que: "Devolverle un caso a la auxiliar, con una nota", quien: R(false, true, false, false), nota: "Solo lo que la auxiliar le pasó." },
  { clave: "revisar_novedad", que: "Incluir, preguntar o descartar una novedad de nómina", quien: R(true, true, false, false) },
  { clave: "validar_nomina", que: "Validar la nómina (paso 1 de 2)", quien: R(true, true, false, false), nota: "Quien la valida no la autoriza." },
  { clave: "autorizar_nomina", que: "Autorizar la nómina (paso 2 de 2)", quien: R(true, false, false, false), nota: "Otra persona distinta de quien la validó." },
  { clave: "devolver_nomina", que: "Devolverle la nómina al contador, con su motivo", quien: R(true, false, false, false) },
  { clave: "cerrar_mes", que: "Cerrar y reabrir el mes de una sede", quien: R(true, true, false, false) },
  { clave: "proponer_aprobacion", que: "Proponer qué se aprueba solo", quien: R(true, true, false, false) },
  { clave: "activar_aprobacion", que: "Activar qué se aprueba solo", quien: R(true, false, false, false) },
  { clave: "dar_accesos", que: "Invitar personas y darles accesos", quien: R(true, false, false, false) },
];

export const ROLES_EN_LA_TABLA: readonly { rol: Rol; nombre: string }[] = [
  { rol: "colaborador", nombre: "Sede" },
  { rol: "auxiliar", nombre: "Auxiliar contable" },
  { rol: "contador", nombre: "Contador" },
  { rol: "dueno", nombre: "Dueña" },
];

// El camino de un documento, con sus vueltas (arquitectura-de-datos.md, sección 4). Sin enlaces que cambien de rol.
export const CAMINO_DE_UN_DOCUMENTO: readonly { paso: string; vuelta?: string }[] = [
  { paso: "La sede sube un recibo, o World Office causa la compra y la sede dice qué llegó.", vuelta: "Si la auxiliar no puede leerlo, se lo devuelve con su motivo: la sede lo ve arriba en Mi sede, lo completa y vuelve a la auxiliar." },
  { paso: "La auxiliar lo revisa en su bandeja: aprueba lo que coincide y revisa lo distinto, uno por uno.", vuelta: "Si no puede decidir, se lo pasa al contador con una nota. El contador decide o se lo devuelve con la suya." },
  { paso: "Lo aprobado queda por enviar a World Office, que tiene un tope de documentos al mes.", vuelta: "Si World Office lo devuelve, vuelve a la auxiliar con el código y qué hacer: eso, y solo eso, dice «Devuelto por World Office»." },
  { paso: "La nómina la valida el contador y la autoriza la dueña.", vuelta: "Si la dueña no está de acuerdo, se la devuelve al contador con su motivo y él la valida otra vez." },
  { paso: "El contador cierra el mes de cada sede cuando sus partes están listas.", vuelta: "Si reabre un mes, escribe el motivo y la dueña lo ve en su inicio." },
];

// Lo que le llega a cada uno, y dónde lo ve.
export const LO_QUE_LE_LLEGA: Record<Rol, readonly string[]> = {
  colaborador: [
    "Lo que la auxiliar o el contador te devuelven, arriba en Mi sede, con el motivo, quién te lo devolvió y qué hacer.",
    "Las preguntas sobre lo que mandaste, en «Te falta hoy», para responder ahí mismo.",
    "En «Lo que mandaste hace poco», quién lo tiene en cada momento.",
  ],
  auxiliar: [
    "Lo que suben las sedes y lo que dicen que llegó distinto, en De las sedes.",
    "Lo que el contador te devuelve, con su nota, en tu bandeja y en De las sedes.",
    "Lo que World Office devuelve, en Tu día, con el código y qué hacer.",
    "En «Esperando a otros», lo que devolviste a una sede o le pasaste al contador.",
  ],
  contador: [
    "Lo que te pasa la auxiliar, con su nota, en «Te toca a ti».",
    "Las novedades de nómina de las sedes, y la nómina que te devuelve la dueña con su motivo.",
    "En «Esperando a otros», la nómina que espera a la dueña y lo que le devolviste a la auxiliar.",
  ],
  dueno: [
    "La nómina que validó el contador, para autorizarla o devolvérsela, en «Te toca a ti».",
    "Lo que el contador te propone que se apruebe solo.",
    "Un mes reabierto, con su motivo, en «Lo que debes saber».",
  ],
};
