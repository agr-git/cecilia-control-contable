// Criterio de B10, «Límites»: /limites dice, por módulo, qué cubre la versión 1 y qué no; qué se sabe de World
// Office y qué es supuesto; y los supuestos abiertos. Todo con las palabras de la pantalla.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { LIMITES, LINEA_BUZON_A_MANO, TEXTO_PENDIENTE, bloquesDeLimites, limitesPara } from "./limites";
import { MODULOS, ROLES } from "./permisos";
import { terminosInternosEn } from "./palabras";

describe("límites declarados", () => {
  it("cada módulo dice qué hace y qué no hace", () => {
    expect(LIMITES.modulos.map((m) => m.modulo).sort()).toEqual([...MODULOS].sort());
    for (const m of LIMITES.modulos) {
      expect(m.siHace.length, m.modulo).toBeGreaterThan(0);
      expect(m.noHace.length, m.modulo).toBeGreaterThan(0);
    }
    // Los cuatro del PRD, con lo que el PRD dice que no hacen.
    const noHace = (modulo: string) => LIMITES.modulos.find((m) => m.modulo === modulo)?.noHace.join(" ") ?? "";
    // R28: desde R5 el documento soporte sí se hace; lo que Compras no hace es causar la factura electrónica.
    expect(noHace("compras")).toMatch(/compra con factura electrónica/i);
    expect(noHace("nomina")).toMatch(/incapacidades/i);
    expect(noHace("conciliacion")).toMatch(/en línea/i);
    expect(noHace("impuestos")).toMatch(/declaraciones/i);
  });

  it("de World Office separa lo verificado de lo supuesto, y nada se presenta como verificado sin estarlo", () => {
    const estados = new Set(LIMITES.worldOffice.map((w) => w.estado));
    expect(estados.has("Verificado en la documentación pública")).toBe(true);
    expect(estados.has("Supuesto")).toBe(true);
    // Los formatos de envío: desde R1 salen de la especificación leída (rótulo de la prohibición 9), nunca de la
    // documentación pública ni de una prueba contra la API real, que no hubo (R28 cambió esta prueba: antes los daba
    // por supuestos, cuando la especificación no se había leído).
    const formatos = LIMITES.worldOffice.filter((w) => /cuerpo|ruta|formato/i.test(w.tema));
    expect(formatos.length).toBeGreaterThan(0);
    for (const f of formatos) expect(f.estado, f.tema).toMatch(/^(Verificado en la especificación|Supuesto)$/);
  });

  it("trae los supuestos abiertos y lo que no se ha validado", () => {
    expect(LIMITES.supuestos.length).toBeGreaterThanOrEqual(5);
    const todo = LIMITES.supuestos.join(" ");
    expect(todo).toMatch(/contador/);
    expect(todo).toMatch(/nómina/i);
  });

  // R8: lo que no entra en el cierre ni en la plataforma, igual para los cuatro roles.
  it("dice cada límite nuevo del cierre, para los cuatro roles", () => {
    for (const rol of ROLES) {
      const fuera = limitesPara(rol).fueraDelCierre.join(" · ");
      for (const tema of [/PILA/, /provisiones/, /depreciación/, /diferidos/, /balance de prueba/i, /bloqueo del periodo en World Office/i, /exógena/i, /renta/i, /declaraciones/i, /eventos RADIAN/i, /causar las facturas electrónicas/i, /conciliar el extracto/i, /más de 100 documentos al mes/i]) {
        expect(fuera, `${rol}: ${String(tema)}`).toMatch(tema);
      }
    }
    expect(LIMITES.fueraDelCierre).toHaveLength(8);
    for (const t of LIMITES.fueraDelCierre) expect(terminosInternosEn(t), t).toEqual([]);
  });

  it("no usa términos internos", () => {
    const textos = [
      ...LIMITES.modulos.flatMap((m) => [...m.siHace, ...m.noHace]),
      ...LIMITES.worldOffice.flatMap((w) => [w.tema, w.loQueSabemos, w.estado]),
      ...LIMITES.supuestos,
    ];
    for (const t of textos) expect(terminosInternosEn(t), t).toEqual([]);
  });
});

