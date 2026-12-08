// Deja la base lista para grabar: ENTORNO=pruebas pnpm demo
// Siembra octubre otra vez (pnpm sembrar) y deja la historia a medio camino (scripts/_demo.ts). Correrlo dos veces
// deja el mismo estado. Nunca imprime un valor de .env.local.
// D93: si nada cambió desde la última corrida completa no escribe nada (`--desde-cero` lo prepara otra vez); antes de
// cada paso pesado mira si la base está saturada y, si lo está, se detiene con el código 75 sin reintentar;
// `--medir` dice lo que le costó cada paso a la base.
import { execFileSync, spawnSync } from "node:child_process";
import { generarMes, SEMILLA } from "../simulador/index";
import { abrirBase } from "./_base";
import { codigoDe, ErrorDeConfiguracion, principal } from "./_arranque";
import { BaseSaturada, borrarMarca, decidirCorrida, delataSaturacion, describirCarga, diferenciaDeCarga, frenar, guardarMarca, huellaDeEntrada, huellaDelCodigo, huellaDelEstado, leerMarca, SALIDA_BASE_SATURADA, tomarMedida } from "./_carga";
import { prepararDemo } from "./_demo";
import { escribirPlanillas } from "./planilla";
import { conectorDelDemo, cupoEnElMesDelDemo, enlaceNuevoDelDemo, HOY_DEL_DEMO, imprimirResumen, prepararPersonas, procesarElCreditoConSuHistoria, sembrarConteosDeLaHistoria, sembrarHistoria } from "./_demo-rediseno";

