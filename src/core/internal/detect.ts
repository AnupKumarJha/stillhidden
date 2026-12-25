import { axis, digits, hasGeography, scan } from './coordinates.ts';
import { between, diagonal, med, type Point, typical } from './geo.ts';
import type { Evidence } from './links.ts';
import { offset } from './locality.ts';
import { group, precision, thin } from './neighbourhood.ts';
import { base } from './read/archive.ts';
import type { Row, State } from './read/survey.ts';
import { get, usable, width } from './read/survey.ts';
import { holdsPosition, readText } from './read/table.ts';
import { required } from './required.ts';
export const coords = ['decimalLatitude', 'decimalLongitude'];
export function value(f: State, r: Row, k: string) {
  return usable(get(f.main, r.cells, k));
}
export function match(f: State, other: State) {
  const match = new Map<Row, Row>();
  for (const keys of [['occurrenceID'], ['catalogNumber'], ['scientificName', 'eventDate', 'recordNumber']]) {
    const key = (s: State) => (r: Row) => {
      const parts = keys.map((k) => value(s, r, k));
      return parts.every(Boolean) ? JSON.stringify(parts) : '';
    };
    const by = group(other.rows, key(other));
    for (const [id, list] of group(f.rows, key(f))) {
      const rows = by.get(id);
      if (list.length === 1 && rows?.length === 1 && !match.has(required(list[0])))
        match.set(required(list[0]), required(rows[0]));
    }
  }
  return match;
}
const steps = [1, 0.5, 0.25, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001];
/** Points rounded once to a shared grid say nothing about each other. Only a second, different blur does. */
function rounded(pts: Point[], blur: number) {
  const on = (x: number, c: number) => Math.abs(x / c - Math.round(x / c)) < 1e-6;
  return steps.some(
    (c) => c >= 0.6 * blur && [0, c / 2].some((shift) => pts.every((p) => p.every((x) => on(x - shift, c)))),
  );
}
// Detect a repeat without computing a centre or an overlap for an upload.
// Those calculations depend on the candidate points and are confined to the invented demo.
function repeated(all: Row[], blur: number, known: boolean, same: boolean) {
  const sited = thin(
      all.filter((r) => r.p),
      200,
    ),
    reach = (r: Row) => r.u || r.precision,
    // Two blurs of one place must overlap. Farther apart, they are two places.
    meets = (a: Row, b: Row) => between(required(a.p), required(b.p)) <= reach(a) + reach(b);
  const groups = sited.map((a) => sited.filter((b) => meets(a, b)));
  // One occurrence is one place, whatever the circles say.
  const rows = same ? sited : groups.reduce((a, b) => (b.length > a.length ? b : a), []);
  // A shared collector or project is not a place. A named site with one stray
  // row still is.
  if (rows.length < sited.length && !known) return false;
  const pts = rows.map((r) => required(r.p));
  if (rounded(pts, Math.min(blur, med(rows.map((r) => r.side)) || blur))) return false;
  const n = new Set(pts.map((p) => p.join('/'))).size;
  if (n < 2) return false;
  return (
    n < 6 ||
    ![1, 0.5, 0.25, 0.2, 0.1, 0.05, 0.01].some(
      (c) => new Set(pts.map((p) => p.map((x) => Math.floor(x / c)).join('/'))).size === 1,
    )
  );
}
export function inspect(f: State, hidden: Row[], open: Row[], level: number, out: Evidence[], older?: State) {
  for (const table of f.tables) {
    for (const [index, h] of table.headers.entries())
      if (scan(h).length)
        out.push({
          row: null,
          d: 1,
          keys: [`column ${index + 1}`],
          reason: 'written',
          fix: 'redact',
          severity: 'leak',
        });
  }
  const old = older ? match(f, older) : new Map<Row, Row>();
  const val = (r: Row, k: string) => value(f, r, k);
  const pics = new Map<string, Row[]>(),
    all = new Set<string>();
  const media = f.tables[2],
    cam = !!media && !media.meta;
  const mediaEvents = cam ? group(media.rows, (r) => get(media, r, 'eventID')) : null;
  const mediaIDs = cam ? group(media.rows, (r) => get(media, r, 'mediaID')) : null;
  const recorded = med(open.map(precision));
  for (const r of hidden) {
    const g = typical(r.p?.[0] ?? 20, level);
    const add = (
      d: Evidence['d'],
      reason: Evidence['reason'],
      keys: string[],
      fix: Evidence['fix'],
      w?: number,
      p?: Point,
      severity: Evidence['severity'] = 'leak',
    ) => out.push({ row: r, d, reason, keys, fix, w, p, severity, basis: 'written' });
    if (r.p) {
      const u = r.u || r.precision;
      if (u < g / 4)
        add(4, cam ? 'deployment' : 'precision', cam ? ['deploymentID'] : coords, 'grid', u, r.p);
      else if (r.u && r.u < diagonal(r.p[0], level) / 2)
        add(
          4,
          'uncertainty',
          ['coordinateUncertaintyInMeters'],
          'grid',
          Math.ceil(diagonal(r.p[0], level) / 2),
          undefined,
          'look',
        );
      // With the grid suggested by the file, a row nobody blurred agrees with
      // itself. Its neighbours show that it was never made any coarser.
      if (u >= g / 4 && r.side < 0.005 && precision(r) <= recorded) add(4, 'unblurred', coords, 'grid');
      if (!r.u)
        for (const k of coords)
          if (width(val(r, k)) < level / 10 && u >= g / 4) add(4, 'precision', [k], 'grid', u, r.p);
    }
    const before = old.get(r);
    if (older && before) {
      if (before.p && (!r.p || (before.u || before.precision) < (r.u || r.precision) * 0.9)) {
        out.push({
          row: r,
          d: 7,
          reason: 'older',
          keys: coords,
          fix: 'withdraw',
          severity: 'leak',
          public: true,
          p: before.p,
          w: before.u || before.precision,
        });
      } else if (r.p && before.p && (r.p[0] !== before.p[0] || r.p[1] !== before.p[1])) {
        out.push({
          row: r,
          d: 7,
          reason: 'overlap',
          keys: coords,
          fix: 'reuse',
          severity: 'leak',
        });
      }
      const exposed = older.main.keys.filter(
        (k) =>
          /^(eventID|locationID|recordedBy|recordNumber|locality)$/.test(k) &&
          value(older, before, k) &&
          !val(r, k),
      );
      if (
        before.date.iso.length > r.date.iso.length ||
        (before.date.precision === 'instant' && r.date.precision !== 'instant')
      )
        exposed.push('eventDate');
      if (exposed.length)
        out.push({
          row: r,
          d: 7,
          reason: 'older',
          keys: exposed,
          fix: 'withdraw',
          severity: 'leak',
          public: true,
        });
    }
    const names = [val(r, 'associatedMedia')];
    if (cam)
      for (const m of mediaIDs?.get(val(r, 'mediaID')) ?? mediaEvents?.get(val(r, 'eventID')) ?? [])
        names.push(get(media, m, 'associatedMedia'));
    for (const s of names)
      for (const name of s
        .split(/[|;]/)
        .map((x) => base(x.trim()))
        .filter(Boolean)) {
        const list = pics.get(name) ?? [];
        list.push(r);
        pics.set(name, list);
        all.add(name);
      }
    for (const [i, text] of r.cells.entries()) {
      if (!text) continue;
      const key = required(f.main.keys[i]);
      const next = r.cells[i + 1],
        nextKey = f.main.keys[i + 1];
      if (
        next &&
        nextKey &&
        [key, nextKey].every((k) => /^(?:field\d+|occurrenceRemarks)$/.test(k)) &&
        [text, next].every((v) => /^[+-]?\d{1,3}[.,]\d{3,}$/.test(digits(v.trim()))) &&
        Math.min(Math.abs(axis(text)), Math.abs(axis(next))) <= 90 &&
        Math.max(Math.abs(axis(text)), Math.abs(axis(next))) <= 180 &&
        !holdsPosition(f.main, i, text) &&
        !holdsPosition(f.main, i + 1, next)
      )
        add(1, 'written', [key, nextKey], 'cut');
      if (!coords.includes(key) && /[\d०-९٠-٩۰-۹]/.test(text)) {
        // A geographic consistency test doubles as a yes/no probe. A location
        // outside the stated blur can also be the very clue we need to remove.
        if (usable(text) && holdsPosition(f.main, i, text)) add(1, 'written', [key], 'cut');
        else if (scan(text).length) add(1, 'written', [key], 'redact');
        const loc = offset(digits(text));
        if (loc) add(6, 'offset', [key], 'cut', loc.half, undefined, loc.half <= 0.5 * g ? 'leak' : 'look');
      }
      if (/\/\/\/\w+\.\w+\.\w+/.test(text)) add(1, 'words', [key], 'review', undefined, undefined, 'look');
    }
    const elev = val(r, 'minimumElevationInMeters');
    if (
      (elev && elev === val(r, 'maximumElevationInMeters')) ||
      /^[^\d]*\d+(?:[.,]\d+)?[^\d]*$/.test(val(r, 'verbatimElevation'))
    )
      add(
        6,
        'height',
        ['minimumElevationInMeters', 'maximumElevationInMeters', 'verbatimElevation'],
        'round',
        undefined,
        undefined,
        'look',
      );
  }
  for (const key of ['locality', 'verbatimLocality']) {
    const seen = new Set(open.map((r) => val(r, key))),
      n = hidden.filter((r) => val(r, key) && !seen.has(val(r, key))).length;
    if (n)
      out.push({ row: null, d: 6, reason: 'place', keys: [key], fix: 'review', severity: 'look', count: n });
  }
  for (const key of f.main.keys.filter((k) =>
    /^(occurrenceID|organismID|locationID|eventID|deploymentID|locality|field\d+)$/.test(k),
  )) {
    for (const list of group(hidden, (r) => val(r, key)).values()) {
      if (
        list.length < 2 ||
        list.every((r) => /fixed square|fixed grid/i.test(val(r, 'dataGeneralizations')))
      )
        continue;
      if (repeated(list, level, !/^field/.test(key), key === 'occurrenceID'))
        for (const row of list)
          out.push({
            row,
            d: 3,
            reason: 'repeat',
            keys: [key],
            fix: 'reuse',
            severity: 'leak',
            count: list.length - 1,
          });
    }
  }
  for (const [name, pic] of f.pictures) {
    const hit = scan(name)[0],
      p = pic.point ?? (hit && Number.isFinite(hit.lat) ? ([hit.lat, hit.lon] as Point) : undefined);
    if (!p && !hit) continue;
    const rows = pics.get(name),
      loose = !!f.rows.length && !rows;
    for (const row of rows ?? [null])
      out.push({
        row,
        d: 5,
        keys: ['associatedMedia'],
        fix: 'strip',
        reason: loose ? 'unmatched' : 'photo',
        severity: loose ? 'look' : 'leak',
        p,
        w: pic.error,
        basis: 'written',
      });
  }
  for (const file of f.files) {
    if (f.pictures.has(base(file.name)) && !scan(file.name.split('/').slice(0, -1).join(' ')).length)
      continue;
    const extra = !f.tables.some((t) => t.name === file.name);
    const content = extra && /\.(txt|json|xml)$/i.test(file.name) ? readText(file.bytes).text : '';
    if (
      file.name.split('/').some((part) => scan(part).length) ||
      (content && (scan(content).length || (/\.json$/i.test(file.name) && hasGeography(content))))
    )
      out.push({ row: null, d: 1, keys: ['metadata'], reason: 'written', fix: 'redact', severity: 'leak' });
  }
  let linkedText = false;
  for (const t of f.tables.slice(1)) {
    const ids = new Map(hidden.map((r) => [val(r, cam ? 'deploymentID' : 'occurrenceID'), r]));
    for (const cells of t.rows) {
      const row = ids.get(get(t, cells, cam ? 'deploymentID' : 'coreid'));
      if (!row) continue;
      // A Darwin Core extension can be the entire subject of a text check.
      // A deployment ID or a link to a missing image gives us no such evidence.
      if (t.meta && cells.some((v, i) => t.keys[i] !== 'coreid' && v.trim())) linkedText = true;
      for (const text of cells)
        if (scan(text).length)
          out.push({ row, d: 1, keys: ['extension'], reason: 'written', fix: 'redact', severity: 'leak' });
    }
  }
  return {
    linkedText,
    missing: [...all].filter((n) => !f.pictures.has(n)).length,
    matched: hidden.some((r) => old.has(r)),
  };
}
