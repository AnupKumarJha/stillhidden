import { digits, scan } from './coordinates.ts';
import { between, diagonal, overlap, type Point, typical } from './geo.ts';
import type { Evidence } from './links.ts';
import { offset } from './locality.ts';
import { group } from './neighbourhood.ts';
import { base } from './read/archive.ts';
import type { Row, State } from './read/survey.ts';
import { get, usable, width } from './read/survey.ts';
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
function repeated(rows: Row[], side: number) {
  const pts = [
    ...new Map(
      rows.filter((r): r is Row & { p: Point } => r.p !== null).map((r) => [r.p.join('/'), r]),
    ).values(),
  ];
  const n = pts.length;
  if (n < 2) return;
  if (
    n >= 6 &&
    [1, 0.5, 0.25, 0.2, 0.1, 0.05, 0.01].some(
      (c) => new Set(pts.map((r) => r.p.map((x) => Math.floor(x / c)).join('/'))).size === 1,
    )
  )
    return;
  const p: Point = [0, 0];
  for (const r of pts) {
    p[0] += r.p[0] / n;
    p[1] += r.p[1] / n;
  }
  const variance = pts.reduce((v, r) => v + between(r.p, p) ** 2, 0) / (2 * (n - 1));
  const w = Math.sqrt((2 * Math.log(2) * variance) / n);
  const region = overlap(pts.map((r) => ({ p: r.p, r: r.u, side: r.u ? 0 : r.side || side })));
  if (region && region.half < w) return { p: region.centre, w: region.half, nine: region.nine };
  return { p, w, nine: Math.sqrt((2 * Math.log(10) * variance) / n) };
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
  const bounds: [number, number, number, number] = [90, -90, 180, -180];
  for (const j of open) {
    const [a, b] = required(j.p);
    bounds[0] = Math.min(bounds[0], a);
    bounds[1] = Math.max(bounds[1], a);
    bounds[2] = Math.min(bounds[2], b);
    bounds[3] = Math.max(bounds[3], b);
  }
  const media = f.tables[2],
    cam = !!media && !media.meta;
  const mediaEvents = cam ? group(media.rows, (r) => get(media, r, 'eventID')) : null;
  const mediaIDs = cam ? group(media.rows, (r) => get(media, r, 'mediaID')) : null;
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
      } else if (r.p && before.p && between(r.p, before.p) > 1) {
        const result = repeated([r, before], level);
        if (result)
          out.push({
            row: r,
            d: 7,
            reason: 'overlap',
            keys: coords,
            fix: 'reuse',
            severity: 'leak',
            ...result,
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
      if (!coords.includes(key) && /[\d०-९٠-٩۰-۹]/.test(text)) {
        for (const hit of scan(text)) {
          const p: Point = [hit.lat, hit.lon],
            d = r.p ? between(p, r.p) : Infinity;
          if (
            r.p
              ? d > 0.01 && d <= 1.25 * (r.u || diagonal(r.p[0], Math.max(level, r.side)) / 2)
              : !open.length ||
                (p[0] >= bounds[0] - 1 &&
                  p[0] <= bounds[1] + 1 &&
                  p[1] >= bounds[2] - 1 &&
                  p[1] <= bounds[3] + 1)
          ) {
            add(1, 'written', [key], 'redact', diagonal(p[0], hit.half), p);
            break;
          }
        }
        const loc = offset(digits(text));
        if (loc) add(6, 'offset', [key], 'cut', loc.half, undefined, loc.half <= 0.5 * g ? 'leak' : 'look');
      }
      if (/\/\/\/\w+\.\w+\.\w+/.test(text)) add(1, 'words', [key], 'review', undefined, undefined, 'look');
    }
    const elev = val(r, 'minimumElevationInMeters');
    if (
      (elev && elev === val(r, 'maximumElevationInMeters')) ||
      /^[^\d]*\d+(?:\.\d+)?[^\d]*$/.test(val(r, 'verbatimElevation'))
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
      const result = repeated(list, level);
      if (result)
        for (const row of list)
          out.push({
            row,
            d: 3,
            reason: 'repeat',
            keys: [key],
            fix: 'reuse',
            severity: 'leak',
            count: list.length - 1,
            ...result,
          });
    }
  }
  for (const [name, pic] of f.pictures) {
    const hit = scan(name)[0],
      p = pic.point ?? (hit ? ([hit.lat, hit.lon] as Point) : undefined);
    if (!p) continue;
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
        w: pic.error ?? diagonal(p[0], hit?.half ?? 0.00005),
        basis: 'written',
      });
  }
  for (const file of f.files) {
    if (f.pictures.has(base(file.name)) && !scan(file.name.split('/').slice(0, -1).join(' ')).length)
      continue;
    const extra = !f.tables.some((t) => t.name === file.name);
    const content = extra && /\.(txt|json|xml)$/i.test(file.name) ? new TextDecoder().decode(file.bytes) : '';
    if (file.name.split('/').some((part) => scan(part).length) || (content && scan(content).length))
      out.push({ row: null, d: 1, keys: ['metadata'], reason: 'written', fix: 'redact', severity: 'leak' });
  }
  for (const t of f.tables.slice(1)) {
    const ids = new Map(hidden.map((r) => [val(r, cam ? 'deploymentID' : 'occurrenceID'), r]));
    for (const cells of t.rows) {
      const row = ids.get(get(t, cells, cam ? 'deploymentID' : 'coreid'));
      if (!row) continue;
      for (const text of cells)
        if (scan(text).length)
          out.push({ row, d: 1, keys: ['extension'], reason: 'written', fix: 'redact', severity: 'leak' });
    }
  }
  return [...all].filter((n) => !f.pictures.has(n)).length;
}