principal(async (entorno) => {
  // R11: `pnpm demo --resumen` solo cuenta lo que dejó el demo, sin volver a prepararlo.
  if (process.argv.includes("--resumen")) {
    const sql = abrirBase();
    try {
      await imprimirResumen(sql, generarMes(SEMILLA).empresaId, entorno);
    } finally {
      await sql.end({ timeout: 5 });
    }
    return;
  }
  // R14: `pnpm demo --enlace [dirección]` crea un enlace nuevo para la invitación pendiente del demo y lo imprime una
  // sola vez. No vuelve a preparar el demo. La base guarda solo su huella.
  if (process.argv.includes("--enlace")) {
    const posicion = process.argv.indexOf("--enlace");
    const base = /^https?:\/\/[^\s#]+$/.test(process.argv[posicion + 1] ?? "") ? (process.argv[posicion + 1] as string).replace(/\/$/, "") : "http://localhost:3001";
    const sql = abrirBase();
    try {
      const { enlace, nombre } = await enlaceNuevoDelDemo(sql, generarMes(SEMILLA).empresaId);
      console.log(`demo --enlace (${entorno}): enlace nuevo para ${nombre}. Sirve una vez y vence en 24 horas; no se vuelve a mostrar:`);
      console.log(`  ${base}/entrar#${enlace}`);
    } finally {
      await sql.end({ timeout: 5 });
    }
    return;
  }
  // D93: ¿hace falta escribir? Si el código, las migraciones y el estado de la base son los que dejó la última corrida
  // completa, la base ya está lista y no se escribe nada. `--desde-cero` prepara todo otra vez de todos modos.
  const mes = generarMes(SEMILLA);
  const desdeCero = process.argv.includes("--desde-cero");
  const medir = process.argv.includes("--medir");
  const sql = abrirBase();
  try {
    const entrada = await huellaDeEntrada(sql, huellaDelCodigo((a) => execFileSync("git", a, { encoding: "utf8" })));
    const marca = await leerMarca(sql, mes.empresaId);
    const estadoAntes = marca && !desdeCero ? await huellaDelEstado(sql, mes.empresaId) : "";
    if (decidirCorrida({ desdeCero, marca, entrada, estado: estadoAntes }) === "nada") {
      console.log(`demo (${entorno}): la base ya está como la deja el demo (el mismo código, las mismas migraciones y nadie la tocó después); no se escribió nada.`);
      console.log("  para prepararla otra vez de todos modos: ENTORNO=pruebas pnpm demo --desde-cero");
      return;
    }

    // Cada paso pesado va detrás del freno; con --medir, cada uno dice lo que le costó a la base.
    const paso = async <T>(nombre: string, hacer: () => Promise<T>): Promise<T> => {
      await frenar(sql, nombre);
      const antes = medir ? await tomarMedida(sql, { sentencias: false }) : null;
      try {
        return await hacer();
      } catch (error) {
        if (delataSaturacion(error)) throw new BaseSaturada(`demo: la base no aguantó ${nombre} (${error instanceof ErrorDeConfiguracion ? error.message : codigoDe(error)}). No se reintenta: espera a que se recupere (D93) y corre otra vez ENTORNO=pruebas pnpm demo.`);
        throw error;
      } finally {
        if (antes) {
          // Medir nunca tapa el error del paso.
          await new Promise((r) => setTimeout(r, 1_000));
          const despues = await tomarMedida(sql, { sentencias: false }).catch(() => null);
          console.log(`demo --medir: ${nombre}${despues ? "" : " (sin la medida final: la base no respondió)"}`);
          if (despues) for (const linea of describirCarga(diferenciaDeCarga(antes, despues), { sentencias: false })) console.log(linea);
        }
      }
    };

    // Una corrida a medias no deja marca: la siguiente vuelve a empezar.
    await borrarMarca(sql, mes.empresaId);
    await paso("la siembra", async () => {
      const siembra = spawnSync("pnpm", ["sembrar"], { stdio: "inherit", env: { ...process.env, ENTORNO: entorno } });
      if (siembra.status !== 0) throw new ErrorDeConfiguracion("demo: la siembra falló; el demo no se preparó.");
    });
    // R34: los conteos de aseo y empaques de los meses anteriores, antes de procesar octubre (el aseo se compara con ellos).
    await paso("los conteos de los meses anteriores", () => sembrarConteosDeLaHistoria(sql, mes));
    const resumen = await paso("octubre a medio camino", () => prepararDemo(sql, mes.empresaId));
    // R11: los trece meses anteriores, lo que va de noviembre y el trabajo pendiente de cada persona.
    const historia = await paso("los trece meses anteriores", () => sembrarHistoria(sql, mes));
    await paso("el crédito con su historia", () => procesarElCreditoConSuHistoria(sql, mes.empresaId, conectorDelDemo()));
    const pendientes = await paso("noviembre y el trabajo de cada persona", () => prepararPersonas(sql, mes, conectorDelDemo()));
    await cupoEnElMesDelDemo(sql, mes.empresaId, HOY_DEL_DEMO.slice(0, 7));
    await guardarMarca(sql, mes.empresaId, { entrada, estado: await huellaDelEstado(sql, mes.empresaId) });
    console.log(`demo (${entorno}): la historia de octubre quedó a medio camino`);
    console.log(`  compras leídas de World Office: ${resumen.comprasLeidas} causadas desde la DIAN`);
    console.log(`  ventas leídas: ${resumen.ventasLeidas} (World Office POS en Centro y Cable; el archivo del punto de venta en Circunvalar)`);
    console.log(`  buzón de recepción: ${resumen.correosDelBuzon} correos; ${resumen.noLlegaron} facturas no llegaron a World Office; ${resumen.soportesDelBuzon} soportes sin factura electrónica`);
    for (const p of resumen.procesados) console.log(`  ${p.modulo.padEnd(13)} ${String(p.propuestas).padStart(4)} por revisar, ${p.excepciones} necesitan atención`);
    console.log(`  soportes en papel: ${resumen.soportesEnPapel} de las sedes; ${resumen.documentosDeSoportes} documentos (nota de caja menor y documento soporte) hacia World Office`);
    console.log(`  compras de Centro y Cable: ${resumen.comprasRevisadas} revisadas sin salir y ${resumen.correcciones} corrección hacia World Office`);
    console.log(`  Centro y Cable: ${resumen.aprobados} aprobados en total (${resumen.noAprobados} no se dejaron aprobar y siguen por revisar)`);
    console.log(`  enviados al doble: ${resumen.confirmados} en World Office, ${resumen.devueltos} devueltos`);
    console.log(`  nómina: ${resumen.validadas} validadas por el contador; la de Centro ya autorizada, las otras esperan a la dueña`);
    console.log(`  Centro: cerró octubre (${resumen.cerradaCentro.cerrados} módulos; ${resumen.cerradaCentro.explicadas} casos explicados y ${resumen.cerradaCentro.descartados} sobrantes de inventario: por digitar en World Office o descartados)`);
    console.log("  Cable: con pendientes, entre ellos la nómina por autorizar");
    console.log("  Circunvalar: atrasada, con su lote «Causada por World Office» por revisar y un recibo de caja menor por completar");
    console.log("  modelo de lenguaje: apagado (el recorrido lo enciende en el paso 3b)");
    console.log(`  historia: ${historia.resumen.length / 3} meses antes de octubre (${historia.tablas.documentos.length} documentos en World Office, ${historia.tablas.compras_wo.length} compras, ${historia.tablas.ventas_pos.length} días de ventas)`);
    console.log(`  noviembre hasta el 10: ${pendientes.comprasDeNoviembre} compras nuevas de World Office, ${pendientes.novedades} novedades de nómina, ${pendientes.traspasos} casos entre personas, ${pendientes.invitaciones} invitaciones`);
    // R39: las planillas PILA de octubre, listas para cargar en Nómina, «Seguridad social» (archivos, no la base).
    const planillas = escribirPlanillas();
    console.log(`  planillas PILA de octubre, para cargar como el contador en Nómina, «Seguridad social»: ${planillas.filter((r) => r.endsWith(".csv")).join(", ")}`);
    console.log("siguiente: pnpm dev:doble 3001, y la lista de docs/recorrido.md (pnpm demo --resumen cuenta lo que quedó)");
  } catch (error) {
    if (!(error instanceof BaseSaturada)) throw error;
    console.error(error.message);
    console.error("  la base quedó a medio preparar: la próxima corrida vuelve a empezar desde la siembra.");
    process.exitCode = SALIDA_BASE_SATURADA;
  } finally {
    await sql.end({ timeout: 5 });
  }
});
