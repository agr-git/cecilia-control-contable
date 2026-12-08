// R43 · «Cuadre» en Migración: el histórico cargado contra los saldos iniciales de World Office Cloud, por cuenta y
// tercero, y el conteo de documentos por tipo y mes con los números que faltan. Dice «Cuadra» o la lista de
// diferencias, cada una con su razón probable (nucleo/historico.ts, cuadreContraLaNube). Sin uno de los dos archivos,
// dice cuál falta. Solo lectura: nada se corrige desde aquí.
// R60: va dentro del panel «Cuadre» de Migración (id="cuadre"); la descripción, en su «Qué compara».
import { ChevronRight } from "lucide-react";
import { Estado, EstadoQuieto } from "@/components/estado";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AyudaAlTocar } from "@/components/ayuda-al-tocar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { EstadoDelCuadre } from "@/lib/historico";
import { fechaLarga } from "@/nucleo/calendario";
import { mesLargo, miles, type ConteoPorTipo, type FilaDeCuadre, type Hueco } from "@/nucleo/historico";
import { pesos } from "@/nucleo/palabras";

const nombreDelTipo = (c: Pick<ConteoPorTipo, "tipo_documento" | "prefijo">): string => [c.tipo_documento, c.prefijo].filter((x) => x !== "").join(" ");
// «CE 12, 13 y 14»: el tipo una vez.
const numerosQueFaltan = (huecos: readonly Hueco[]): string => {
  const numeros = huecos.map((h) => h.numero);
  const lista = numeros.length <= 1 ? (numeros[0] ?? "") : `${numeros.slice(0, -1).join(", ")} y ${numeros.at(-1) ?? ""}`;
  return `${huecos[0] ? nombreDelTipo(huecos[0]) : ""} ${lista}`;
};

function Numeracion({ c }: { c: ConteoPorTipo }) {
  switch (c.numeracion) {
    case "seguida":
      return <>Seguida</>;
    case "con_huecos":
      return (
        <span className="flex flex-col items-start gap-1">
          <Estado tipo="problema">{c.huecos.length === 1 ? "Falta 1" : `Faltan ${c.huecos.length}`}</Estado>
          <span className="break-words">{numerosQueFaltan(c.huecos)}</span>
        </span>
      );
    case "muchos_huecos":
      return <>Más de 20 saltos: parece otra numeración, no se listan</>;
    case "no_numerica":
      return <>No se revisa: el número lleva letras</>;
    case "un_documento":
      return <>Un solo documento</>;
  }
}

