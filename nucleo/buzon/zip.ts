// ZIP mínimo (R4): la factura electrónica llega al buzón en un ZIP con el XML (AttachedDocument) y el PDF.
// Lee los métodos 0 (guardado) y 8 (deflate), que son los que usan los facturadores; arma ZIP guardados, para los
// correos ficticios del simulador y de las pruebas. Funciones puras: sin red, sin reloj y sin base.
import { deflateRawSync, inflateRawSync } from "node:zlib";

export interface ArchivoDelZip {
  nombre: string;
  datos: Buffer;
}

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

export function crc32(datos: Buffer): number {
  let c = 0xffffffff;
  for (const byte of datos) c = (TABLA_CRC[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Arma un ZIP. `comprimir`: deflate (método 8); si no, guardado (método 0). Fecha fija: 1 de octubre de 2026.
export function armarZip(archivos: readonly ArchivoDelZip[], comprimir = false): Buffer {
  const locales: Buffer[] = [];
  const centrales: Buffer[] = [];
  let desplazamiento = 0;
  const hora = 0;
  const fecha = ((2026 - 1980) << 9) | (10 << 5) | 1;
  for (const archivo of archivos) {
    const nombre = Buffer.from(archivo.nombre, "utf8");
    const datos = comprimir ? deflateRawSync(archivo.datos) : archivo.datos;
    const crc = crc32(archivo.datos);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    local.writeUInt16LE(comprimir ? 8 : 0, 8);
    local.writeUInt16LE(hora, 10);
    local.writeUInt16LE(fecha, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(datos.length, 18);
    local.writeUInt32LE(archivo.datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    locales.push(local, nombre, datos);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(comprimir ? 8 : 0, 10);
    central.writeUInt16LE(hora, 12);
    central.writeUInt16LE(fecha, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(datos.length, 20);
    central.writeUInt32LE(archivo.datos.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt32LE(desplazamiento, 42);
    centrales.push(central, nombre);
    desplazamiento += local.length + nombre.length + datos.length;
  }
  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, directorio, fin]);
}

export type LecturaZip = { legible: true; archivos: ArchivoDelZip[] } | { legible: false; motivo: string };

const TOPE_DESCOMPRIMIDO = 20_000_000; // bytes: una factura con su PDF pesa mucho menos

// Lee un ZIP por su directorio central. Nunca lanza: lo que no se puede leer sale con su motivo.
export function leerZip(zip: Buffer): LecturaZip {
  try {
    let fin = -1;
    for (let k = zip.length - 22; k >= Math.max(0, zip.length - 22 - 65_535); k -= 1) {
      if (zip.readUInt32LE(k) === 0x06054b50) {
        fin = k;
        break;
      }
    }
    if (fin < 0) return { legible: false, motivo: "El ZIP no trae su directorio" };
    const cuantos = zip.readUInt16LE(fin + 10);
    let p = zip.readUInt32LE(fin + 16);
    const archivos: ArchivoDelZip[] = [];
    let total = 0;
    for (let k = 0; k < cuantos; k += 1) {
      if (zip.readUInt32LE(p) !== 0x02014b50) return { legible: false, motivo: "El directorio del ZIP está dañado" };
      const metodo = zip.readUInt16LE(p + 10);
      const crc = zip.readUInt32LE(p + 16);
      const comprimido = zip.readUInt32LE(p + 20);
      const largoNombre = zip.readUInt16LE(p + 28);
      const largoExtra = zip.readUInt16LE(p + 30);
      const largoComentario = zip.readUInt16LE(p + 32);
      const local = zip.readUInt32LE(p + 42);
      const nombre = zip.subarray(p + 46, p + 46 + largoNombre).toString("utf8");
      p += 46 + largoNombre + largoExtra + largoComentario;
      if (nombre.endsWith("/")) continue; // carpeta
      if (zip.readUInt32LE(local) !== 0x04034b50) return { legible: false, motivo: `El archivo «${nombre}» del ZIP está dañado` };
      const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const crudo = zip.subarray(inicio, inicio + comprimido);
      let datos: Buffer;
      if (metodo === 0) datos = Buffer.from(crudo);
      else if (metodo === 8) datos = inflateRawSync(crudo, { maxOutputLength: TOPE_DESCOMPRIMIDO });
      else return { legible: false, motivo: `El archivo «${nombre}» del ZIP usa una compresión que no se lee (método ${metodo})` };
      if (crc32(datos) !== crc) return { legible: false, motivo: `El archivo «${nombre}» del ZIP no pasa su control (CRC)` };
      total += datos.length;
      if (total > TOPE_DESCOMPRIMIDO) return { legible: false, motivo: "El ZIP descomprimido es demasiado grande" };
      archivos.push({ nombre, datos });
    }
    return { legible: true, archivos };
  } catch {
    return { legible: false, motivo: "El archivo no es un ZIP que se pueda leer" };
  }
}
