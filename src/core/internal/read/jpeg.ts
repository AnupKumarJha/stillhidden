import { scan } from '../coordinates.ts';
import type { Point } from '../geo.ts';
import { required } from '../required.ts';

type Photo = {
  point?: Point;
  error?: number;
  orientation?: number;
  unreadable?: boolean;
  clean?: Uint8Array;
  originalTime?: string;
  gpsDate?: string;
  gpsTime?: number[];
};
const decode = (b: Uint8Array) => new TextDecoder().decode(b);
function metadata(b: Uint8Array, out: Photo) {
  if (decode(b.subarray(0, 4)) !== 'Exif') {
    const s = decode(b);
    const read = (key: string) => {
      const m = new RegExp(`${key}[=" >]+([-0-9.]+)(?:,([0-9.]+))?(?:,([0-9.]+))?([NSEW]?)`).exec(s);
      return m
        ? (+required(m[1]) + Number(m[2] || 0) / 60 + Number(m[3] || 0) / 3600) *
            (/[SW]/.test(m[4] ?? '') ? -1 : 1)
        : NaN;
    };
    const a = read('GPSLatitude'),
      c = read('GPSLongitude');
    if (Math.abs(a) <= 90 && Math.abs(c) <= 180) out.point = [a, c];
    return;
  }
  const v = new DataView(b.buffer, b.byteOffset + 6, b.length - 6),
    le = v.getUint8(0) === 73;
  const short = (i: number) => v.getUint16(i, le),
    long = (i: number) => v.getUint32(i, le);
  function fields(at: number) {
    const tags = new Map<number, number>();
    for (let i = 0; i < short(at); i++) {
      const base = at + 2 + 12 * i;
      tags.set(short(base), base + 8);
    }
    return tags;
  }
  const root = fields(long(4)),
    gps = root.get(0x8825),
    ex = root.get(0x8769),
    orientation = root.get(274);
  if (orientation) out.orientation = short(orientation);
  const ascii = (i: number, n: number) => decode(b.subarray(long(i) + 6, long(i) + 6 + n));
  if (ex) {
    const time = fields(long(ex)).get(36867);
    if (time) out.originalTime = ascii(time, 19);
  }
  if (!gps) return;
  const tags = fields(long(gps));
  const fraction = (tag: number, n = 0) => {
    const off = tags.get(tag);
    if (!off) return NaN;
    const p = long(off) + 8 * n;
    return long(p + 4) ? long(p) / long(p + 4) : NaN;
  };
  const axis = (tag: number) => {
    const ref = tags.get(tag - 1);
    if (!ref) return NaN;
    return (
      (fraction(tag) + fraction(tag, 1) / 60 + fraction(tag, 2) / 3600) *
      (/[SW]/.test(String.fromCharCode(v.getUint8(ref))) ? -1 : 1)
    );
  };
  const a = axis(2),
    c = axis(4);
  if (Math.abs(a) <= 90 && Math.abs(c) <= 180) out.point = [a, c];
  if (Number.isFinite(fraction(31)) && fraction(31) > 0) out.error = fraction(31);
  if (tags.has(7)) out.gpsTime = [0, 1, 2].map((i) => fraction(7, i));
  if (tags.has(29)) out.gpsDate = ascii(required(tags.get(29)), 10);
}
export function jpeg(b: Uint8Array): Photo {
  const out: Photo = {},
    parts: Uint8Array[] = [];
  try {
    let i = 0,
      ended = false,
      hasImage = false,
      first = true;
    while (i < b.length) {
      if (b[i] !== 255 || b[i + 1] !== 216) {
        if (!ended) throw Error();
        const p = scan(decode(b.subarray(i, i + 65536)))[0];
        if (p) out.point = [p.lat, p.lon];
        i = b.indexOf(255, i + 1);
        if (i < 0) break;
        continue;
      }
      if (first) parts.push(b.subarray(i, i + 2));
      i += 2;
      ended = false;
      while (i < b.length) {
        const start = i;
        if (b[i++] !== 255) throw Error();
        while (b[i] === 255) i++;
        const tag = required(b[i++]);
        if (tag === 217) {
          if (first) parts.push(b.subarray(start, i));
          ended = true;
          first = false;
          break;
        }
        const len = required(b[i]) * 256 + required(b[i + 1]);
        if (!(len >= 2 && i + len <= b.length)) throw Error();
        const data = b.subarray(i + 2, i + len);
        i += len;
        if (tag === 225) {
          if (first) metadata(data, out);
          else readTrailer(out, data);
        }
        if (tag === 254 || (tag >= 224 && tag <= 239)) {
          const hit = scan(decode(data))[0];
          if (hit && !out.point) out.point = [hit.lat, hit.lon];
        }
        if (tag === 218) {
          if (first) hasImage = true;
          while (
            i < b.length &&
            (b[i] !== 255 || b[i + 1] === 0 || (required(b[i + 1]) >= 208 && required(b[i + 1]) <= 215))
          )
            i++;
        }
        // APP segments can contain arbitrary text, profiles or thumbnails.
        // Rebuild orientation below and keep just the image stream.
        if (first && tag < 224) parts.push(b.subarray(start, i));
      }
      if (!ended) throw Error();
    }
    if (!ended || !hasImage) throw Error();
    if (out.orientation && out.orientation <= 8)
      parts.splice(
        1,
        0,
        new Uint8Array([
          255,
          225,
          0,
          34,
          69,
          120,
          105,
          102,
          0,
          0,
          77,
          77,
          0,
          42,
          0,
          0,
          0,
          8,
          0,
          1,
          1,
          18,
          0,
          3,
          0,
          0,
          0,
          1,
          0,
          out.orientation,
          0,
          0,
          0,
          0,
          0,
          0,
        ]),
      );
    const clean = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const part of parts) {
      clean.set(part, at);
      at += part.length;
    }
    out.clean = clean;
    return out;
  } catch {
    return { ...out, unreadable: true };
  }
}
function readTrailer(out: Photo, data: Uint8Array) {
  const extra: Photo = {};
  metadata(data, extra);
  if (extra.point) {
    out.point = extra.point;
    out.error = extra.error;
  }
  return extra;
}
