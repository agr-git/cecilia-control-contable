// Recorrido por rol contra la aplicación levantada: ENTORNO=pruebas pnpm recorrido http://localhost:3001
// Corre tests/recorrido.test.ts (cada rol entra con su correo y la contraseña de prueba y llega a su pantalla),
// tests/recorrido-columna.test.ts (una factura recorre el ciclo completo por las pantallas),
// tests/recorrido-egresos.test.ts (egresos y conciliación en la pantalla genérica de módulo),
// tests/recorrido-inventarios.test.ts (inventarios y planeación: el faltante, los reportes y un ajuste),
// tests/recorrido-nomina.test.ts (nómina en dos pasos, impuestos con su aviso y una tarifa nueva desde /parametros),
// tests/recorrido-sede.test.ts (la dueña abre una sede y la ve en «Cierre por sede», la ayuda de cada rol, el plan de migración y los comentarios) y
// tests/recorrido-confianza.test.ts (primer uso guiado, sugerencia del modelo marcada, corrección que se vuelve regla,
// aprobación automática, vista como otra persona y resumen semanal) y tests/recorrido-robustez.test.ts (un documento
// sin confirmar que se confirma sin duplicarse, un reverso, la divergencia en «Necesita atención» y el archivo
// histórico en /migracion), tests/guardas.test.ts (R12: cada pantalla fuera del menú de un rol dice que no es suya) y
// tests/recorrido-ingreso.test.ts (R14: ingresar, la invitación, el enlace vencido y la sesión vencida),
// tests/recorrido-marco.test.ts (R12: la barra, Ajustes, el cajón, el foco, Ctrl K y el selector de meses, con
// Playwright) y tests/recorrido-accesos.test.ts (R15: personas y accesos, la ficha, invitar con su enlace, quitar y
// devolver el acceso, y el modelo de lenguaje en Ajustes, con Playwright) y tests/recorrido-inicio-duena.test.ts (R16: el
// inicio de la dueña, autorizar y deshacer, el detalle de una sede y la bitácora por día, con Playwright), tests/recorrido-tu-dia.test.ts (R18) y
// tests/recorrido-contador.test.ts (R19: el inicio, el caso, la nómina y la sede del contador, con Playwright) y
// tests/recorrido-traspasos.test.ts (R20: cada traspaso en las dos pantallas, con dos sesiones). La aplicación va con `pnpm dev:doble`, que deja el modelo de lenguaje en respuestas grabadas.
// R44: suma tests/recorrido-ayuda.test.ts («Tu manual» de cada rol y su vista de impresión, con Playwright).
// R49: suma tests/limpieza-inicio-duena.test.ts (las 15 filas del Inicio de la dueña en la limpieza visual, con Playwright).
// R50: suma tests/limpieza-cierre.test.ts (las 17 filas de «Cierre por sede» y la del contador, con Playwright).
// R51: suma tests/limpieza-sedes.test.ts (las 11 filas de «Sedes», cambiar el nombre por su hoja y los pendientes de
// «Dejar de operar», con Playwright).
// R52: suma tests/limpieza-bandeja.test.ts (las 17 filas de «Bandeja», las del contador y de la auxiliar, los paneles por
// dirección, axe en 390 y 1360 px y 320 px sin desborde; no escribe en la base).
// R53: suma tests/limpieza-documento.test.ts (las 10 filas de «Documento» por rol, «Cambiar» en su hoja y «Más», con
// Playwright).
// R54: suma tests/limpieza-parametros-y-limites.test.ts (las 5 filas de «Parámetros» y la de «Límites», el buscador, el
// botón único y los paneles por dirección, con Playwright; escribe una vigencia de 2099 y la borra al terminar).
// R55: suma tests/limpieza-ajustes.test.ts (las 10 filas de Personas, las 6 de «Se aprueba solo» y la del Modelo, las hojas
// por dirección, quitar y devolver el acceso, y proponer, activar y apagar una condición de prueba que borra al terminar).
// R21: suma tests/recorrido-mi-sede.test.ts (R17, Mi sede con Playwright), que se había quedado fuera y nunca corrió.
// Solo admite una aplicación local: no se recorre nada que esté fuera de esta máquina.
// R58: suma tests/limpieza-modulos-3.test.ts (Nómina e Impuestos limpios, A234).
// R59: suma tests/limpieza-inicios.test.ts (los inicios del contador y de la auxiliar limpios, A236).
// R60: suma tests/limpieza-salida-bitacora-migracion.test.ts (Por enviar, Bitácora y Migración limpias, A238).
// R61: suma tests/limpieza-mi-sede.test.ts (Mi sede y sus pantallas limpias, A240).
// R62: suma tests/limpieza-ayuda.test.ts (Ayuda, «Tu manual», Novedades y Pregunta limpias, A242).
// R57: suma tests/limpieza-modulos-2.test.ts (Conciliación, Inventarios y Planeación limpios, A231).
// R56: suma tests/limpieza-modulos-1.test.ts (las 11 filas de la plantilla de módulo, las 4 de Compras y la de Egresos,
// los paneles por dirección y los otros cinco módulos que abren sin error).
import { spawnSync } from "node:child_process";
import { ErrorDeConfiguracion, principal } from "./_arranque";

