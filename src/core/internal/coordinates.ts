import { decodeGeohash, decodePlus, fromMgrs, fromUtm } from './projection.ts';
export type Candidate = { kind: string; lat: number; lon: number; half: number; text: string };
const num = (s: string) => +s.replace(',', '.').replace(/\s/g, ''),
  dec = (s: string) => (s.split(/[.,]/)[1] ?? '').length;
const NS = 'N|S|NORTH|SOUTH|NORTE|SUR|SUL',
  EW = 'E|W|O|EAST|WEST|ESTE|OESTE|LESTE';
const sgn = (h: string) => (/^(S|W|O)/i.test(h) && !/^(NORTE)/i.test(h) ? -1 : 1);
const DEG = '(?:\\s*[°ºd˚]\\s*|\\s*deg(?:rees|\\.)?\\s*|\\s*grados?\\s*|\\s*graus?\\s*|[\\s:]+)',
  MIN = "(?:\\s*['′’´]\\s*|\\s*min(?:utes|utos|\\.)?\\s*|\\s*m\\s+|[\\s:]+)",
  SEC = "(?:\\s*[\"″”]\\s*|\\s*''\\s*|\\s*sec(?:onds|\\.)?\\s*|\\s*seg(?:undos|\\.)?\\s*|\\s*)";
const ANG = `(\\d{1,3}(?:[.,]\\d+)?)(?:${DEG}(\\d{1,2}(?:[.,]\\d+)?)(?:${MIN}(\\d{1,2}(?:[.,]\\d+)?))?)?(?:${SEC}|${MIN}|${DEG})`;
const dms = new RegExp(`(?<![\\d.])${ANG}\\s*(${NS})(?![A-Z])[\\s,;/|]*${ANG}\\s*(${EW})\\b`, 'gi'),
  dmsPre = new RegExp(`\\b(${NS})\\s*${ANG}[\\s,;/|]*(${EW})\\s*${ANG}`, 'gi');
const val = (d: string, m: string, s: string) => num(d) + (m ? num(m) / 60 : 0) + (s ? num(s) / 3600 : 0),
  hw = (d: string, m: string, s: string) =>
    s ? 0.5 / 3600 / 10 ** dec(s) : m ? 0.5 / 60 / 10 ** dec(m) : 0.5 / 10 ** dec(d);
const ok = (la: number, lo: number) => Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
// Words and labels that people put between the two halves of a pair.
const LABEL = '(?:lon(?:g(?:itude?)?)?|lat(?:itude?)?|[xy]|and|y|e|et|und)\\.?\\s*[=:]?\\s*';
const SPLIT = `\\s*(?:[°º]\\s*)?(?:[;\\s/|()]|,(?=\\s)|(?=,))\\s*`;
const decimals = new RegExp(
    `(?<![\\d.,/-])([+-]?\\d{1,3}[.]\\d{3,})${SPLIT},?\\s*(?:${LABEL})?([+-]?\\s?\\d{1,3}[.]\\d{3,})(?![\\d.])`,
    'gi',
  ),
  commas = new RegExp(
    `(?<![\\d.,])([+-]?\\d{1,3},\\d{3,})${SPLIT}(?:${LABEL})?([+-]?\\d{1,3},\\d{3,})(?![\\d,])`,
    'gi',
  );
const AXIS = '(?:[xyen]|este|norte|east(?:ing)?|north(?:ing)?|leste)\\.?\\s*[=:]?\\s*',
  METRES =
    '([1-9]\\d{5,6}(?:[.,]\\d+)?)(?!\\d|[.,]\\d)\\s*(?:m\\.?\\s*)?(?:(?:[en]|este|norte|easting|northing)\\b)?';
const planar = new RegExp(
  `(?<![\\d.,])(?:\\b${AXIS})?${METRES}[\\s,;/|()]*(?:(?:and|y)\\s+)?(?:${AXIS})?(?<=[^\\d])${METRES}`,
  'gi',
);
// Camera file names carry yymmdd and hhmmss side by side.
const clockwork = (a: string, b: string) =>
  /^\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(a) && /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(b);