describe("detector de términos internos", () => {
  it("encuentra los términos de la tabla «Palabras en pantalla» y los estados técnicos", () => {
    expect(terminosInternosEn("Documento propuesto por la regla")).toEqual(["propuesto"]);
    expect(terminosInternosEn("Una excepción abierta")).toEqual(["excepción"]);
    expect(terminosInternosEn("Va a la cola de salida")).toEqual(["cola de salida"]);
    expect(terminosInternosEn("Quedó confirmado")).toEqual(["confirmado"]);
    expect(terminosInternosEn("Documento rechazado")).toEqual(["rechazado"]);
    expect(terminosInternosEn("La llave de origen es única")).toEqual(["llave de origen"]);
    expect(terminosInternosEn("estado en_revision")).toEqual(["en_revision"]);
    expect(terminosInternosEn("Política de aprobación automática")).toEqual(["política de aprobación"]);
  });

  // R21: los «Términos que no llegan a la pantalla» de docs/diseno/rebuild/arquitectura.md, sección 4.
  it("R21: encuentra los términos que no llegan a la pantalla del rediseño (arquitectura.md, sección 4)", () => {
    expect(terminosInternosEn("Ir al panel administrativo")).toEqual(["panel administrativo"]);
    expect(terminosInternosEn("El panel global de la dueña")).toEqual(["panel global"]);
    expect(terminosInternosEn("Una plataforma multitenant")).toEqual(["multitenant"]);
    expect(terminosInternosEn("Cada tenant tiene su base")).toEqual(["tenant"]);
    expect(terminosInternosEn("Sign-in con correo")).toEqual(["sign-in"]);
    expect(terminosInternosEn("La matriz de permisos")).toEqual(["matriz"]);
    expect(terminosInternosEn("Impersonar a Brayan")).toEqual(["impersonar"]);
    expect(terminosInternosEn("Escalar al contador")).toEqual(["escalar"]);
    expect(terminosInternosEn("Un rechazo de la auxiliar")).toEqual(["rechazo"]);
    expect(terminosInternosEn("El tercer trimestre fiscal")).toEqual(["trimestre fiscal"]);
  });

  it("deja pasar las palabras de pantalla", () => {
    for (const bien of ["Por revisar", "Necesita atención", "Por enviar a World Office", "En World Office", "Devuelto por World Office", "Se aprueba solo cuando…", "Sin confirmar", "Preguntar a World Office por los sin confirmar", "Ver como esta persona", "Cambiar por sede", "Ingresar", "Tus sedes en octubre de 2026", "T3 2026", "Pasar al contador…", "Devolver a la sede…"]) {
      expect(terminosInternosEn(bien), bien).toEqual([]);
    }
  });
});

