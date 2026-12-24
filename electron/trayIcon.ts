import { nativeImage, type NativeImage } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Buffer): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function setPixel(
  buf: Buffer,
  size: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number,
) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const idx = (y * size + x) * 4;
  buf[idx] = r;
  buf[idx + 1] = g;
  buf[idx + 2] = b;
  buf[idx + 3] = a;
}

export function createBugShotIcon(size = 32): NativeImage {
  const roots = [
    join(process.resourcesPath ?? '', 'assets'),
    join(__dirname, '..', 'assets'),
    join(process.cwd(), 'assets'),
  ];
  const names = ['icon.png', 'bugshot-logo.jpg', 'icon.ico'];
  for (const dir of roots) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) {
        const loaded = nativeImage.createFromPath(candidate);
        if (!loaded.isEmpty()) {
          return loaded.resize({ width: size, height: size, quality: 'best' });
        }
      }
    }
  }

  const buf = Buffer.alloc(size * size * 4);
  const radius = Math.round(size * 0.24);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.max(0, Math.abs(x - cx) - (size / 2 - radius - 0.5));
      const dy = Math.max(0, Math.abs(y - cy) - (size / 2 - radius - 0.5));
      const dist = Math.hypot(dx, dy);
      if (dist <= radius + 0.5) {
        const t = (x + y) / (size * 2);
        const r = Math.round(99 + (139 - 99) * t);
        const g = Math.round(102 + (92 - 102) * t);
        const b = Math.round(241 + (246 - 241) * t);
        const alpha = dist > radius - 0.5 ? Math.round((radius + 0.5 - dist) * 255) : 255;
        setPixel(buf, size, x, y, r, g, b, Math.max(0, Math.min(255, alpha)));
      }
    }
  }

  // Draw crisp white viewfinder corners
  const m = Math.round(size * 0.22);
  const arm = Math.round(size * 0.22);
  const thick = Math.max(2, Math.round(size * 0.08));
  const fillRect = (rx: number, ry: number, rw: number, rh: number, r: number, g: number, b: number) => {
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        setPixel(buf, size, x, y, r, g, b, 255);
      }
    }
  };

  // Top-left
  fillRect(m, m, arm, thick, 255, 255, 255);
  fillRect(m, m, thick, arm, 255, 255, 255);
  // Top-right
  fillRect(size - m - arm, m, arm, thick, 255, 255, 255);
  fillRect(size - m - thick, m, thick, arm, 255, 255, 255);
  // Bottom-left
  fillRect(m, size - m - thick, arm, thick, 255, 255, 255);
  fillRect(m, size - m - arm, thick, arm, 255, 255, 255);
  // Bottom-right
  fillRect(size - m - arm, size - m - thick, arm, thick, 255, 255, 255);
  fillRect(size - m - thick, size - m - arm, thick, arm, 255, 255, 255);

  // Center coral shutter dot
  const dotR = size * 0.14;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= dotR) {
        setPixel(buf, size, x, y, 251, 113, 133, 255);
      }
    }
  }

  return nativeImage.createFromBuffer(encodeRgbaPng(size, size, buf));
}