function Filas({ filas, nombreDeCuenta, nombres, etiqueta }: { filas: FilaDeCuadre[]; nombreDeCuenta: ReadonlyMap<string, string>; nombres: ReadonlyMap<string, string>; etiqueta: string }) {
  if (filas.length === 0) return null;
  return (
    <Table etiqueta={etiqueta}>
      <TableHeader>
        <TableRow>
          <TableHead>Cuenta</TableHead>
          <TableHead>Tercero</TableHead>
          <TableHead className="text-right">En el histórico</TableHead>
          <TableHead className="text-right">En la nube</TableHead>
          <TableHead className="text-right">Diferencia (nube menos histórico)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {filas.map((f) => (
          <TableRow key={`${f.cuenta}-${f.tercero_nit}`}>
            <TableHead scope="row" className="font-normal">
              {f.cuenta}
              {nombreDeCuenta.get(f.cuenta) ? ` · ${nombreDeCuenta.get(f.cuenta) ?? ""}` : ""}
            </TableHead>
            <TableCell>{f.tercero_nit === "" ? "Sin tercero" : [nombres.get(f.tercero_nit), `NIT ${f.tercero_nit}`].filter((x) => x).join(" · ")}</TableCell>
            <TableCell className="text-right tabular-nums">{f.enHistorico ? pesos(f.historico) : "No está"}</TableCell>
            <TableCell className="text-right tabular-nums">{f.enNube ? pesos(f.nube) : "No está"}</TableCell>
            <TableCell className="text-right tabular-nums">{pesos(f.diferencia)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function CuadreContraLaNube({ estado, nombreDeCuenta, puedeCargar }: { estado: EstadoDelCuadre; nombreDeCuenta: ReadonlyMap<string, string>; puedeCargar: boolean }) {
  const dondeCargar = (como: string) =>
    puedeCargar ? (
      <>
        Cárgalo con el botón «Cargar al histórico» del archivo histórico, como «{como}».
      </>
    ) : (
      <>Lo carga la dueña o el contador.</>
    );
  return (
    <div className="flex flex-col gap-4">
      <AyudaAlTocar titulo="Qué compara" enSitio>
        <p>
          El saldo de cada cuenta y tercero en el histórico, contra el saldo inicial con que World Office Cloud arrancó al corte; y cuántos documentos hay de cada tipo en cada mes, con los números que
          faltan. Una diferencia se muestra con su razón probable; la confirma el contador en el escritorio.
        </p>
      </AyudaAlTocar>
        {estado.estado === "error" ? (
          <Alert variant="destructive">
            <AlertTitle>El cuadre no respondió</AlertTitle>
            <AlertDescription>Recarga la página en un momento.</AlertDescription>
          </Alert>
        ) : estado.estado === "falta" ? (
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {estado.faltaMovimiento ? <li>Falta el movimiento contable del escritorio. {dondeCargar("Movimiento contable")}</li> : null}
            {estado.faltaNube ? (
              <li>
                Falta el archivo de saldos iniciales de la nube: los saldos con que World Office Cloud arrancó al corte (el documento de saldos iniciales que carga World Office al migrar).{" "}
                {dondeCargar("Saldos iniciales de la nube")}{" "}
                <a href="/ejemplos/saldos-iniciales-nube.csv" download className="underline underline-offset-4">
                  Descargar el ejemplo de los saldos iniciales de la nube
                </a>{" "}
                (inventado, al 30 de septiembre de 2026).
              </li>
            ) : null}
          </ul>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {estado.cuadre.cuadra ? <EstadoQuieto tipo="bien">Cuadra</EstadoQuieto> : <Estado tipo="problema">{estado.cuadre.diferencias.length === 1 ? "1 diferencia" : `${estado.cuadre.diferencias.length} diferencias`}</Estado>}
              <span className="text-sm text-muted-foreground">
                {estado.cuadre.corte ? `Al ${fechaLarga(estado.cuadre.corte)}: ` : ""}
                {miles(estado.cuadre.cuadran)} de {miles(estado.cuadre.comparadas)} cuentas y terceros cuadran.
              </span>
            </div>
            {estado.cuadre.diferencias.length > 0 ? (
              <ol className="flex flex-col gap-4">
                {estado.cuadre.diferencias.map((d) => (
                  <li key={d.clase + d.titulo} className="flex flex-col gap-2">
                    <h3 className="font-medium text-pretty break-words">{d.titulo}</h3>
                    <p className="max-w-prose text-sm">{d.razon}</p>
                    <Filas filas={d.filas} nombreDeCuenta={nombreDeCuenta} nombres={estado.nombres} etiqueta={d.titulo} />
                  </li>
                ))}
              </ol>
            ) : null}
            <Table etiqueta="Documentos por tipo">
              <TableHeader>
                <TableRow>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Documentos</TableHead>
                  <TableHead>Meses</TableHead>
                  <TableHead>Numeración</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {estado.cuadre.conteo.map((c) => (
                  <TableRow key={nombreDelTipo(c)}>
                    <TableHead scope="row" className="font-normal">
                      {nombreDelTipo(c)}
                    </TableHead>
                    <TableCell className="text-right tabular-nums">{miles(c.total)}</TableCell>
                    <TableCell>
                      {c.meses.length === 1 ? mesLargo(c.meses[0]?.mes ?? "") : `${c.meses.length} meses, de ${mesLargo(c.meses[0]?.mes ?? "")} a ${mesLargo(c.meses.at(-1)?.mes ?? "")}`}
                    </TableCell>
                    <TableCell>
                      <Numeracion c={c} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <details className="group text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 underline-offset-4 hover:underline md:min-h-9">
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 motion-safe:transition-transform group-open:rotate-90" />
                Ver los documentos de cada tipo, mes por mes
              </summary>
              <div className="mt-2">
                <Table etiqueta="Documentos por tipo y mes">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Mes</TableHead>
                      {estado.cuadre.conteo.map((c) => (
                        <TableHead key={nombreDelTipo(c)} className="text-right">
                          {nombreDelTipo(c)}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...new Set(estado.cuadre.conteo.flatMap((c) => c.meses.map((m) => m.mes)))].sort().map((mes) => (
                      <TableRow key={mes}>
                        <TableHead scope="row" className="font-normal whitespace-nowrap">
                          {mesLargo(mes)}
                        </TableHead>
                        {estado.cuadre.conteo.map((c) => (
                          <TableCell key={nombreDelTipo(c)} className="text-right tabular-nums">
                            {miles(c.meses.find((m) => m.mes === mes)?.documentos ?? 0)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          </>
        )}
    </div>
  );
}