// Con `--demo` corre solo tests/recorrido-demo.test.ts, el recorrido de docs/recorrido.md por los cuatro roles, sobre la
// base que deja `ENTORNO=pruebas pnpm demo` (los demás parten del mes recién sembrado).
principal((entorno) => {
  const argumentos = process.argv.slice(2);
  const demo = argumentos.includes("--demo");
  const destino = argumentos.find((a) => a !== "--demo") ?? "http://localhost:3000";
  if (demo) {
    if (!/^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(destino)) {
      throw new ErrorDeConfiguracion("recorrido: la dirección debe ser local, por ejemplo http://localhost:3001 (la que imprime `pnpm dev`).");
    }
    console.log(`recorrido del demo (${entorno}): dueña, auxiliar contable, contador y colaboradora en ${destino}`);
    const corrida = spawnSync("pnpm", ["vitest", "run", "tests/recorrido-demo.test.ts"], { stdio: "inherit", env: { ...process.env, URL_APP: destino, RECORRIDO_DEMO: "1" } });
    process.exitCode = corrida.status ?? 1;
    return;
  }
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(destino)) {
    throw new ErrorDeConfiguracion("recorrido: la dirección debe ser local, por ejemplo http://localhost:3001 (la que imprime `pnpm dev`).");
  }
  console.log(`recorrido (${entorno}): cada rol entra con su correo y la contraseña de prueba en ${destino}`);
  const corrida = spawnSync("pnpm", ["vitest", "run", "tests/recorrido.test.ts", "tests/recorrido-columna.test.ts", "tests/recorrido-egresos.test.ts", "tests/recorrido-inventarios.test.ts", "tests/recorrido-nomina.test.ts", "tests/recorrido-sede.test.ts", "tests/recorrido-confianza.test.ts", "tests/recorrido-robustez.test.ts", "tests/guardas.test.ts", "tests/recorrido-marco.test.ts", "tests/recorrido-ingreso.test.ts", "tests/recorrido-accesos.test.ts", "tests/recorrido-inicio-duena.test.ts", "tests/recorrido-mi-sede.test.ts", "tests/recorrido-tu-dia.test.ts", "tests/recorrido-contador.test.ts", "tests/recorrido-traspasos.test.ts", "tests/recorrido-ayuda.test.ts", "tests/limpieza-inicio-duena.test.ts", "tests/limpieza-cierre.test.ts", "tests/limpieza-sedes.test.ts", "tests/limpieza-bandeja.test.ts", "tests/limpieza-documento.test.ts", "tests/limpieza-parametros-y-limites.test.ts", "tests/limpieza-ajustes.test.ts", "tests/limpieza-modulos-1.test.ts", "tests/limpieza-modulos-2.test.ts", "tests/limpieza-modulos-3.test.ts", "tests/limpieza-inicios.test.ts", "tests/limpieza-salida-bitacora-migracion.test.ts", "tests/limpieza-mi-sede.test.ts", "tests/limpieza-ayuda.test.ts"], { stdio: "inherit", env: { ...process.env, URL_APP: destino } });
  process.exitCode = corrida.status ?? 1;
});
