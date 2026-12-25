import {
  type ColumnRole,
  type InputFile,
  InputProblem,
  type OpenOptions,
  type Problem,
} from '../../types.ts';
import { axis, digits } from '../coordinates.ts';
import { required } from '../required.ts';
export const aliases: Record<ColumnRole, string> = {
  occurrenceID: 'id recordid observationid idregistro codigo',
  scientificName: 'species taxon especie nombrecientifico nomecientifico verbatimscientificname',
  decimalLatitude: 'lat latitude latitud y',
  decimalLongitude: 'lon long lng longitude longitud x',
  coordinateUncertaintyInMeters:
    'uncertainty accuracy incertidumbre precision exactitud coordinateuncertainty incertidumbrecoordenadas incerteza',
  eventDate: 'date datetime observedon fecha data timestamp eventstart',
  eventTime: 'time hora timeobservedat horainicio starttime',
  recordedBy:
    'observer recorder collector userlogin observador colector coletor recolector recolectores colectores coletores observadores recolectadopor registradopor',
  recordNumber: 'collectornumber fieldnumber numerocolecta numerodecolecta numerodecolector numerodecampo',
  catalogNumber:
    'catalog catalogue catalogo catalogno cataloguenumber numerodecatalogo numerocatalogo nodecatalogo nocatalogo ncatalogo',
  associatedMedia: 'photo image filename filepath foto archivo',
  eventID: 'evento idevento',
  parentEventID: '',
  locationID:
    'station estacion estacao sitio site stationid siteid idestacion camera cameraid camara trap trapid trampa transect transecto',
  deploymentID: '',
  organismID: '',
  locality: 'localidad lugar',
  verbatimLocality: '',
  habitat: '',
  occurrenceRemarks: 'remarks notes note comments observaciones notas comentarios observacoes',
};
export const normal = (s: string) =>
  s
    .normalize('NFD')
    // A unit in brackets describes the column. It is not part of its name.
    .replace(/\s*[([][^)\]]*[)\]]\s*$/, '')
    .replace(/^.*[/:#]|[\s_.°º]|\p{M}/gu, '')
    .toLowerCase();
const names = new Map<string, string>();
for (const [key, list] of Object.entries(aliases))
  for (const name of [normal(key), ...list.split(' ').filter(Boolean)]) names.set(name, key);
for (const key of 'coreid year month day startDayOfYear endDayOfYear informationWithheld dataGeneralizations verbatimEventDate minimumElevationInMeters maximumElevationInMeters verbatimElevation mediaID fileName filePath eventEnd'.split(
  ' ',
))
  if (!names.has(normal(key))) names.set(normal(key), key);
const words = (header: string) =>
  header
    .replace(/ \(\d+\)$/, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
const latitudeWord = /^(?:lat|latitude|latitud)$/;
/**
 * Does this heading name one half of a position, and does the cell look like it?
 * Museums keep the field reading beside the blurred one under many names, often
 * in metres. The heading decides, wherever the column sits. The number is only
 * asked whether it has the size of a coordinate, never whether it agrees.
 */
export function holdsPosition(table: Table, i: number, text: string) {
  const header = required(table.headers[i]),
    list = words(header),
    joined = list.join('');
  if (
    list.some((w) =>
      /^(?:uncertainty|precision|accuracy|error|incertidumbre|exactitud|bbox|pixel|pixels|image|datum)$/.test(
        w,
      ),
    )
  )
    return false;
  const plain = digits(text).trim();
  // 601 865,40 and 601,865.40 are both six digits of metres.
  const bare = /^\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d+)?$/.test(plain)
    ? plain.replace(/[.,\s](?=\d{3}(?!\d))/g, '')
    : plain;
  const metric = /^\d{4,8}(?:[.,]\d+)?\s*(?:m\.?)?\s*[a-z]?$/i.test(bare);
  const angle = Number.isFinite(axis(plain)) && Math.abs(axis(plain)) <= 180;
  const latitude = list.some((w) => latitudeWord.test(w)),
    // "long" also measures tails. It needs a latitude beside it.
    longitude =
      list.some((w) => /^(?:lon|lng|longitude|longitud)$/.test(w)) ||
      (list.includes('long') &&
        table.headers.some(
          (h, j) =>
            j !== i && table.keys[j] !== 'decimalLatitude' && words(h).some((w) => latitudeWord.test(w)),
        ));
  if (
    latitude ||
    longitude ||
    /^(?:verbatim|original|private|exact|true|gps|raw|decimal)*(?:lat|lon|lng|long)(?:itude|itud)?(?:deg|dec|min|sec|dd|dms|gps|wgs|real|exacta?|original)*$/.test(
      joined,
    )
  )
    return angle || metric || /\d/.test(plain);
  if (
    /(?:easting|northing)|^(?:este|norte|leste)|^utm(?:x|y|e|n|este|norte)?$/.test(joined) ||
    list.includes('utm')
  )
    return metric;
  if (
    /^(?:x|y)$|^(?:coord|coords|coordenada|coordinate|point|punto|pos|gps|geo)(?:x|y|[nsewo]|este|norte)$|^(?:x|y)(?:coord|coordenada|coordinate|gps|utm)$/.test(
      joined,
    )
  )
    return (
      /^\d{5,8}(?:[.,]\d+)?$/.test(bare) ||
      /^\d{1,3}[\s°º:]\s*\d{1,2}(?:[.,]\d+)?/.test(plain) ||
      (/[.,]\d{3,}$/.test(plain) && angle && Math.abs(axis(plain)) > 1)
    );
  return false;
}
/** A second file may lack a column the user chose in the first. */
export type ReadOptions = OpenOptions & { lenient?: boolean };
export type Text = { text: string; encoding: string; bom: boolean; guessed: boolean };
/** Any file as text, with what is needed to write it back in the same bytes. */
export function readText(bytes: Uint8Array, enc?: string): Text {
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
      return {
        text,
        encoding: decoder.encoding,
        bom: decoder.encoding === 'utf-8' && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf,
        guessed: encoding === 'windows-1252' && !enc,
      };
    } catch {
      // Not this encoding. Try the next.
    }
  }
  throw new InputProblem('format');
}
export function decode(bytes: Uint8Array, problems: Problem[], enc?: string) {
  const file = readText(bytes, enc);
  if (file.text.includes('\0')) throw new InputProblem('format');
  if (file.guessed) problems.push({ file: 'input', stops: false, code: 'encoding-guessed' });
  return file;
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
  /** The file began with the UTF-8 mark. Excel needs it to show accents. */
  bom?: boolean;
  meta?: Meta;
  skip: string[][];
};
export function readTable(file: InputFile, problems: Problem[], opts: ReadOptions = {}, meta?: Meta): Table {
  const { text, encoding, bom } = decode(file.bytes, problems, meta?.enc);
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
  const chosen = Object.fromEntries(
    Object.entries(opts.columns ?? {}).filter(([, name]) => !opts.lenient || headers.includes(name)),
  );
  for (const [role, name] of Object.entries(chosen))
    if (!Object.hasOwn(aliases, role) || (name && !headers.includes(name))) throw new InputProblem('option');
  const seen = new Map<string, number>();
  headers.forEach((raw, i) => {
    const h = raw.trim() || `column ${i + 1}`,
      n = (seen.get(h) ?? 0) + 1;
    seen.set(h, n);
    headers[i] = n === 1 ? h : `${h} (${n})`;
  });
  // The standard name wins over an everyday one, whichever comes first in the
  // file. X and Y rank last: beside a latitude they usually hold metres.
  const best = new Map<string, { i: number; rank: number }>();
  headers.forEach((h, i) => {
    const role = Object.entries(chosen).find(([, v]) => v === h)?.[0],
      n = normal(h),
      auto = names.get(n),
      key = role ?? (auto && !Object.hasOwn(chosen, auto) ? auto : undefined);
    if (!key) return;
    const rank = role ? -1 : n === normal(key) ? 0 : /^[xy]$/.test(n) ? 2 : 1;
    if (rank < (best.get(key)?.rank ?? Infinity)) best.set(key, { i, rank });
  });
  const taken = new Map([...best].map(([key, { i }]) => [i, key]));
  const keys = headers.map((_, i) => taken.get(i) ?? `field${i + 1}`);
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
  return { name: file.name, sep, headers, keys, rows, encoding, bom, meta, skip };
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
  return writeText(t.name, csv(rows, t.sep, t.meta?.quote, t.meta?.line), t);
}
export function writeText(
  name: string,
  text: string,
  as: Pick<Text, 'encoding'> & { bom?: boolean },
): InputFile {
  if (as.encoding.startsWith('utf-16')) {
    const le = as.encoding.endsWith('le'),
      bytes = new Uint8Array(text.length * 2 + 2),
      view = new DataView(bytes.buffer);
    view.setUint16(0, 65279, le);
    for (let i = 0; i < text.length; i++) view.setUint16(i * 2 + 2, text.charCodeAt(i), le);
    return { name, bytes };
  }
  if (as.encoding === 'windows-1252') {
    const map = new TextDecoder(as.encoding).decode(Uint8Array.from({ length: 256 }, (_, i) => i));
    return {
      name,
      bytes: Uint8Array.from(text, (c) => {
        const i = map.indexOf(c);
        return i < 0 ? 63 : i;
      }),
    };
  }
  return fileOf(name, as.bom ? `\ufeff${text}` : text);
}
