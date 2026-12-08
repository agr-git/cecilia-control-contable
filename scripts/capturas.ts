// Capturas y medidas de la interfaz con Playwright y axe, en teléfono (390×844) y escritorio (1360×900).
//   pnpm capturas http://localhost:3001                     pantallas reales por persona → docs/diseno/capturas/antes/
//   pnpm capturas http://localhost:3001 --salida <carpeta>  otro destino (por ejemplo docs/diseno/capturas/despues)
//   … --detectar                                            además pasa cada página por `impeccable detect --cdp`
//   … --solo panel,cierre,contador-bandeja,colaboradora     solo esas pantallas (R48): por clave («panel»), por persona y
//                                                           clave («contador-bandeja») o la persona entera («colaboradora»);
//                                                           las claves son las de PERSONAS, abajo
//   … --presupuesto                                         además mide, en 390 px y sin tocar nada, las palabras a la
//                                                           vista y las de antes del primer botón, con la cuenta de la
//                                                           maqueta (nucleo/presupuesto-de-palabras.ts), las compara con
//                                                           la regla 2 (docs/diseno/limpieza/03-reglas.md) y sale con
//                                                           código 1 si alguna pasa, con pantalla, rol, medido y presupuesto
//   … --escala 2                                            las imágenes al doble de densidad, como un teléfono real (por
//                                                           omisión 1; las medidas en px de CSS no cambian). A escala 1,
//                                                           Chromium en Linux redondea el avance de cada letra a píxeles
//                                                           enteros y Figtree se ve con huecos («Cont raseña»)
// Necesita la aplicación levantada (pnpm dev:doble 3001). Solo admite una dirección local. No escribe en la base: entra
// con el correo y la contraseña de prueba de cada persona en /ingreso (R22; DEMO_PASSWORD, que carga de .env.local) y
// solo pide páginas. No imprime ningún valor de .env.local.
//
// Mide, como la auditoría de diseño anterior:
//   · dónde empieza el contenido en el teléfono (el <main> y su primer título), en píxeles;
//   · controles de menos de 44 px en el teléfono y de 24 px en escritorio (los enlaces dentro de una frase, aparte);
//   · contraste de texto (4,5:1) con la regla color-contrast de axe, y las demás violaciones de WCAG 2.2 AA;
//   · contraste de bordes de campos y del indicador de foco contra su fondo (3:1);
//   · recorrido con el teclado: cuántos Tab hasta el contenido, si cada foco se ve y si algo lo tapa;
//   · desplazamiento horizontal y campos de menos de 16 px en el teléfono.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { type Browser, type Page } from "@playwright/test";
import { lanzarNavegador } from "./_navegador";
import { config } from "dotenv";
import type { Rol } from "../nucleo/permisos";
import { medirArbol, revisarPresupuesto, type Falla } from "../nucleo/presupuesto-de-palabras";
import { arbolDelDom, FILAS_DEL_PRODUCTO } from "./_arbol-del-dom";
import { argumentoDe, clavesDeSolo, pasaElFiltro } from "./_argumentos";
import { contrasenaDePrueba, correoDe } from "./_entrar";

type Vista = "telefono" | "escritorio";
const VISTAS: Record<Vista, { width: number; height: number }> = {
  telefono: { width: 390, height: 844 },
  escritorio: { width: 1360, height: 900 },
};

const AMBAS: Vista[] = ["telefono", "escritorio"];

interface Pantalla {
  clave: string;
  ruta: string; // «@documento» = el primer documento que enlaza la bandeja; «@ficha…» = una ficha de Personas y accesos (R15); «@sede:Nombre» = /cierre/<id> de esa sede, abierta (R16, R50); «@en-sedes:Nombre[?…]» = /sedes/<id> (R51); «@bandeja-doc», «@bandeja-grupo» y «@bandeja-casos» = /bandeja con el panel de su primera fila abierto (R52); «@fila:<ruta>|<atributo>|<prefijo>» = esa pantalla con el panel de su primera fila (R56); «@enlace:<ruta>|<selector>» = adonde lleva el primer enlace de esa pantalla que cumple el selector (R61)
  vistas: Vista[];
  // R14: lo que hace la persona antes de la captura (llenar y enviar el ingreso, por ejemplo).
  preparar?: (pagina: Page) => Promise<void>;
}

// R14 · Los estados de «Ingresar» de la maqueta (vistas-1-ingreso.js). «Cargando» dura lo que tarda el servidor y no
// se captura; «Elegir empresa» es «más adelante» y no existe. La invitación se captura solo con
// CAPTURAS_ENLACE=<dirección /entrar#… que imprime `ENTORNO=pruebas pnpm demo --enlace`>; el enlace se gasta solo si
// alguien lo usa, y la captura no lo usa. Las cuentas de los intentos son ficticias, no existen y son nuevas en cada
// corrida y vista: así el error dice «Te quedan 4» y los intentos llegan justo a 5.
const CORRIDA = Date.now().toString(36);
let cuentasUsadas = 0;
const cuentaNueva = (uso: string): string => `capturas-${uso}-${CORRIDA}-${(cuentasUsadas += 1)}@cecilia.test`;
async function intentarIngresar(pagina: Page, correo: string, veces: number): Promise<void> {
  for (let i = 0; i < veces; i += 1) {
    if (await pagina.getByText("Hiciste 5 intentos.").count()) return;
    await pagina.getByLabel("Correo").fill(correo);
    await pagina.getByLabel("Contraseña", { exact: true }).fill(`no-es-esta-${i}`);
    await pagina.getByRole("button", { name: "Ingresar", exact: true }).click();
    await pagina.getByText(i + 1 >= 5 ? /Hiciste 5 intentos/ : new RegExp(`Te quedan? ${4 - i} intentos?`)).first().waitFor({ timeout: 30_000 });
  }
}
const ENLACE_DE_CAPTURAS = process.env.CAPTURAS_ENLACE ?? "";
const ENLACE_QUE_NO_EXISTE = "/entrar#capturas-r14-enlace-que-no-existe-000000";
const ESTADOS_DEL_INGRESO: Pantalla[] = [
  { clave: "ingreso", ruta: "/ingreso", vistas: AMBAS },
  { clave: "error", ruta: "/ingreso", vistas: AMBAS, preparar: (p) => intentarIngresar(p, cuentaNueva("error"), 1) },
  { clave: "intentos", ruta: "/ingreso", vistas: AMBAS, preparar: (p) => intentarIngresar(p, cuentaNueva("intentos"), 5) },
  { clave: "olvide", ruta: "/ingreso?vista=olvide", vistas: AMBAS },
  { clave: "sin-acceso", ruta: "/ingreso?motivo=sin-acceso", vistas: AMBAS },
  { clave: "sesion-vencida", ruta: "/ingreso?motivo=sesion-vencida&volver=%2Faccesos", vistas: AMBAS },
  { clave: "vencido", ruta: ENLACE_QUE_NO_EXISTE, vistas: AMBAS },
  ...(ENLACE_DE_CAPTURAS ? [{ clave: "invitacion", ruta: `/entrar#${ENLACE_DE_CAPTURAS.split("#")[1] ?? ""}`, vistas: AMBAS }] : []),
];

interface Persona {
  clave: string;
  nombre: string | null; // null = sin entrar (la pantalla de ingreso)
  pantallas: Pantalla[];
}


