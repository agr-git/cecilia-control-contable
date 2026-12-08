// R20 (DR-21): «Quién hace qué», dentro de Ayuda: quién puede qué, cómo se pasan el trabajo y lo que le llega a cada
// uno. Sin enlaces que cambien de rol. Cada «Sí» y «No» está contrastado con la base (tests/quien-hace-que.test.ts).
// R62 (N1, A): en su panel, primero lo de quien mira, en «Sí» o «No»; «Ver los cuatro roles» abre la tabla completa.
// El camino y lo que le llega a cada uno, cada uno en su panel.
import { Check, ChevronDown, Minus } from "lucide-react";
import { EstadoQuieto } from "@/components/estado";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { loQuePuedeElRol } from "@/nucleo/ayuda-limpia";
import { CAMINO_DE_UN_DOCUMENTO, LO_QUE_LE_LLEGA, QUIEN_HACE_QUE, ROLES_EN_LA_TABLA } from "@/nucleo/quien-hace-que";
import type { Rol } from "@/nucleo/permisos";

export function QuienHaceQue({ rol }: { rol: Rol }) {
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Lo que puedes hacer tú" className="flex flex-col divide-y divide-border">
        {loQuePuedeElRol(rol).map((a) => (
          <li key={a.clave} data-accion={a.clave} className="flex items-start gap-3 py-2">
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{a.que}</span>
              {a.nota ? <span className="text-xs text-muted-foreground">{a.nota}</span> : null}
            </span>{" "}
            {a.puede ? (
              <EstadoQuieto tipo="bien" icono={Check} className="shrink-0 pt-0.5">
                Sí
              </EstadoQuieto>
            ) : (
              <EstadoQuieto tipo="transito" icono={Minus} className="shrink-0 pt-0.5">
                No
              </EstadoQuieto>
            )}
          </li>
        ))}
      </ul>
      <details className="group/roles">
        <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-medium text-primary underline underline-offset-4 md:min-h-6">
          Ver los cuatro roles
          <ChevronDown aria-hidden="true" className="size-4 motion-safe:transition-transform group-open/roles:rotate-180" />
        </summary>
        <div className="pt-2">
          <Table etiqueta="Quién hace qué">
            <TableHeader>
              <TableRow>
                <TableHead>Qué</TableHead>
                {ROLES_EN_LA_TABLA.map((r) => (
                  <TableHead key={r.rol} className="text-center">
                    {r.nombre}
                    {r.rol === rol ? <span className="block text-xs font-normal text-muted-foreground">(tú)</span> : null}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {QUIEN_HACE_QUE.map((a) => (
                <TableRow key={a.clave}>
                  <th scope="row" className="p-2 text-left align-top font-normal whitespace-normal">
                    <span className="font-medium">{a.que}</span>
                    {a.nota ? <span className="block text-xs text-muted-foreground">{a.nota}</span> : null}
                  </th>
                  {ROLES_EN_LA_TABLA.map((r) => (
                    <TableCell key={r.rol} className="text-center align-top">
                      {a.quien[r.rol] ? (
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Check aria-hidden="true" className="size-4 text-success-foreground" />
                          Sí
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Minus aria-hidden="true" className="size-4" />
                          No
                        </span>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>
    </div>
  );
}

export function ElCamino() {
  return (
    <ol className="flex list-decimal flex-col gap-3 pl-5">
      {CAMINO_DE_UN_DOCUMENTO.map((p) => (
        <li key={p.paso}>
          {p.paso}
          {p.vuelta ? <span className="block text-muted-foreground">{p.vuelta}</span> : null}
        </li>
      ))}
    </ol>
  );
}

export function LoQueLeLlega({ rol }: { rol: Rol }) {
  // Lo tuyo primero; después, lo de los demás.
  const roles = [...ROLES_EN_LA_TABLA].sort((a, b) => Number(b.rol === rol) - Number(a.rol === rol));
  return (
    <dl className="flex flex-col gap-3">
      {roles.map((r) => (
        <div key={r.rol} className="flex flex-col gap-1">
          <dt className="font-semibold">{r.rol === rol ? `${r.nombre} (tú)` : r.nombre}</dt>
          <dd>
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {LO_QUE_LE_LLEGA[r.rol].map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}
