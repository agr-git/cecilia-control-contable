// Los pasos del recorrido que pasan en World Office, fuera de cámara (R29, issue #3), con el demo preparado:
//   ENTORNO=pruebas pnpm demo:paso 3b    World Office (el doble) causa la compra del botiquín del mayorista de Cable
//   ENTORNO=pruebas pnpm demo:paso 14b   en World Office (el doble) se reprocesan los documentos DIAN pendientes
//   ENTORNO=pruebas pnpm demo:paso extintor   World Office (el doble) causa SM-1588, otra compra de Surtimax de Cable
//     con el extintor en el producto genérico (D199; la «siguiente» de la escena 3a del video corto)
// No necesita la aplicación levantada: escribe en el esquema del doble en la base de pruebas, que la aplicación lee.
// Correrlo dos veces no repite nada. Nunca imprime un valor de .env.local, tampoco el token del doble.
import { generarMes, SEMILLA } from "../simulador/index";
import { abrirBase } from "./_base";
import { principal } from "./_arranque";
import { BOTIQUIN, causarBotiquin, causarSegundaDelExtintor, EXTINTOR, pasoPedido, PASOS_DEL_DEMO, reprocesarPendientes } from "./_demo-paso";

principal(async (entorno) => {
  const paso = pasoPedido(process.argv);
  if (!paso) {
    console.error(`demo:paso: ¿cuál paso? Hay ${PASOS_DEL_DEMO.join(", ")}: ENTORNO=pruebas pnpm demo:paso 3b`);
    process.exitCode = 1;
    return;
  }
  const mes = generarMes(SEMILLA);
  if (paso === "14b") {
    const hechas = await reprocesarPendientes(mes);
    if (hechas.length === 0) {
      console.log(`demo:paso 14b (${entorno}): No queda ninguna factura en «Error al crear» en World Office (el doble); ya se habían reprocesado.`);
      return;
    }
    console.log(`demo:paso 14b (${entorno}): en World Office (el doble) se reprocesaron los documentos DIAN pendientes; pasaron a causadas:`);
    for (const c of hechas) console.log(`  ${c.prefijoExterno}-${c.numeroExterno} (sede ${c.sede.charAt(0).toUpperCase()}${c.sede.slice(1)})`);
    console.log("  Sigue en la plataforma: Compras › Necesita atención › «Revisar si World Office ya la causó».");
    return;
  }
  const sql = abrirBase();
  try {
    if (paso === "extintor") {
      const { factura, yaEstaba } = await causarSegundaDelExtintor(sql, mes);
      const nombre = `${factura.prefijoExterno}-${factura.numeroExterno}`;
      console.log(yaEstaba
        ? `demo:paso extintor (${entorno}): la compra ${nombre} de Surtimax (Cable), con «${EXTINTOR}», ya estaba causada en World Office (el doble); no se repitió.`
        : `demo:paso extintor (${entorno}): World Office (el doble) causó la compra ${nombre} de Surtimax (Cable), con «${EXTINTOR}» en el producto genérico.`);
      console.log("  Sigue en la plataforma: Compras › Fuentes › «Leer de World Office y procesar».");
      return;
    }
    const { factura, yaEstaba } = await causarBotiquin(sql, mes);
    const nombre = `${factura.prefijoExterno}-${factura.numeroExterno}`;
    console.log(yaEstaba
      ? `demo:paso 3b (${entorno}): la compra ${nombre} del mayorista de Cable, con «${BOTIQUIN}», ya estaba causada en World Office (el doble); no se repitió.`
      : `demo:paso 3b (${entorno}): World Office (el doble) causó la compra ${nombre} del mayorista de Cable, con «${BOTIQUIN}», que nadie ha aprobado.`);
    console.log("  Sigue en la plataforma: Compras › Fuentes › «Leer de World Office y procesar».");
  } finally {
    await sql.end({ timeout: 5 });
  }
});