const PERSONAS: Persona[] = [
  { clave: "ingreso", nombre: null, pantallas: ESTADOS_DEL_INGRESO },
  {
    clave: "duena",
    nombre: "Cecilia Marulanda",
    pantallas: [
      { clave: "panel", ruta: "/panel", vistas: AMBAS },
      // R16: el cierre en su entrada, Circunvalar (la atrasada) y Cable abiertas (R50: /cierre/<id>), y la ayuda en tres momentos.
      { clave: "cierre", ruta: "/cierre", vistas: AMBAS },
      { clave: "sede-circunvalar", ruta: "@sede:Circunvalar", vistas: AMBAS },
      { clave: "sede-cable", ruta: "@sede:Cable", vistas: AMBAS },
      // R58: Nómina e Impuestos de la dueña (la línea del pago de la planilla, «Devolverla al contador…» e «Impuestos de la empresa»).
      { clave: "modulo-nomina", ruta: "/modulos/nomina", vistas: AMBAS },
      { clave: "modulo-nomina-revisar", ruta: "/modulos/nomina?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-impuestos-empresa", ruta: "/modulos/impuestos?pestana=empresa", vistas: AMBAS },
      { clave: "ayuda", ruta: "/ayuda", vistas: AMBAS },
      // R62: «Quién hace qué» abierto y «Tu manual» con sus bloques plegados.
      { clave: "ayuda-quien", ruta: "/ayuda?panel=quien-hace-que", vistas: AMBAS },
      { clave: "manual", ruta: "/ayuda/manual", vistas: AMBAS },
      { clave: "accesos", ruta: "/accesos", vistas: AMBAS },
      // R15: la ficha de Brayan, la matriz fina, invitar, el modelo y la sede en dos pasos.
      { clave: "ficha", ruta: "@ficha", vistas: AMBAS },
      { clave: "ficha-por-sede", ruta: "@ficha?cambiar=sede", vistas: AMBAS },
      { clave: "ficha-propia", ruta: "@ficha-propia", vistas: AMBAS },
      { clave: "invitar", ruta: "/accesos/invitar", vistas: AMBAS },
      { clave: "modelo", ruta: "/modelo", vistas: AMBAS },
      { clave: "aprobacion", ruta: "/aprobacion", vistas: AMBAS },
      // R55: las hojas de la ficha, de «Se aprueba solo» y del modelo.
      { clave: "ficha-rol", ruta: "@ficha?panel=rol", vistas: AMBAS },
      { clave: "ficha-puede", ruta: "@ficha?panel=puede", vistas: AMBAS },
      { clave: "ficha-mas", ruta: "@ficha?panel=mas", vistas: AMBAS },
      { clave: "aprobacion-nunca", ruta: "/aprobacion?panel=nunca", vistas: AMBAS },
      { clave: "aprobacion-proponer", ruta: "/aprobacion?panel=proponer", vistas: AMBAS },
      { clave: "modelo-llave", ruta: "/modelo?panel=llave", vistas: AMBAS },
      // R51: Sedes, la ficha de Circunvalar con sus hojas y abrir una sede en dos pasos.
      { clave: "sedes", ruta: "/sedes", vistas: AMBAS },
      { clave: "sedes-circunvalar", ruta: "@en-sedes:Circunvalar", vistas: AMBAS },
      { clave: "sedes-circunvalar-nombre", ruta: "@en-sedes:Circunvalar?panel=nombre", vistas: AMBAS },
      { clave: "sedes-circunvalar-municipio", ruta: "@en-sedes:Circunvalar?panel=municipio", vistas: AMBAS },
      { clave: "sedes-circunvalar-aviso", ruta: "@en-sedes:Circunvalar?panel=aviso", vistas: AMBAS },
      { clave: "sedes-circunvalar-operar", ruta: "@en-sedes:Circunvalar?panel=operar&desde=2026-12-01", vistas: AMBAS },
      { clave: "sede-nueva", ruta: "/sedes/nueva", vistas: AMBAS },
      { clave: "sede-nueva-paso-2", ruta: "/sedes/nueva?paso=2&nombre=Norte&municipio=Armenia&codigo_municipio=63001&centro_costo_wo=CC-04&bodega_wo=BOD-04", vistas: AMBAS },
      { clave: "bitacora", ruta: "/bitacora", vistas: AMBAS },
      // R60: la bitácora filtrada por tipo y Migración, con sus paneles.
      { clave: "bitacora-filtro", ruta: "/bitacora?tipo=aprobaciones", vistas: AMBAS },
      { clave: "migracion", ruta: "/migracion", vistas: AMBAS },
      { clave: "migracion-plan", ruta: "/migracion#plan", vistas: AMBAS },
      { clave: "migracion-paso", ruta: "/migracion?panel=paso-4", vistas: AMBAS },
      { clave: "migracion-cargar", ruta: "/migracion?panel=cargar", vistas: AMBAS },
      { clave: "migracion-buscar", ruta: "/migracion?tercero=900100001&desde=2024-01-01&hasta=2024-12-31", vistas: AMBAS },
      { clave: "migracion-cuadre", ruta: "/migracion?panel=cuadre", vistas: AMBAS },
      { clave: "migracion-partidas", ruta: "/migracion?panel=partidas-abiertas", vistas: AMBAS },
      { clave: "limites", ruta: "/limites", vistas: AMBAS },
      { clave: "limites-modulo", ruta: "/limites?panel=modulo-compras", vistas: AMBAS }, // R54: un módulo en su panel
      { clave: "parametros", ruta: "/parametros", vistas: AMBAS }, // R54: «Cambiar una decisión» y las decisiones de la empresa
      { clave: "parametros-panel", ruta: "/parametros?panel=parametro-cruce.tolerancia", vistas: AMBAS }, // R54: una decisión en su panel
      { clave: "parametros-cambiar", ruta: "/parametros?panel=agregar", vistas: AMBAS }, // R54: el formulario en su panel
      // R52: su bandeja, con «Te toca a ti» arriba, y el panel de su primera nómina por autorizar.
      { clave: "bandeja", ruta: "/bandeja", vistas: AMBAS },
      { clave: "bandeja-documento", ruta: "@bandeja-doc", vistas: AMBAS },
      // R53: el documento, con la hoja «Cambiar el centro de costo» y con «Más» abiertas.
      { clave: "documento", ruta: "@documento", vistas: AMBAS },
      { clave: "documento-cambiar", ruta: "@documento#cambiar-centro", vistas: AMBAS },
      { clave: "documento-mas", ruta: "@documento#mas", vistas: AMBAS },
    ],
  },
  // R10 (A13, pendiente desde R7): la auxiliar contable, dueña de la bandeja de cada día.
  {
    clave: "auxiliar",
    nombre: "Natalia Restrepo",
    pantallas: [
      // R18 (DR-19): su inicio, «Tu día», y «De las sedes».
      { clave: "tu-dia", ruta: "/tu-dia", vistas: AMBAS },
      { clave: "de-las-sedes", ruta: "/de-las-sedes", vistas: AMBAS },
      // R59: «Tu día» con otro paso abierto, «Esperando a otros» abierto, lo devuelto por World Office en su panel y
      // «Tus primeros pasos»; «De las sedes» con el panel de un soporte nuevo.
      { clave: "tu-dia-paso-5", ruta: "/tu-dia?paso=5", vistas: AMBAS },
      { clave: "tu-dia-esperando", ruta: "/tu-dia#esperando-a-otros", vistas: AMBAS },
      { clave: "tu-dia-devuelto", ruta: '@fila:/tu-dia|data-panel-abre^="devuelto-"|', vistas: AMBAS },
      { clave: "tu-dia-primeros-pasos", ruta: "/tu-dia?guia=1", vistas: AMBAS },
      { clave: "de-las-sedes-soporte", ruta: '@fila:/de-las-sedes|data-panel-abre^="soporte-"|', vistas: AMBAS },
      { clave: "bandeja", ruta: "/bandeja", vistas: AMBAS },
      // R52: el panel de un documento distinto y el de un grupo por regla, abiertos por dirección.
      { clave: "bandeja-documento", ruta: "@bandeja-doc", vistas: AMBAS },
      { clave: "bandeja-grupo", ruta: "@bandeja-grupo", vistas: AMBAS },
      { clave: "documento", ruta: "@documento", vistas: AMBAS },
      { clave: "documento-cambiar", ruta: "@documento#cambiar-centro", vistas: AMBAS }, // R53
      { clave: "documento-mas", ruta: "@documento#mas", vistas: AMBAS }, // R53
      { clave: "salida", ruta: "/salida", vistas: AMBAS },
      // R60: Por enviar a World Office, con el panel de un documento, «Más», lo que falta por salir y otra ficha.
      { clave: "salida-documento", ruta: '@fila:/salida?vista=en-wo|data-panel-abre^="doc-"|', vistas: AMBAS },
      { clave: "salida-mas", ruta: "/salida?panel=mas", vistas: AMBAS },
      { clave: "salida-falta", ruta: "/salida?panel=lo-que-falta", vistas: AMBAS },
      { clave: "salida-en-wo", ruta: "/salida?vista=en-wo", vistas: AMBAS },
      { clave: "aprobacion", ruta: "/aprobacion", vistas: AMBAS },
      // R56: la plantilla de módulo limpia, como la auxiliar.
      { clave: "modulo-compras", ruta: "/modulos/compras", vistas: AMBAS },
      { clave: "modulo-compras-atencion", ruta: "/modulos/compras?pestana=atencion", vistas: AMBAS },
      { clave: "modulo-egresos", ruta: "/modulos/egresos?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-egresos-cargar", ruta: "/modulos/egresos?pestana=fuentes&panel=cargar", vistas: AMBAS },
      { clave: "ayuda", ruta: "/ayuda", vistas: AMBAS },
    ],
  },
  {
    clave: "contador",
    nombre: "Hernán Ospina",
    pantallas: [
      // R21: su inicio desde R19 (DR-20) y una sede con «Fuera de la plataforma» (S25; R50: al pie de su tarjeta).
      { clave: "inicio", ruta: "/inicio", vistas: AMBAS },
      // R59: su inicio con «Necesita atención» y «Esperando a otros» abiertos.
      { clave: "inicio-atencion", ruta: "/inicio#necesita-atencion", vistas: AMBAS },
      { clave: "inicio-esperando", ruta: "/inicio#esperando-a-otros", vistas: AMBAS },
      { clave: "cierre", ruta: "/cierre", vistas: AMBAS }, // R50: «Cierre por sede» del contador, con lo suyo al pie de cada sede
      { clave: "sede-cable", ruta: "@sede:Cable", vistas: AMBAS },
      { clave: "atencion", ruta: "/bandeja?vista=atencion", vistas: AMBAS }, // R10: su inicio de R7 a R18
      { clave: "atencion-casos", ruta: "@bandeja-casos", vistas: AMBAS }, // R52: los casos de un módulo, en su panel
      { clave: "soportes", ruta: "/modulos/compras?pestana=soportes", vistas: AMBAS }, // R10: R5 y R9
      { clave: "bandeja", ruta: "/bandeja", vistas: AMBAS },
      { clave: "bandeja-documento", ruta: "@bandeja-doc", vistas: AMBAS }, // R52
      { clave: "documento", ruta: "@documento", vistas: AMBAS },
      { clave: "documento-cambiar", ruta: "@documento#cambiar-centro", vistas: AMBAS }, // R53
      { clave: "documento-mas", ruta: "@documento#mas", vistas: AMBAS }, // R53
      { clave: "modulo-compras", ruta: "/modulos/compras", vistas: AMBAS },
      // R56: la plantilla de módulo limpia, Compras y Egresos, con sus paneles.
      { clave: "modulo-compras-buzon", ruta: "/modulos/compras?pestana=fuentes&panel=buzon", vistas: AMBAS },
      { clave: "modulo-compras-revisar", ruta: "/modulos/compras?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-compras-atencion", ruta: "/modulos/compras?pestana=atencion", vistas: AMBAS },
      { clave: "modulo-compras-caso", ruta: "@fila:/modulos/compras?pestana=atencion|data-caso|caso-", vistas: AMBAS },
      { clave: "soportes-panel", ruta: "@fila:/modulos/compras?pestana=soportes|data-soporte|soporte-", vistas: AMBAS },
      { clave: "modulo-egresos", ruta: "/modulos/egresos?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-egresos-anticipo", ruta: "@fila:/modulos/egresos?pestana=revisar|data-anticipo|anticipo-", vistas: AMBAS },
      { clave: "modulo-egresos-atencion", ruta: "/modulos/egresos?pestana=atencion", vistas: AMBAS },
      { clave: "modulo-nomina", ruta: "/modulos/nomina", vistas: AMBAS },
      // R58: Nómina e Impuestos, en sus pestañas y con sus paneles y un bloque de «Impuestos de la empresa» abierto.
      { clave: "modulo-nomina-novedad", ruta: "@fila:/modulos/nomina|data-novedad|novedad-", vistas: AMBAS },
      { clave: "modulo-nomina-seguridad", ruta: "/modulos/nomina?panel=seguridad-social", vistas: AMBAS },
      { clave: "modulo-nomina-prestaciones", ruta: "/modulos/nomina?mes=2026-06", vistas: AMBAS },
      { clave: "modulo-nomina-prima", ruta: "/modulos/nomina?mes=2026-06&panel=prestaciones-prima", vistas: AMBAS },
      { clave: "modulo-nomina-revisar", ruta: "/modulos/nomina?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-nomina-atencion", ruta: "/modulos/nomina?pestana=atencion", vistas: AMBAS },
      { clave: "modulo-impuestos", ruta: "/modulos/impuestos?pestana=fuentes", vistas: AMBAS },
      { clave: "modulo-impuestos-auxiliar", ruta: "/modulos/impuestos?pestana=fuentes&panel=auxiliar", vistas: AMBAS },
      { clave: "modulo-impuestos-revisar", ruta: "/modulos/impuestos?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-impuestos-atencion", ruta: "/modulos/impuestos?pestana=atencion", vistas: AMBAS },
      { clave: "modulo-impuestos-empresa", ruta: "/modulos/impuestos?pestana=empresa", vistas: AMBAS },
      { clave: "modulo-impuestos-bloque", ruta: "/modulos/impuestos?pestana=empresa#bloque-reteica", vistas: AMBAS },
      { clave: "inventarios-empaques", ruta: "/modulos/inventarios?pestana=revisar&clase=empaque", vistas: AMBAS }, // R34: el filtro por clase
      // R57: Conciliación bancaria, Inventarios y Planeación de compras, en sus tres pestañas y con sus paneles.
      { clave: "modulo-conciliacion", ruta: "/modulos/conciliacion?pestana=fuentes", vistas: AMBAS },
      { clave: "modulo-conciliacion-revisar", ruta: "/modulos/conciliacion?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-conciliacion-reporte", ruta: '@fila:/modulos/conciliacion?pestana=revisar|data-panel-abre^="reporte-"|', vistas: AMBAS },
      { clave: "modulo-conciliacion-creditos", ruta: "/modulos/conciliacion?pestana=revisar&panel=creditos", vistas: AMBAS },
      { clave: "modulo-conciliacion-atencion", ruta: "/modulos/conciliacion?pestana=atencion", vistas: AMBAS },
      { clave: "modulo-inventarios", ruta: "/modulos/inventarios?pestana=fuentes", vistas: AMBAS },
      { clave: "modulo-inventarios-revisar", ruta: "/modulos/inventarios?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-inventarios-clase", ruta: '@fila:/modulos/inventarios?pestana=revisar&clase=empaque|data-panel-abre^="reporte-"|', vistas: AMBAS },
      { clave: "modulo-inventarios-atencion", ruta: "/modulos/inventarios?pestana=atencion", vistas: AMBAS },
      { clave: "modulo-planeacion", ruta: "/modulos/planeacion?pestana=fuentes", vistas: AMBAS },
      { clave: "modulo-planeacion-revisar", ruta: "/modulos/planeacion?pestana=revisar", vistas: AMBAS },
      { clave: "modulo-planeacion-pedido", ruta: '@fila:/modulos/planeacion?pestana=revisar|data-panel-abre^="pedido-"|', vistas: AMBAS },
      { clave: "modulo-planeacion-atencion", ruta: "/modulos/planeacion?pestana=atencion", vistas: AMBAS },
      { clave: "salida", ruta: "/salida", vistas: AMBAS },
      { clave: "salida-por-digitar", ruta: "/salida?panel=por-digitar", vistas: AMBAS }, // R60: «Ya lo digité en World Office»
      { clave: "parametros", ruta: "/parametros", vistas: AMBAS },
      { clave: "parametros-panel", ruta: "/parametros?panel=parametro-nomina.salario_minimo", vistas: AMBAS }, // R54: un fijo en su panel
      { clave: "aprobacion", ruta: "/aprobacion", vistas: AMBAS }, // R55: lo que espera a la dueña y proponer, en su hoja
      { clave: "aprobacion-proponer", ruta: "/aprobacion?panel=proponer", vistas: AMBAS }, // R55
      { clave: "parametros-agregar", ruta: "/parametros?panel=agregar", vistas: AMBAS }, // R54
      { clave: "limites", ruta: "/limites", vistas: AMBAS }, // R54
    ],
  },
  {
    clave: "colaboradora",
    nombre: "Luz Dary Henao",
    pantallas: [
      { clave: "mi-sede", ruta: "/mi-sede", vistas: AMBAS },
      // R17: las pantallas de Mi sede (DR-18).
      { clave: "subir", ruta: "/mi-sede/subir", vistas: AMBAS },
      { clave: "caja", ruta: "/mi-sede/caja", vistas: AMBAS },
      { clave: "conteo", ruta: "/mi-sede/conteo", vistas: AMBAS }, // R34: las tres clases, en el teléfono
      { clave: "novedades", ruta: "/mi-sede/novedades", vistas: AMBAS },
      { clave: "cargaste", ruta: "/mi-sede/cargaste", vistas: AMBAS },
      // R61: la hoja de un proveedor de «Lo que te toca pedir esta semana» y «Lo que llegó» (la primera compra por confirmar).
      { clave: "mi-sede-pedido", ruta: "/mi-sede?panel=pedido-0", vistas: AMBAS },
      { clave: "llego", ruta: '@enlace:/mi-sede|main a[href^="/mi-sede/llego"]', vistas: AMBAS },
      { clave: "carga-compras", ruta: "/modulos/compras?pestana=fuentes", vistas: AMBAS },
      { clave: "carga-inventarios", ruta: "/modulos/inventarios?pestana=fuentes&panel=cargar", vistas: AMBAS }, // R56: la hoja de carga
      { clave: "modulo-planeacion-revisar", ruta: "/modulos/planeacion?pestana=revisar", vistas: AMBAS }, // R57: su sede, por proveedor
      { clave: "modulo-planeacion-pedido", ruta: '@fila:/modulos/planeacion?pestana=revisar|data-panel-abre^="pedido-"|', vistas: AMBAS }, // R57: copiar el pedido
      { clave: "ayuda", ruta: "/ayuda", vistas: AMBAS },
      // R62: su manual y la pregunta sobre un documento (si «Te falta hoy» trae una; si no, se salta).
      { clave: "manual", ruta: "/ayuda/manual", vistas: AMBAS },
      { clave: "pregunta", ruta: '@enlace:/mi-sede|main a[href^="/mi-sede/pregunta"]', vistas: AMBAS },
    ],
  },
];


