// R9 · El lector local de fotos, sin llave: Python con Pillow y Tesseract (scripts/ocr/leer.py) transcriben la foto, y
// nucleo/soportes/texto.ts saca los datos con reglas fijas. Se presenta como un `Modelo` para entrar por la misma
// lectura de R5 (lib/soportes/lectura.ts, leerFoto): lo que entrega pasa por la misma validación, va «Sugerido» y lo
// confirma una persona. No sale a ninguna red. Si Python o Tesseract faltan, se dice no disponible y nada se rompe.
import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { analizarTextoDeSoporte, NOMBRE_DEL_LECTOR_LOCAL, type PistasDelProveedor } from "../../nucleo/soportes/texto";
import type { Modelo } from "../modelo";

export { NOMBRE_DEL_LECTOR_LOCAL };
const ejecutar = promisify(execFile);
const TIEMPO_MS = 60_000;
const SCRIPT = join(process.cwd(), "scripts", "ocr", "leer.py");

interface Opciones {
  python?: string;
  pistas?: PistasDelProveedor;
}

const disponibles = new Map<string, boolean>();
export function lectorLocalDisponible(opciones: Opciones = {}): boolean {
  const python = opciones.python ?? "python3";
  const guardado = disponibles.get(python);
  if (guardado !== undefined) return guardado;
  const conPillow = spawnSync(python, ["-I", "-c", "import PIL"], { timeout: 10_000 }).status === 0;
  const conTesseract = conPillow && spawnSync("tesseract", ["--list-langs"], { encoding: "utf8", timeout: 10_000 }).stdout?.split("\n").some((l) => l.trim() === "spa") === true;
  disponibles.set(python, conTesseract);
  return conTesseract;
}

const EXTENSION = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

export function lectorLocal(opciones: Opciones = {}): Modelo {
  return {
    nombre: NOMBRE_DEL_LECTOR_LOCAL,
    pedir: async (peticion) => {
      const imagen = peticion.imagenes?.[0];
      if (!imagen) throw new Error("El lector local solo lee fotos.");
      const carpeta = mkdtempSync(join(tmpdir(), "lector-local-"));
      try {
        const ruta = join(carpeta, `foto.${EXTENSION[imagen.mime]}`);
        writeFileSync(ruta, Buffer.from(imagen.base64, "base64"));
        const { stdout } = await ejecutar(opciones.python ?? "python3", ["-I", SCRIPT, ruta], { timeout: TIEMPO_MS, maxBuffer: 4 * 1024 * 1024 });
        const leido = JSON.parse(stdout) as { lineas?: { texto?: unknown }[] };
        const lineas = (leido.lineas ?? []).map((l) => (typeof l.texto === "string" ? l.texto : "")).filter((l) => l !== "");
        return JSON.stringify(analizarTextoDeSoporte(lineas, opciones.pistas ?? {}));
      } finally {
        rmSync(carpeta, { recursive: true, force: true });
      }
    },
  };
}
