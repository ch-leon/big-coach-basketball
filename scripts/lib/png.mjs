// scripts/lib/png.mjs: the zero-dependency PNG encoder shared by gen-icons.mjs and
// gen-captain-poses.mjs, and the decoder gen-icons uses to read the icon's art. Spec-valid (signature, IHDR, IDAT with per-row filter byte 0 +
// zlib deflate, IEND, CRC32 per chunk) using only Node builtins. Any width x height.
import { deflateSync, inflateSync } from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// --- CRC32 (PNG polynomial 0xEDB88320) ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Build one PNG chunk: length(4) + type(4) + data + crc(4). */
function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/**
 * Encode RGBA (width x height) to a PNG Buffer: 8-bit, colour type 6 (RGBA), or with
 * `opaque` colour type 2 (RGB, the alpha dropped), which the App Store icon needs.
 */
export function encodePng(width, height, rgba, opaque = false) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); // width
  ihdr.writeUInt32BE(height, 4); // height
  ihdr[8] = 8; // bit depth
  ihdr[9] = opaque ? 2 : 6; // colour type: RGB or RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  // Prepend a filter byte (0 = None) to each scanline.
  const channels = opaque ? 3 : 4;
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      raw.set(rgba.subarray(i, i + channels), y * (stride + 1) + 1 + x * channels);
    }
  }
  const idat = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}


/**
 * Decode a PNG to { width, height, rgba }: 8-bit, non-interlaced, colour type 2 (RGB) or
 * 6 (RGBA), every scanline filter. Enough for the art gen-icons reads; anything else throws.
 */
export function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('not a PNG');
  if (buf.readUInt32BE(8) !== 13 || buf.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('missing or invalid PNG header');
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const type = buf[25];
  if (!width || !height || buf[24] !== 8 || (type !== 2 && type !== 6) ||
    buf[26] !== 0 || buf[27] !== 0 || buf[28] !== 0) {
    throw new Error('PNG must be 8-bit RGB or RGBA, non-interlaced');
  }

  const idat = [];
  let seenPalette = false;
  let imageDataClosed = false;
  let ended = false;
  for (let o = 8; o < buf.length;) {
    const len = buf.readUInt32BE(o);
    const next = o + 12 + len;
    const kind = buf.toString('ascii', o + 4, o + 8);
    if (next > buf.length || crc32(buf.subarray(o + 4, next - 4)) !== buf.readUInt32BE(next - 4)) {
      throw new Error(`invalid PNG chunk ${kind}`);
    }
    if (kind === 'IDAT') {
      if (imageDataClosed) throw new Error('PNG IDAT chunks must be consecutive');
      idat.push(buf.subarray(o + 8, next - 4));
    } else if (kind === 'IEND') {
      ended = len === 0 && next === buf.length;
      break;
    } else if (kind === 'PLTE') {
      if (seenPalette || idat.length || len === 0 || len > 768 || len % 3 !== 0) {
        throw new Error('invalid PNG palette');
      }
      seenPalette = true;
    } else if (o !== 8 && (/^[A-Z]/.test(kind) || kind === 'tRNS' || kind === 'acTL')) {
      throw new Error(`unsupported PNG chunk ${kind}`);
    }
    if (kind !== 'IDAT' && idat.length) imageDataClosed = true;
    o = next;
  }
  if (!ended || !idat.length) throw new Error('incomplete PNG');

  const channels = type === 6 ? 4 : 3;
  const stride = width * channels;
  const rawSize = (stride + 1) * height;
  const raw = inflateSync(Buffer.concat(idat), { maxOutputLength: rawSize });
  if (raw.length !== rawSize) throw new Error('incorrect PNG pixel data length');
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = px.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? px.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= channels ? prev[i - channels] : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`bad PNG filter ${filter}`);
      cur[i] = (line[i] + pred) & 0xff;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += channels) {
    rgba[i * 4] = px[j]; rgba[i * 4 + 1] = px[j + 1]; rgba[i * 4 + 2] = px[j + 2];
    rgba[i * 4 + 3] = channels === 4 ? px[j + 3] : 255;
  }
  return { width, height, rgba };
}
