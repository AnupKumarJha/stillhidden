import { InputProblem, type Level } from '../types.ts';
import { axis, digits, geographicKey, scan } from './coordinates.ts';
import { toSquare } from './geo.ts';
import { base } from './read/archive.ts';
import { get, kilometres, type Row, reading, type State, stated } from './read/survey.ts';
import { readText, serialize, type Table, writeText } from './read/table.ts';
import type { Comma } from './read/values.ts';

const revealingPath = (name: string) => name.split('/').some((part) => scan(part).length);
type Mark = '.' | ',';
const latitude = 'decimalLatitude',
  longitude = 'decimalLongitude',
  spread = 'coordinateUncertaintyInMeters',
  heights = ['minimumElevationInMeters', 'maximumElevationInMeters', 'verbatimElevation'];
/** The decimal mark in one cell. "1.500" is no evidence: it may be fifteen hundred. */
function markOf(k: string, cell: string, comma?: Comma): Mark | undefined {
  const m = /\d+([.,])\d+(?![\d.,])/.exec(digits(cell));
  if (!m) return;
  const grouped = !/^decimal/.test(k) && comma !== 'decimal' && /^[1-9]\d{0,2}[.,]\d{3}$/.test(m[0]);
  return grouped ? undefined : (m[1] as Mark);
}
/** The mark most cells of each column use. A column of whole numbers follows the coordinates beside it. */
function remember(t: Table, comma?: Comma) {
  const usual = new Map<string, Mark>();
  for (const k of [latitude, longitude, spread, ...heights]) {
    const i = t.keys.indexOf(k);
    let commas = 0;
    if (i >= 0)
      for (const r of t.rows) {
        const mark = markOf(k, r[i] ?? '', comma);
        if (mark) commas += mark === ',' ? 1 : -1;
      }
    if (commas) usual.set(k, commas > 0 ? ',' : '.');
  }
  const file = usual.get(latitude) ?? usual.get(longitude) ?? usual.get(spread) ?? '.';
  return (k: string, cell: string) => markOf(k, cell, comma) ?? usual.get(k) ?? file;
}
/** A table being repaired. It remembers how numbers were written before the first edit. */
export type Draft = Table & { mark: (k: string, cell: string) => Mark };
export const clone = (t: Table, comma?: Comma): Draft => ({
  ...t,
  mark: remember(t, reading(t, comma)),
  headers: [...t.headers],
  keys: [...t.keys],
  rows: t.rows.map((r) => r.slice()),
});
export const set = (t: Table, r: string[], k: string, v: string) => {
  let i = t.keys.indexOf(k);
  if (i < 0) {
    if (
      t.meta ||
      !['coordinateUncertaintyInMeters', 'informationWithheld', 'dataGeneralizations'].includes(k)
    )
      return;
    i = t.keys.length;
    t.keys.push(k);
    t.headers.push(k);
    for (const row of t.rows) row.push('');
  }
  r[i] = v;
};
/** Write a number with the decimal mark that stood in the cell, or else the one its column uses. */
const setNumber = (t: Draft, r: string[], k: string, v: string) =>
  set(t, r, k, /^[+-]?\d+[.,]\d+$/.test(v) ? v.replace(/[.,]/, t.mark(k, get(t, r, k))) : v);
export function setPlace(t: Draft, r: string[], lat: string, lon: string) {
  setNumber(t, r, latitude, lat);
  setNumber(t, r, longitude, lon);
}
/** Write metres in the unit the column uses, over whatever stood there. */
export const setUncertainty = (t: Draft, r: string[], m: number) =>
  setNumber(t, r, spread, String(kilometres(t) ? Math.ceil(m) / 1000 : m));
/** Heights to the nearest 500 m, however the thousands and decimals were written. */
export const roundHeights = (t: Draft, k: string, v: string) =>
  v.replace(/-?\d+(?:[.,]\d+)*/g, (n) => {
    const group = t.mark(k, '') === ',' ? '.' : ',';
    const grouped = new RegExp(`^-?\\d{1,3}(?:\\${group}\\d{3})+(?!\\d)`).test(n);
    const height = Number((grouped ? n.replaceAll(group, '') : n).replace(',', '.'));
    return Number.isFinite(height) ? String(Math.round(height / 500) * 500) : '';
  });
