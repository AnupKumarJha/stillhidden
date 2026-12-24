import {
  type ColumnRole,
  type InputFile,
  InputProblem,
  type OpenOptions,
  type Problem,
} from '../../types.ts';
import { required } from '../required.ts';
export const aliases: Record<ColumnRole, string> = {
  occurrenceID: 'id recordid observationid idregistro codigo',
  scientificName: 'species taxon especie nombrecientifico nomecientifico verbatimscientificname',
  decimalLatitude: 'lat latitude latitud y',
  decimalLongitude: 'lon long lng longitude longitud x',
  coordinateUncertaintyInMeters: 'uncertainty accuracy incertidumbre precisionm coordinateuncertainty',
  eventDate: 'date datetime observedon fecha data timestamp eventstart',
  eventTime: 'time hora timeobservedat',
  recordedBy: 'observer recorder collector userlogin observador colector coletor',
  recordNumber: 'collectornumber fieldnumber numerocolecta',
  associatedMedia: 'photo image filename filepath foto archivo',
  eventID: '',
  parentEventID: '',
  locationID: 'station estacion estacao sitio site',
  deploymentID: '',
  organismID: '',
  locality: 'localidad lugar',
  verbatimLocality: '',
  habitat: '',
};
export const normal = (s: string) =>
  s
    .normalize('NFD')
    .replace(/^.*[/:#]|[\s_]|\p{M}/gu, '')
    .toLowerCase();
const names = new Map<string, string>();
for (const [key, list] of Object.entries(aliases))
  for (const name of [normal(key), ...list.split(' ').filter(Boolean)]) names.set(name, key);
for (const key of 'coreid year month day startDayOfYear endDayOfYear informationWithheld dataGeneralizations verbatimEventDate minimumElevationInMeters maximumElevationInMeters verbatimElevation catalogNumber mediaID fileName filePath eventEnd'.split(
  ' ',
))
  if (!names.has(normal(key))) names.set(normal(key), key);
export function secondaryAxis(table: Table, i: number) {
  const h = normal(required(table.headers[i]).replace(/ \(\d+\)$/, ''));
  const role = names.get(h);
  return (
    role === 'decimalLatitude' ||
    role === 'decimalLongitude' ||
    /^(verbatim|original|private|exact|true|gps|raw)(?:decimal)?(lat|lon|lng|latitude|longitude|latitud|longitud)$/.test(
      h,
    )
  );
}
export function decode(bytes: Uint8Array, problems: Problem[], enc?: string) {
  const label =
    bytes[0] === 255 && bytes[1] === 254
      ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255
        ? 'utf-16be'
        : 'utf-8';
  for (const encoding of new Set([enc || label, label, 'windows-1252'])) {
    try {
      const decoder = new TextDecoder(encoding, { fatal: true }),
        text = decoder.decode(bytes);
      if (text.includes('\0')) throw new InputProblem('format');
      if (encoding === 'windows-1252' && !enc)
        problems.push({ file: 'input', stops: false, code: 'encoding-guessed' });
      return { text, encoding: decoder.encoding };
    } catch (e) {
      if (e instanceof InputProblem) throw e;
    }
  }
  throw new InputProblem('format');
}
export function parse(t: string, sep: string, limit = 200002, quote = '"') {
  const rows: string[][] = [];
  let row: string[] = [],
    field = '',
    inside = false;
  for (let i = 0; i <= t.length; i++) {
    const c = t[i];
    if (row.length > 4096 || field.length > 4000000) throw new InputProblem('size');
    if (c === quote && (inside || !field)) {
      if (inside && t[i + 1] === quote) {
        field += quote;
        i++;
      } else inside = !inside;
    } else if (!inside && (c === sep || c === '\r' || c === '\n' || c === undefined)) {
      row.push(field);
      field = '';
      if (c !== sep) {
        if (row.length > 1 || row[0]?.trim()) rows.push(row);
        row = [];
        if (rows.length >= limit) break;
        if (c === '\r' && t[i + 1] === '\n') i++;
      }
    } else field += c;
  }
  if (inside) throw new InputProblem('format');
  return rows;
}
export type Meta = {
  line: string;
  sep: string;
  enc: string;
  quote: string;
  skip: number;
  fields: string[];
  defaults: Record<string, string>;
  path: string;
  id: number;
};
export type Table = {
  name: string;
  sep: string;
  headers: string[];
  keys: string[];
  rows: string[][];
  encoding: string;
  meta?: Meta;
  skip: string[][];
};
export function readTable(file: InputFile, problems: Problem[], opts: OpenOptions = {}, meta?: Meta): Table {
  const { text, encoding } = decode(file.bytes, problems, meta?.enc);
  const t = text.replace(/^(?:[ \t]*\r?\n|\r)+/, '').replace(/^sep=.[\r\n]+/i, '');
  const score = (s: string) => {
    let a: string[][];
    try {
      a = parse(t, s, 50);
    } catch {
      return 0;
    }
    const w = a[0]?.length ?? 0;
    return w < 2 ? 0 : a.filter((r) => r.length === w).length / (a.length || 1) + Math.min(w, 100) / 10000;
  };
  const sep =
    meta?.sep ||
    required([',', ';', '\t', '|'].map((s) => ({ s, n: score(s) })).sort((a, b) => b.n - a.n)[0]).s;
  const rows = parse(t, sep, 200002, meta?.quote),
    skip = rows.splice(0, meta?.skip ?? 1);
  if (rows.length > 200000) throw new InputProblem('size');
  let headers = meta ? [...meta.fields] : [...(skip[0] ?? [])];
  if (!rows.length || (!meta && headers.length < 2)) throw new InputProblem('empty');
  const warn = (code: Problem['code'], rows: number[]) =>
    problems.push({ file: 'input', stops: false, code, rows });
  if (
    !meta &&
    rows.length > 1 &&
    headers.every((h) => !names.has(normal(h))) &&
    required(rows[0]).filter((c) => names.has(normal(c))).length >= 2
  ) {
    warn('second-header', [1]);
    headers = [...required(rows.shift())];
  }
  const width = rows.reduce((w, r) => Math.max(w, r.length), headers.length);
  if (width > 4096 || width * rows.length > 12000000) throw new InputProblem('size');
  const short: number[] = [];
  rows.forEach((r, i) => {
    if (!meta && r.length !== headers.length) short.push(i + 2);
    while (r.length < width) r.push('');
  });
  if (short.length) warn('width', short);
  while (headers.length < width) headers.push('');
  if (meta)
    for (const [key, v] of Object.entries(meta.defaults)) {
      headers.push(key);
      for (const r of rows) r.push(v);
    }
  for (const [role, name] of Object.entries(opts.columns ?? {}))
    if (!Object.hasOwn(aliases, role) || (name && !headers.includes(name))) throw new InputProblem('option');
  const seen = new Map<string, number>();
  const assigned = new Set<string>();
  const keys = headers.map((raw, i) => {
    const h = raw.trim() || `column ${i + 1}`,
      n = (seen.get(h) ?? 0) + 1;
    seen.set(h, n);
    headers[i] = n === 1 ? h : `${h} (${n})`;
    const role = Object.entries(opts.columns ?? {}).find(([, v]) => v === headers[i])?.[0];
    const auto = names.get(normal(h));
    const key = role || (auto && !Object.hasOwn(opts.columns ?? {}, auto) ? auto : undefined);
    if (!key || assigned.has(key)) return `field${i + 1}`;
    assigned.add(key);
    return key;
  });
  if (
    !meta &&
    rows.length > 2 &&
    keys.some(
      (k, i) =>
        /^decimal/.test(k) &&
        /^(?:lat(?:itude|itud)?|lon(?:gitude|gitud)?|degrees?|grados?|decimal degrees?|dd|°)(?:\s*\((?:deg|°)\))?$/i.test(
          required(required(rows[0])[i]).trim(),
        ) &&
        rows.slice(1, 5).every((r) => Number.isFinite(parseFloat(required(r[i]).replace(',', '.')))),
    )
  ) {
    warn('second-header', [2]);
    rows.shift();
  }
  return { name: file.name, sep, headers, keys, rows, encoding, meta, skip };
}
export function csv(rows: string[][], sep = ',', q = '"', line = '\r\n') {
  return (
    rows
      .map((r) =>
        r
          .map((v) =>
            q && (v.includes(sep) || v.includes(q) || /[\r\n]/.test(v)) ? q + v.replaceAll(q, q + q) + q : v,
          )
          .join(sep),
      )
      .join(line) + line
  );
}
export const fileOf = (name: string, text: string): InputFile => ({
  name,
  bytes: new TextEncoder().encode(text),
});
export function serialize(t: Table): InputFile {
  const meta = t.meta;
  const rows = meta
    ? [...t.skip, ...t.rows.map((r) => r.slice(0, r.length - Object.keys(meta.defaults).length))]
    : [t.headers, ...t.rows];
  const text = csv(rows, t.sep, t.meta?.quote, t.meta?.line);
  if (t.encoding.startsWith('utf-16')) {
    const le = t.encoding.endsWith('le'),
      bytes = new Uint8Array(text.length * 2 + 2),
      view = new DataView(bytes.buffer);
    view.setUint16(0, 65279, le);
    for (let i = 0; i < text.length; i++) view.setUint16(i * 2 + 2, text.charCodeAt(i), le);
    return { name: t.name, bytes };
  }
  if (t.encoding === 'windows-1252') {
    const map = new TextDecoder(t.encoding).decode(Uint8Array.from({ length: 256 }, (_, i) => i));
    return {
      name: t.name,
      bytes: Uint8Array.from(text, (c) => {
        const i = map.indexOf(c);
        return i < 0 ? 63 : i;
      }),
    };
  }
  return fileOf(t.name, text);
}
