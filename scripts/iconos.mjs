// Genera los íconos de la aplicación instalable (R5, PWA) en public/iconos/, sin dependencias: dibuja cada
// píxel y arma el PNG a mano (firma, IHDR, IDAT con zlib, IEND y CRC32).
// Uso: node scripts/iconos.mjs
//
// Diseño (DESIGN.md, dirección C · Foco): fondo índigo `primary` (#5753C6) y una «C» geométrica en blanco
// `on-primary` (#FFFFFF): un anillo abierto a la derecha, con los extremos redondeados.
// - «any» (192 y 512): cuadrado con esquinas redondeadas y fondo transparente fuera de ellas.
// - «maskable» (512): fondo a sangre y la letra dentro del círculo seguro (radio del 40 %), con margen del
//   20 % por lado como pide la especificación de íconos enmascarables.
// - Apple (180): cuadrado opaco; iOS pone su propia máscara y pinta de negro lo transparente.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const FONDO = [0x57, 0x53, 0xc6]; // primary
const LETRA = [0xff, 0xff, 0xff]; // on-primary
const MUESTRAS = 4; // 4 × 4 muestras por píxel para suavizar los bordes

const TABLA_CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(datos) {
  let c = 0xffffffff;
  for (const b of datos) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function trozo(tipo, datos) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, "latin1"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

// RGBA de 8 bits por canal; cada fila empieza con el filtro 0 (ninguno).
function png(lado, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lado, 0);
  ihdr.writeUInt32BE(lado, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // color: RGBA
  ihdr[10] = 0; // compresión
  ihdr[11] = 0; // filtro
  ihdr[12] = 0; // sin entrelazado
  const filas = Buffer.alloc(lado * (lado * 4 + 1));
  for (let y = 0; y < lado; y++) {
    filas[y * (lado * 4 + 1)] = 0;
    rgba.copy(filas, y * (lado * 4 + 1) + 1, y * lado * 4, (y + 1) * lado * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo("IHDR", ihdr),
    trozo("IDAT", deflateSync(filas, { level: 9 })),
    trozo("IEND", Buffer.alloc(0)),
  ]);
}

// ¿El punto (x, y), en unidades del lado (0 a 1), cae dentro del cuadrado redondeado de radio r?
function dentroDelFondo(x, y, r) {
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

// ¿Cae en la «C»? Anillo centrado de radio exterior R, grueso g, abierto a la derecha ±apertura, con los
// extremos redondeados (un círculo de diámetro g en cada punta).
function dentroDeLaLetra(x, y, R) {
  const g = R * 0.36;
  const medio = R - g / 2;
  const apertura = (42 * Math.PI) / 180;
  const dx = x - 0.5;
  const dy = y - 0.5;
  const d = Math.hypot(dx, dy);
  const angulo = Math.abs(Math.atan2(dy, dx));
  if (d <= R && d >= R - g && angulo >= apertura) return true;
  for (const signo of [1, -1]) {
    const px = 0.5 + medio * Math.cos(apertura);
    const py = 0.5 + signo * medio * Math.sin(apertura);
    if ((x - px) ** 2 + (y - py) ** 2 <= (g / 2) ** 2) return true;
  }
  return false;
}

function dibujar(lado, { radioFondo, radioLetra }) {
  const rgba = Buffer.alloc(lado * lado * 4);
  const total = MUESTRAS * MUESTRAS;
  for (let py = 0; py < lado; py++) {
    for (let px = 0; px < lado; px++) {
      let fondo = 0;
      let letra = 0;
      for (let sy = 0; sy < MUESTRAS; sy++) {
        for (let sx = 0; sx < MUESTRAS; sx++) {
          const x = (px + (sx + 0.5) / MUESTRAS) / lado;
          const y = (py + (sy + 0.5) / MUESTRAS) / lado;
          if (radioFondo === 0 || dentroDelFondo(x, y, radioFondo)) {
            fondo++;
            if (dentroDeLaLetra(x, y, radioLetra)) letra++;
          }
        }
      }
      const i = (py * lado + px) * 4;
      const alfa = fondo / total;
      // Color dentro de lo cubierto: mezcla de letra sobre fondo según la parte de muestras de la letra.
      const t = fondo === 0 ? 0 : letra / fondo;
      for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(FONDO[c] * (1 - t) + LETRA[c] * t);
      rgba[i + 3] = Math.round(alfa * 255);
    }
  }
  return png(lado, rgba);
}

const ICONOS = [
  { archivo: "icono-192.png", lado: 192, radioFondo: 0.22, radioLetra: 0.3 },
  { archivo: "icono-512.png", lado: 512, radioFondo: 0.22, radioLetra: 0.3 },
  // Letra de diámetro 0,52 del lado: queda dentro del círculo seguro de diámetro 0,8 (margen del 20 %).
  { archivo: "icono-maskable-512.png", lado: 512, radioFondo: 0, radioLetra: 0.26 },
  { archivo: "icono-apple-180.png", lado: 180, radioFondo: 0, radioLetra: 0.3 },
];

const destino = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "iconos");
mkdirSync(destino, { recursive: true });
for (const { archivo, lado, ...forma } of ICONOS) {
  const datos = dibujar(lado, forma);
  writeFileSync(join(destino, archivo), datos);
  console.log(`public/iconos/${archivo}: ${lado}×${lado}, ${datos.length} bytes`);
}
