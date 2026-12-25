import {
  type CheckOptions,
  type ColumnRole,
  type InputFile,
  InputProblem,
  type OpenOptions,
  type Original,
  type Problem,
  type Survey,
} from '../../types.ts';
import { axis, digits, scan } from '../coordinates.ts';
import { between, diagonal, levels, type Point } from '../geo.ts';
import { required } from '../required.ts';
import { base, metadata, unpack, validate } from './archive.ts';
import { order, type Stamp, stamp } from './date.ts';
import { jpeg } from './jpeg.ts';
import { aliases, decode, type ReadOptions, readTable, type Table } from './table.ts';
import { absent, type Comma, doubtful, metres } from './values.ts';
export interface Row {
  line: number;
  cells: string[];
  p: Point | null;
  u: number;
  precision: number;
  side: number;
  date: Stamp;
  species: string;
  marked: boolean;
  /** Date or time text that nobody here could read. */
  unread: boolean;
}
export interface State {
  main: Table;
  tables: Table[];
  rows: Row[];
  files: InputFile[];
  pictures: Map<string, ReturnType<typeof jpeg>>;
  zip: boolean;
  extra: number;
  opts: OpenOptions;
}
const data = new WeakMap<Survey, State>();
export const state = (s: Survey) => {
  const f = data.get(s);
  if (!f) throw new InputProblem('option');
  return f;
};
export const get = (t: Table, r: string[], k: string) => r[t.keys.indexOf(k)]?.trim() ?? '';
export const usable = (s: string) => (absent(s) ? '' : s);
export const label = (s: string) =>
  scan(s).length || /\d{4,}|[<>@\r\n]|^\s*[+\-=]|\d+[.,]\d{2,}/.test(digits(s)) ? '[field]' : s.slice(0, 160);
export function width(s: string) {
  const parts = digits(s).match(/\d+(?:[.,]\d+)?/g) ?? [];
  const places = parts.at(-1)?.split(/[.,]/)[1]?.length ?? 0;
  return 10 ** -places / 60 ** Math.max(0, parts.length - 1);
}
const spread = 'coordinateUncertaintyInMeters';
/** "Incertidumbre (km)" states its unit in the heading. */
export const kilometres = (t: Table) => /\bkm\b/i.test(t.headers[t.keys.indexOf(spread)] ?? '');
/** What a comma or point before three digits means here. Nobody is unsure of a place by thousands of kilometres. */
export const reading = (t: Table, comma?: Comma) => (kilometres(t) ? 'decimal' : comma);
/** The stated uncertainty in metres. */
export const stated = (t: Table, r: string[], comma?: Comma) =>
  metres(get(t, r, spread), reading(t, comma), kilometres(t) ? 1000 : 1);
