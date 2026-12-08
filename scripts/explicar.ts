// R11 · Imprime el EXPLAIN de cada lectura nueva del rediseño con la sesión de quien la lee (scripts/_explicar.ts).
//   ENTORNO=pruebas pnpm tsx scripts/explicar.ts [--planes]
import { config } from "dotenv";
import { generarMes } from "../simulador/index";
import { abrirBase } from "./_base";
import { explicar, lecturasDelRediseno } from "./_explicar";

config({ path: ".env.local", quiet: true });
if (process.env.ENTORNO !== "pruebas") {
  console.error("explicar: falta ENTORNO=pruebas");
  process.exit(1);
}
const mes = generarMes();
const usuario = (correo: string): string => String(mes.usuarios.find((u) => u.correo === correo)?.id);
const planes = process.argv.includes("--planes");
const sql = abrirBase();
let fallas = 0;
try {
  for (const l of lecturasDelRediseno(usuario)) {
    const e = await explicar(sql, l);
    const nodos = [...new Set([...e.plan.matchAll(/(Index Only Scan|Index Scan|Bitmap Index Scan|Seq Scan)(?: using (\w+))? on (\w+)/g)].map((m) => `${m[1]}${m[2] ? ` ${m[2]}` : ""} on ${m[3]}`))];
    const veredicto = e.recorridas.length === 0 ? "sin recorrido secuencial en las vigiladas"
      : e.recorridasSinSeq.length === 0 ? `plan natural con Seq Scan en ${e.recorridas.join(", ")} (tabla pequeña); con enable_seqscan apagado usa índice`
      : `RECORRE ENTERA ${e.recorridasSinSeq.join(", ")} aun sin seq scan`;
    if (e.recorridasSinSeq.length > 0) fallas++;
    console.log(`${l.funcion} (${l.persona}): ${veredicto}`);
    console.log(`  costo: ${e.plan.split("\n")[0]?.match(/cost=[\d.]+\.\.[\d.]+/)?.[0] ?? "?"}`);
    for (const n of nodos.filter((n) => /documentos|bitacora|traspasos/.test(n))) console.log(`  · ${n}`);
    if (e.conIndice) for (const n of [...new Set([...e.conIndice.matchAll(/(Index Only Scan|Index Scan|Bitmap Index Scan)(?: using (\w+))? on (\w+)/g)].map((m) => `${m[1]} ${m[2] ?? ""} on ${m[3]}`))].filter((n) => /documentos|bitacora|traspasos/.test(n))) console.log(`  · (sin seq) ${n}`);
    if (planes) console.log(e.plan.split("\n").map((x) => `    ${x}`).join("\n"));
  }
} finally {
  await sql.end({ timeout: 5 });
}
process.exit(fallas > 0 ? 1 : 0);
