// R12 · S15: la guarda del servidor es el menú. Cada pantalla que no está en el menú, en Ajustes ni en «Ir a…» de un rol
// le dice «No tienes acceso a esta parte. Pídeselo a <dueña>.» (R26) y no muestra nada suyo; cada una que sí está, se abre. Recorre la aplicación
// levantada como un navegador sin JavaScript (tests/_navegador.ts). Solo lee: no escribe en la base.
//   ENTORNO=pruebas URL_APP=http://localhost:3001 pnpm vitest run tests/guardas.test.ts
// La lanza `ENTORNO=pruebas pnpm recorrido http://localhost:3001`. Sin URL_APP queda saltada.
import { describe, expect, it } from "vitest";
import { navegacionDe } from "../components/marco/navegacion";
import { NOMBRE_ROL, type Rol } from "../nucleo/permisos";
import { Navegador, URL_APP, visible } from "./_navegador";

const activa = process.env.ENTORNO === "pruebas" && URL_APP !== "";

// Todas las pantallas de la aplicación (una por ruta; los módulos, cada uno). R15: con /modelo, que antes era una tarjeta de /accesos.
const MODULOS = ["compras", "egresos", "conciliacion", "inventarios", "planeacion", "nomina", "impuestos"].map((m) => `/modulos/${m}`);
const PANTALLAS = ["/panel", "/cierre", "/bandeja", "/accesos", "/aprobacion", "/bitacora", "/salida", "/parametros", "/sedes", "/sedes/nueva", "/modelo", "/migracion", "/ayuda", "/limites", "/mi-sede", "/tu-dia", "/de-las-sedes", "/inicio", ...MODULOS]; // R18: Tu día y De las sedes, de la auxiliar; R19: el inicio del contador

const QUIEN: Record<Rol, string> = { dueno: "Cecilia Marulanda", contador: "Hernán Ospina", auxiliar: "Natalia Restrepo", colaborador: "Luz Dary Henao" };
// R26: el aviso dice a quién pedir el acceso, no de qué rol es la pantalla.
const AVISO = "No tienes acceso a esta parte. Pídeselo a Cecilia Marulanda.";

describe.skipIf(!activa)("guardas de servidor = menú (S15)", () => {
  for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as Rol[]) {
    it(`${NOMBRE_ROL[rol]}: lo del menú se abre; lo demás dice que no tiene acceso`, async () => {
      const navegador = new Navegador();
      const entrada = await navegador.ingresar(QUIEN[rol]);
      expect(entrada.destino).not.toBe("/ingreso");
      const delMenu = new Set(navegacionDe(rol).todas.map((e) => e.ruta.split("#")[0]?.split("?")[0]));
      for (const ruta of PANTALLAS) {
        const { estado, destino, html } = await navegador.pedir(ruta);
        expect(estado, `${rol} ${ruta}`).toBe(200);
        expect(destino, `${rol} ${ruta}`).toBeNull();
        const texto = visible(html);
        // R27: /sedes/nueva es pantalla hija de «Sedes»: la abre quien abre /sedes.
        const deSuMenu = delMenu.has(ruta) || (ruta === "/sedes/nueva" && delMenu.has("/sedes"));
        if (deSuMenu) expect(texto, `${rol} ${ruta} debería abrirse`).not.toContain(AVISO);
        else expect(texto, `${rol} ${ruta} no es de su menú`).toContain(AVISO);
      }
    }, 240_000);
  }
});