export function grid(t: Draft, r: string[], level: Level, comma?: Comma) {
  const a = axis(get(t, r, 'decimalLatitude')),
    b = axis(get(t, r, 'decimalLongitude'));
  if (!Number.isFinite(a + b) || !(a || b)) return false;
  const sq = toSquare(a, b, level);
  const u = stated(t, r, comma) ?? 0;
  if (u >= sq.uncertainty && a === Number(sq.latitude) && b === Number(sq.longitude)) return false;
  setPlace(t, r, sq.latitude, sq.longitude);
  setUncertainty(t, r, sq.uncertainty + Math.ceil(u));
  return true;
}
/** Take station names out of a sentence. An identifier or file name that carries one goes entirely. */
export function withoutNames(s: string, names: readonly string[]) {
  if (!/\s/.test(s.trim())) return '[withheld]';
  return [...names]
    .sort((a, b) => b.length - a.length)
    .reduce((text, name) => text.replaceAll(name, '[withheld]'), s);
}
export function redact(s: string) {
  // Normalisation preserves one UTF-16 unit per input character. Use the
  // original spans so the surrounding language survives unchanged.
  const normal = digits(s).replaceAll('_', ' ');
  let out = s;
  for (const hit of scan(s)) {
    const start = normal.indexOf(hit.text);
    if (start < 0) return '[position withheld]';
    out = out.replaceAll(s.slice(start, start + hit.text.length), '[position withheld]');
  }
  return scan(out).length ? '[position withheld]' : out;
}
export function camera(tables: Draft[], hidden: Row[], drop: boolean, level: Level, comma?: Comma) {
  const [t, d, m] = tables as [Draft, Draft, Draft];
  const dep = new Set(hidden.map((r) => get(t, r.cells, 'deploymentID')));
  if (drop) {
    const ids = new Set(t.rows.map((r) => get(t, r, 'mediaID')).filter(Boolean)),
      events = new Set(t.rows.map((r) => get(t, r, 'eventID')).filter(Boolean));
    m.rows = m.rows.filter((r) => ids.has(get(m, r, 'mediaID')) || events.has(get(m, r, 'eventID')));
    const used = new Set(t.rows.map((r) => get(t, r, 'deploymentID')));
    d.rows = d.rows.filter((r) => used.has(get(d, r, 'deploymentID')));
  } else {
    for (const table of tables)
      for (const r of table.rows)
        if (dep.has(get(table, r, 'deploymentID'))) {
          if (table === d) {
            grid(table, r, level, comma);
            set(table, r, 'locationID', '[withheld]');
          }
          table.headers.forEach((k, i) => {
            if (
              /^(locationName|deploymentStart|deploymentEnd|timestamp|eventStart|eventEnd|exifData)$/i.test(k)
            )
              r[i] = '';
          });
        }
  }
  return new Set(m.rows.map((r) => base(get(m, r, 'associatedMedia'))));
}
/**
 * Extension tables list the same records again. They take the new identifiers, and the rows of the records that moved
 * go to the end in the new order, or they would still show where each one stood.
 */
export function carry(tables: Table[], keys: ReadonlyMap<string, string>, moved: readonly string[]) {
  const place = new Map(moved.map((id, i) => [id, i + 1]));
  for (const t of tables.slice(1)) {
    if (!t.meta) continue;
    for (const row of t.rows) {
      const id = get(t, row, 'coreid');
      set(t, row, 'coreid', keys.get(id) ?? id);
    }
    const at = (row: string[]) => place.get(get(t, row, 'coreid')) ?? 0;
    t.rows.sort((a, b) => at(a) - at(b));
  }
}
export function reduce(t: Table, c: string[], r: Row) {
  const d = r.date,
    rec = get(t, c, 'recordedBy');
  if (d.precision !== 'instant' && rec && rec !== '[withheld]') {
    set(t, c, 'recordedBy', '[withheld]');
    return;
  }
  const iso = d.iso.slice(0, { instant: 10, day: 7, month: 4, year: 0, withheld: 0 }[d.precision]);
  for (const k of ['eventTime', 'startDayOfYear', 'endDayOfYear', 'eventEnd']) set(t, c, k, '');
  for (const k of ['eventDate', 'verbatimEventDate']) if (get(t, c, k)) set(t, c, k, iso);
  for (const [i, k] of ['year', 'month', 'day'].entries()) set(t, c, k, iso.split('-')[i] ?? '');
}

function redactJsonValue(v: unknown): unknown {
  if (typeof v === 'string') return redact(v);
  if (Array.isArray(v)) {
    if (v.length >= 2 && v.every((x) => typeof x === 'number') && scan(v.join(', ')).length)
      return '[position withheld]';
    return v.map(redactJsonValue);
  }
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) {
      if (geographicKey(k)) continue;
      out[k] = redactJsonValue(val);
    }
    return out;
  }
  return v;
}
function redactTextFile(name: string, text: string) {
  if (name.toLowerCase().endsWith('.json')) {
    try {
      const cleaned = JSON.stringify(redactJsonValue(JSON.parse(text)), null, 2);
      if (!scan(cleaned).length) return cleaned;
    } catch {
      // Fall back to plain text redaction if the file is not valid JSON.
    }
  }
  return redact(text);
}
export function writeCopy(
  f: State,
  tables: Table[],
  drop: boolean,
  removed: Set<string>,
  omitted: Set<string>,
  retained: Set<string> | null,
) {
  let cleaned = 0;
  for (const table of tables.slice(1)) {
    if (table.meta) table.rows = table.rows.filter((r) => !removed.has(get(table, r, 'coreid')));
    for (const row of table.rows) for (const [i, v] of row.entries()) if (scan(v).length) row[i] = redact(v);
  }
  for (const table of tables) {
    table.headers = table.headers.map((h, i) => (scan(h).length ? `column ${i + 1}` : h));
    table.skip = table.skip.map((line) => line.map(redact));
  }
  const files = tables
    .map(serialize)
    .map((file) => (revealingPath(file.name) ? { ...file, name: 'survey.csv' } : file));
  for (const file of f.files) {
    if (tables.some((t) => t.name === file.name)) continue;
    const n = base(file.name),
      pic = f.pictures.get(n);
    if (pic) {
      if (drop && (omitted.has(n) || !f.rows.length || (retained && !retained.has(n)))) continue;
      if (!pic.clean) throw new InputProblem('jpeg');
      cleaned++;
      files.push({
        name: revealingPath(file.name) ? `image-${files.length}.jpg` : file.name,
        bytes: pic.clean,
      });
    } else if (/\.(xml|json|txt)$/i.test(n)) {
      const source = readText(file.bytes);
      files.push(
        writeText(
          revealingPath(file.name)
            ? scan(n).length
              ? `metadata-${files.length}.${n.split('.').at(-1)}`
              : n
            : file.name,
          redactTextFile(n, source.text),
          source,
        ),
      );
    }
  }
  return { files, cleaned };
}