// R28 (matriz del brief, filas 1d, 3c, 6c y 6d; Martina, ajuste 2): /limites no dice nada falso y declara lo que
// todavía no existe con el bloque que lo trae. Cada bloque de la v3 quita su línea al construirlo.
describe("R28: los textos de /limites dicen la verdad", () => {
  const todo = (): string[] => [
    ...LIMITES.fueraDelCierre,
    ...LIMITES.modulos.flatMap((m) => [...m.siHace, ...m.noHace]),
    ...LIMITES.pendientes.map((p) => p.texto),
    ...LIMITES.worldOffice.flatMap((w) => [w.tema, w.loQueSabemos]),
    ...LIMITES.supuestos,
  ];

  it("ningún texto dice «otro bloque» ni «el bloque que lo propone»", () => {
    for (const t of todo()) {
      expect(t, t).not.toMatch(/otro bloque/i);
      expect(t, t).not.toMatch(/el bloque que los? propone/i);
    }
  });

  it("los soportes sin factura electrónica sí se proponen aquí (R5)", () => {
    const compras = LIMITES.modulos.find((m) => m.modulo === "compras");
    expect(compras?.siHace.join(" ")).toMatch(/documento soporte/i);
    expect(compras?.siHace.join(" ")).toMatch(/nota de contabilidad/i);
  });

  it("las provisiones no dicen que las registra el contador: la nómina las causa", () => {
    for (const t of todo()) if (/provisi/i.test(t)) expect(t, t).not.toMatch(/registra el contador|los registra el contador/i);
    expect(LIMITES.fueraDelCierre.join(" ")).toMatch(/provisiones de prestaciones[^.]*las causa la nómina/i);
  });

  it("World Office: lo leído en la especificación no se dice «no leído» ni «desconocido»", () => {
    const de = (tema: RegExp) => LIMITES.worldOffice.find((w) => tema.test(w.tema));
    expect(de(/rutas/i)?.loQueSabemos).not.toMatch(/no se leyó/i);
    expect(de(/comprobante contable/i)?.estado).toBe("Verificado en la especificación");
    // Lo que nadie probó contra la API real se dice.
    expect(LIMITES.worldOffice.some((w) => w.estado === "Supuesto" && /API real/i.test(w.loQueSabemos))).toBe(true);
  });

  it("R39: la planilla PILA ya se cruza: Nómina lo dice, sin línea pendiente, y la PILA sigue pagándose fuera", () => {
    expect(LIMITES.pendientes.some((p) => p.bloque === "R39" || /planilla/i.test(p.texto))).toBe(false);
    const nomina = LIMITES.modulos.find((m) => m.modulo === "nomina");
    expect(nomina?.siHace.join(" ")).toMatch(/Cruza la planilla PILA.*persona por persona.*pensión, salud, riesgos laborales, caja, SENA e ICBF/);
    expect(nomina?.siHace.join(" ")).toMatch(/redondeo de la PILA/);
    expect(nomina?.noHace.join(" ")).toMatch(/archivo plano de posiciones fijas/);
    expect(LIMITES.fueraDelCierre.find((t) => /PILA/.test(t))).toMatch(/se paga con el operador de PILA.*«Seguridad social»/);
  });

  it("hay una línea por cada subpunto pendiente, con el bloque que lo trae", () => {
    const esperados: [RegExp, string, string][] = [
      // R39 cruzó la planilla PILA: su línea salió (la prueba de abajo comprueba que no vuelva).
      // R40 construyó avisos y tableros y la retención de ICA practicada: sus líneas salieron (la prueba de R40, abajo).
      // R41 cruzó la retención en la fuente y el impuesto al consumo contra World Office: su línea salió (la prueba de R41).
      // R42 cargó las exportaciones del escritorio y dejó el histórico consultable: su línea salió.
      // R43 cuadró el histórico contra los saldos iniciales de la nube: su línea salió (la prueba de R43, abajo).
    ];
    for (const [tema, modulo, bloque] of esperados) {
      const linea = LIMITES.pendientes.find((p) => tema.test(p.texto) && p.modulo === modulo);
      expect(linea, `${modulo}: ${String(tema)}`).toBeDefined();
      expect(linea?.bloque, String(tema)).toBe(bloque);
    }
    for (const p of LIMITES.pendientes) {
      expect(p.bloque).toMatch(/^R(29|3\d|4[0-7])$/);
      expect(terminosInternosEn(p.texto), p.texto).toEqual([]);
    }
    // R30 construyó el cruce del anticipo y R31 la tarjeta de crédito: sus líneas de pendiente salieron.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R30" || /anticipo/i.test(p.texto))).toBe(false);
    expect(LIMITES.pendientes.some((p) => p.bloque === "R31" || /tarjeta de crédito/i.test(p.texto))).toBe(false);
    // R32 construyó el crédito bancario.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R32" || /crédito bancario/i.test(p.texto))).toBe(false);
    // R33 construyó el extracto entero y los gastos bancarios.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R33" || /gastos bancarios|extracto entero/i.test(p.texto))).toBe(false);
    // R42 cargó la exportación del escritorio.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R42" || /exportaci/i.test(p.texto))).toBe(false);
    // R43 cuadró el histórico contra los saldos iniciales de la nube; Migración dice que cuadra y con qué no se probó.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R43" || /saldos iniciales/i.test(p.texto))).toBe(false);
    const migracion = LIMITES.modulos.find((m) => m.modulo === "migracion");
    expect(migracion?.siHace.join(" ")).toMatch(/saldos iniciales de la nube[^.]*cuenta y tercero[^.]*tipo y mes/i);
    expect(migracion?.noHace.join(" ")).toMatch(/exportación real/i);
    // R38 liquidó la prima, las cesantías y sus intereses: su línea salió, y Nómina dice qué liquida y qué queda fuera.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R38" || /prima/i.test(p.texto))).toBe(false);
    const nomina = LIMITES.modulos.find((m) => m.modulo === "nomina");
    expect(nomina?.siHace.join(" ")).toMatch(/prima[^.]*junio y diciembre[^.]*intereses[^.]*cesantías[^.]*por persona[^.]*provisionado/i);
    expect(nomina?.noHace.join(" ")).toMatch(/vacaciones disfrutadas[^.]*liquidación por retiro/i);
    expect(LIMITES.fueraDelCierre.join(" ")).not.toMatch(/Hoy solo se provisionan/i);
    // R34 construyó el aseo y los empaques como inventario: su línea salió (la de planeación con aseo y empaques es de R36).
    expect(LIMITES.pendientes.some((p) => p.bloque === "R34" || (p.modulo === "inventarios" && /aseo|empaque/i.test(p.texto)))).toBe(false);
    // R35 agrupó el ajuste por sede y conteo y le dio un camino al sobrante: su línea salió.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R35" || /sobrante/i.test(p.texto))).toBe(false);
    // R36 dijo a qué proveedor pedir, con el aseo y los empaques, y la sede ve la suya: su línea salió.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R36" || p.modulo === "planeacion")).toBe(false);
    // R37 construyó las extras y los recargos dominicales y festivos con la jornada: su línea salió.
    expect(LIMITES.pendientes.some((p) => p.bloque === "R37" || /dominical/i.test(p.texto))).toBe(false);
    // Lo pendiente no se repite como si fuera un «no hace» para siempre.
    expect(LIMITES.modulos.flatMap((m) => m.noHace).join(" ")).not.toMatch(/anticipo no se cruza|avisos y tableros/i);
  });

  it("R40: impuestos dice que suma avisos y tableros y concilia la retención de ICA practicada, sin línea pendiente, y el aviso de «sin contador» sigue", () => {
    expect(LIMITES.pendientes.some((p) => p.bloque === "R40" || /avisos y tableros|retención de ICA/i.test(p.texto))).toBe(false);
    const impuestos = LIMITES.modulos.find((m) => m.modulo === "impuestos");
    const si = impuestos?.siHace.join(" ") ?? "";
    expect(si).toMatch(/avisos y tableros[^.]*15 %[^.]*aviso/i);
    expect(si).toMatch(/retención de ICA[^.]*proveedores[^.]*municipio/i);
    expect(si).toMatch(/datáfonos?[^.]*aparte|aparte[^.]*datáfono/i);
    expect(impuestos?.noHace.join(" ")).toMatch(/Cálculo sin validar por un contador/);
    for (const texto of [...(impuestos?.siHace ?? []), ...(impuestos?.noHace ?? [])]) expect(terminosInternosEn(texto), texto).toEqual([]);
  });

  it("R41: impuestos dice que cruza la retención en la fuente y el impuesto al consumo contra World Office, con el auxiliar que se carga en Impuestos, sin línea pendiente", () => {
    expect(LIMITES.pendientes.some((p) => p.bloque === "R41" || /contabilizado en World Office/i.test(p.texto))).toBe(false);
    const impuestos = LIMITES.modulos.find((m) => m.modulo === "impuestos");
    const si = impuestos?.siHace.join(" ") ?? "";
    expect(si).toMatch(/retención en la fuente[^.]*concepto[^.]*World Office/i);
    expect(si).toMatch(/impuesto al consumo[^.]*día[^.]*World Office/i);
    expect(si).toMatch(/auxiliar por cuenta[^.]*se carga en Impuestos/i);
    expect(impuestos?.noHace.join(" ")).toMatch(/API no trae las retenciones/);
    expect(impuestos?.noHace.join(" ")).toMatch(/Cálculo sin validar por un contador/);
    for (const texto of [...(impuestos?.siHace ?? []), ...(impuestos?.noHace ?? [])]) expect(terminosInternosEn(texto), texto).toEqual([]);
  });

  it("R37: nómina dice que paga las extras y recargos dominicales y festivos, que la sede dice la jornada y que el festivo sale del calendario", () => {
    const nomina = LIMITES.modulos.find((m) => m.modulo === "nomina");
    const si = nomina?.siHace.join(" ") ?? "";
    expect(si).toMatch(/domingo o festivo/i);
    expect(si).toMatch(/de día o de noche/i);
    expect(si).toMatch(/calendario de festivos/i);
    expect(nomina?.noHace.join(" ") ?? "").toMatch(/hora de entrada y de salida/i);
    for (const texto of [...(nomina?.siHace ?? []), ...(nomina?.noHace ?? [])]) expect(terminosInternosEn(texto), texto).toEqual([]);
  });

  it("R36: planeación dice a qué proveedor pedir, que lleva aseo y empaques y que la sede la ve en Mi sede", () => {
    const planeacion = LIMITES.modulos.find((m) => m.modulo === "planeacion");
    const si = planeacion?.siHace.join(" ") ?? "";
    expect(si).toMatch(/proveedor.*última compra/i);
    expect(si).toMatch(/aseo.*empaques|empaques.*aseo/i);
    expect(si).toMatch(/Mi sede/);
    expect(si).toMatch(/Copiar el pedido/);
    expect(planeacion?.noHace.join(" ")).not.toMatch(/colaborador de la sede no la ve/i);
    expect(planeacion?.noHace.join(" ")).toMatch(/no envía|no manda/i);
    for (const t of [...(planeacion?.siHace ?? []), ...(planeacion?.noHace ?? [])]) expect(terminosInternosEn(t), t).toEqual([]);
  });

  it("D152: planeación dice que la compra cuenta para el proveedor aunque nadie la haya revisado, por su bodega", () => {
    const si = LIMITES.modulos.find((m) => m.modulo === "planeacion")?.siHace.join(" ") ?? "";
    expect(si).toMatch(/aunque nadie la haya revisado/);
    expect(si).toMatch(/bodega o (de )?su centro de costo/);
  });

  it("D150: inventarios dice que el sobrante se marca a mano «Ya lo digité en World Office», sin escribir allá", () => {
    const no = LIMITES.modulos.find((m) => m.modulo === "inventarios")?.noHace.join(" ") ?? "";
    expect(no).toMatch(/la plataforma lo da por hecho cuando World Office muestra la existencia o cuando quien aprueba inventarios oprime «Ya lo digité en World Office»/);
    expect(LIMITES.worldOffice.find((t) => t.tema === "Sobrante de inventario")?.loQueSabemos).toMatch(/se marca a mano con «Ya lo digité en World Office»/);
  });

  it("R34: inventarios dice cómo se cuentan el aseo y los empaques, y que su parametrización en World Office no la cambia la plataforma", () => {
    const inventarios = LIMITES.modulos.find((m) => m.modulo === "inventarios");
    expect(inventarios?.siHace.join(" ")).toMatch(/empaque.*platos para llevar/i);
    expect(inventarios?.siHace.join(" ")).toMatch(/aseo.*meses anteriores/i);
    expect(inventarios?.noHace.join(" ")).toMatch(/World Office.*(parametriz|configur)/i);
    for (const t of [...(inventarios?.siHace ?? []), ...(inventarios?.noHace ?? [])]) expect(terminosInternosEn(t), t).toEqual([]);
  });

  it("R35: inventarios dice que el ajuste va uno por sede y conteo, y qué se hace con el sobrante, que la API no recibe", () => {
    const inventarios = LIMITES.modulos.find((m) => m.modulo === "inventarios");
    expect(inventarios?.siHace.join(" ")).toMatch(/una salida de almacén por sede y conteo, con un renglón por producto/i);
    expect(inventarios?.noHace.join(" ")).toContain("Se descarga y se digita como entrada de almacén en World Office; la plataforma lo da por hecho cuando World Office muestra la existencia");
    expect(inventarios?.noHace.join(" ")).not.toMatch(/un producto por documento/i);
    const sobrante = LIMITES.worldOffice.find((w) => /sobrante/i.test(w.tema));
    expect(sobrante?.estado).toBe("Verificado en la especificación");
    expect(sobrante?.loQueSabemos).toMatch(/no tiene entrada de almacén/i);
    for (const t of [...(inventarios?.siHace ?? []), ...(inventarios?.noHace ?? []), sobrante?.loQueSabemos ?? ""]) expect(terminosInternosEn(t), t).toEqual([]);
  });

  it("R33: conciliación dice que World Office causa y concilia y la plataforma controla: el extracto entero y los gastos bancarios", () => {
    const conciliacion = LIMITES.modulos.find((m) => m.modulo === "conciliacion");
    expect(conciliacion?.siHace.join(" ")).toMatch(/World Office causa y concilia; la plataforma controla que esté bien/);
    expect(conciliacion?.siHace.join(" ")).toMatch(/cada línea del extracto[^.]*Cruzó la plataforma[^.]*La concilia World Office[^.]*Sin cruzar/i);
    expect(conciliacion?.siHace.join(" ")).toMatch(/gastos bancarios del extracto[^.]*lo que causó World Office[^.]*diferencia/i);
    // Ya no dice que los gastos bancarios simplemente no se ven: se controlan.
    expect(conciliacion?.noHace.join(" ")).toMatch(/no causa[^.]*gastos bancarios/i);
    expect(LIMITES.fueraDelCierre.join(" ")).toMatch(/World Office causa y concilia; la plataforma controla que esté bien/);
    const gastos = LIMITES.worldOffice.find((w) => /gastos bancarios/i.test(w.tema));
    expect(gastos?.estado).toBe("Supuesto");
    expect(gastos?.loQueSabemos).toMatch(/asientos/i);
  });

  it("R32: conciliación dice que lleva el crédito bancario con la tabla del banco recalculada, y lo que no hace", () => {
    const conciliacion = LIMITES.modulos.find((m) => m.modulo === "conciliacion");
    expect(conciliacion?.siHace.join(" ")).toMatch(/desembolso[^.]*cuota de cada mes/i);
    expect(conciliacion?.siHace.join(" ")).toMatch(/recalcula[^.]*cuota fija[^.]*más de \$ 1/i);
    expect(conciliacion?.noHace.join(" ")).toMatch(/tabla del banco[^.]*formato propio/i);
    expect(conciliacion?.noHace.join(" ")).toMatch(/cuentas del crédito[^.]*de ejemplo/i);
    const credito = LIMITES.worldOffice.find((w) => /crédito bancario/i.test(w.tema));
    expect(credito?.estado).toBe("Supuesto");
    for (const t of [...(conciliacion?.siHace ?? []), ...(conciliacion?.noHace ?? [])]) expect(terminosInternosEn(t), t).toEqual([]);
  });

  it("R31: conciliación dice que cruza la tarjeta con las facturas y propone su nota, y lo que no hace", () => {
    const conciliacion = LIMITES.modulos.find((m) => m.modulo === "conciliacion");
    expect(conciliacion?.siHace.join(" ")).toMatch(/tarjeta de crédito de la empresa[^.]*con la factura que World Office ya causó/i);
    expect(conciliacion?.siHace.join(" ")).toMatch(/intereses y la cuota de manejo/i);
    expect(conciliacion?.noHace.join(" ")).toMatch(/pago de la tarjeta[^.]*extracto del banco/i);
    expect(conciliacion?.noHace.join(" ")).toMatch(/formato propio/i);
    expect(LIMITES.modulos.find((m) => m.modulo === "egresos")?.siHace.join(" ")).toMatch(/Pagada con la tarjeta/);
    const extracto = LIMITES.worldOffice.find((w) => /extracto de la tarjeta/i.test(w.tema));
    expect(extracto?.estado).toBe("Supuesto");
    for (const t of [...(conciliacion?.siHace ?? []), ...(conciliacion?.noHace ?? [])]) expect(terminosInternosEn(t), t).toEqual([]);
  });

  it("R30: egresos dice que cruza el anticipo y que lee los CE de World Office, y declara el límite del documento cruce", () => {
    const egresos = LIMITES.modulos.find((m) => m.modulo === "egresos");
    expect(egresos?.siHace.join(" ")).toMatch(/anticipo[^.]*con su factura cuando llega, con el saldo que queda/i);
    expect(egresos?.siHace.join(" ")).toMatch(/Ya está en World Office/);
    expect(egresos?.noHace.join(" ")).toMatch(/World Office no recibe por la API a qué factura se cruza[^.]*: el asiento no lleva documento cruce/);
    expect(egresos?.noHace.join(" ")).toMatch(/el contador lo cruza allá con los datos que deja la plataforma/);
    const cruce = LIMITES.worldOffice.find((w) => /cruce del anticipo/i.test(w.tema));
    expect(cruce?.estado).toBe("Supuesto");
    expect(LIMITES.worldOffice.find((w) => /comprobantes de egreso/i.test(w.tema))?.loQueSabemos).toMatch(/listarDocContable/);
    for (const t of [...(egresos?.siHace ?? []), ...(egresos?.noHace ?? [])]) expect(terminosInternosEn(t), t).toEqual([]);
  });

  it("R41.5: el pago de la planilla se reconoce en el correo pero el PDF no se abre (D159), y el buzón se lee a mano hasta que se active la lectura diaria (D157)", () => {
    const nomina = LIMITES.modulos.find((m) => m.modulo === "nomina");
    const compras = LIMITES.modulos.find((m) => m.modulo === "compras");
    expect(nomina?.noHace).toContain("La plataforma reconoce el pago de la planilla en el correo, pero todavía no abre el PDF del operador: la planilla se carga como archivo.");
    expect(compras?.noHace).toContain(LINEA_BUZON_A_MANO);
    expect(LINEA_BUZON_A_MANO).toBe("El buzón se lee a mano hasta que se active la lectura diaria.");
    const todo = JSON.stringify(LIMITES);
    expect(todo).not.toMatch(/No hay lectura periódica del buzón|no hay lectura periódica/i);
    // Con una lectura sola reciente, esa línea sale.
    expect(limitesPara("contador", { buzonSeLeeSolo: true }).modulos.find((m) => m.modulo === "compras")?.noHace).not.toContain(LINEA_BUZON_A_MANO);
    expect(limitesPara("contador").modulos.find((m) => m.modulo === "compras")?.noHace).toContain(LINEA_BUZON_A_MANO);
    for (const t of [...(compras?.siHace ?? []), ...(compras?.noHace ?? []), ...(nomina?.noHace ?? [])]) expect(t).not.toMatch(/IMAP|cron|conector|programad|adaptador|planilla_pila/i);
  });
  it("R45: los supuestos dicen que la velocidad está medida en desarrollo y que la compilada espera a Alejo (D167)", () => {
    const linea = LIMITES.supuestos.find((t) => /velocidad/i.test(t));
    expect(linea).toBeDefined();
    expect(linea).toContain("la velocidad está medida en desarrollo; la compilada espera a que Alejo la corra");
    expect(linea).toMatch(/no de Vercel/);
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as const) expect(limitesPara(rol).supuestos).toContain(linea);
  });

  // R47 (D142, Alejo, 27/11/2026): en pantalla, lo que todavía no existe dice solo «Llega en una próxima versión.»; el
  // código del bloque va en un atributo del elemento, no en el texto visible.
  it("R47: /limites no muestra códigos de bloque en pantalla (D142)", () => {
    expect(TEXTO_PENDIENTE).toBe("Llega en una próxima versión.");
    const pagina = readFileSync("app/(privado)/limites/page.tsx", "utf8");
    expect(pagina).toContain("data-bloque={p.bloque}");
    expect(pagina).toContain("{TEXTO_PENDIENTE}");
    expect(pagina).not.toMatch(/próxima versión \(\{p\.bloque\}\)/);
    // Ningún texto que se ve en /limites trae un código de bloque (R30, R41.5…).
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as const) {
      const l = limitesPara(rol);
      const textos = [...l.fueraDelCierre, ...l.modulos.flatMap((m) => [...m.siHace, ...m.noHace]), ...l.pendientes.map((p) => p.texto), ...l.worldOffice.flatMap((w) => [w.tema, w.loQueSabemos]), ...l.supuestos];
      for (const t of textos) expect(t, t).not.toMatch(/\bR\d+(\.\d+)?\b/);
    }
  });

  // #63 (revisión de Martina de R41.5, hallazgo 4): tampoco códigos de pregunta («(D157)»); el código va en un comentario.
  it("#63: /limites no muestra códigos de pregunta en pantalla", () => {
    for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as const) {
      const l = limitesPara(rol);
      const textos = [...l.fueraDelCierre, ...l.modulos.flatMap((m) => [...m.siHace, ...m.noHace]), ...l.pendientes.map((p) => p.texto), ...l.worldOffice.flatMap((w) => [w.tema, w.loQueSabemos]), ...l.supuestos];
      for (const t of textos) expect(t, t).not.toMatch(/\bD\d{2,3}\b/);
    }
  });
});