const PUERTO_CDP = 9333;

interface Medidas {
  persona: string;
  pantalla: string;
  vista: Vista;
  ruta: string;
  llegoA: string;
  inicioDelMain: number | null;
  inicioDelTitulo: number | null;
  desbordaDeLado: boolean;
  /** R16: palabras del contenido (`main`, sin la barra) visibles sin desplazarse; conteo del DOM, como `medida.md`. */
  palabrasPrimerPantallazo: number;
  /** R16: alto de la página, en px. */
  alto: number;
  controles: { total: number; pequenos: number; pequenosEnFrase: number; minimo: number; ejemplos: string[] };
  camposMenoresDe16: number;
  axe: { violaciones: { regla: string; impacto: string | null; nodos: number }[]; contrasteDeTexto: { texto: string; ratio: number; fg: string; bg: string }[] };
  bordesDeCampos: { total: number; bajoTres: number; minimo: number | null };
  teclado: { tabsHastaElContenido: number | null; saltarAlContenido: boolean; focos: number; sinIndicador: number; indicadorBajoTres: number; tapados: number; ejemplosSinIndicador: string[] };
  detector?: { hallazgos: number; reglas: Record<string, number> } | { error: string };
  /** R48, con --presupuesto y solo en el teléfono: la medida de la regla 2 y lo que pasa del presupuesto. */
  presupuesto?: { palabras: number; antesDelBoton: number; hayBoton: boolean; filas: number; primerDia: boolean; tope: string; fallas: Falla[] };
}

