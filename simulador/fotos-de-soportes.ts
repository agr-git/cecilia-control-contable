// R5 · Fotos ficticias de soportes en papel para el demo y las pruebas. No hay texto legible: son hojas en
// escala de grises con renglones simulados y un patrón propio por foto, para que cada una tenga su huella.
// Lo que «dice» cada foto lo responde el modelo grabado (lib/soportes/lectura-grabada.ts), por su huella.
//   recibo-caja-menor-centro  recibo de caja menor de «Papelería El Lápiz» (Centro), 06/10/2026, $ 23.800, efectivo
//   cuenta-de-cobro-cable     cuenta de cobro de una persona natural no obligada a facturar (Cable), 07/10/2026,
//                             $ 180.000, mantenimiento de la campana extractora, transferencia
//   factura-con-cufe          una factura electrónica con su CUFE y su QR: no es un soporte
// Todo es inventado. PNG hecho a mano, en node puro y sin dependencias: el flujo zlib va en bloques sin
// comprimir (stored), así los bytes no dependen de la versión de zlib de la máquina y la huella es la misma
// en cualquier parte.

export interface FotoDelDemo {
  clave: string;
  nombre: string;
  mime: "image/png";
  base64: string;
}

const ANCHO = 320;
const ALTO = 480;

// CRC-32 (el de PNG) y Adler-32 (el de zlib), a mano.
const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (TABLA_CRC[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const x of bytes) {
    a = (a + x) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

// Flujo zlib con bloques «stored» (sin comprimir) de hasta 65.535 bytes.
function zlibSinComprimir(datos: Uint8Array): Buffer {
  const partes: Buffer[] = [Buffer.from([0x78, 0x01])];
  for (let i = 0; i < datos.length || i === 0; i += 65535) {
    const trozo = datos.subarray(i, Math.min(i + 65535, datos.length));
    const ultimo = i + 65535 >= datos.length;
    const cabeza = Buffer.alloc(5);
    cabeza[0] = ultimo ? 1 : 0;
    cabeza.writeUInt16LE(trozo.length, 1);
    cabeza.writeUInt16LE(~trozo.length & 0xffff, 3);
    partes.push(cabeza, Buffer.from(trozo));
    if (ultimo) break;
  }
  const cola = Buffer.alloc(4);
  cola.writeUInt32BE(adler32(datos), 0);
  partes.push(cola);
  return Buffer.concat(partes);
}

function trozoPng(tipo: string, datos: Buffer): Buffer {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length, 0);
  const cuerpo = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo), 0);
  return Buffer.concat([largo, cuerpo, crc]);
}

// PNG en escala de grises de 8 bits, filtro 0 en cada fila.
function png(pixeles: Uint8Array): Buffer {
  const crudo = new Uint8Array((ANCHO + 1) * ALTO);
  for (let y = 0; y < ALTO; y++) crudo.set(pixeles.subarray(y * ANCHO, (y + 1) * ANCHO), y * (ANCHO + 1) + 1);
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ANCHO, 0);
  cabecera.writeUInt32BE(ALTO, 4);
  cabecera[8] = 8; // bits por muestra
  cabecera[9] = 0; // escala de grises
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozoPng("IHDR", cabecera),
    trozoPng("IDAT", zlibSinComprimir(crudo)),
    trozoPng("IEND", Buffer.alloc(0)),
  ]);
}

// Azar con semilla (mulberry32): la misma semilla da la misma hoja.
function azar(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Hoja {
  semilla: number;
  fondo: number; // gris del papel
  renglones: number; // cuántas líneas de «texto»
  encabezado: "banda" | "caja" | "ninguno";
  qr: boolean;
}

function dibujar(hoja: Hoja): Uint8Array {
  const p = new Uint8Array(ANCHO * ALTO).fill(hoja.fondo);
  const rect = (x0: number, y0: number, w: number, h: number, gris: number): void => {
    for (let y = Math.max(0, y0); y < Math.min(ALTO, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(ANCHO, x0 + w); x++) p[y * ANCHO + x] = gris;
  };
  const r = azar(hoja.semilla);
  // Borde de la hoja.
  rect(0, 0, ANCHO, 4, 60);
  rect(0, ALTO - 4, ANCHO, 4, 60);
  rect(0, 0, 4, ALTO, 60);
  rect(ANCHO - 4, 0, 4, ALTO, 60);
  // Encabezado.
  if (hoja.encabezado === "banda") rect(16, 16, ANCHO - 32, 36, 90);
  if (hoja.encabezado === "caja") {
    rect(16, 16, 120, 48, 70);
    rect(20, 20, 112, 40, hoja.fondo);
  }
  // Renglones de «texto»: palabras como barras grises de largo al azar.
  let y = 80;
  for (let i = 0; i < hoja.renglones && y < ALTO - 120; i++, y += 22) {
    let x = 20;
    while (x < ANCHO - 120) {
      const largo = 12 + Math.floor(r() * 40);
      rect(x, y, largo, 8, 40 + Math.floor(r() * 60));
      x += largo + 6;
    }
    rect(ANCHO - 90, y, 60, 8, 30); // la columna de valores
  }
  // Línea del total.
  rect(ANCHO - 160, ALTO - 100, 140, 3, 30);
  rect(ANCHO - 110, ALTO - 90, 80, 12, 20);
  // Código QR de mentira: cuadrícula de 21 por 21 módulos.
  if (hoja.qr) {
    const lado = 4;
    for (let fy = 0; fy < 21; fy++) for (let fx = 0; fx < 21; fx++) if (r() < 0.5) rect(20 + fx * lado, ALTO - 110 + fy * lado, lado, lado, 0);
  }
  return p;
}

const HOJAS: { clave: string; nombre: string; hoja: Hoja }[] = [
  { clave: "recibo-caja-menor-centro", nombre: "Recibo de caja menor · Papelería El Lápiz", hoja: { semilla: 50601, fondo: 238, renglones: 4, encabezado: "banda", qr: false } },
  { clave: "cuenta-de-cobro-cable", nombre: "Cuenta de cobro · mantenimiento de la campana extractora", hoja: { semilla: 50702, fondo: 246, renglones: 8, encabezado: "ninguno", qr: false } },
  { clave: "factura-con-cufe", nombre: "Factura electrónica con CUFE · Distribuidora La Cosecha", hoja: { semilla: 50803, fondo: 250, renglones: 6, encabezado: "caja", qr: true } },
];

export function generarFotosDelDemo(): FotoDelDemo[] {
  return HOJAS.map(({ clave, nombre, hoja }) => ({ clave, nombre, mime: "image/png", base64: png(dibujar(hoja)).toString("base64") }));
}

export const FOTOS_DEL_DEMO: FotoDelDemo[] = generarFotosDelDemo();

// Otra hoja ficticia, con su propia semilla: para los soportes del demo que la persona escribió a mano (el modelo
// grabado no las conoce, como un modelo apagado). La misma semilla da la misma foto.
export function hojaFicticia(semilla: number, nombre: string): FotoDelDemo {
  return { clave: `hoja-${semilla}`, nombre, mime: "image/png", base64: png(dibujar({ semilla, fondo: 236 + (semilla % 14), renglones: 3 + (semilla % 6), encabezado: semilla % 2 === 0 ? "banda" : "ninguno", qr: false })).toString("base64") };
}