/** The same text as a browser would show it. Map links encode commas, degree signs and spaces. */
function unescaped(t: string) {
  if (!/https?:|maps/i.test(t) || !/%[0-9a-f]{2}|\+/i.test(t)) return t;
  try {
    return decodeURIComponent(t.replaceAll('+', ' '));
  } catch {
    return t;
  }
}
export function scan(raw: string): Candidate[] {
  const plain = find(raw),
    link = unescaped(raw);
  return plain.length || link === raw ? plain : find(link);
}
function find(t: string) {
  const out: Candidate[] = [],
    put = (kind: string, lat: number, lon: number, h: number, text: string) => {
      if (ok(lat, lon) && !out.some((o) => Math.abs(o.lat - lat) < 1e-4 && Math.abs(o.lon - lon) < 1e-4))
        out.push({ kind, lat, lon, half: h, text });
    };
  let m: RegExpExecArray;
  t = digits(t)
    .replaceAll('_', ' ')
    .replace(/\.(jpe?g|csv|tsv)$/i, '');
  for (m of t.matchAll(/\bgeo:(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/gi))
    put('geo', +(m[1] ?? ''), +(m[2] ?? ''), 0.5 / 10 ** dec(m[2] ?? ''), m[0]);
  for (m of t.matchAll(
    /(?:@|\/(?:place|search|dir)\/|[?&](?:q|ll|query|center|sll|daddr|destination)=(?:loc:)?|!3d)\s*([+-]?\d{1,2}\.\d+)(?:,|%2C|!4d)[+\s]*(-?\d{1,3}\.\d+)/gi,
  ))
    put('map link', +(m[1] ?? ''), +(m[2] ?? ''), 0.5 / 10 ** dec(m[2] ?? ''), m[0]);
  for (m of t.matchAll(/#map=[\d.]+\/(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)/gi))
    put('map link', +(m[1] ?? ''), +(m[2] ?? ''), 0.5 / 10 ** dec(m[2] ?? ''), m[0]);
  for (m of t.matchAll(/mlat=(-?\d{1,2}\.\d+)&(?:amp;)?mlon=(-?\d{1,3}\.\d+)/gi))
    put('map link', +(m[1] ?? ''), +(m[2] ?? ''), 0.5 / 10 ** dec(m[2] ?? ''), m[0]);
  for (m of t.matchAll(
    /\b(?:POINT|POLYGON|LINESTRING|MULTIPOINT|MULTIPOLYGON|MULTILINESTRING)\s*(?:Z|M|ZM)?\s*\(([^A-Z]*)\)/gi,
  )) {
    const p = [...(m[1] ?? '').matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)].map(
      (x): [number, number] => [+(x[1] ?? ''), +(x[2] ?? '')],
    );
    if (p.length) {
      const xs = p.map((q) => q[0]),
        ys = p.map((q) => q[1]),
        x0 = Math.min(...xs),
        x1 = Math.max(...xs),
        y0 = Math.min(...ys),
        y1 = Math.max(...ys);
      put('WKT', (y0 + y1) / 2, (x0 + x1) / 2, Math.max((x1 - x0) / 2, (y1 - y0) / 2), m[0]);
    }
  }
  for (m of t.matchAll(/(?<![\d.])([+-]\d{2}(?:\.\d+)?)([+-]\d{3}(?:\.\d+)?)(?=[+\-/CRS]|$)/g))
    put('ISO 6709', +(m[1] ?? ''), +(m[2] ?? ''), 0.5 / 10 ** dec(m[2] ?? ''), m[0]);
  for (m of t.matchAll(/\b(\d{1,2})\s?([C-HJ-NP-X])\s?([A-HJ-NP-Z][A-HJ-NP-V])\s?(\d{2,5})\s?(\d{2,5})\b/g))
    if ((m[4] ?? '').length === (m[5] ?? '').length && +(m[1] ?? '') >= 1 && +(m[1] ?? '') <= 60) {
      const r = fromMgrs(+(m[1] ?? ''), m[2] ?? '', m[3] ?? '', (m[4] ?? '') + (m[5] ?? ''));
      if (r) put('MGRS', ...r.p, r.size / 2 / 111e3, m[0]);
    }
  for (m of t.matchAll(
    /\b(\d{1,2})\s?([C-HJ-NP-X])\s?([A-HJ-NP-Z][A-HJ-NP-V])\s?(\d{4}|\d{6}|\d{8}|\d{10})\b/g,
  ))
    if (+(m[1] ?? '') >= 1 && +(m[1] ?? '') <= 60) {
      const r = fromMgrs(+(m[1] ?? ''), m[2] ?? '', m[3] ?? '', m[4] ?? '');
      if (r) put('MGRS', ...r.p, r.size / 2 / 111e3, m[0]);
    }
  for (m of t.matchAll(
    /\b(?:UTM\s*)?(?:zone|zona|huso)?\s*(\d{1,2})\s?([C-HJ-NP-X])?[\s,:;]*(?:X|E|easting|este)?\s*[=:]?\s*0?(\d{6}(?:[.,]\d+)?)\s*(?:m?\s?(?:easting|este|E))?[\s,;/]+(?:Y|N|northing|norte)?\s*[=:]?\s*(\d{6,7}(?:[.,]\d+)?)(?!\d|[.,]\d)(?:\s*m?\s?(?:northing|norte|N)\b)?/gi,
  )) {
    const z = +(m[1] ?? ''),
      E = num(m[3] ?? ''),
      N = num(m[4] ?? '');
    if (z < 1 || z > 60 || E < 1e5 || E > 9e5 || N > 1e7 || !m[2]) continue;
    const L = (m[2] ?? '').toUpperCase(),
      north = L === 'S' ? null : L >= 'N';
    put('UTM', ...fromUtm(z, north ?? N < 5.5e6, E, N), 0.5 / 111e3, m[0]);
    if (north === null) {
      put('UTM', ...fromUtm(z, N >= 5.5e6, E, N), 0.5 / 111e3, m[0]);
    }
  }
  // A short link or a three-word address opens on one spot. We cannot follow it.
  for (m of t.matchAll(
    /\b(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:map\.)?what3words\.com|w3w\.co|osm\.org\/go)\/[^\s"'<>)]+/gi,
  ))
    out.push({ kind: 'link', lat: NaN, lon: NaN, half: NaN, text: m[0] });
  // Metres with no zone, or in a national grid, cannot be placed on the globe
  // here. Whoever reads the file will know the zone, so the pair still counts.
  if (!out.some((o) => o.kind === 'UTM' || o.kind === 'MGRS'))
    for (m of t.matchAll(planar)) {
      const [a, b] = [m[1] ?? '', m[2] ?? ''];
      // Bare numbers can be catalogue entries. Without a letter for the axis,
      // one of them must be an easting a UTM zone can contain.
      const easting = [a, b].some((x) => num(x) >= 166000 && num(x) <= 834000);
      if (
        clockwork(a, b) ||
        (!easting && !/(?:^|[\d\s(.,;])[xyen]/i.test(m[0].replace(/\b(?:and|y)\s/gi, '')))
      )
        continue;
      out.push({ kind: 'metres', lat: NaN, lon: NaN, half: NaN, text: m[0] });
    }
  for (m of t.matchAll(
    /\b([23456789CFGHJMPQRV][23456789CFGHJMPQRVWX]{7}\+[23456789CFGHJMPQRVWX]{2,7})\b/gi,
  )) {
    const r = decodePlus(m[1] ?? '');
    put('Plus code', (r.lat[0] + r.lat[1]) / 2, (r.lon[0] + r.lon[1]) / 2, (r.lat[1] - r.lat[0]) / 2, m[0]);
  }
  for (m of t.matchAll(/\bgeohash\W{1,3}([0-9b-hjkmnp-z]{5,12})\b/gi)) {
    const r = decodeGeohash(m[1] ?? '');
    put('geohash', (r.lat[0] + r.lat[1]) / 2, (r.lon[0] + r.lon[1]) / 2, (r.lat[1] - r.lat[0]) / 2, m[0]);
  }
  for (m of t.matchAll(dms))
    put(
      'degrees',
      sgn(m[4] ?? '') * val(m[1] ?? '', m[2] ?? '', m[3] ?? ''),
      sgn(m[8] ?? '') * val(m[5] ?? '', m[6] ?? '', m[7] ?? ''),
      Math.min(hw(m[1] ?? '', m[2] ?? '', m[3] ?? ''), hw(m[5] ?? '', m[6] ?? '', m[7] ?? '')),
      m[0],
    );
  for (m of t.matchAll(dmsPre))
    put(
      'degrees',
      sgn(m[1] ?? '') * val(m[2] ?? '', m[3] ?? '', m[4] ?? ''),
      sgn(m[5] ?? '') * val(m[6] ?? '', m[7] ?? '', m[8] ?? ''),
      Math.min(hw(m[2] ?? '', m[3] ?? '', m[4] ?? ''), hw(m[6] ?? '', m[7] ?? '', m[8] ?? '')),
      m[0],
    );
  // Free text and GIS exports may put longitude first. This recognises a
  // pair for redaction only. Never swap a survey's designated axes.
  function decimalPair(match: RegExpExecArray, kind: string) {
    const a = match[1] ?? '',
      b = match[2] ?? '';
    const reverse = Math.abs(num(a)) > 90;
    put(kind, num(reverse ? b : a), num(reverse ? a : b), 0.5 / 10 ** Math.min(dec(a), dec(b)), match[0]);
  }
  for (m of t.matchAll(decimals)) decimalPair(m, 'decimal');
  for (m of t.matchAll(commas)) decimalPair(m, 'decimal comma');
  for (m of t.matchAll(
    /lon(?:g(?:itud(?:e)?)?)?\.?[ :=]+([+-]?\d{1,3}[.,]\d{2,})[°º\s,;()[\]/|&]+lat(?:itud(?:e)?)?[ :=]+([+-]?\d{1,2}[.,]\d{2,})/gi,
  ))
    put('label', num(m[2] ?? ''), num(m[1] ?? ''), 0.5 / 10 ** dec(m[1] ?? ''), m[0]);
  for (m of t.matchAll(
    /lat(?:itud(?:e)?)?\.?[ :=]+([+-]?\d{1,2}[.,]\d{2,})[°º\s,;()[\]/|&]+lon(?:g(?:itud(?:e)?)?)?[ :=]+([+-]?\d{1,3}[.,]\d{2,})/gi,
  ))
    put('label', num(m[1] ?? ''), num(m[2] ?? ''), 0.5 / 10 ** dec(m[2] ?? ''), m[0]);
  return out.filter((o) =>
    o.kind === 'decimal'
      ? !/(?:weight|ratio)\s+[+-]?\d+\.\d+[,/ ]+\d+\.\d+(?:\s*(?:kg|g))?$/i.test(t) &&
        !/^\d\.\d+ \d\.\d+$/.test(t)
      : o.kind !== 'degrees' || !/^Quadrat/i.test(t),
  );
}
export const digits = (v: string) =>
  v
    .replace(/[०-९٠-٩۰-۹]/g, (x) => String(x.charCodeAt(0) - (x >= '०' ? 2406 : x >= '۰' ? 1776 : 1632)))
    .replaceAll('−', '-')
    .replace(/[\u00a0\u202f]/g, ' ');
export function axis(raw: string) {
  const t = digits(raw).trim().replace(',', '.').replace(/°$/, '');
  if (/^[+-]?\d+(?:\.\d+)?$/.test(t)) return Number(t);
  const m = new RegExp(`^${ANG}\\s*(${NS}|${EW})$`, 'i').exec(t);
  if (m && !(+(m[2] ?? '') >= 60 || +(m[3] ?? '') >= 60))
    return sgn(m[4] ?? '') * val(m[1] ?? '', m[2] ?? '', m[3] ?? '');
  const pre = new RegExp(`^(${NS}|${EW})\\s*${ANG}$`, 'i').exec(t);
  return pre && !(+(pre[3] ?? '') >= 60 || +(pre[4] ?? '') >= 60)
    ? sgn(pre[1] ?? '') * val(pre[2] ?? '', pre[3] ?? '', pre[4] ?? '')
    : NaN;
}

// GeoJSON puts longitude first. A text pattern for latitude first will miss
// much of the world, and splitting coordinates over keys defeats a pair scan.
export const geographicKey = (key: string) =>
  /^(spatial|bbox|geometry|coordinates|(?:decimal|gps)?(?:latitude|longitude)|lat|lon|lng)$/i.test(key);
export function hasGeography(text: string) {
  try {
    const stack: unknown[] = [JSON.parse(text)];
    while (stack.length) {
      const v = stack.pop();
      if (!v || typeof v !== 'object') continue;
      for (const [key, value] of Object.entries(v)) {
        if (geographicKey(key)) return true;
        if (typeof value === 'object') stack.push(value);
      }
    }
  } catch {
    // Non-JSON attachments are still checked for written coordinates.
  }
  return false;
}
