import { SinPermiso } from "@/components/sin-permiso";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Esqueleto } from "@/components/esqueleto";
import { Hand, Lock } from "lucide-react";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { FilaDeLectura, FilaQueAbre } from "@/components/fila-de-lista";
import { Panel } from "@/components/panel";
import { Veredicto } from "@/components/veredicto";
import { EstadoQuieto } from "@/components/estado";
import { Avisos, textoDe, type Parametros } from "@/components/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { aprobadoSolo, listarPoliticas } from "@/lib/politicas";
import { sesionDePantalla } from "@/lib/sesion";
import { fechaHoraLarga, mesLargo } from "@/nucleo/calendario";
import { NOMBRE_MODULO } from "@/nucleo/permisos";
import { MODULOS_CON_POLITICA, NUNCA_SE_APRUEBA_SOLO, hojaDeAprobacion, seAproboSoloEnPalabras, veredictoDeAprobacion } from "@/nucleo/politicas";
import { Deshacer } from "@/components/deshacer";
import { msHasta } from "@/nucleo/deshacer";
import { activarAprobacionAutomatica, apagarAprobacionAutomatica, deshacerApagarAprobacion, proponerAprobacionAutomatica } from "../_ciclo/acciones";

export const metadata: Metadata = { title: "Se aprueba solo" };

// Aprobación automática. En pantalla se dice «Se aprueba solo cuando…»: el contador propone la condición de
// cada módulo y la dueña la activa o la apaga. Qué documento la cumple lo decide la base, no esta pantalla.
// R55 · Limpieza visual (maquetas/limpieza/_partes/70-ajustes.js): el párrafo de entrada en el «?», la frase de
// veredicto, las propuestas como «Te toca a ti» para la dueña, lo que rige con «Apagar» cuando hay una activa, y en filas
// lo que se aprobó solo en el mes, «Nunca se aprueba solo», «Proponer una condición» y «Ya no rigen», cada una con su
// hoja. Las hojas llegan en el HTML (el formulario de siempre) y también se abren por dirección (?panel=nunca, proponer
// o ya-no).

