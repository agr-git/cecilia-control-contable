"use server";

// R9: el modelo de lenguaje de la empresa, desde Accesos. Solo la dueña (la base lo hace cumplir). La llave llega en el
// formulario, se prueba con una llamada mínima al proveedor y, si responde, se guarda cifrada en la base (Vault). No
// vuelve nunca al navegador: ni en la dirección de la página, ni en un mensaje, ni en la bitácora.
import { redirect } from "next/navigation";
import { configuracionVisible } from "@/lib/modelo-empresa";
import { probarLlave } from "@/lib/modelo";
import { exigirRol } from "@/lib/sesion";
import { clienteDeServicio } from "@/lib/supabase/servidor";
import { elegirModelo, finalDeLaLlave, MODELOS_SUGERIDOS, validarConfiguracion, type ConfiguracionDelModelo, type Proveedor } from "@/nucleo/modelo-config";

function volver(parametros: Record<string, string>): never {
  redirect(`/modelo?${new URLSearchParams(parametros).toString()}`);
}

const campo = (formulario: FormData, nombre: string): string => {
  const valor = formulario.get(nombre);
  return typeof valor === "string" ? valor.trim() : "";
};

// Los mensajes de la base para estas funciones son para la pantalla (42501 y CC009); lo demás, uno general.
const mensajeDe = (error: { code?: string; message?: string } | null): string =>
  error && (error.code === "42501" || error.code === "CC009") && error.message ? error.message : "No se pudo guardar. Inténtalo otra vez.";

export async function guardarLlaveDelModelo(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const proveedor = campo(formulario, "proveedor");
  const direccion = campo(formulario, "direccion");
  const nombre = campo(formulario, "nombre_modelo");
  const llave = campo(formulario, "llave");
  const valida = validarConfiguracion({ proveedor, direccion_base: direccion, nombre_modelo: nombre, llave });
  if (!valida.ok) volver({ error: valida.mensaje });

  // La prueba: una llamada mínima al proveedor elegido, con lo que escribió la dueña.
  const config: ConfiguracionDelModelo = {
    activo: true, proveedor: proveedor as Proveedor, direccion_base: direccion || null, nombre_modelo: nombre || null, llave, usar_llave_demo: false, lectura_fotos: "apagado",
  };
  const eleccion = elegirModelo(config, {}, "sugerir");
  if (eleccion.tipo !== "anthropic" && eleccion.tipo !== "compatible") volver({ error: "Faltan datos del proveedor para probar la llave." });
  const prueba = await probarLlave(eleccion);
  if (!prueba.ok) volver({ error: `La llave no se guardó ni se activó: ${prueba.mensaje}` });

  const { error } = await cliente.rpc("modelo_guardar_llave", { p_proveedor: proveedor, p_direccion: direccion || null, p_nombre: nombre || null, p_llave: llave });
  if (error) volver({ error: mensajeDe(error) });
  volver({ aviso: `La llave respondió y quedó guardada: terminada en …${finalDeLaLlave(llave)}. El modelo sigue apagado hasta que lo actives.` });
}

// Probar otra vez la llave guardada: la descifra el servidor, con la llave de servicio, solo para esta llamada.
export async function probarLlaveGuardada(): Promise<void> {
  const { cliente, perfil } = await exigirRol("dueno");
  const visible = await configuracionVisible(cliente);
  if (!visible.tiene_llave) volver({ error: "No hay una llave guardada para probar." });
  const { data } = await clienteDeServicio().rpc("modelo_para_llamar", { p_empresa: perfil.empresa_id });
  const fila = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
  const config: ConfiguracionDelModelo = {
    activo: true, proveedor: visible.proveedor, direccion_base: visible.direccion_base, nombre_modelo: visible.nombre_modelo,
    llave: typeof fila?.llave === "string" ? fila.llave : null, usar_llave_demo: false, lectura_fotos: "apagado",
  };
  const eleccion = elegirModelo(config, {}, "sugerir");
  if (eleccion.tipo !== "anthropic" && eleccion.tipo !== "compatible") volver({ error: "No se pudo leer la llave guardada para probarla." });
  const prueba = await probarLlave(eleccion);
  volver(prueba.ok ? { aviso: `La llave terminada en …${visible.llave_final ?? ""} respondió.` } : { error: prueba.mensaje });
}

export async function activarModelo(activo: boolean): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const { error } = await cliente.rpc("modelo_activar", { p_activo: activo });
  if (error) volver({ error: mensajeDe(error) });
  volver({ aviso: activo ? "Modelo de lenguaje activo: se usa solo para sugerir cuando el historial no tiene candidato, redactar el resumen y, si lo elegiste, leer fotos." : "Modelo de lenguaje apagado: ningún paso lo llama." });
}

export async function usarLlaveDeDemostracion(usar: boolean): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const { error } = await cliente.rpc("modelo_usar_llave_demo", { p_usar: usar });
  if (error) volver({ error: mensajeDe(error) });
  volver({ aviso: usar ? `Se usará la llave de demostración de la plataforma (Anthropic, ${MODELOS_SUGERIDOS.anthropic}) cuando el modelo esté activo.` : "Ya no se usa la llave de demostración de la plataforma." });
}

export async function quitarLlaveDelModelo(): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const { error } = await cliente.rpc("modelo_quitar_llave");
  if (error) volver({ error: mensajeDe(error) });
  volver({ aviso: "La llave se borró. Sin llave, el modelo queda apagado." });
}

export async function elegirLecturaDeFotos(formulario: FormData): Promise<void> {
  const { cliente } = await exigirRol("dueno");
  const modo = campo(formulario, "lectura_fotos");
  const { error } = await cliente.rpc("modelo_lectura_fotos", { p_modo: modo });
  if (error) volver({ error: mensajeDe(error) });
  volver({ aviso: modo === "local" ? "Las fotos de los soportes se leen en la plataforma, sin llave." : modo === "modelo" ? "Las fotos de los soportes se leen con el modelo, cuando esté activo." : "Las fotos de los soportes no se leen: la persona escribe los datos." });
}
