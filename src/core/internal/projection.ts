import { required } from './required.ts';

const D = Math.PI / 180,
  k0 = 0.9996;
function coefficients(a = 6378137, f = 1 / 298.257223563) {
  const n = f / (2 - f),
    A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  // Krueger series to n^4 (Karney 2011, eqs 35 and 36)
  const al = [
    n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16 + (41 * n ** 4) / 180,
    (13 * n ** 2) / 48 - (3 * n ** 3) / 5 + (557 * n ** 4) / 1440,
    (61 * n ** 3) / 240 - (103 * n ** 4) / 140,
    (49561 * n ** 4) / 161280,
  ];
  const be = [
    n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96 - n ** 4 / 360,
    n ** 2 / 48 + n ** 3 / 15 - (437 * n ** 4) / 1440,
    (17 * n ** 3) / 480 - (37 * n ** 4) / 840,
    (4397 * n ** 4) / 161280,
  ];
  const e = Math.sqrt(f * (2 - f));
  return { al, be, e, A };
}
const wgs = coefficients(),
  clarke = coefficients(6378206.4, 1 - Math.sqrt(1 - 0.00676866));
export function toUtm(
  lat: number,
  lon: number,
  z = Math.min(60, Math.floor((lon + 180) / 6) + 1),
  historic = false,
) {
  if (lat < -80 || lat > 84) throw new RangeError('outside UTM');
  const { al, e, A } = historic ? clarke : wgs;
  const p = lat * D,
    l = (lon - (z * 6 - 183)) * D,
    t = Math.sinh(Math.atanh(Math.sin(p)) - e * Math.atanh(e * Math.sin(p)));
  const xi = Math.atan2(t, Math.cos(l)),
    et = Math.asinh(Math.sin(l) / Math.hypot(t, Math.cos(l)));
  let X = xi,
    Y = et;
  for (let j = 1; j <= 4; j++) {
    X += required(al[j - 1]) * Math.sin(2 * j * xi) * Math.cosh(2 * j * et);
    Y += required(al[j - 1]) * Math.cos(2 * j * xi) * Math.sinh(2 * j * et);
  }
  return { zone: z, north: lat >= 0, e: 5e5 + k0 * A * Y, n: k0 * A * X + (lat < 0 ? 1e7 : 0) };
}
export function fromUtm(z: number, north: boolean, E: number, N: number): [number, number] {
  const { be, e, A } = wgs;
  const X = (N - (north ? 0 : 1e7)) / (k0 * A),
    Y = (E - 5e5) / (k0 * A);
  let xi = X,
    et = Y;
  for (let j = 1; j <= 4; j++) {
    xi -= required(be[j - 1]) * Math.sin(2 * j * X) * Math.cosh(2 * j * Y);
    et -= required(be[j - 1]) * Math.cos(2 * j * X) * Math.sinh(2 * j * Y);
  }
  const tp = Math.sin(xi) / Math.hypot(Math.sinh(et), Math.cos(xi)),
    l = Math.atan2(Math.sinh(et), Math.cos(xi));
  let t = tp;
  for (let i = 0; i < 6; i++) {
    const s = Math.sinh(e * Math.atanh((e * t) / Math.hypot(1, t))),
      tt = t * Math.hypot(1, s) - s * Math.hypot(1, t);
    t += (((tp - tt) / Math.hypot(1, tt)) * (1 + (1 - e * e) * t * t)) / ((1 - e * e) * Math.hypot(1, t));
  }
  return [Math.atan(t) / D, l / D + z * 6 - 183];
}
export const BAND = 'CDEFGHJKLMNPQRSTUVWX',
  COL = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'],
  ROW = 'ABCDEFGHJKLMNPQRSTUV';
export function utmBand(lat: number) {
  if (lat < -80 || lat > 84) throw new RangeError('outside UTM');
  return required(BAND[Math.min(BAND.length - 1, Math.floor((lat + 80) / 8))]);
}
export function fromMgrs(z: number, b: string, sq: string, d: string) {
  const bi = BAND.indexOf(b),
    ri = ROW.indexOf(sq.charAt(1));
  if (bi < 0 || ri < 0 || z < 1 || z > 60) return null;
  const h = d.length / 2,
    s = 10 ** (5 - h),
    E = (required(COL[(z - 1) % 3]).indexOf(sq.charAt(0)) + 1) * 1e5 + (+d.slice(0, h) || 0) * s,
    r = ((ri - (z % 2 ? 0 : 5) + 20) % 20) * 1e5 + (+d.slice(h) || 0) * s;
  if (E < 1e5) return null;
  const north = b >= 'N',
    minLat = -80 + 8 * bi,
    base = toUtm(minLat, z * 6 - 183, z).n;
  let N = r;
  while (N < base - 1e5) N += 2e6;
  return { p: fromUtm(z, north, E + s / 2, N + s / 2), size: s };
}
export function decodePlus(c: string) {
  const A32 = '23456789CFGHJMPQRVWX';
  c = c.toUpperCase().replace('+', '').replace(/0+$/, '');
  let la = -90,
    lo = -180,
    rl = 400,
    rn = 400;
  let i = 0;
  for (; i < Math.min(10, c.length); i += 2) {
    rl /= 20;
    rn /= 20;
    la += A32.indexOf(c.charAt(i)) * rl;
    lo += A32.indexOf(c.charAt(i + 1)) * rn;
  }
  for (; i < c.length; i++) {
    const v = A32.indexOf(c.charAt(i));
    rl /= 5;
    rn /= 4;
    la += Math.floor(v / 4) * rl;
    lo += (v % 4) * rn;
  }
  return { lat: [la, la + rl], lon: [lo, lo + rn] } as const;
}
export function decodeGeohash(h: string) {
  const B = '0123456789bcdefghjkmnpqrstuvwxyz';
  let a: [number, number] = [-90, 90],
    o: [number, number] = [-180, 180],
    ev = true;
  for (const c of h.toLowerCase()) {
    const v = B.indexOf(c);
    for (let k = 4; k >= 0; k--) {
      const r = ev ? o : a,
        m = (r[0] + r[1]) / 2;
      if ((v >> k) & 1) r[0] = m;
      else r[1] = m;
      ev = !ev;
    }
  }
  return { lat: a, lon: o };
}