async function Contenido({ searchParams }: { searchParams: Parametros }) {
  const pantalla = await sesionDePantalla("/aprobacion");
  if (!pantalla.permitida) return <SinPermiso titulo={"Se aprueba solo"} duena={pantalla.duena} />;
  const { cliente, perfil } = pantalla;
  const parametros = await searchParams;
  const esDuena = perfil.rol === "dueno";
  // R7: el auxiliar contable lo ve y no lo propone; la base también se lo niega (migración 102).
  const esAuxiliar = perfil.rol === "auxiliar";

  const [politicas, { data: periodos }] = await Promise.all([listarPoliticas(cliente), cliente.from("periodos").select("mes").limit(2000)]);
  const mes = [...new Set((periodos ?? []).map((p) => String(p.mes)))].sort().reverse()[0];
  const delMes = mes ? await aprobadoSolo(cliente, mes) : null;
  const activas = politicas.filter((p) => p.activa);
  const propuestas = politicas.filter((p) => !p.activa && p.activada_en === "");
  const apagadas = politicas.filter((p) => !p.activa && p.activada_en !== "");
  // R15 (DR-11): recién apagada, con «Deshacer» de 5 s.
  const recienApagada = esDuena ? apagadas.find((p) => p.id === textoDe(parametros.apagada)) : undefined;
  const restante = recienApagada ? Math.max(0, Math.min(8_000, msHasta(textoDe(parametros.hasta)))) : 0;

  const veredicto = veredictoDeAprobacion(activas.length);
  const pedida = hojaDeAprobacion({ panel: textoDe(parametros.panel) });
  const cerrar = (hoja: string) => (pedida === hoja ? "/aprobacion" : undefined);
  const propuso = (p: (typeof politicas)[number]) => `La propuso ${p.propuesta_por || "un usuario"} el ${fechaHoraLarga(p.propuesta_en)}`;
  // R15 (DR-11, I-A25): qué cambia en el momento de activarla.
  // En «Te toca a ti», corto (maqueta); la fecha de la propuesta queda en «Lo que rige hoy» al activarla y en la bitácora.
  const siLaActivas = (p: (typeof politicas)[number]) =>
    p.cumplen === 0 ? "si la activas, hoy no se aprueba nada" : `si la activas, ahora mismo se ${p.cumplen === 1 ? "aprueba 1 documento que ya la cumple" : `aprueban ${p.cumplen} documentos que ya la cumplen`}`;

  return (
    <>
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Se aprueba solo cuando…</h1>
        <AyudaAlTocar titulo="Se aprueba solo cuando…">
          <p>Lo que sale de una regla ya confirmada varias veces a mano, de un proveedor conocido y por debajo de un tope puede aprobarse solo, sin esperar al contador.</p>
          <p>El contador propone la condición de cada módulo y {esDuena ? "tú la activas" : "la dueña la activa"}. Todo lo demás sigue esperando revisión en la bandeja.</p>
        </AyudaAlTocar>
      </div>

      {recienApagada ? (
        <Deshacer
          texto={`Apagaste «Se aprueba solo»: ${recienApagada.frase}.`}
          accion={deshacerApagarAprobacion}
          campos={{ politica: recienApagada.id, hasta: textoDe(parametros.hasta) }}
          etiqueta={`Deshacer: apagar ${recienApagada.frase}`}
          restanteMs={restante}
          vencido="Ya no se puede deshacer. Desde ahora nada de ese módulo se aprueba solo; lo ya aprobado no cambia. Para que rija otra vez, el contador la propone de nuevo."
        />
      ) : null}
      <Avisos aviso={textoDe(parametros.aviso)} error={textoDe(parametros.error)} />

      <Veredicto veredicto={veredicto} />

      {/* Las propuestas: para la dueña, una decisión suya («Te toca a ti», decisión 0008, punto 4); para los demás, esperan a la dueña. */}
      {propuestas.length > 0 && esDuena ? (
        <section aria-labelledby="propuestas" data-toca="" className="fondo-toca flex flex-col gap-3 rounded-xl border border-toca-border px-4 py-3.5">
          <div className="flex items-center gap-2">
            <h2 id="propuestas" className="flex items-center gap-2 text-base font-semibold text-toca-foreground">
              <Hand aria-hidden="true" className="size-5" />
              Te toca a ti
              <span className="rounded-full bg-toca-foreground px-2 text-xs leading-5 font-bold text-card tabular-nums">{propuestas.length}</span>
              <span className="sr-only">: propuestas por activar</span>
            </h2>
            <AyudaAlTocar titulo="Propuestas por activar">
              <p>Las propuso el contador. Al activar una, deja de regir la anterior de ese módulo, y lo que hoy está por revisar y la cumple se aprueba solo en ese momento.</p>
              <p>Lo que se apruebe así lo verás en la bitácora como «Se aprobó solo».</p>
            </AyudaAlTocar>
          </div>
          <ul className="flex flex-col gap-4">
            {propuestas.map((p) => (
              <li key={p.id} data-propuesta="" className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-pretty">{p.frase}</p>
                  <p className="text-xs text-muted-foreground">
                    La propuso {p.propuesta_por || "un usuario"} · {siLaActivas(p)}
                  </p>
                </div>
                <form action={activarAprobacionAutomatica} className="md:shrink-0">
                  <input type="hidden" name="politica" value={p.id} />
                  <Button type="submit" className="min-h-11 w-full md:w-auto" aria-label={`Activar: ${p.frase}`}>
                    Activar
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {propuestas.length > 0 && !esDuena ? (
        <section aria-labelledby="propuestas" className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
          <h2 id="propuestas" className="sr-only">
            Propuestas por activar ({propuestas.length})
          </h2>
          <ul className="flex flex-col gap-4">
            {propuestas.map((p) => (
              <li key={p.id} data-propuesta="" className="flex flex-col gap-1">
                <EstadoQuieto tipo="transito">Espera a la dueña</EstadoQuieto>
                <p className="font-semibold text-pretty">{p.frase}</p>
                <p className="text-xs text-muted-foreground">{propuso(p)} · Todavía no rige: la activa la dueña.</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {activas.length > 0 ? (
        <section aria-labelledby="rige" className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
          <h2 id="rige" className="sr-only">
            Lo que rige hoy
          </h2>
          <ul className="flex flex-col gap-4">
            {activas.map((p) => (
              <li key={p.id} data-activa="" className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-[1_1_220px]">
                  <EstadoQuieto tipo="bien">Activa</EstadoQuieto> <span className="font-semibold">{p.frase}</span>
                  <p className="text-xs text-muted-foreground">
                    {propuso(p)} y la activó {p.activada_por || "la dueña"} el {fechaHoraLarga(p.activada_en)}
                  </p>
                </div>
                {esDuena ? (
                  <form action={apagarAprobacionAutomatica}>
                    <input type="hidden" name="politica" value={p.id} />
                    <Button type="submit" variant="outline" className="min-h-11 border-destructive-border text-destructive md:min-h-9" aria-label={`Apagar «Se aprueba solo» de ${p.frase}`}>
                      Apagar
                    </Button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Más de «Se aprueba solo»" className="overflow-hidden rounded-xl border border-border bg-card">
        <ul className="flex flex-col divide-y divide-border">
          <FilaDeLectura
            nombre={mes ? `Se aprobó solo en ${mesLargo(mes).replace(/ de \d{4}$/, "")}` : "Se aprobó solo"}
            valor={delMes ? seAproboSoloEnPalabras(delMes) : "Todavía no hay meses"}
            detalle={delMes && delMes.documentos > 0 ? "Cada uno lo dice por dentro y en la bitácora." : undefined}
          />
          <FilaQueAbre panel="nunca" icono={<Lock aria-hidden="true" className="size-4 text-muted-foreground" />} nombre="Nunca se aprueba solo" className="[&_button]:text-muted-foreground" valor={`${NUNCA_SE_APRUEBA_SOLO.length} fijos`} />
          <FilaQueAbre panel="proponer" nombre="Proponer una condición" detalle="La propone el contador" />
          <FilaQueAbre panel="ya-no" nombre="Ya no rigen" valor={apagadas.length} />
        </ul>
      </section>

      <Panel id="nunca" variante="corto" abierto={pedida === "nunca"} cerrar={cerrar("nunca")} titulo="Nunca se aprueba solo">
        <p className="text-muted-foreground">Aunque cumpla lo demás. Esto no se puede cambiar.</p>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {NUNCA_SE_APRUEBA_SOLO.map((x) => (
            <li key={x}>{x.charAt(0).toUpperCase() + x.slice(1)}</li>
          ))}
        </ul>
        <AyudaAlTocar titulo="Qué es «proveedor conocido» y qué cuenta como confirmación" enSitio>
          <p>«Proveedor conocido» quiere decir que está en el catálogo y que una persona ya le aprobó al menos un documento.</p>
          <p>Una regla gana una confirmación cada vez que alguien aprueba a mano, sin corregirlo, un documento que salió de ella; lo que se aprueba solo no cuenta.</p>
        </AyudaAlTocar>
      </Panel>

      <Panel id="proponer" variante="corto" abierto={pedida === "proponer"} cerrar={cerrar("proponer")} titulo="Proponer una condición">
        <p className="text-muted-foreground">La propone el contador, que aprueba ese módulo en todas las sedes. Una propuesta no se edita: si hay que cambiarla, se propone otra. La nómina nunca se aprueba sola.</p>
        {esAuxiliar || esDuena ? (
          <p>
            {esAuxiliar
              ? "Como auxiliar contable ves lo que rige y lo que espera a la dueña, pero no propones: la condición la propone el contador y la activa la dueña."
              : "Tú la activas cuando el contador la propone."}
          </p>
        ) : null}
        {esAuxiliar ? null : (
          <form action={proponerAprobacionAutomatica} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="modulo">Módulo</Label>
              <NativeSelect id="modulo" name="modulo" defaultValue="compras" className="w-full">
                {MODULOS_CON_POLITICA.map((modulo) => (
                  <NativeSelectOption key={modulo} value={modulo}>
                    {NOMBRE_MODULO[modulo]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="confirmaciones">Veces que la regla debe haberse aprobado a mano</Label>
              <Input id="confirmaciones" name="confirmaciones" type="number" min={1} max={100} step={1} required defaultValue={3} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="tope">Tope del documento, en pesos</Label>
              <Input id="tope" name="tope" inputMode="numeric" required placeholder="2000000" autoComplete="off" />
            </div>
            <Button type="submit" className="self-start">
              Proponer
            </Button>
          </form>
        )}
      </Panel>

      <Panel id="ya-no" variante="corto" abierto={pedida === "ya-no"} cerrar={cerrar("ya-no")} titulo={`Ya no rigen (${apagadas.length})`}>
        {apagadas.length === 0 ? (
          <p className="text-muted-foreground">Ninguna condición ha dejado de regir.</p>
        ) : (
          <>
            <p className="text-muted-foreground">Estuvieron activas. Lo que se aprobó solo mientras regían lo sigue diciendo.</p>
            <ul className="flex flex-col gap-2">
              {apagadas.map((p) => (
                <li key={p.id}>
                  {p.frase}. <span className="text-xs text-muted-foreground">Activada el {fechaHoraLarga(p.activada_en)} por {p.activada_por || "la dueña"}.</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </>
  );
}

// La página en sí no espera datos: el contenido llega dentro de su propio límite de espera.
export default function Aprobacion({ searchParams }: { searchParams: Parametros }) {
  return (
    <Suspense fallback={<Esqueleto />}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}