// R48: la persona de las capturas y su rol (la tabla de presupuesto va por rol). «ingreso» no tiene rol: no se mide.
const ROL_DE_PERSONA: Record<string, Rol> = { duena: "dueno", contador: "contador", auxiliar: "auxiliar", colaboradora: "colaborador" };

async function medirPresupuesto(pagina: Page, rol: Rol): Promise<NonNullable<Medidas["presupuesto"]> | null> {
  const arbol = await pagina.evaluate(arbolDelDom, { raiz: "main", filas: FILAS_DEL_PRODUCTO });
  if (!arbol) return null;
  const medida = medirArbol(arbol);
  // [S] El primer día se reconoce por la guía «Por dónde empiezo» a la vista en el contenido.
  const primerDia = await pagina.locator("main").getByText("Por dónde empiezo").first().isVisible().catch(() => false);
  const ruta = new URL(pagina.url()).pathname;
  const { presupuesto, fallas } = revisarPresupuesto(ruta, rol, medida, { primerDia });
  const tope = !presupuesto
    ? "sin presupuesto de palabras"
    : presupuesto.tipo === "lista"
      ? `${presupuesto.fijo} + ${presupuesto.porFila} × ${medida.filas} filas = ${presupuesto.fijo + presupuesto.porFila * medida.filas}`
      : `${primerDia && presupuesto.primerDia ? presupuesto.primerDia : presupuesto.palabras} (${presupuesto.fuente})`;
  return { ...medida, primerDia, tope, fallas };
}

function argumento(nombre: string): string | undefined {
  return argumentoDe(process.argv, nombre);
}

