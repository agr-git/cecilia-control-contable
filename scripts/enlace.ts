// D90 · El enlace para entrar que genera soporte: ENTORNO=pruebas pnpm enlace <correo> [dirección]
// Para la dueña que olvidó su contraseña (le escribe a soporte, «¿Olvidaste tu contraseña?») o para cualquier persona
// activa. Soporte lo corre después de comprobar quién es. Imprime el enlace una sola vez; nunca un valor de .env.local.
import { abrirBase } from "./_base";
import { ErrorDeConfiguracion, principal } from "./_arranque";
import { enlaceNuevoPara, leerPedidoDeEnlace } from "./_enlace";

principal(async (entorno) => {
  const pedido = leerPedidoDeEnlace(process.argv.slice(2).filter((a) => a !== "--"));
  if ("error" in pedido) throw new ErrorDeConfiguracion(pedido.error);
  const sql = abrirBase();
  try {
    const { enlace, nombre, tipo } = await enlaceNuevoPara(sql, pedido.correo);
    const para = tipo === "invitacion" ? "aceptar su invitación" : "poner una contraseña nueva";
    console.log(`enlace (${entorno}): enlace nuevo para ${nombre}, para ${para}. Sirve una vez y vence en 24 horas; no se vuelve a mostrar:`);
    console.log(`  ${pedido.base}/entrar#${enlace}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
});
