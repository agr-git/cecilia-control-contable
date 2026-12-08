// Registro del módulo de nómina. Recibe por sede el archivo de empleados y el de novedades del mes, propone un
// comprobante contable por sede y deja el desprendible de cada empleado como reporte.
// Usa contexto: al procesar otra vez una novedad, el archivo de empleados ya procesado sigue haciendo falta.
import type { Modulo } from "../tipos";
import { AVISO_DE_NOMINA, procesarNomina } from "./motor";

export const nomina: Modulo = {
  clave: "nomina",
  nombre: "Nómina",
  fuentes: [
    { tipo: "empleados", nombre: "Empleados de la sede (salario, cargo y contrato)", formato: "csv" },
    { tipo: "novedades", nombre: "Novedades del mes (horas extra, recargos, dominicales y días no trabajados)", formato: "csv" },
    // R39: la planilla que liquida el operador de PILA, para cruzarla con la nómina («Seguridad social»). La leen y la
    // cargan solo la dueña y el contador (migración 144).
    { tipo: "planilla_pila", nombre: "Planilla PILA del mes (la que liquida el operador de seguridad social)", formato: "csv" },
  ],
  usaContexto: true,
  procesar: procesarNomina,
  aviso: `${AVISO_DE_NOMINA}. Liquida salario, auxilio de transporte, horas extra, recargos, aportes y provisiones, para contratos a término indefinido y fijo con salario ordinario, en periodo mensual. No cubre incapacidades, licencias, liquidación definitiva, salario integral, aprendices ni transmisión a la DIAN. Cada valor legal sale de Parámetros, con su norma y su vigencia.`,
  descripcion: "Los empleados y las novedades de cada sede, el comprobante de nómina por revisar con el desprendible de cada empleado, y lo que necesita atención. La nómina pide dos pasos: el contador la valida y la dueña la autoriza.",
};