// Densidad de las imágenes (ver «--escala» arriba): 1 o 2.
const ESCALA = argumento("--escala") === "2" ? 2 : 1;

async function esperarContenido(pagina: Page): Promise<void> {
  await pagina.waitForLoadState("load");
  // Las pantallas cargan su contenido dentro de un límite de espera: se espera a que se vaya el «Cargando…».
  await pagina
    .waitForFunction(() => !/Cargando…|Preparando el resumen/.test(document.body.innerText), undefined, { timeout: 30_000 })
    .catch(() => undefined);
  await pagina.waitForTimeout(400);
}

async function entrar(pagina: Page, base: string, nombre: string): Promise<void> {
  await pagina.goto(new URL("/ingreso", base).toString());
  await esperarContenido(pagina);
  await pagina.getByLabel("Correo").fill(correoDe(nombre));
  await pagina.getByLabel("Contraseña", { exact: true }).fill(contrasenaDePrueba());
  await pagina.getByRole("button", { name: "Ingresar", exact: true }).click();
  await pagina.waitForURL((url) => !url.pathname.startsWith("/ingreso"), { timeout: 30_000 });
  await esperarContenido(pagina);
}

// Medidas dentro de la página. Los colores se pasan por un lienzo de 1×1 para leerlos en sRGB sea cual sea su
// formato (oklch, oklab, rgb), y el fondo se compone subiendo por los ancestros.
async function medirEnPagina(pagina: Page, vista: Vista) {
  return pagina.evaluate((minimo) => {
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = 1;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true })!;
    const rgba = (color: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
    };
    const sobre = (arriba: [number, number, number, number], abajo: [number, number, number]): [number, number, number] =>
      [0, 1, 2].map((i) => arriba[i]! * arriba[3] + abajo[i]! * (1 - arriba[3])) as [number, number, number];
    const fondoDe = (el: Element | null): [number, number, number] => {
      const capas: [number, number, number, number][] = [];
      for (let e = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (c[3] > 0) capas.push(c);
        if (c[3] >= 1) break;
      }
      let resultado: [number, number, number] = [255, 255, 255];
      for (const capa of capas.reverse()) resultado = sobre(capa, resultado);
      return resultado;
    };
    const luminancia = (c: [number, number, number]): number => {
      const [r, g, b] = c.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: [number, number, number], b: [number, number, number]): number => {
      const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
      return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
    };
    const visible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const describir = (el: Element): string => `${el.tagName.toLowerCase()} «${(el.textContent ?? (el as HTMLInputElement).name ?? "").trim().slice(0, 40)}»`;

    const main = document.querySelector("main");
    const titulo = document.querySelector("main h1, main h2, h1");
    const inicio = (el: Element | null): number | null => (el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null);

    // Fuera de la cuenta: lo oculto a la vista con `sr-only` (por ejemplo «Saltar al contenido» antes de enfocarlo, o
    // el campo de archivo detrás de su etiqueta), que no es un objetivo táctil.
    const oculto = (el: Element): boolean => {
      const s = getComputedStyle(el);
      return s.position === "absolute" && (s.clip === "rect(0px, 0px, 0px, 0px)" || s.clipPath === "inset(50%)");
    };
    const interactivos = [...document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [tabindex]:not([tabindex="-1"])')].filter((el) => visible(el) && !oculto(el));
    let pequenos = 0;
    let enFrase = 0;
    let menor = Infinity;
    const ejemplos: string[] = [];
    for (const el of interactivos) {
      const r = el.getBoundingClientRect();
      // Una casilla dentro de su etiqueta se toca en toda la etiqueta: cuenta el tamaño de la etiqueta.
      const etiqueta = el.tagName === "INPUT" ? el.closest("label") : null;
      const area = etiqueta ? etiqueta.getBoundingClientRect() : r;
      const lado = Math.min(area.width, area.height);
      menor = Math.min(menor, lado);
      if (lado >= minimo) continue;
      const padre = el.parentElement;
      // Excepción de WCAG 2.5.8: un enlace en línea dentro de un texto (no un botón ni un enlace con forma de botón).
      const frase =
        el.tagName === "A" &&
        getComputedStyle(el).display === "inline" &&
        padre !== null &&
        ["P", "LI", "SPAN", "TD", "DD", "LABEL"].includes(padre.tagName) &&
        (padre.textContent ?? "").trim().length > (el.textContent ?? "").trim().length + 10;
      if (frase) enFrase++;
      else {
        pequenos++;
        if (ejemplos.length < 6) ejemplos.push(`${describir(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }

    const campos = [...document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea')].filter((c) => visible(c) && !oculto(c));
    const menores16 = campos.filter((c) => parseFloat(getComputedStyle(c).fontSize) < 16).length;
    const bordes = [...campos, ...document.querySelectorAll('input[type="checkbox"], input[type="radio"]')].filter((c) => visible(c) && !oculto(c)).map((c) => {
      const s = getComputedStyle(c);
      const borde = rgba(s.borderTopColor);
      const fondo = fondoDe(c.parentElement);
      const ancho = parseFloat(s.borderTopWidth);
      // Una casilla nativa no tiene borde CSS: se mide su color de acento o, si no hay, el gris del navegador (#767676).
      const color = ancho > 0 && borde[3] > 0 ? sobre(borde, fondo) : ([118, 118, 118] as [number, number, number]);
      return ratio(color, fondo);
    });

    // R16: palabras visibles del contenido sin desplazarse (texto dentro de `main` cuyo renglón empieza por
    // encima del pliegue). Se cuentan desde arriba de la página, sin la barra ni el menú.
    const palabrasPrimerPantallazo = (() => {
      if (!main) return 0;
      const alto = window.innerHeight - window.scrollY; // el pliegue, medido desde donde esté la vista
      let total = 0;
      const caminante = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      for (let n = caminante.nextNode(); n; n = caminante.nextNode()) {
        const padre = n.parentElement;
        if (!padre || !visible(padre) || oculto(padre)) continue;
        const rango = document.createRange();
        rango.selectNodeContents(n);
        const r = rango.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || r.top >= alto) continue;
        total += (n.textContent ?? "").split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
      }
      return total;
    })();

    return {
      palabrasPrimerPantallazo,
      alto: document.documentElement.scrollHeight,
      llegoA: location.pathname + location.search,
      inicioDelMain: inicio(main),
      inicioDelTitulo: inicio(titulo),
      desbordaDeLado: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      controles: { total: interactivos.length, pequenos, pequenosEnFrase: enFrase, minimo: menor === Infinity ? 0 : Math.round(menor), ejemplos },
      camposMenoresDe16: menores16,
      bordesDeCampos: { total: bordes.length, bajoTres: bordes.filter((b) => b < 3).length, minimo: bordes.length ? Math.min(...bordes) : null },
      saltarAlContenido: [...document.querySelectorAll("a[href^='#']")].some((a) => /saltar|ir al contenido/i.test(a.textContent ?? "")),
    };
  }, vista === "telefono" ? 44 : 24);
}

// Recorre con Tab hasta 30 paradas. En cada una mira si hay indicador de foco (outline o sombra), su contraste
// contra el fondo, y si el punto central del elemento queda tapado por otro (por ejemplo una barra fija).
async function recorrerConTeclado(pagina: Page) {
  await pagina.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  let tabsHastaElContenido: number | null = null;
  let sinIndicador = 0;
  let bajoTres = 0;
  let tapados = 0;
  let focos = 0;
  const ejemplos: string[] = [];
  const vistos = new Set<string>();
  for (let i = 1; i <= 30; i++) {
    await pagina.keyboard.press("Tab");
    // Los botones de shadcn animan el anillo (transition-all): se lee el estilo cuando ya terminó.
    await pagina.waitForTimeout(200);
    const foco = await pagina.evaluate(() => {
      const el = document.activeElement;
      // El botón de las herramientas de Next.js solo existe con `next dev`: no cuenta.
      if (!el || el === document.body || el.tagName === "NEXTJS-PORTAL") return null;
      const lienzo = document.createElement("canvas");
      lienzo.width = lienzo.height = 1;
      const ctx = lienzo.getContext("2d", { willReadFrequently: true })!;
      const rgba = (color: string): [number, number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "#000";
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
      };
      const fondo = (() => {
        let resultado: [number, number, number] = [255, 255, 255];
        const capas: [number, number, number, number][] = [];
        for (let e = el.parentElement; e; e = e.parentElement) {
          const c = rgba(getComputedStyle(e).backgroundColor);
          if (c[3] > 0) capas.push(c);
          if (c[3] >= 1) break;
        }
        for (const c of capas.reverse()) resultado = [0, 1, 2].map((k) => c[k]! * c[3] + resultado[k]! * (1 - c[3])) as [number, number, number];
        return resultado;
      })();
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        }) as [number, number, number];
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const s = getComputedStyle(el);
      let color: [number, number, number, number] | null = null;
      if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) color = rgba(s.outlineColor);
      if ((!color || color[3] === 0) && s.boxShadow && s.boxShadow !== "none") {
        const colores = s.boxShadow.match(/(rgba?\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|lab\([^)]*\)|color\([^)]*\)|#[0-9a-f]{3,8})/gi) ?? [];
        for (const c of colores) {
          const v = rgba(c);
          if (v[3] > 0) {
            color = v;
            break;
          }
        }
      }
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const arriba = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : el;
      const tapado = arriba !== null && arriba !== el && !el.contains(arriba) && !arriba.contains(el);
      let contraste: number | null = null;
      if (color && color[3] > 0) {
        const compuesto = [0, 1, 2].map((k) => color![k]! * color![3] + fondo[k]! * (1 - color![3]));
        const [l1, l2] = [lum(compuesto), lum(fondo)].sort((a, b) => b - a) as [number, number];
        contraste = Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
      }
      return {
        firma: `${el.tagName}|${el.textContent?.slice(0, 30)}|${Math.round(r.top)}`,
        descripcion: `${el.tagName.toLowerCase()} «${(el.textContent ?? "").trim().slice(0, 30)}»`,
        enMain: !!el.closest("main"),
        contraste,
        tapado,
      };
    });
    if (!foco) continue;
    if (vistos.has(foco.firma)) break; // el foco volvió a uno ya visto: se recorrió todo lo enfocable
    vistos.add(foco.firma);
    focos++;
    if (foco.enMain && tabsHastaElContenido === null) tabsHastaElContenido = i;
    if (foco.contraste === null) {
      sinIndicador++;
      if (ejemplos.length < 4) ejemplos.push(foco.descripcion);
    } else if (foco.contraste < 3) bajoTres++;
    if (foco.tapado) tapados++;
  }
  return { tabsHastaElContenido, focos, sinIndicador, indicadorBajoTres: bajoTres, tapados, ejemplosSinIndicador: ejemplos };
}

function detectar(ruta: string): Medidas["detector"] {
  const corrida = spawnSync(".claude/skills/impeccable/scripts/impeccable", ["detect", "--cdp", String(PUERTO_CDP), "--target", ruta, "--json"], { encoding: "utf8", timeout: 120_000 });
  try {
    const salida = JSON.parse(corrida.stdout || "[]") as unknown;
    const lista = (Array.isArray(salida) ? salida : ((salida as { findings?: unknown[] }).findings ?? [])) as { antipattern?: string; rule?: string; id?: string }[];
    const reglas: Record<string, number> = {};
    for (const h of lista) {
      const regla = h.antipattern ?? h.rule ?? h.id ?? "sin-nombre";
      reglas[regla] = (reglas[regla] ?? 0) + 1;
    }
    return { hallazgos: lista.length, reglas };
  } catch {
    return { error: (corrida.stderr || "sin salida").trim().split("\n").slice(-2).join(" ").slice(0, 300) };
  }
}

async function capturarPersona(navegador: Browser, base: string, persona: Persona, salida: string, conDetector: boolean, conPresupuesto = false): Promise<Medidas[]> {
  const medidas: Medidas[] = [];
  for (const vista of ["telefono", "escritorio"] as Vista[]) {
    const pantallas = persona.pantallas.filter((p) => p.vistas.includes(vista));
    if (pantallas.length === 0) continue;
    const contexto = await navegador.newContext({ viewport: VISTAS[vista], deviceScaleFactor: ESCALA, locale: "es-CO", hasTouch: vista === "telefono", isMobile: vista === "telefono" });
    // tsx (esbuild con keepNames) envuelve las funciones con `__name`, que no existe en la página.
    await contexto.addInitScript({ content: "window.__name = (f) => f;" });
    const pagina = await contexto.newPage();
    if (persona.nombre) await entrar(pagina, base, persona.nombre);
    let documento: string | null = null;
    for (const pantalla of pantallas) {
      let ruta = pantalla.ruta;
      // R53: «@documento#cambiar-centro» o «@documento#mas» = el mismo documento con esa hoja abierta (AbrirPorAncla).
      if (ruta.startsWith("@documento")) {
        const ancla = ruta.slice("@documento".length);
        if (!documento) {
          await pagina.goto(new URL("/bandeja", base).toString());
          await esperarContenido(pagina);
          // R52: las filas de la bandeja abren su panel; el documento sale del id de la primera fila (`li[data-doc]`).
          const id = await pagina.locator("main li[data-doc]").first().getAttribute("data-doc", { timeout: 5_000 }).catch(() => null);
          documento = id ? `/documentos/${id}` : null;
        }
        if (!documento) {
          console.log(`  ${persona.clave} ${pantalla.clave} ${vista}: la bandeja no enlaza ningún documento; se salta`);
          continue;
        }
        ruta = `${documento}${ancla}`;
      }
      // R15: «@ficha» = la ficha de Brayan (colaborador de Cable); «@ficha-propia» = la de la dueña. Se buscan en la lista.
      if (ruta.startsWith("@ficha")) {
        await pagina.goto(new URL("/accesos", base).toString());
        await esperarContenido(pagina);
        const propia = ruta.startsWith("@ficha-propia");
        const enlace = await pagina.locator(propia ? 'main li[data-persona^="Cecilia"] a' : 'main li[data-persona^="Brayan"] a').first().getAttribute("href").catch(() => null);
        if (!enlace) {
          console.log(`  ${persona.clave} ${pantalla.clave} ${vista}: la lista no enlaza esa ficha; se salta`);
          continue;
        }
        ruta = `${enlace}${ruta.replace(/^@ficha(-propia)?/, "")}`;
      }
      // R16: «@sede:Nombre» = esa sede, tomada de la lista «Tus sedes» del inicio (o de «Cierre por sede», R21). R50: es
      // /cierre/<id>, «Cierre por sede» con esa sede abierta.
      if (ruta.startsWith("@sede:")) {
        await pagina.goto(new URL("/panel", base).toString());
        await esperarContenido(pagina);
        let enlace = await pagina.locator('section[aria-labelledby="sedes"] a[href^="/cierre/"]', { hasText: ruta.slice(6) }).first().getAttribute("href", { timeout: 5_000 }).catch(() => null);
        // R21: el contador no abre /panel; su sede se toma de «Cierre por sede». R50: ya no hay grilla con enlaces a cada
        // sede: se lee el id de la tarjeta de esa sede (`li[data-sede]`) y se abre /cierre/<id>, la lista con esa sede abierta.
        if (!enlace) {
          await pagina.goto(new URL("/cierre", base).toString());
          await esperarContenido(pagina);
          const id = await pagina.locator("main li[data-sede]", { has: pagina.locator("summary", { hasText: ruta.slice(6) }) }).first().getAttribute("data-sede", { timeout: 5_000 }).catch(() => null);
          enlace = id ? `/cierre/${id}` : null;
        }
        if (!enlace) {
          console.log(`  ${persona.clave} ${pantalla.clave} ${vista}: el inicio no enlaza esa sede; se salta`);
          continue;
        }
        ruta = enlace;
      }
      // R51: «@en-sedes:Nombre[?…]» = /sedes/<id> de esa sede, tomada de la lista de Sedes (`li[data-sede]`).
      if (ruta.startsWith("@en-sedes:")) {
        const [nombreDeSede = "", consulta = ""] = ruta.slice("@en-sedes:".length).split("?");
        await pagina.goto(new URL("/sedes", base).toString());
        await esperarContenido(pagina);
        const id = await pagina.locator("main li[data-sede]", { hasText: nombreDeSede }).first().getAttribute("data-sede", { timeout: 5_000 }).catch(() => null);
        if (!id) {
          console.log(`  ${persona.clave} ${pantalla.clave} ${vista}: la lista de Sedes no tiene esa sede; se salta`);
          continue;
        }
        ruta = `/sedes/${id}${consulta ? `?${consulta}` : ""}`;
      }
      // R52: «@bandeja-doc» = el panel de la primera fila con documento («Te toca a ti» de la dueña, si no «Distintos»);
      // «@bandeja-grupo» = el del primer grupo por regla; «@bandeja-casos» = los casos del primer módulo de «Necesita
      // atención». Se toma la clave de la fila y se abre su dirección (?panel=…), como sin JavaScript.
      if (ruta === "@bandeja-doc" || ruta === "@bandeja-grupo" || ruta === "@bandeja-casos") {
        const lista = ruta === "@bandeja-casos" ? "/bandeja?vista=atencion" : "/bandeja";
        await pagina.goto(new URL(lista, base).toString());
        await esperarContenido(pagina);
        const [selector, atributo, prefijo] =
          ruta === "@bandeja-doc"
            ? ["main section[data-te-toca] li[data-doc], main section[data-distintos] li[data-doc]", "data-doc", "doc-"]
            : ruta === "@bandeja-grupo"
              ? ["main li[data-grupo]", "data-grupo", "grupo-"]
              : ["main li[data-modulo]", "data-modulo", "casos-"];
        const clave = await pagina.locator(selector).first().getAttribute(atributo, { timeout: 5_000 }).catch(() => null);
        if (!clave) {
          console.log(`  ${persona.clave} ${pantalla.clave} ${vista}: la bandeja no tiene esa fila; se salta`);
          continue;
        }
        ruta = `${lista}${lista.includes("?") ? "&" : "?"}panel=${prefijo}${encodeURIComponent(clave)}`;
      }
      // R56: «@fila:<ruta>|<atributo>|<prefijo>» = esa pantalla con el panel de su primera fila abierto (un caso, un
      // soporte o un anticipo de un módulo: `li[<atributo>]`, ?panel=<prefijo><valor>).
      // R61: «@enlace:<ruta>|<selector>» = la pantalla a la que lleva el primer enlace de esa pantalla que cumple el selector.
      if (ruta.startsWith("@enlace:")) {
        const [lista = "", selector = ""] = ruta.slice("@enlace:".length).split("|");
        await pagina.goto(new URL(lista, base).toString());
        await esperarContenido(pagina);
        const destino = await pagina.locator(selector).first().getAttribute("href", { timeout: 5_000 }).catch(() => null);
        if (!destino) {
          console.log(`  ${persona.clave} ${pantalla.clave} ${vista}: la pantalla no tiene ese enlace; se salta`);
          continue;
        }
        ruta = destino;
      }
      if (ruta.startsWith("@fila:")) {
        const [lista = "", atributo = "", prefijo = ""] = ruta.slice("@fila:".length).split("|");
        await pagina.goto(new URL(lista, base).toString());
        await esperarContenido(pagina);
        // R57: el atributo puede llevar su valor inicial («data-panel-abre^="pedido-"»): la fila que abre ese panel.
        const nombre = atributo.split(/[\^$*]?=/)[0] ?? atributo;
        const selector = nombre === atributo ? `main li[${atributo}]` : `main li [${atributo}]`;
        const valor = await pagina.locator(selector).first().getAttribute(nombre, { timeout: 5_000 }).catch(() => null);
        if (!valor) {
          console.log(`  ${persona.clave} ${pantalla.clave} ${vista}: la pantalla no tiene esa fila; se salta`);
          continue;
        }
        ruta = `${lista}${lista.includes("?") ? "&" : "?"}panel=${prefijo}${encodeURIComponent(valor)}`;
      }
      // Entre dos /entrar#… solo cambia el fragmento y el navegador no recarga: se pasa antes por una página en blanco.
      if (ruta.startsWith("/entrar")) await pagina.goto("about:blank");
      await pagina.goto(new URL(ruta, base).toString());
      await esperarContenido(pagina);
      if (ruta.startsWith("/entrar")) await pagina.waitForFunction(() => !/Revisando tu enlace/.test(document.body.innerText), undefined, { timeout: 30_000 }).catch(() => undefined);
      if (pantalla.preparar) {
        await pantalla.preparar(pagina);
        await pagina.waitForTimeout(400);
      }
      const nombre = `${persona.clave}-${pantalla.clave}-${vista}`;
      await pagina.screenshot({ path: join(salida, `${nombre}.png`) });
      await pagina.screenshot({ path: join(salida, `${nombre}-completa.jpg`), fullPage: true, type: "jpeg", quality: 60 });

      const enPagina = await medirEnPagina(pagina, vista);
      const axe = await new AxeBuilder({ page: pagina }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      const contraste = axe.violations.find((v) => v.id === "color-contrast");
      const teclado = await recorrerConTeclado(pagina);
      const fila: Medidas = {
        persona: persona.clave,
        pantalla: pantalla.clave,
        vista,
        // El enlace de la invitación no se escribe en las medidas.
        ruta: ruta.startsWith("/entrar#") ? "/entrar#…" : ruta,
        llegoA: enPagina.llegoA,
        inicioDelMain: enPagina.inicioDelMain,
        inicioDelTitulo: enPagina.inicioDelTitulo,
        desbordaDeLado: enPagina.desbordaDeLado,
        palabrasPrimerPantallazo: enPagina.palabrasPrimerPantallazo,
        alto: enPagina.alto,
        controles: enPagina.controles,
        camposMenoresDe16: enPagina.camposMenoresDe16,
        axe: {
          violaciones: axe.violations.map((v) => ({ regla: v.id, impacto: v.impact ?? null, nodos: v.nodes.length })),
          contrasteDeTexto: (contraste?.nodes ?? []).slice(0, 8).map((n) => {
            const datos = (n.any[0]?.data ?? {}) as { fgColor?: string; bgColor?: string; contrastRatio?: number };
            return { texto: n.target.join(" ").slice(0, 80), ratio: datos.contrastRatio ?? 0, fg: datos.fgColor ?? "", bg: datos.bgColor ?? "" };
          }),
        },
        bordesDeCampos: enPagina.bordesDeCampos,
        teclado: { ...teclado, saltarAlContenido: enPagina.saltarAlContenido },
      };
      const rol = ROL_DE_PERSONA[persona.clave];
      if (conPresupuesto && vista === "telefono" && rol) {
        await pagina.evaluate(() => window.scrollTo(0, 0));
        fila.presupuesto = (await medirPresupuesto(pagina, rol)) ?? undefined;
        if (fila.presupuesto) console.log(`  ${nombre}: ${fila.presupuesto.palabras} palabras (tope ${fila.presupuesto.tope}) · ${fila.presupuesto.antesDelBoton} antes del primer botón${fila.presupuesto.fallas.length ? " · PASA DEL PRESUPUESTO" : ""}`);
      }
      if (conDetector) {
        const destino = new URL(ruta, base).pathname;
        await pagina.evaluate(() => window.scrollTo(0, 0));
        fila.detector = detectar(destino);
      }
      medidas.push(fila);
      console.log(`  ${nombre}: main a ${fila.inicioDelMain ?? "—"} px · ${fila.controles.pequenos}/${fila.controles.total} controles pequeños · axe ${axe.violations.length} reglas · foco sin indicador ${teclado.sinIndicador}/${teclado.focos}`);
    }
    await contexto.close();
  }
  return medidas;
}

function tabla(medidas: Medidas[]): string {
  const filas = medidas.map((m) => {
    const axe = m.axe.violaciones.map((v) => `${v.regla} (${v.nodos})`).join(", ") || "—";
    const det = m.detector ? ("error" in m.detector ? "error" : `${m.detector.hallazgos}`) : "—";
    return `| ${m.persona} | ${m.pantalla} | ${m.vista} | ${m.inicioDelMain ?? "—"} | ${m.inicioDelTitulo ?? "—"} | ${m.desbordaDeLado ? "Sí" : "No"} | ${m.palabrasPrimerPantallazo} | ${m.alto} | ${m.controles.pequenos} de ${m.controles.total} (+${m.controles.pequenosEnFrase} en frase) | ${m.camposMenoresDe16} | ${m.axe.contrasteDeTexto.length} | ${m.bordesDeCampos.bajoTres} de ${m.bordesDeCampos.total} | ${m.teclado.tabsHastaElContenido ?? "—"} | ${m.teclado.sinIndicador} de ${m.teclado.focos} | ${m.teclado.indicadorBajoTres} | ${m.teclado.tapados} | ${axe} | ${det} |`;
  });
  return [
    "| Persona | Pantalla | Vista | Inicio del main (px) | Inicio del título (px) | Desborda de lado | Palabras en el primer pantallazo (contenido) | Alto (px) | Controles pequeños | Campos < 16 px | Textos bajo 4,5:1 (axe, hasta 8) | Bordes de campo bajo 3:1 | Tabs hasta el contenido | Focos sin indicador | Indicador bajo 3:1 | Focos tapados | Violaciones de axe (nodos) | Detector |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...filas,
  ].join("\n");
}

// R48: con --presupuesto, la medida de la regla 2 en el teléfono.
function tablaDePresupuesto(medidas: Medidas[]): string {
  const con = medidas.filter((m) => m.presupuesto);
  if (con.length === 0) return "";
  return [
    "",
    "## Presupuesto de palabras (390 px, sin tocar nada; regla 2 de docs/diseno/limpieza/03-reglas.md)",
    "",
    "| Persona | Pantalla | Ruta | Palabras | Tope | Antes del primer botón | Filas | Primer día | Pasa |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...con.map((m) => {
      const p = m.presupuesto!;
      return `| ${m.persona} | ${m.pantalla} | \`${m.llegoA}\` | ${p.palabras} | ${p.tope} | ${p.antesDelBoton}${p.hayBoton ? "" : " (sin botón)"} | ${p.filas} | ${p.primerDia ? "Sí" : "No"} | ${p.fallas.length ? `No: ${p.fallas.map((f) => `${f.que} ${f.medido} de ${f.presupuesto}`).join("; ")}` : "Sí"} |`;
    }),
    "",
  ].join("\n");
}

async function principal(): Promise<void> {
  const base = process.argv.slice(2).find((a) => a.startsWith("http")) ?? "http://localhost:3001";
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/.test(base)) {
    console.error("capturas: la dirección debe ser local, por ejemplo http://localhost:3001 (la de `pnpm dev:doble 3001`).");
    process.exitCode = 1;
    return;
  }
  // R22: la contraseña de prueba (DEMO_PASSWORD) para el formulario de /ingreso; no se imprime.
  config({ path: ".env.local", quiet: true });
  const conDetector = process.argv.includes("--detectar");
  const salida = argumento("--salida") ?? "docs/diseno/capturas/antes";
  mkdirSync(salida, { recursive: true });
  const conPresupuesto = process.argv.includes("--presupuesto");
  let solo: string[] | null;
  try {
    solo = clavesDeSolo(process.argv);
  } catch (error) {
    console.error("capturas:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
    return;
  }
  const personas = PERSONAS.map((p) => ({ ...p, pantallas: p.pantallas.filter((x) => pasaElFiltro(solo, p.clave, x.clave)) })).filter((p) => p.pantallas.length > 0);
  if (personas.length === 0) {
    console.error(`capturas: --solo ${solo?.join(",")} no nombra ninguna pantalla de PERSONAS.`);
    process.exitCode = 1;
    return;
  }
  console.log(`capturas: pantallas reales de ${base} → ${salida}${conDetector ? " (con impeccable detect)" : ""}`);

  const navegador = await lanzarNavegador({ args: conDetector ? [`--remote-debugging-port=${PUERTO_CDP}`, "--remote-debugging-address=127.0.0.1"] : [] });
  const medidas: Medidas[] = [];
  try {
    for (const persona of personas) medidas.push(...(await capturarPersona(navegador, base, persona, salida, conDetector, conPresupuesto)));
  } finally {
    await navegador.close();
  }
  writeFileSync(join(salida, "medidas.json"), `${JSON.stringify({ base, fecha: new Date().toISOString(), vistas: VISTAS, medidas }, null, 2)}\n`);
  writeFileSync(join(salida, "medidas.md"), `# Medidas de las pantallas\n\nGeneradas por \`pnpm capturas\` el ${new Date().toISOString()} contra ${base}. Teléfono 390×844, escritorio 1360×900. Mínimo de control: 44 px en teléfono y 24 px en escritorio.\n\n${tabla(medidas)}\n${tablaDePresupuesto(medidas)}`);
  console.log(`capturas: ${medidas.length} pantallas medidas; resumen en ${join(salida, "medidas.md")}`);
  if (conPresupuesto) {
    const pasan = medidas.filter((m) => m.presupuesto && m.presupuesto.fallas.length > 0);
    const medidasConPresupuesto = medidas.filter((m) => m.presupuesto).length;
    if (pasan.length === 0) {
      console.log(`capturas: presupuesto de palabras en orden en ${medidasConPresupuesto} pantallas (390 px).`);
      return;
    }
    console.error(`capturas: ${pasan.length} de ${medidasConPresupuesto} pantallas pasan del presupuesto de palabras (390 px, regla 2):`);
    for (const m of pasan) for (const f of m.presupuesto!.fallas) console.error(`  ${m.pantalla} · ${ROL_DE_PERSONA[m.persona]} · ${m.llegoA} · ${f.que}: ${f.medido} de ${f.presupuesto}`);
    process.exitCode = 1;
  }
}

principal().catch((error: unknown) => {
  console.error("capturas:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