// R54 · /limites en cuatro bloques plegados con su conteo (maquetas/limpieza/_partes/80-parametros.js); cada módulo y
// cada tema de World Office abre su panel. Ningún texto se recorta ni se reescribe.
describe("R54: los cuatro bloques de /limites", () => {
  for (const rol of ["dueno", "contador", "auxiliar", "colaborador"] as const) {
    it(`el conteo de cada bloque sale de nucleo/limites.ts (${rol})`, () => {
      const l = limitesPara(rol);
      const b = bloquesDeLimites(l);
      expect(b.map((x) => x.titulo)).toEqual(["Lo que no entra", "Por módulo", "Qué sabemos de World Office", "Supuestos abiertos"]);
      expect(b[0]?.resumen).toBe(`${l.fueraDelCierre.length} cosas`);
      expect(b[1]?.resumen).toBe(`${l.modulos.length} módulos`);
      const ver = l.worldOffice.filter((w) => w.estado.startsWith("Verificado")).length;
      expect(b[2]?.resumen).toBe(`${ver} verificados · ${l.worldOffice.length - ver} sin verificar`);
      expect(b[3]?.resumen).toBe(`${l.supuestos.length} por confirmar`);
    });
  }

  it("cada línea de hoy está en algún bloque o en un panel, entera", () => {
    const l = limitesPara("contador");
    const b = bloquesDeLimites(l);
    const textos = (x: (typeof b)[number]) => [...x.lineas, ...x.paneles.flatMap((p) => [p.titulo, ...p.lineas.flatMap((g) => g.lineas.map((t) => t.texto)), p.estado ?? ""])];
    const todo = b.flatMap(textos);
    const deHoy = [...l.fueraDelCierre, ...l.modulos.flatMap((m) => [...m.siHace, ...m.noHace]), ...l.pendientes.map((p) => p.texto), ...l.worldOffice.flatMap((w) => [w.tema, w.loQueSabemos, w.estado]), ...l.supuestos];
    for (const t of deHoy) expect(todo, t).toContain(t);
    // Una línea por pendiente, con su bloque en un atributo y no en el texto.
    const pendientes = b[1]?.paneles.flatMap((p) => p.lineas.flatMap((g) => g.lineas)).filter((x) => x.bloque) ?? [];
    expect(pendientes.map((x) => x.texto).sort()).toEqual(l.pendientes.map((p) => p.texto).sort());
    // Un panel por módulo y uno por tema de World Office.
    expect(b[1]?.paneles.map((p) => p.clave)).toEqual(l.modulos.map((m) => `modulo-${m.modulo}`));
    expect(b[2]?.paneles).toHaveLength(l.worldOffice.length);
  });
});
