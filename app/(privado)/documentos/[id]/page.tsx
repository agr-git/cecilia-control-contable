import { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronDown, ChevronLeft, Clock, Hand, PackageCheck, Store, TriangleAlert } from "lucide-react";
import { reciboDeLaCompra } from "@/lib/recibos";
import { CambiosSinGuardar } from "@/components/cambios-sin-guardar";
import { InsigniaDeConfianza, peorConfianza } from "@/components/confianza";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Esqueleto } from "@/components/esqueleto";
import { BotonDePanel, Panel } from "@/components/panel";
import { Plegable } from "@/components/plegable";
import { cn } from "@/lib/utils";
import { Estado, EstadoDeDocumento, EstadoQuieto } from "@/components/estado";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fraseDe } from "@/conector-wo/frases";
import { comentariosDe, LARGO_MAXIMO_DE_COMENTARIO } from "@/lib/comentarios";
import { ofertasDeRegla } from "@/lib/correccion";
import { condicionDePolitica } from "@/nucleo/politicas";
import { sesion } from "@/lib/sesion";
import { moduloDe } from "@/motores/registro";
import { fechaHoraLarga, fechaLarga } from "@/nucleo/calendario";
import { datosDeArriba } from "@/nucleo/tu-dia";
import { BotonDeEnvio } from "@/components/boton-de-envio";
import { decidirReciboPasado } from "./acciones-caso";
import { costoEnDocumentos, hiloDelCaso } from "@/nucleo/contador";
import { salidasDelDocumento, type TipoDeTraspaso } from "@/nucleo/traspasos";
import { AvisoDeTraspaso, DevolverALaAuxiliar, DevolverALaSede, DevolverNomina, PasarAlContador, PreguntarALaSede } from "@/components/traspasos";
import { atenderTraspaso } from "../../_ciclo/acciones-traspasos";
import { AbrirPorAncla } from "@/components/abrir-por-ancla";
import { hoy } from "@/nucleo/tiempo";
import { ESTADO_DE_INTENTO, estadoDeDocumento, leerExplicacion, origenEnPantalla, pesos, soporteDe, tipoEnPantalla } from "@/nucleo/palabras";
import { esModulo, NOMBRE_MODULO } from "@/nucleo/permisos";
import {
  aprobarSeleccion, comentarDocumento, corregirDocumento, crearProveedorEnWo, descartarDocumento, guardarReglaDeCorreccion, preguntarPorSinConfirmar, reabrirDocumento, reversarDocumento, validarNomina,
} from "../../_ciclo/acciones";

// Un documento (dirección C; limpieza visual, R53): arriba lo que se decide y la tarjeta de cuatro datos (cuenta, centro
// de costo, sede y total) con su origen y su «Cambiar»; el único botón principal de quien mira y «Más»; lo demás
// (líneas, por qué quedó así, cómo llegó, recibo, historia y comentarios), plegado con su resumen.

export const metadata: Metadata = { title: "Documento" };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texto = (valor: unknown): string => (typeof valor === "string" ? valor : valor === null || valor === undefined ? "" : String(valor));