export function openSurvey(input: readonly InputFile[], opts: ReadOptions = {}): Survey {
  if (!input.length) throw new InputProblem('empty');
  const zipped = input.length === 1 && /\.zip$/i.test(required(input[0]).name);
  if (!input.every((f) => f.name && f.bytes instanceof Uint8Array)) throw new InputProblem('format');
  const files = zipped
    ? unpack(required(input[0]))
    : input.map((f) => ({ name: f.name, bytes: new Uint8Array(f.bytes) }));
  if (!files.length) throw new InputProblem('empty');
  const problems: Problem[] = [],
    pictures: State['pictures'] = new Map(),
    tables: Table[] = [];
  const by = new Map<string, InputFile>();
  let extra = 0,
    size = 0;
  for (const file of files) {
    validate(file.name);
    const n = base(file.name);
    if (by.has(n)) throw new InputProblem('one');
    by.set(n, file);
    if (/\.jpe?g$/.test(n)) {
      if (pictures.size >= 5000) throw new InputProblem('size');
      const pic = jpeg(file.bytes);
      pictures.set(n, pic);
      if (pic.unreadable) problems.push({ code: 'jpeg', stops: false, file: 'JPEG' });
    } else if (/\.(png|heic|webp|mov|mp4|avi)$/.test(n)) extra++;
    else {
      size += file.bytes.length;
      if (size > 300000000) throw new InputProblem('size');
    }
  }
  const find = (s: string) => {
    const f = by.get(base(s));
    if (!f) throw new InputProblem('package');
    return f;
  };
  const meta = by.get('meta.xml'),
    pkg = by.get('datapackage.json');
  const kind = meta
    ? 'darwin-core-archive'
    : pkg
      ? 'camera-trap-package'
      : pictures.size === files.length
        ? 'photographs'
        : 'table';
  if (meta && pkg) throw new InputProblem('one');
  if (meta) {
    for (const m of metadata(decode(meta.bytes, problems).text))
      tables.push(readTable(find(m.path), problems, opts, m));
  } else if (pkg) {
    try {
      const resources = JSON.parse(decode(pkg.bytes, problems).text).resources as {
        name: string;
        path: string;
      }[];
      for (const k of ['observations', 'deployments', 'media'])
        tables.push(
          readTable(
            find(required(resources.find((r) => r.name === k)).path),
            problems,
            k === 'observations' ? opts : {},
          ),
        );
    } catch {
      throw new InputProblem('package');
    }
  } else if (kind === 'table') {
    const raw = files.filter(
      (f) => !pictures.has(base(f.name)) && !/\.(png|heic|webp|mov|mp4|avi)$/i.test(f.name),
    );
    if (raw.length > 1) throw new InputProblem('one');
    if (!raw[0] || !/\.(csv|tsv|txt|psv|tab|dat)$/i.test(raw[0].name)) throw new InputProblem('format');
    tables.push(readTable(raw[0], problems, opts));
  }
  if (files.some((f) => /\.(csv|tsv|zip)$/i.test(f.name) && !tables.some((t) => t.name === f.name)))
    throw new InputProblem('one');
  const main: Table = tables[0] ?? {
    name: 'photos',
    sep: ',',
    headers: [],
    keys: [],
    rows: [],
    encoding: 'utf-8',
    skip: [],
  };
  const deps = new Map<string, string[]>();
  if (pkg) for (const r of required(tables[1]).rows) deps.set(get(required(tables[1]), r, 'deploymentID'), r);
  const dates = main.rows.map((r) => get(main, r, 'eventDate')),
    dated = dates.filter((d) => !absent(d));
  const choice = order(dates, opts.dateOrder),
    utc = dated.length > 0 && dated.every((d) => /(Z|[+-]\d\d:?\d\d)$/.test(d));
  if (!utc && dates.some((d) => /\d:\d/.test(d)))
    problems.push({ code: 'clock', stops: false, file: 'input' });
  // Say each thing once, with every row it applies to.
  const noted = new Map<Problem['code'], number[]>();
  const place = pkg ? required(tables[1]) : main,
    spreadName = label(place.headers[place.keys.indexOf(spread)] ?? spread);
  const unsure = doubtful(
    place.rows.map((r) => get(place, r, spread)),
    place.rows.slice(0, 200).map((r) => get(place, r, 'decimalLatitude')),
  );
  if (unsure.length && !reading(place, opts.comma))
    throw new InputProblem(
      'comma',
      unsure.map((i) => i + 2),
      spreadName,
    );
  const firstLine = problems.some((p) => p.code === 'second-header') ? 3 : 2;
  let swaps = 0;
  const counts = new Map<string, { name: string; rows: number; alreadyMarked: number }>();
  const rows = main.rows.map((cells, i): Row => {
    const line = i + firstLine,
      v = (k: string) => get(main, cells, k),
      warn = (code: Problem['code']) => {
        const lines = noted.get(code) ?? [];
        lines.push(line);
        noted.set(code, lines);
      };
    if (!(i % 5000)) opts.onProgress?.('read', i, main.rows.length);
    const pos = place,
      record = pkg ? deps.get(v('deploymentID')) : cells;
    if (!record) throw new InputProblem('package', [line]);
    const a = get(pos, record, 'decimalLatitude'),
      b = get(pos, record, 'decimalLongitude'),
      lat = axis(a),
      lon = axis(b);
    const p: Point | null = Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) ? [lat, lon] : null;
    if (!p && !(absent(a) && absent(b))) {
      warn('position');
      if (Math.abs(lat) > 90 && Math.abs(lat) <= 180 && Math.abs(lon) <= 90) swaps++;
    }
    const given = stated(pos, record, opts.comma),
      u = given ?? 0;
    if (given === null) warn('uncertainty-unread');
    const mark = v('dataGeneralizations'),
      marked = Boolean(mark || v('informationWithheld')),
      // Use a common scale. A latitude-specific distance can disclose latitude.
      precision = p ? diagonal(0, Math.min(width(a), width(b))) : 0;
    const named = /(\d+(?:\.\d+)?)\s*(°|deg|km|m\b)/i.exec(mark);
    const side = u
      ? (u * Math.SQRT2) / 111320
      : named
        ? +required(named[1]) * (named[2] === 'km' ? 1 / 111.32 : named[2] === 'm' ? 1 / 111320 : 1)
        : p
          ? Math.min(width(a), width(b))
          : 0;
    const rawName = v('scientificName');
    const species = counts.has(rawName) ? rawName : label(rawName);
    if (species) {
      const count = counts.get(species) ?? { name: species, rows: 0, alreadyMarked: 0 };
      count.rows++;
      if (marked) count.alreadyMarked++;
      counts.set(species, count);
    }
    const parts = [v('year'), v('month'), v('day')]
      .filter(Boolean)
      .map((x) => x.padStart(2, '0'))
      .join('-');
    const raw = dates[i] || parts,
      time = v('eventTime');
    let date = stamp(raw, choice, utc, time);
    const text = v('verbatimEventDate'),
      verb = stamp(text, choice, utc);
    // Free text beside a full date usually repeats it. Beside a month or a
    // blank it may hold the day we could not read.
    const unread =
      !!date.unread ||
      (!!verb.unread && /\d/.test(digits(text)) && !['instant', 'day'].includes(date.precision));
    if (unread) warn('date');
    if (parts && dates[i] && date.iso && !date.iso.startsWith(parts)) warn('date-contradiction');
    if (verb.iso.length > date.iso.length || verb.precision === 'instant') date = verb;
    return { line, cells, p, u, precision, side, date, species, marked, unread };
  });
  for (const [code, lines] of noted)
    problems.push({
      file: 'input',
      code,
      stops: false,
      rows: lines,
      ...(code === 'uncertainty-unread' ? { column: spreadName } : {}),
    });
  if (swaps > rows.length / 2) throw new InputProblem('swapped');
  const survey: Survey = {
    kind,
    rows: rows.length,
    photographs: pictures.size,
    species: [...counts.values()],
    columns: main.headers.map((h, i) => ({
      table: 'records',
      name: label(h),
      role: Object.hasOwn(aliases, required(main.keys[i])) ? (main.keys[i] as ColumnRole) : null,
    })),
    problems,
  };
  data.set(survey, {
    main,
    rows,
    files,
    pictures,
    tables,
    zip: zipped,
    extra,
    opts: { dateOrder: choice, columns: opts.columns, comma: opts.comma },
  });
  return survey;
}
export function chosen(f: State, o: CheckOptions) {
  const names = o.sensitive === 'all' ? null : o.sensitive.map((s) => s.trim().toLowerCase());
  const found = new Set<string>();
  const hidden = f.rows.filter((r) => {
    if (!names) return true;
    const s = r.species.toLowerCase();
    let ok = false;
    for (const n of names)
      if (n && (s === n || s.startsWith(`${n} `))) {
        found.add(n);
        ok = true;
      }
    return ok;
  });
  return { names, found, hidden };
}
export function selection(f: State, o: CheckOptions) {
  const { names, found, hidden } = chosen(f, o);
  if (names && (!names.length || names.some((n) => !found.has(n)))) throw new InputProblem('selection');
  const side = hidden.reduce((m, r) => (r.side >= 0.001 ? Math.max(m, r.side) : m), 0) || 0.1;
  const level =
    o.level ?? levels.reduce((a, b) => (Math.abs(Math.log(a / side)) < Math.abs(Math.log(b / side)) ? a : b));
  if (!levels.includes(level)) throw new InputProblem('option');
  return { hidden, level };
}
const originals = new WeakMap<Original, { survey: Survey; points: Map<Row, Point>; column: string }>();
/** Open a second file with the choices already made for the first: its columns, date order and decimal mark. */
export function openRelated(files: readonly InputFile[], survey: Survey): Survey {
  const { opts } = state(survey);
  // Dates decide nothing about where the second file puts a row, so an
  // ambiguous order there is not worth another question.
  const options: ReadOptions = {
    ...opts,
    dateOrder: opts.dateOrder ?? 'dmy',
    comma: opts.comma ?? 'thousands',
    lenient: true,
  };
  try {
    return openSurvey(files, options);
  } catch (e) {
    if (!(e instanceof InputProblem) || e.problem.code !== 'mixed-order') throw e;
    return openSurvey(files, { ...options, columns: { ...opts.columns, eventDate: '' } });
  }
}
export function openOriginal(
  files: readonly InputFile[],
  survey: Survey,
  options?: { idColumn?: string },
): Original {
  const f = state(survey),
    other = state(openRelated(files, survey));
  function index(t: State, i: number) {
    const map = new Map<string, Row | null>();
    for (const r of t.rows) {
      const k = usable(r.cells[i]?.trim() ?? '');
      if (k) map.set(k, map.has(k) ? null : r);
    }
    return map;
  }
  let points = new Map<Row, Point>(),
    column = '';
  // Museums number specimens where trackers number occurrences. Use whichever
  // identifier pairs more rows.
  for (const role of options?.idColumn ? [options.idColumn] : ['occurrenceID', 'catalogNumber']) {
    const at = (t: State) => (options?.idColumn ? t.main.headers : t.main.keys).indexOf(role);
    if (at(f) < 0) continue;
    column ||= label(required(f.main.headers[at(f)]));
    if (at(other) < 0) continue;
    const src = index(other, at(other)),
      found = new Map<Row, Point>();
    for (const [id, r] of index(f, at(f))) {
      const p = src.get(id)?.p;
      if (r && p) found.set(r, p);
    }
    if (found.size > points.size) {
      points = found;
      column = label(required(f.main.headers[at(f)]));
    }
  }
  if (points.size < 10) throw new InputProblem('original', undefined, column);
  const result = { matched: points.size, unmatched: f.rows.length - points.size };
  originals.set(result, { survey, points, column });
  return result;
}
export function verified(s: Survey, o: Original, hidden: Row[]) {
  const d = originals.get(o);
  if (d?.survey !== s) throw new InputProblem('original');
  const refuse = () => new InputProblem('original', undefined, d.column);
  const set = new Set(hidden);
  let open = 0,
    agree = 0;
  for (const [r, p] of d.points) {
    if (!r.p) continue;
    const distance = between(r.p, p),
      u = r.u || r.precision;
    if (set.has(r)) {
      if (distance > 1.5 * u) throw refuse();
    } else {
      open++;
      if (distance <= u) agree++;
    }
  }
  if (open < 10 || agree < 0.95 * open) throw refuse();
  return d.points;
}