async function Contenido({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Parametros }) {
  const [{ id }, parametros] = await Promise.all([params, searchParams]);
  if (!ES_UUID.test(id)) notFound();
  const { cliente, perfil } = await sesion();

  // R46: lo que solo necesita el id sale junto con el documento; lo que necesita el documento, en la vuelta siguiente;
  // los traspasos (que esperan al recibo) y los nombres, después. Antes, de 12 a 15 idas en serie (docs/velocidad.md).
  const [{ data: doc }, { data: lineas }, { data: catalogo }, { data: cola }, hilo, { data: reverso }, { data: preguntas }] = await Promise.all([
    cliente
      .from("documentos")
      .select("id, modulo, sede_id, periodo, fecha, tipo_documento, prefijo, numero, tercero, estado, version, explicacion, total_centavos, aprobado_por, aprobado_en, aprobacion_automatica, validado_por, validado_en, id_wo, motivo_descarte, sugerido, politica_id, reversa_a, llave_origen, fuente_id, creado_por")
      .eq("id", id)
      .maybeSingle(),
    cliente.from("lineas").select("id, orden, cuenta, tercero, centro_costo, descripcion, debito_centavos, credito_centavos, explicacion").eq("documento_id", id).order("orden"),
    cliente.from("catalogo_wo").select("tipo, codigo, nombre").in("tipo", ["cuenta", "tercero", "centro_costo"]).order("codigo").limit(1000),
    cliente.from("cola_salida").select("id, version, intento, estado, cuerpo, respuesta, codigo_error, creado_en, respondido_en").eq("documento_id", id).order("version").order("intento"),
    comentariosDe(cliente, id),
    // B9: el reverso y su original, enlazados en los dos sentidos, y lo último que se supo al preguntar a World Office.
    cliente.from("documentos").select("id, tipo_documento, prefijo, numero, estado").eq("reversa_a", id).maybeSingle(),
    cliente.from("verificaciones_wo").select("resultado, creado_en").eq("documento_id", id).order("creado_en"),
  ]);
  if (!doc) notFound();

  // R3: una factura de compra que causó World Office lleva su recibo del bien (o dice que falta).
  const llave = texto((doc as { llave_origen?: unknown }).llave_origen);
  const pideRecibo = doc.modulo === "compras" && doc.tipo_documento === "FC" && llave.startsWith("wo:");
  const elPermiso = Promise.resolve(cliente.rpc("tiene_permiso", { modulo: doc.modulo, sede: doc.sede_id, accion: "aprobar" }));
  const elRecibo = pideRecibo ? reciboDeLaCompra(cliente, Number(llave.slice(3))) : Promise.resolve(null);
  // R19 (DR-20, DR-21): al contador, cómo llegó el caso hasta él (la sede, la auxiliar con su nota) y lo que cuesta
  // decidir, en documentos del cupo del mes.
  // R20 (DR-21): la auxiliar, el contador y la dueña leen los traspasos del caso (la base deja leer los que la tocan).
  // Esperan al recibo (sus ids van en la consulta), no a lo demás.
  const losTraspasos = perfil.rol !== "colaborador"
    ? elRecibo.then((recibo) => cliente.from("traspasos").select("id, objeto, tipo, de_perfil, para_perfil, para_rol, nota, estado, creado_en").in("objeto_id", recibo ? [id, recibo.id] : [id]).in("objeto", ["documento", "recibo"]).order("creado_en"))
    : Promise.resolve({ data: [] as Record<string, unknown>[] });
  const [{ data: sede }, { data: puedeAprobar }, { data: aprobador }, { data: validador }, { data: original }, recibo, { data: traspasos }, { data: fuente }, { data: politica }, ofertas] = await Promise.all([
    cliente.from("sedes").select("nombre").eq("id", doc.sede_id).maybeSingle(),
    elPermiso,
    doc.aprobado_por ? cliente.from("perfiles").select("nombre").eq("id", doc.aprobado_por).maybeSingle() : Promise.resolve({ data: null }),
    doc.validado_por ? cliente.from("perfiles").select("nombre").eq("id", doc.validado_por).maybeSingle() : Promise.resolve({ data: null }),
    doc.reversa_a ? cliente.from("documentos").select("id, tipo_documento, prefijo, numero").eq("id", doc.reversa_a).maybeSingle() : Promise.resolve({ data: null }),
    elRecibo,
    losTraspasos,
    // Quién subió el archivo del documento (abajo, si el caso es del documento y no del recibo).
    doc.fuente_id && perfil.rol !== "colaborador" ? cliente.from("fuentes").select("cargada_por").eq("id", doc.fuente_id).maybeSingle() : Promise.resolve({ data: null }),
    // Si se aprobó solo, bajo qué condición.
    doc.politica_id ? cliente.from("politicas_aprobacion").select("modulo, confirmaciones_minimas, tope_centavos").eq("id", doc.politica_id).maybeSingle() : Promise.resolve({ data: null }),
    // Corrección que enseña: lo que se puede guardar como regla a partir de las correcciones de este documento.
    doc.estado === "en_revision" ? elPermiso.then(({ data }) => (data === true ? ofertasDeRegla(cliente, id) : [])) : Promise.resolve([]),
  ]);
  const ultimaPregunta = (preguntas ?? []).pop();
  const leTocaDecidir = perfil.rol === "contador" && (traspasos ?? []).some((t) => texto(t.tipo) === "pasar_al_contador" && texto(t.estado) === "abierto");
  // R19: lo que la auxiliar le pasó sobre el recibo de la sede (las frutas) no cambia el documento: el contador decide
  // cómo queda y el caso se cierra con su decisión (traspaso_resolver, migración 106).
  const reciboPasado = perfil.rol !== "contador" ? undefined : (traspasos ?? []).find((t) => texto(t.objeto) === "recibo" && texto(t.tipo) === "pasar_al_contador" && texto(t.estado) === "abierto");
  // R20 (DR-19 a DR-21): sobre qué se devuelve o se pasa (lo que dijo la sede, si dijo que llegó distinto; si no, el
  // documento), quién lo subió o lo confirmó y el traspaso abierto, si lo hay. La base decide otra vez al actuar.
  const objetoDelCaso: { objeto: "documento" | "recibo"; id: string; autor: string } = recibo && recibo.como === "distinto"
    ? { objeto: "recibo", id: recibo.id, autor: texto(recibo.registrado_por) }
    : { objeto: "documento", id, autor: "" };
  if (objetoDelCaso.objeto === "documento" && perfil.rol !== "colaborador") objetoDelCaso.autor = texto(fuente?.cargada_por) || texto(doc.creado_por);
  const abiertoDelCaso = (traspasos ?? []).find((t) => texto(t.estado) === "abierto" && (texto(t.objeto) === objetoDelCaso.objeto));
  // Los nombres de quienes pasan el caso, quién es el autor, el cupo del mes y quién atiende el rol: juntos.
  const [personas, { data: autorDelCaso }, { data: tope }, { data: atiende }] = await Promise.all([
    Promise.all([...new Set((traspasos ?? []).flatMap((t) => [texto(t.de_perfil), texto(t.para_perfil)]).filter((x) => x !== ""))].map(async (p) => {
      const { data } = await cliente.rpc("nombre_en_la_empresa", { p_perfil: p });
      return [p, typeof data === "string" ? data : ""] as const;
    })).then((pares) => new Map(pares)),
    objetoDelCaso.autor && perfil.rol !== "colaborador" ? cliente.from("perfiles").select("nombre, rol, activo").eq("id", objetoDelCaso.autor).maybeSingle() : Promise.resolve({ data: null }),
    leTocaDecidir ? Promise.resolve(cliente.rpc("tope_del_mes", { p_hoy: hoy() })) : Promise.resolve({ data: null }),
    // Quién lo tiene, del lado de quien lo mandó: lo pasado al contador va para el rol y se nombra a quien lo atiende.
    abiertoDelCaso && !texto(abiertoDelCaso.para_perfil) && texto(abiertoDelCaso.para_rol) !== "colaborador"
      ? Promise.resolve(cliente.rpc("quien_atiende", { p_rol: texto(abiertoDelCaso.para_rol) }))
      : Promise.resolve({ data: null }),
  ]);
  const hiloDelContador = perfil.rol !== "contador" ? [] : hiloDelCaso({
    sede: recibo && recibo.como === "distinto" ? { quien: recibo.quien || "La sede", cuando: recibo.cuando, dijo: [recibo.nota || "Llegó distinto a lo facturado", ...recibo.diferencias.map((d) => `${d.descripcion}: facturado ${d.facturada}, recibido ${d.recibida}`)].join("; ") } : null,
    traspasos: (traspasos ?? []).map((t) => ({ tipo: texto(t.tipo), de: personas.get(texto(t.de_perfil)) ?? "", para: personas.get(texto(t.para_perfil)) ?? "", cuando: texto(t.creado_en), nota: texto(t.nota), estado: texto(t.estado), paraMi: texto(t.para_perfil) === perfil.id || texto(t.para_perfil) === "" })),
  });
  const autorEsDeLaSede = autorDelCaso?.rol === "colaborador" && autorDelCaso.activo === true;
  const nombreEn = async (p: string): Promise<string> => {
    if (!p) return "";
    if (personas.has(p)) return personas.get(p) ?? "";
    const { data } = await cliente.rpc("nombre_en_la_empresa", { p_perfil: p });
    return typeof data === "string" ? data : "";
  };
  const [abiertoDe, abiertoPara] = abiertoDelCaso ? await Promise.all([nombreEn(texto(abiertoDelCaso.de_perfil)), nombreEn(texto(abiertoDelCaso.para_perfil))]) : ["", ""];
  const cupo = tope && typeof tope === "object" ? { usados: Number((tope as Record<string, unknown>).usados ?? 0), limite: Number((tope as Record<string, unknown>).limite ?? 100) } : null;
  const nombreDe = (d: { tipo_documento: unknown; prefijo: unknown; numero: unknown }): string => `${texto(d.tipo_documento)} ${texto(d.prefijo)}-${texto(d.numero)}`;
  const condicion = politica ? condicionDePolitica({ modulo: texto(politica.modulo), confirmaciones_minimas: Number(politica.confirmaciones_minimas), tope_centavos: texto(politica.tope_centavos) }) : "";
  // La nómina pide dos pasos: quien revisa la valida y la dueña, que no puede ser la misma persona, la autoriza.
  const dosPasos = doc.modulo === "nomina";
  const validada = Boolean(doc.validado_en);
  const puedeAutorizar = perfil.rol === "dueno" && texto(doc.validado_por) !== perfil.id;
  const salidas = salidasDelDocumento({
    rol: perfil.rol, estado: texto(doc.estado), modulo: texto(doc.modulo), aprueba: puedeAprobar === true, autorEsDeLaSede,
    abierto: abiertoDelCaso ? {
      tipo: texto(abiertoDelCaso.tipo) as TipoDeTraspaso,
      paraMi: texto(abiertoDelCaso.para_perfil) === perfil.id || (texto(abiertoDelCaso.para_perfil) === "" && perfil.rol === "contador" && texto(abiertoDelCaso.tipo) === "pasar_al_contador"),
      deMi: texto(abiertoDelCaso.de_perfil) === perfil.id,
    } : null,
    validada: Boolean(doc.validado_en), puedeAutorizar, objeto: objetoDelCaso.objeto,
  });
  const ROL_QUE_TIENE: Record<string, string> = { contador: "el contador", auxiliar: "la auxiliar contable", dueno: "la dueña", colaborador: "la sede" };
  const loTieneQuien = (abiertoPara || (typeof atiende === "string" ? atiende : "")).replace(/\s*\([^)]*\)\s*$/, "") || (abiertoDelCaso ? (ROL_QUE_TIENE[texto(abiertoDelCaso.para_rol)] ?? "otra persona") : "");
  const traspasoRecien = textoDe(parametros.devuelto) || textoDe(parametros.pasado);
  const tipoAbierto = abiertoDelCaso ? texto(abiertoDelCaso.tipo) : "";
  const avisoDelModulo = moduloDe(texto(doc.modulo))?.aviso;

  const explicacion = leerExplicacion(doc.explicacion);
  const cuentas = (catalogo ?? []).filter((c) => c.tipo === "cuenta");
  const terceros = (catalogo ?? []).filter((c) => c.tipo === "tercero");
  const centros = (catalogo ?? []).filter((c) => c.tipo === "centro_costo");
  const sugerido = doc.sugerido === true;
  const nombreDeCuenta = new Map(cuentas.map((c) => [texto(c.codigo), texto(c.nombre)]));
  const nombreDeTercero = new Map(terceros.map((c) => [texto(c.codigo), texto(c.nombre)]));
  const estado = texto(doc.estado);
  const aprueba = puedeAprobar === true;
  const numero = doc.prefijo && doc.numero !== null ? `${texto(doc.prefijo)}-${texto(doc.numero)}` : "";
  const soporte = soporteDe(explicacion.campos);
  const ultimoIntento = [...(cola ?? [])].reverse()[0];
  const frase = estado === "rechazado" ? fraseDe(texto(ultimoIntento?.codigo_error)) : null;
  const ruta = `/documentos/${id}`;

  // Lo que se decide (fase 3, docs/diseno/shape-fase-3.md): el estado, qué falta, quién actúa y el único botón
  // principal que le toca a quien mira. Lo demás va en contorno o plegado.
  const enRevision = estado === "en_revision";
  // La de menos confianza manda, como en la tarjeta de la bandeja.
  const sugerencia = peorConfianza(explicacion.sugerencias);
  const porHistorial = explicacion.sugerencias.length > 0 && explicacion.sugerencias.every((x) => x.porHistorial);
  const titular = ((): { titulo: string; quien: string } => {
    switch (estado) {
      case "en_revision":
        if (!aprueba) return { titulo: "Por revisar: lo decide el contador", quien: "Lo aprueba quien tenga permiso de aprobar en esta sede. Aquí ves de dónde salió cada valor." };
        if (!dosPasos) return { titulo: "Por revisar: te toca a ti", quien: "Si está bien, apruébalo. Si no, corrige la cuenta, el centro de costo o el proveedor en las líneas, o descártalo." };
        if (!validada) return { titulo: "Por revisar: paso 1 de 2, validarla", quien: "La nómina pide dos pasos, porque es dinero que sale: primero la valida quien la revisa y después la autoriza la dueña, que no puede ser la misma persona." };
        if (puedeAutorizar) return { titulo: "Por autorizar: paso 2 de 2, te toca a ti", quien: "El contador ya la validó. Al autorizarla recibe su número y queda por enviar a World Office." };
        return { titulo: "Por autorizar: le toca a la dueña", quien: "" };
      case "aprobado":
      case "en_cola":
        return { titulo: "Aprobado: falta enviarlo", quien: "Sale desde «Por enviar a World Office», donde se ve el cuerpo exacto que recibe World Office." };
      case "incierto":
        return { titulo: "No se sabe si World Office lo recibió", quien: "" };
      case "rechazado":
        return { titulo: frase?.frase ?? "Devuelto por World Office", quien: frase ? `Qué hacer: ${frase.accion}.` : "" };
      case "confirmado":
        return { titulo: reverso ? "Tiene un reverso" : "En World Office: no falta nada", quien: reverso ? "" : "Ya no se edita ni se borra. Si quedó mal, se corrige con un reverso." };
      case "reversado":
        return { titulo: "Reversado", quien: "" };
      case "descartado":
        return { titulo: "Descartado: no sale hacia World Office", quien: doc.motivo_descarte ? `Motivo: ${texto(doc.motivo_descarte)}.` : "" };
      default:
        return { titulo: estadoDeDocumento(estado), quien: "" };
    }
  })();

  // R53 · Documento limpio (docs/limpieza.md; la maqueta, 84-contador.js, «Documento»; contrato en
  // docs/diseno/limpieza/contrato-r53.md): arriba y grandes la cuenta, el centro de costo, la sede y el total, cada uno
  // con su origen y su «Cambiar»; lo distinto en una línea; un botón principal y «Más»; lo demás, en bloques plegados.
  const corrige = enRevision && aprueba;
  const arriba = datosDeArriba({
    campos: explicacion.campos,
    correcciones: explicacion.correcciones,
    sede: texto(sede?.nombre),
    total: pesos(doc.total_centavos),
    nombreDeCuenta: (codigo) => nombreDeCuenta.get(codigo) ?? "",
    lineas: (lineas ?? []).map((l) => {
      const e = (l.explicacion ?? {}) as { origen?: unknown; antes?: { origen?: unknown } | null };
      return { id: texto(l.id), orden: Number(l.orden), cuenta: texto(l.cuenta), centro: texto(l.centro_costo), descripcion: texto(l.descripcion), origen: texto(e.origen), origenAntes: texto(e.antes?.origen) };
    }),
  });
  const conCambiar = corrige && arriba.renglones.length > 0;
  const nombreDelModulo = esModulo(doc.modulo) ? NOMBRE_MODULO[doc.modulo] : texto(doc.modulo);
  const proveedor = nombreDeTercero.get(texto(doc.tercero)) ?? "";
  const volverA = aprueba ? { href: "/bandeja", texto: "Bandeja" } : { href: `/modulos/${texto(doc.modulo)}?pestana=revisar`, texto: nombreDelModulo };
  const fraseSugerido = porHistorial ? "Sugerido: trae una cuenta del historial de lo aprobado" : "Sugerido: trae una cuenta que eligió un modelo de lenguaje";
  // Lo que la auxiliar le pasó al contador, en una línea: el último «pasar al contador» del caso.
  const pasadoAlContador = perfil.rol === "contador" ? [...(traspasos ?? [])].reverse().find((t) => texto(t.tipo) === "pasar_al_contador") : undefined;
  const quienPaso = pasadoAlContador ? (personas.get(texto(pasadoAlContador.de_perfil)) ?? "").replace(/\s*\([^)]*\)\s*$/, "").split(" ")[0] || "la auxiliar" : "";
  // «Más»: las salidas de hoy, cada una con su campo. El reverso, donde hoy aparece.
  const hayMas = salidas.devolverALaSede || salidas.pasarAlContador || salidas.devolverNomina || salidas.preguntarALaSede || (salidas.devolverALaAuxiliar && Boolean(abiertoDelCaso)) || corrige || (estado === "confirmado" && aprueba && !reverso);
  // Lo corriente (por revisar y te toca aprobarlo): el titular repite la píldora y el botón, así que queda para lector de
  // pantalla y su explicación va en el «?» de aprobar (la maqueta no lo tiene).
  const soloAprobar = enRevision && aprueba && !dosPasos;
  const titularSoloParaLector = soloAprobar && !original && !reverso && ultimaPregunta?.resultado !== "existe";
  const notaDeAprobar = "Al aprobar, el documento recibe su número y queda por enviar a World Office con el cuerpo exacto que saldrá.";
  const costo = leTocaDecidir && !reciboPasado && enRevision ? `Si lo apruebas, sale a World Office: ${costoEnDocumentos(cupo).replace(/^./, (l) => l.toLowerCase())}` : "";
  const resumenDeHistoria = estado === "confirmado" || estado === "reversado"
    ? "En World Office"
    : doc.aprobado_en
      ? dosPasos ? "Autorizada" : "Aprobado"
      : doc.validado_en
        ? "Validada, sin autorizar"
        : doc.motivo_descarte
          ? "Descartado"
          : (cola ?? []).length > 0 ? "Con envíos" : "Sin aprobar ni enviar";
  const estadoDelRecibo = recibo ? (recibo.diferencias.length > 0 ? "Recibido en la sede, distinto a lo facturado" : "Recibido en la sede") : "Falta que la sede confirme";
  const enlace = "font-medium underline underline-offset-4";
  const botonCambiar = "inline-flex min-h-11 items-center self-start text-[0.8125rem] font-semibold text-primary hover:underline md:min-h-8";

  // Un formulario de corrección por dato, en su hoja: los mismos campos (`cuenta:<línea>` o `centro:<línea>`) y la
  // misma acción que «Líneas»; lo que no se toca queda como está (corregir_documento).
  const hojaDeCambiar = (que: "cuenta" | "centro") => {
    const opciones = que === "cuenta" ? cuentas : centros;
    const uno = arriba.renglones.length === 1;
    return (
      <Panel
        id={`cambiar-${que}`}
        variante="corto"
        titulo={que === "cuenta" ? "Cambiar la cuenta" : "Cambiar el centro de costo"}
        subtitulo={uno ? texto(arriba.renglones[0]?.descripcion) : arriba.renglones.length === (lineas ?? []).length ? `${arriba.renglones.length} renglones` : `${arriba.renglones.length} de los ${(lineas ?? []).length} renglones`}
        pie={
          <Button type="submit" form={`form-cambiar-${que}`} className="min-h-11 md:min-h-9">
            Guardar la corrección
          </Button>
        }
      >
        <form id={`form-cambiar-${que}`} action={corregirDocumento} className="flex flex-col gap-4">
          <input type="hidden" name="documento" value={id} />
          {arriba.renglones.map((r) => (
            <div key={r.id} className="flex flex-col gap-1">
              <Label htmlFor={`${que}-${r.id}`}>{uno ? (que === "cuenta" ? "Cuenta" : "Centro de costo") : r.descripcion || `Renglón ${r.orden}`}</Label>
              <NativeSelect id={`${que}-${r.id}`} name={`${que}:${r.id}`} defaultValue={que === "cuenta" ? r.cuenta : r.centro} className="w-full">
                {opciones.map((c) => (
                  <NativeSelectOption key={c.codigo} value={c.codigo}>
                    {c.codigo} · {c.nombre}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            {que === "cuenta" ? "Solo cuentas del catálogo. Los montos no se editan." : "El centro de costo dice a qué sede se carga el renglón. Solo los del catálogo."}
          </p>
        </form>
      </Panel>
    );
  };

  return (
    <>
      <Link href={volverA.href} className="inline-flex min-h-11 items-center gap-1 self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline md:min-h-8">
        <ChevronLeft aria-hidden="true" className="size-4" />
        {volverA.texto}
      </Link>
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="text-2xl font-bold tracking-tight text-balance break-words">
            {tipoEnPantalla(texto(doc.tipo_documento))} {soporte}
          </h1>
          <p data-linea-de-datos="" className="text-sm text-muted-foreground">
            {[proveedor, nombreDelModulo, fechaLarga(texto(doc.fecha))].filter((x) => x !== "").join(" · ")}
            {numero ? ` · número ${numero} para World Office` : ""}
            {Number(doc.version) > 1 ? ` · versión ${texto(doc.version)}` : ""}
          </p>
        </div>
        <div data-estado-documento="" className="flex flex-wrap items-center gap-1.5">
          <EstadoDeDocumento estado={estado}>{estadoDeDocumento(estado)}</EstadoDeDocumento>
          {doc.aprobacion_automatica ? <EstadoQuieto tipo="transito">Se aprobó solo</EstadoQuieto> : null}
        </div>
      </div>

      {avisoDelModulo ? (
        <Alert variant="atencion">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>{avisoDelModulo.split(". ")[0]}</AlertTitle>
          <AlertDescription>{avisoDelModulo.split(". ").slice(1).join(". ")}</AlertDescription>
        </Alert>
      ) : null}

      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />
      <AbrirPorAncla />
      {traspasoRecien ? <AvisoDeTraspaso cliente={cliente} yo={perfil.id} id={traspasoRecien} volver={ruta} /> : null}

      {/* R20 (DR-21): lo que el contador le devolvió a la auxiliar, con su nombre y su nota. Nunca «Devuelto por World
          Office»: eso es solo de World Office. */}
      {abiertoDelCaso && tipoAbierto === "devolver_a_la_auxiliar" && texto(abiertoDelCaso.para_perfil) === perfil.id ? (
        <Alert variant="atencion">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Te lo devolvió {abiertoDe.replace(/\s*\([^)]*\)\s*$/, "") || "el contador"}: «{texto(abiertoDelCaso.nota)}»</AlertTitle>
          <AlertDescription>
            <p>{fechaHoraLarga(texto(abiertoDelCaso.creado_en))} Si lo apruebas o lo descartas, sale de tu bandeja solo; si ya lo atendiste de otra forma, márcalo.</p>
            <form action={atenderTraspaso} className="mt-2">
              <input type="hidden" name="traspaso" value={texto(abiertoDelCaso.id)} />
              <input type="hidden" name="volver" value={ruta} />
              <BotonDeEnvio variant="outline" className="min-h-11 md:min-h-9" enEspera="Guardando…">
                Ya lo atendí
              </BotonDeEnvio>
            </form>
          </AlertDescription>
        </Alert>
      ) : null}
      {/* Del lado de quien lo mandó: quién lo tiene ahora. */}
      {abiertoDelCaso && texto(abiertoDelCaso.de_perfil) === perfil.id && !traspasoRecien ? (
        <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
          <span className="font-semibold">Lo tiene {loTieneQuien}.</span>{" "}
          {tipoAbierto === "pasar_al_contador" ? "Se lo pasaste" : "Se lo devolviste"} el {fechaHoraLarga(texto(abiertoDelCaso.creado_en))}
          {texto(abiertoDelCaso.nota) ? ` con tu nota: «${texto(abiertoDelCaso.nota)}»` : ""}.
        </p>
      ) : null}

      {/* R19, R53: al contador, lo que le pasó la auxiliar en una línea; el recorrido completo va plegado abajo. */}
      {pasadoAlContador ? (
        <p data-te-lo-paso="" className="flex items-start gap-2 text-sm">
          <Hand aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-toca-foreground" />
          <span>
            <b className="font-semibold text-toca-foreground">Te lo pasó {quienPaso}:</b> «{texto(pasadoAlContador.nota)}»
          </span>
        </p>
      ) : null}

      {/* R19: el caso del contador (lo que la auxiliar le pasó sobre el recibo de la sede), a la vista. */}
      {reciboPasado ? (
        <section data-caso="" aria-labelledby="caso" className="flex flex-col gap-2 rounded-xl border border-toca-border fondo-toca p-4">
          <h2 id="caso" className="text-sm font-semibold">
            Decide cómo queda
          </h2>
          <p className="text-sm text-muted-foreground">Ninguna de las dos usa documentos del cupo: la compra ya la causó World Office.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <form action={decidirReciboPasado}>
              <input type="hidden" name="documento" value={id} />
              <input type="hidden" name="traspaso" value={texto(reciboPasado.id)} />
              <input type="hidden" name="como" value="pedir_nota_credito" />
              <BotonDeEnvio className="min-h-11 w-full whitespace-normal sm:w-auto md:min-h-9" enEspera="Guardando…">
                Pedirle la nota crédito al proveedor
              </BotonDeEnvio>
            </form>
            <form action={decidirReciboPasado}>
              <input type="hidden" name="documento" value={id} />
              <input type="hidden" name="traspaso" value={texto(reciboPasado.id)} />
              <input type="hidden" name="como" value="aceptado_como_llego" />
              <BotonDeEnvio variant="outline" className="min-h-11 w-full whitespace-normal sm:w-auto md:min-h-9" enEspera="Guardando…">
                Dejarlo como llegó
              </BotonDeEnvio>
            </form>
          </div>
        </section>
      ) : null}

      {/* R18 (DR-19): lo que dijo la sede, arriba, si dijo que llegó distinto. Si el hilo del contador ya lo trae, no se repite. */}
      {recibo && recibo.como === "distinto" && hiloDelContador.length === 0 ? (
        <Alert variant="atencion">
          <Store aria-hidden="true" />
          <AlertTitle>Lo que dijo la sede: {recibo.nota ? `«${recibo.nota}»` : "llegó distinto a lo facturado"}.</AlertTitle>
          <AlertDescription>
            {recibo.registrado_por === perfil.id ? "Tú" : recibo.quien || "La sede"}, el {fechaHoraLarga(recibo.cuando)}, desde Mi sede.
            {recibo.diferencias.length > 0 ? ` ${recibo.diferencias.map((d) => `${d.descripcion}: facturado ${d.facturada}, recibido ${d.recibida}`).join("; ")}.` : ""}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Lo que se decide: el titular de hoy en una línea; su explicación, en el «?» (en «devuelto», «Qué hacer», a la vista). */}
      <section data-titular="" aria-labelledby="decidir" className={cn("flex flex-col gap-1", titularSoloParaLector && "sr-only")}>
        <div className={cn("flex items-center gap-1", soloAprobar && "sr-only")}>
          <h2 id="decidir" className={estado === "rechazado" ? "text-base font-semibold text-destructive" : "text-base font-semibold"}>
            {titular.titulo}
          </h2>
          {titular.quien && estado !== "rechazado" && !soloAprobar ? (
            <AyudaAlTocar titulo={titular.titulo}>
              <p>{titular.quien}</p>
            </AyudaAlTocar>
          ) : null}
        </div>
        {titular.quien && estado === "rechazado" ? (
          <p data-que-hacer="" className="max-w-prose text-sm">
            {titular.quien}
          </p>
        ) : null}
        {original ? (
          <p className="text-sm">
            Reversa el documento <Link href={`/documentos/${texto(original.id)}`} className={enlace}>{nombreDe(original)}</Link>. Tiene las mismas líneas del original con el débito y el crédito cambiados. Se revisa, se aprueba y se envía como cualquier documento.
          </p>
        ) : null}
        {reverso ? (
          <p className="text-sm">
            {estado === "reversado" ? "" : "Su mes está cerrado, así que este documento no cambia de estado; el reverso va en el siguiente mes abierto. "}
            Estaba en World Office y se corrigió con el reverso{" "}
            <Link href={`/documentos/${texto(reverso.id)}`} className={enlace}>
              {reverso.numero === null ? "por revisar" : nombreDe(reverso)}
            </Link>{" "}
            ({estadoDeDocumento(texto(reverso.estado))}).
          </p>
        ) : null}
        {estado === "incierto" ? (
          <p className="max-w-prose text-sm">
            El envío no tuvo respuesta. Antes de reintentar, la plataforma pregunta a World Office si ya lo tiene, por la marca de su número en el concepto: si lo tiene, queda confirmado sin enviarlo otra vez;
            si no, sale otra vez con la misma marca, así que no se duplica.
          </p>
        ) : null}
        {ultimaPregunta?.resultado === "existe" ? (
          <p className="max-w-prose text-sm">
            <span className="font-medium">World Office ya lo tenía: se confirmó al consultarlo, sin enviarlo otra vez.</span> El envío había quedado sin respuesta. Al preguntar por su prefijo y su número, World Office dijo que ya lo tenía, con el identificador {texto(doc.id_wo)}.
          </p>
        ) : null}
      </section>

      {/* R53: la tarjeta de cuatro datos, arriba y grande (L5), cada uno con su origen. Es «Por qué tiene estos valores»
          (R18): el detalle completo sigue en «Por qué quedó así». La única sombra de la pantalla. */}
      <section aria-labelledby="valores" className="rounded-xl border border-border bg-card shadow-(--shadow-foco)">
        <h2 id="valores" className="sr-only">
          Por qué tiene estos valores
        </h2>
        <dl className="grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr]">
          {arriba.datos.map((dato) => {
            const clave = dato.que === "Cuenta" ? "cuenta" : dato.que === "Centro de costo" ? "centro" : dato.que === "Sede" ? "sede" : "total";
            return (
              <div
                key={clave}
                data-dato={clave}
                className={cn(
                  "flex min-w-0 flex-col gap-0.5 border-border px-4 py-3.5 md:border-r md:border-b-0 md:last:border-r-0",
                  clave === "cuenta" || clave === "sede" ? "border-b" : clave === "centro" ? "border-r border-b" : "",
                  clave === "cuenta" && "col-span-2 md:col-span-1",
                )}
              >
                <dt className="text-xs font-semibold text-muted-foreground">{dato.que}</dt>
                <dd data-valor="" className={cn("text-lg leading-snug font-bold break-words", clave === "total" && "cifra cifra-grande")}>
                  {dato.valor}
                </dd>
                <dd data-origen="" className="flex min-h-6 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>{dato.origen}</span>
                  {clave === "cuenta" && sugerido ? (
                    <>
                      <span data-sugerido="">
                        <Estado tipo="sugerido">Sugerido</Estado>
                      </span>
                      {sugerencia?.confianza ? (
                        <span data-confianza="">
                          <InsigniaDeConfianza nivel={sugerencia.confianza} />
                        </span>
                      ) : null}
                      <AyudaAlTocar titulo="Sugerido">
                        <p>
                          <b className="font-semibold">{fraseSugerido}.</b>
                        </p>
                        <p>
                          {porHistorial
                            ? "Ninguna regla cubría algún renglón de este documento, así que la plataforma eligió su cuenta con lo que personas ya aprobaron para un renglón igual o parecido, entre las cuentas del catálogo. No fija ningún monto: los valores salen del archivo."
                            : "Ninguna regla cubría algún renglón de este documento, así que un modelo de lenguaje eligió su cuenta y su centro de costo entre los del catálogo. No fijó ningún monto: los valores salen del archivo."}{" "}
                          Es una sugerencia, no una regla: revísala. La marca «Sugerido» no se quita al aprobarlo ni al enviarlo, y un documento así nunca se aprueba solo.
                        </p>
                        {sugerencia?.confianza && sugerencia.porque ? <p className="text-muted-foreground">{sugerencia.porque}</p> : null}
                      </AyudaAlTocar>
                    </>
                  ) : null}
                </dd>
                {conCambiar && (clave === "cuenta" || clave === "centro") ? (
                  <dd>
                    <BotonDePanel panel={`cambiar-${clave}`} className={botonCambiar}>
                      Cambiar<span className="sr-only">{clave === "cuenta" ? " la cuenta" : " el centro de costo"}</span>
                    </BotonDePanel>
                  </dd>
                ) : null}
              </div>
            );
          })}
        </dl>
      </section>
      {conCambiar ? (
        <>
          {hojaDeCambiar("cuenta")}
          {hojaDeCambiar("centro")}
        </>
      ) : null}

      {explicacion.alertas.length > 0 ? (
        <p data-distinto="" className="flex items-start gap-1.5 text-sm font-medium text-warning-foreground">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="sr-only">Lo que trae de distinto: </span>
            {explicacion.alertas.join(" ")}
          </span>
        </p>
      ) : null}

      {/* Corrección que enseña: después de corregir, a la vista, guardarla como regla para la sede o para todas. */}
      {ofertas.length > 0 ? (
        <section data-regla="" aria-labelledby="regla" className="flex flex-col gap-3 rounded-xl border border-warning-border bg-warning p-4">
          <div className="flex items-center gap-1">
            <h2 id="regla" className="text-sm font-semibold">
              ¿Guardar la corrección como regla?
            </h2>
            <AyudaAlTocar titulo="Guardar la corrección como regla">
              <p>
                Corregiste a mano un renglón. Si la próxima vez debe salir así, guárdalo como regla: la plataforma procesa otra vez los documentos por revisar a los que aplica y deja el cambio en la bitácora. Una regla nueva
                empieza sin confirmaciones: lo que salga de ella no se aprueba solo hasta que la confirmes aprobando a mano.
              </p>
            </AyudaAlTocar>
          </div>
          <ul className="flex flex-col gap-3">
            {ofertas.map((oferta) => (
              <li key={oferta.linea} className="flex flex-col gap-2 text-sm">
                <p>
                  <span className="font-medium">«{oferta.item}»</span>: cuenta {oferta.regla.resultado.cuenta} {nombreDeCuenta.get(oferta.regla.resultado.cuenta) ?? ""}
                  {oferta.regla.resultado.centro_costo ? `, centro de costo ${oferta.regla.resultado.centro_costo}` : ", con el centro de costo de la sede que cargue"}. Aplicaría a{" "}
                  {oferta.pendientes === 1 ? "1 documento" : `${oferta.pendientes} documentos`} por revisar en todas las sedes; en {texto(sede?.nombre)}, a {oferta.pendientesEnLaSede}.
                </p>
                <div className="flex flex-wrap gap-2">
                  <form action={guardarReglaDeCorreccion}>
                    <input type="hidden" name="documento" value={id} />
                    <input type="hidden" name="linea" value={oferta.linea} />
                    <input type="hidden" name="alcance" value="sede" />
                    <Button type="submit" variant="outline" size="sm" className="min-h-11 md:min-h-8">
                      Solo para {texto(sede?.nombre)}
                    </Button>
                  </form>
                  <form action={guardarReglaDeCorreccion}>
                    <input type="hidden" name="documento" value={id} />
                    <input type="hidden" name="linea" value={oferta.linea} />
                    <input type="hidden" name="alcance" value="todas" />
                    <Button type="submit" variant="outline" size="sm" className="min-h-11 md:min-h-8">
                      Para todas las sedes
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* El único botón principal, el que le toca a quien mira en este estado; su nota en el «?»; lo demás, en «Más». */}
      <div data-acciones="" className="flex flex-wrap items-center gap-2">
        {enRevision && aprueba ? (
          !dosPasos ? (
            <form action={aprobarSeleccion} className="flex items-center gap-1">
              <input type="hidden" name="doc" value={id} />
              <input type="hidden" name="volver" value={ruta} />
              <Button type="submit" id="aprobar-documento" className="min-h-11 aria-disabled:opacity-50 md:min-h-9">
                Aprobar este documento
              </Button>
              <CambiosSinGuardar formulario="correccion" boton="aprobar-documento" />
              <AyudaAlTocar titulo="Qué pasa al aprobar">
                <p>{notaDeAprobar}</p>
                {costo ? <p>{costo}</p> : null}
                {titular.quien ? <p className="text-muted-foreground">{titular.quien}</p> : null}
              </AyudaAlTocar>
            </form>
          ) : !validada ? (
            <form action={validarNomina} className="flex items-center gap-1">
              <input type="hidden" name="documento" value={id} />
              <Button type="submit" className="min-h-11 md:min-h-9">Validar la nómina</Button>
              <AyudaAlTocar titulo="Validar la nómina">
                <p>Paso 1 de 2. Revisa antes el desprendible de cada empleado en la pestaña «Por revisar» de Nómina. Quien valida no puede autorizar.</p>
              </AyudaAlTocar>
            </form>
          ) : puedeAutorizar ? (
            <form action={aprobarSeleccion} className="flex items-center gap-1">
              <input type="hidden" name="doc" value={id} />
              <input type="hidden" name="volver" value={ruta} />
              <Button type="submit" className="min-h-11 md:min-h-9">Autorizar la nómina y dejarla por enviar</Button>
              <AyudaAlTocar titulo="Autorizar la nómina">
                <p>Paso 2 de 2. Autorizas el total de {pesos(doc.total_centavos)}.</p>
              </AyudaAlTocar>
            </form>
          ) : (
            <p className="text-sm">
              Paso 1 de 2 cumplido. Falta que la dueña la autorice{perfil.rol === "dueno" ? ": tú la validaste, así que la autoriza otra persona con el rol de dueña" : ""}.
            </p>
          )
        ) : null}

        {estado === "rechazado" && aprueba ? (
          <>
            <form action={reabrirDocumento}>
              <input type="hidden" name="documento" value={id} />
              <Button type="submit" className="min-h-11 whitespace-normal md:min-h-9">Devolver a revisión para corregir y reenviar</Button>
            </form>
            {texto(ultimoIntento?.codigo_error) === "TERCERO_ERRADO" ? (
              <form action={crearProveedorEnWo}>
                <input type="hidden" name="documento" value={id} />
                <Button type="submit" variant="outline" className="min-h-11 md:min-h-9">
                  Crear el proveedor en World Office
                </Button>
              </form>
            ) : null}
          </>
        ) : null}

        {estado === "incierto" && aprueba ? (
          <form action={preguntarPorSinConfirmar}>
            <input type="hidden" name="documento" value={id} />
            <input type="hidden" name="volver" value={ruta} />
            <Button type="submit" className="min-h-11 whitespace-normal md:min-h-9">Preguntar a World Office y reintentar si hace falta</Button>
          </form>
        ) : null}

        {(estado === "aprobado" || estado === "en_cola") && aprueba ? (
          <Link href="/salida" className={cn(buttonVariants({ variant: "default" }), "min-h-11 md:min-h-9")}>
            Ir a enviarlo
          </Link>
        ) : null}

        {hayMas ? (
          <BotonDePanel panel="mas" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 text-primary md:min-h-9")}>
            Más
          </BotonDePanel>
        ) : null}
      </div>

      {/* «Más»: las salidas de hoy, cada una plegada con su campo y con el id de hoy (las teclas D y P de la bandeja
          llevan a #devolver y #pasar, y AbrirPorAncla abre esta hoja y ese plegable). */}
      {hayMas ? (
        <Panel id="mas" variante="corto" titulo="Más acciones" subtitulo={`${tipoEnPantalla(texto(doc.tipo_documento))} ${soporte}`}>
          <div className="flex flex-col items-start gap-3">
            {salidas.devolverALaSede ? <DevolverALaSede objeto={objetoDelCaso.objeto} id={objetoDelCaso.id} volver={ruta} aQuien={texto(autorDelCaso?.nombre)} /> : null}
            {salidas.preguntarALaSede ? <PreguntarALaSede documento={id} para={objetoDelCaso.autor} aQuien={texto(autorDelCaso?.nombre)} volver={ruta} /> : null}
            {salidas.pasarAlContador ? <PasarAlContador objeto={objetoDelCaso.objeto} id={objetoDelCaso.id} volver={ruta} /> : null}
            {salidas.devolverALaAuxiliar && abiertoDelCaso ? <DevolverALaAuxiliar traspaso={texto(abiertoDelCaso.id)} volver={ruta} aQuien={abiertoDe} /> : null}
            {salidas.devolverNomina ? <DevolverNomina documento={id} volver={ruta} /> : null}
            {corrige ? (
              <details id="descartar" className="group scroll-mt-20">
                <summary className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit cursor-pointer list-none md:min-h-9 [&::-webkit-details-marker]:hidden" })}>
                  <ChevronDown aria-hidden="true" className="motion-safe:transition-transform group-open:rotate-180" />
                  Descartar este documento…
                </summary>
                <form action={descartarDocumento} className="mt-3 flex flex-col gap-2">
                  <input type="hidden" name="documento" value={id} />
                  <Label htmlFor="motivo">Motivo para descartarlo</Label>
                  <Input id="motivo" name="motivo" required minLength={3} maxLength={200} autoComplete="off" placeholder="Por ejemplo: la factura no es de esta empresa…" />
                  <div>
                    <Button type="submit" variant="destructive" className="min-h-11 md:min-h-9">
                      Descartar
                    </Button>
                  </div>
                </form>
              </details>
            ) : null}
            {estado === "confirmado" && aprueba && !reverso ? (
              <details id="reversar" className="group scroll-mt-20">
                <summary className={buttonVariants({ variant: "outline", className: "min-h-11 w-fit cursor-pointer list-none md:min-h-9 [&::-webkit-details-marker]:hidden" })}>
                  <ChevronDown aria-hidden="true" className="motion-safe:transition-transform group-open:rotate-180" />
                  Corregir con un reverso…
                </summary>
                <div className="mt-3 flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">Corregir un documento que ya está en World Office</h3>
                  <p className="max-w-prose text-sm text-muted-foreground">
                    Ya no se edita: se corrige con un documento de reverso, con las mismas líneas y el débito y el crédito cambiados, que pasa por revisión y sale a World Office como cualquier otro. Va fechado en el
                    mes del original si está abierto; si está cerrado, en el siguiente mes abierto, salvo que reabras el mes del original.
                  </p>
                  <form action={reversarDocumento} className="flex flex-col gap-2">
                    <input type="hidden" name="documento" value={id} />
                    <Label htmlFor="motivo-reverso">Motivo del reverso</Label>
                    <Input id="motivo-reverso" name="motivo" required minLength={3} maxLength={200} autoComplete="off" placeholder="Por ejemplo: se registró con la cuenta equivocada…" />
                    <div>
                      <Button type="submit" variant="outline" className="min-h-11 md:min-h-9">
                        Reversar este documento
                      </Button>
                    </div>
                  </form>
                </div>
              </details>
            ) : null}
          </div>
        </Panel>
      ) : null}

      {/* Lo demás, en bloques plegados con su resumen en la cabecera (regla 11). */}
      <div className="flex flex-col gap-3">
        <Plegable data-bloque="lineas" idTitulo="lineas" titulo="Líneas" resumen={`${(lineas ?? []).length} ${(lineas ?? []).length === 1 ? "renglón" : "renglones"}`}>
          <p className="text-sm text-muted-foreground">
            Total <span className="cifra">{pesos(doc.total_centavos)}</span>. Débitos y créditos cuadran: la base no guarda un documento descuadrado.
          </p>
          <form id="correccion" action={corregirDocumento} className="flex flex-col gap-4">
            <input type="hidden" name="documento" value={id} />
            <Table etiqueta="Líneas del documento">
              <TableHeader>
                <TableRow>
                  <TableHead>Cuenta</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Centro de costo</TableHead>
                  <TableHead className="text-right">Débito</TableHead>
                  <TableHead className="text-right">Crédito</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(lineas ?? []).map((linea) => {
                  const origen = (linea.explicacion ?? {}) as { origen?: unknown; detalle?: unknown };
                  return (
                    <TableRow key={linea.id}>
                      <TableCell className="whitespace-normal">
                        {corrige ? (
                          <NativeSelect name={`cuenta:${texto(linea.id)}`} defaultValue={texto(linea.cuenta)} aria-label={`Cuenta de la línea ${texto(linea.orden)}`}>
                            {cuentas.map((c) => (
                              <NativeSelectOption key={c.codigo} value={c.codigo}>
                                {c.codigo} · {c.nombre}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        ) : (
                          <>
                            <span className="font-medium">{texto(linea.cuenta)}</span> {nombreDeCuenta.get(texto(linea.cuenta)) ?? ""}
                          </>
                        )}
                        <span className={origen.origen === "sugerencia" ? "block text-xs text-sugerido-foreground" : "block text-xs text-muted-foreground"}>
                          {origenEnPantalla(texto(origen.origen))}
                          {origen.detalle ? `: ${texto(origen.detalle)}` : ""}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-normal">{texto(linea.descripcion)}</TableCell>
                      <TableCell>
                        {corrige && centros.length > 0 ? (
                          <NativeSelect name={`centro:${texto(linea.id)}`} defaultValue={texto(linea.centro_costo)} aria-label={`Centro de costo de la línea ${texto(linea.orden)}`}>
                            {centros.map((c) => (
                              <NativeSelectOption key={c.codigo} value={c.codigo}>
                                {c.codigo} · {c.nombre}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        ) : (
                          texto(linea.centro_costo)
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{Number(linea.debito_centavos) > 0 ? pesos(linea.debito_centavos) : ""}</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(linea.credito_centavos) > 0 ? pesos(linea.credito_centavos) : ""}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {corrige ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="tercero">Proveedor</Label>
                  <NativeSelect id="tercero" name="tercero" defaultValue={texto(doc.tercero)}>
                    {terceros.map((t) => (
                      <NativeSelectOption key={t.codigo} value={t.codigo}>
                        {t.nombre} ({t.codigo})
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                {/* R10: en el teléfono el texto se parte en dos líneas y no desborda la página. */}
                <Button type="submit" variant="outline" className="h-auto min-h-11 whitespace-normal py-2 text-left md:min-h-9">
                  Guardar la corrección de cuenta, centro de costo o proveedor
                </Button>
                <p className="text-xs text-muted-foreground sm:basis-full">
                  El centro de costo dice a qué sede se carga el renglón. Solo se cambian cuentas, centros de costo y el proveedor, siempre del catálogo; los montos no se editan.
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Proveedor: {proveedor} ({texto(doc.tercero)}). {enRevision ? "" : "Un documento que ya salió de revisión no se edita: si World Office lo devuelve, se corrige en una versión nueva."}
              </p>
            )}
          </form>
        </Plegable>

        <Plegable data-bloque="porque" idTitulo="por-que" titulo="Por qué quedó así" resumen="De dónde salió cada valor">
          <p className="max-w-prose text-sm text-muted-foreground">Del archivo cargado, de una regla, de un parámetro, de la sede que lo cargó o, si ninguna regla lo cubría, de una sugerencia del modelo, que va marcada.</p>
          {/* Renglones, no tabla: se leen igual en el teléfono, sin salirse de lado (auditoría M6). */}
          <dl className="flex flex-col divide-y divide-border">
            {explicacion.campos.map((campo) => (
              <div key={campo.campo} className="flex flex-col gap-0.5 py-2.5 text-sm md:grid md:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-4">
                <dt className="font-medium">{campo.campo}</dt>
                <dd className="break-words">{campo.valor}</dd>
                <dd className={campo.origen === "sugerencia" ? "text-sugerido-foreground" : "text-muted-foreground"}>
                  {origenEnPantalla(campo.origen)}
                  {campo.detalle ? <span className="block text-xs text-muted-foreground">{campo.detalle}</span> : null}
                </dd>
              </div>
            ))}
            {explicacion.correcciones.map((c, k) => (
              <div key={`correccion-${k}`} className="flex flex-col gap-0.5 py-2.5 text-sm md:grid md:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-4">
                <dt className="font-medium">{c.campo} (corregido)</dt>
                <dd className="break-words">{c.despues}</dd>
                <dd className="text-muted-foreground">
                  Corregido a mano
                  <span className="block text-xs">
                    Antes decía {c.antes}. Lo cambió {c.quien || "un usuario"}.
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </Plegable>

        {/* R19: cómo llegó el caso hasta el contador, completo. */}
        {hiloDelContador.length > 0 ? (
          <Plegable data-bloque="llego" idTitulo="hilo" titulo="Cómo llegó hasta ti" resumen={[...new Set(hiloDelContador.map((p) => p.quien))].join(", ")}>
            <ol className="flex flex-col gap-2 text-sm">
              {hiloDelContador.map((p, k) => (
                <li key={k} className="flex items-start gap-2">
                  <span className="inline-flex min-w-16 shrink-0 justify-center rounded-full border border-border bg-card px-2 py-0.5 text-xs font-semibold">{p.quien}</span>
                  <span>{p.texto}</span>
                </li>
              ))}
            </ol>
          </Plegable>
        ) : null}

        {/* R3: el recibo del bien de una factura de compra que causó World Office. Es un dato de la plataforma: lo que
            pase con los eventos ante la DIAN no se ve desde aquí. */}
        {pideRecibo ? (
          <Plegable data-bloque="recibo" idTitulo="recibo" titulo="Recibo del bien" resumen={estadoDelRecibo}>
            {recibo ? (
              <>
                <EstadoQuieto tipo={recibo.diferencias.length > 0 ? "atencion" : "bien"} icono={PackageCheck}>
                  {estadoDelRecibo}
                </EstadoQuieto>
                <p className="text-sm">
                  Lo confirmó {recibo.registrado_por === perfil.id ? "tú" : recibo.quien || "la sede"} el {fechaHoraLarga(recibo.cuando)}
                  {recibo.nota ? ` Nota: «${recibo.nota}».` : ""}
                </p>
                {recibo.diferencias.length > 0 ? (
                  <ul className="flex flex-col gap-1 rounded-lg border border-warning-border px-3 py-2 text-sm">
                    {recibo.diferencias.map((d) => (
                      <li key={d.descripcion}>
                        {d.descripcion}: facturado {d.facturada}, recibido {d.recibida}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : (
              <>
                <EstadoQuieto tipo="transito" icono={Clock}>
                  {estadoDelRecibo}
                </EstadoQuieto>
                <p className="text-sm text-muted-foreground">
                  La sede {texto(sede?.nombre)} lo confirma en «Mi sede». Se puede aprobar sin el recibo; lo que no cierra sin él es el mes de la sede, si la compra es a crédito.
                </p>
              </>
            )}
          </Plegable>
        ) : null}

        {/* La historia: quién hizo qué y cada envío. */}
        <Plegable data-bloque="historia" idTitulo="historia" titulo="Historia" resumen={resumenDeHistoria}>
          <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
            {doc.validado_en ? (
              <li>
                La validó {texto(validador?.nombre) || "un usuario"} el {fechaHoraLarga(texto(doc.validado_en))}
              </li>
            ) : null}
            {doc.aprobado_en ? (
              <li>
                {doc.aprobacion_automatica
                  ? `Se aprobó solo: nadie lo revisó${condicion ? `. En ${nombreDelModulo} ${condicion}, y este documento lo cumplía` : ""}. Fue`
                  : `${dosPasos ? "La autorizó" : "Lo aprobó"} ${texto(aprobador?.nombre) || "un usuario"}`} el {fechaHoraLarga(texto(doc.aprobado_en))}
              </li>
            ) : null}
            {doc.id_wo ? <li>Identificador en World Office: {texto(doc.id_wo)}.</li> : null}
            {doc.motivo_descarte ? <li>Motivo del descarte: {texto(doc.motivo_descarte)}.</li> : null}
            {!doc.validado_en && !doc.aprobado_en && !doc.id_wo && !doc.motivo_descarte && (cola ?? []).length === 0 ? <li>Nadie lo ha aprobado ni enviado todavía.</li> : null}
          </ul>
          {(cola ?? []).length > 0 ? (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Envíos a World Office</h3>
              <p className="text-sm text-muted-foreground">Cada intento deja su fila, con el cuerpo exacto que salió y lo que respondió World Office.</p>
              <ul className="flex flex-col gap-3">
                {(cola ?? []).map((fila) => (
                  <li key={fila.id} className="flex flex-col gap-1">
                    <p className="text-sm">
                      <span className="font-medium">
                        Versión {texto(fila.version)}, intento {texto(fila.intento)}:
                      </span>{" "}
                      {ESTADO_DE_INTENTO[texto(fila.estado)] ?? texto(fila.estado)}
                      {fila.codigo_error && fila.estado === "rechazado" ? `. ${fraseDe(texto(fila.codigo_error)).frase}` : ""}
                      {fila.respondido_en ? ` · ${fechaHoraLarga(texto(fila.respondido_en))}` : ""}
                    </p>
                    <details>
                      <summary className="inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline md:min-h-6">Ver el cuerpo exacto y la respuesta</summary>
                      <pre tabIndex={0} role="region" aria-label="Cuerpo exacto que salió" className="mt-2 max-h-96 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs">{JSON.stringify(fila.cuerpo, null, 2)}</pre>
                      {fila.respuesta ? <pre tabIndex={0} role="region" aria-label="Respuesta de World Office" className="mt-2 max-h-60 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs">{JSON.stringify(fila.respuesta, null, 2)}</pre> : null}
                    </details>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Plegable>

        <Plegable id="comentarios" data-bloque="comentarios" idTitulo="comentarios-titulo" titulo="Comentarios" resumen={<b className="font-semibold text-foreground tabular-nums">{hilo.length}</b>} className="scroll-mt-20">
          <p className="max-w-prose text-sm text-muted-foreground">Para preguntar o aclarar algo de este documento sin salir de aquí. Lo lee y escribe quien puede ver el documento: la dueña, el contador y quien carga en esta sede. Un comentario no se edita ni se borra.</p>
          {hilo.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay comentarios.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {hilo.map((comentario) => (
                <li key={comentario.id} className="flex flex-col gap-1 text-sm">
                  <span className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{comentario.autor_id === perfil.id ? "Tú" : comentario.autor}</span> · {fechaHoraLarga(comentario.creado_en)}
                  </span>
                  <p className="break-words whitespace-pre-wrap">{comentario.texto}</p>
                </li>
              ))}
            </ul>
          )}
          <form action={comentarDocumento} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <input type="hidden" name="documento" value={id} />
            <input type="hidden" name="volver" value={ruta} />
            <div className="flex flex-1 flex-col gap-1">
              <Label htmlFor="comentario">Escribe un comentario</Label>
              <Input id="comentario" name="texto" required maxLength={LARGO_MAXIMO_DE_COMENTARIO} autoComplete="off" placeholder="Por ejemplo: ¿esta factura es de esta sede?…" />
            </div>
            <Button type="submit" variant="outline" className="min-h-11 md:min-h-9">
              Comentar
            </Button>
          </form>
        </Plegable>
      </div>
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Documento({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto titulo="Documento" />}>
      <Contenido params={params} searchParams={searchParams} />
    </Suspense>
  );
}
