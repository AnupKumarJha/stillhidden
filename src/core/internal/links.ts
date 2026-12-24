import type { DetectorNumber, Finding, ReasonCode, RepairCode, SelfTest, Severity } from '../types.ts';
import { between, diagonal, med, middle, type Point, pct, typical } from './geo.ts';
import { type Row, type State, usable } from './read/survey.ts';
export type Evidence = {
  row: Row | null;
  d: DetectorNumber;
  reason: ReasonCode;
  keys: string[];
  fix: RepairCode;
  severity: Severity;
  p?: Point;
  w?: number;
  nine?: number;
  count?: number;
  basis?: Finding['basis'];
  public?: boolean;
};
export function group<T>(items: T[], key: (x: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!k) continue;
    let list = map.get(k);
    if (!list) {
      list = [];
      map.set(k, list);
    }
    list.push(item);
  }
  return map;
}
export function thin<T>(a: T[], n: number) {
  return a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor((i * a.length) / n)]!);
}
const fallback = [
  [14, 51, 134],
  [44, 115, 244],
  [112, 265, 553],
  [281, 777, 3028],
  [1106, 4302, 13746],
  [2586, 13894, 45224],
];
const known =
  /^(eventID|parentEventID|locationID|deploymentID|recordNumber|associatedMedia|recordedBy|locality|verbatimLocality)$/;
export const skip =
  /^(decimalLatitude|decimalLongitude|coordinateUncertaintyInMeters|scientificName|eventTime|eventDate|verbatimEventDate|day|month|year|dataGeneralizations|informationWithheld)$/;
type Guess = { helpers: Row[]; gap?: number };
type Trial = { e: number[]; floor: number[]; values: Set<string> };
const centre = (rows: Row[]) => middle(rows.map((r) => r.p!));
const precision = (r: Row) => r.u || Math.max(1, r.precision / 2);
export function links(f: State, hidden: Row[], open: Row[], side: number, out: Evidence[]) {
  let self: SelfTest | null = null;
  const grid = group(open, (r) => Math.floor(r.p![0] / side) + '/' + Math.floor(r.p![1] / side));
  const published = new Set(hidden);
  const cache = new Map<string, Row[]>();
  function region(r: Row) {
    if (!r.p) return open;
    const raw = published.has(r),
      [a, b] = raw ? r.p : (r.p.map((x) => Math.round(x / side) * side) as Point);
    const key = a + '/' + b;
    let found = cache.get(key);
    if (!found) {
      found = [];
      const rad = diagonal(a, side) * 0.5;
      const span = Math.min(180 / side, Math.ceil(1 / Math.cos((a * Math.PI) / 180)));
      if (span > 8 || Math.abs(b) > 180 - side * span)
        found = open.filter((j) => between([a, b], j.p!) <= rad);
      else
        for (let y = -1; y <= 1; y++)
          for (let x = -span; x <= span; x++) {
            const list = grid.get(Math.floor(a / side) + y + '/' + (Math.floor(b / side) + x));
            if (list) for (const j of list) if (between([a, b], j.p!) <= rad) found.push(j);
          }
      if (cache.size > 1200) cache.clear();
      cache.set(key, found);
    }
    return found;
  }
  const floor = new Map<Row, number>(),
    trials = thin(open, 600);
  const base = (r: Row) => typical(r.p?.[0] ?? 20, side);
  function baseline(r: Row) {
    const cached = floor.get(r);
    if (cached !== undefined) return cached;
    const rows = thin(
      region(r).filter((j) => j !== r),
      300,
    );
    const n = rows.length ? between(r.p!, centre(rows)) : base(r);
    floor.set(r, n);
    return n;
  }
  const spreads = new Map<string, { w: number; nine: number; q: number; p: Point }>();
  for (const r of hidden) {
    if (!r.p) {
      floor.set(r, Infinity);
      continue;
    }
    const js = region(r);
    if (js.length < 3) {
      floor.set(r, base(r));
      continue;
    }
    const key = r.p.join('/');
    let stats = spreads.get(key);
    if (!stats) {
      const sample = thin(js, 200),
        p = centre(sample),
        errors = sample.map((j) => between(p, j.p!));
      const min = med(sample.map(precision));
      stats = {
        w: Math.max(1, min, med(errors)),
        nine: Math.max(min, pct(errors, 0.9)),
        q: pct(errors, 0.75),
        p,
      };
      spreads.set(key, stats);
    }
    floor.set(r, Math.min(base(r), stats.w));
    if (stats.w <= 0.5 * base(r) && stats.q <= base(r))
      out.push({
        row: r,
        d: 4,
        reason: 'surroundings',
        keys: [],
        fix: 'grid',
        severity: 'leak',
        count: js.length,
        ...stats,
      });
  }
  const nearby = (r: Row, j: Row) => {
    if (!r.p) return true;
    const c = published.has(r) ? r.p : (r.p.map((x) => Math.round(x / side) * side) as Point);
    return between(c, j.p!) <= diagonal(c[0], side) * 0.625;
  };
  const best = new Map<Row, Evidence>();
  function run(
    reason: ReasonCode,
    keys: string[],
    guess: (r: Row) => Guess | undefined,
    key: (r: Row) => string,
    targets = hidden,
  ) {
    const time = reason === 'time' || reason === 'period',
      bins = new Map<number, Trial>();
    const bin = (n = 0) => (time ? [1, 5, 15, 60, 240] : [1, 3, 10, 100]).filter((x) => n > x).length;
    for (const r of time ? thin(trials, 300) : trials) {
      const g = guess(r);
      if (!g?.helpers.length) continue;
      const k = bin(g.gap),
        t: Trial = bins.get(k) ?? { e: [], floor: [], values: new Set() };
      t.e.push(between(r.p!, centre(g.helpers)));
      t.floor.push(baseline(r));
      t.values.add(key(r));
      bins.set(k, t);
    }
    for (const t of bins.values())
      if (t.e.length >= 30 && t.values.size >= 2) {
        const half = med(t.e);
        if (!self || half < self.half)
          self = { tested: t.e.length, half, nineInTen: pct(t.e, 0.9), family: reason };
      }
    const summaries = new Map(
      [...bins].map(([k, t]) => [
        k,
        {
          ok: t.e.length >= 5 && t.values.size >= 2,
          w: med(t.e),
          q: pct(t.e, 0.75),
          nine: pct(t.e, 0.9),
          base: med(t.floor),
        },
      ]),
    );
    for (const r of targets) {
      const g = guess(r);
      if (!g?.helpers.length) continue;
      const js = g.helpers;
      if ((reason === 'equal' || reason === 'period') && js.length >= 0.9 * region(r).length) continue;
      const k = bin(g.gap),
        t = summaries.get(k),
        other = !t?.ok && reason === 'time' && keys.includes('recordedBy');
      const min = med(js.map(precision)),
        p = centre(js),
        fl = floor.get(r)!;
      let w = t?.w ?? Infinity,
        nine = t?.nine ?? Infinity,
        q = t?.q ?? Infinity;
      if (other) [w, q, nine] = fallback[k] as [number, number, number];
      if (reason === 'equal' && js.length >= 3) {
        const e = js.map((j) => between(p, j.p!));
        w = med(e);
        nine = pct(e, 0.9);
        q = pct(e, 0.75);
      }
      w = Math.max(w, min);
      nine = Math.max(nine, min);
      const strong = (other || (!!t && t.w <= 0.5 * t.base)) && w <= 0.5 * fl && q <= base(r);
      const strict = (time || known.test(keys[0]!)) && w < 0.9 * fl;
      const weak = !t?.ok && !other;
      if (!weak && !strong && !strict) continue;
      if (weak && reason !== 'equal') continue;
      const ev: Evidence = {
        row: r,
        d: 2,
        reason,
        keys,
        fix: time ? 'reduce' : reason === 'row-order' ? 'move' : 'cut',
        severity: weak ? 'look' : strong ? 'leak' : r.date.precision === 'year' && time ? 'look' : 'narrows',
        p,
        count: js.length,
        w: weak ? undefined : w,
        nine: weak ? undefined : nine,
        basis: weak ? 'none' : other ? 'other-surveys' : 'this-file',
      };
      if (time) {
        const prev = best.get(r);
        if (!prev || (ev.w ?? Infinity) < (prev.w ?? Infinity)) best.set(r, ev);
      } else out.push(ev);
    }
  }
  const value = (i: number) => (r: Row) => usable(r.cells[i]?.trim() ?? '');
  for (const [i, name] of f.main.keys.entries()) {
    if (skip.test(name) || /^(genus|family|order|class|kingdom|phylum)$/i.test(f.main.headers[i]!)) continue;
    const key = value(i),
      by = group(open, key);
    if (hidden.some((r) => by.has(key(r))))
      run(
        'equal',
        [name],
        (r) => {
          const list = by.get(key(r));
          if (!list || list.length === open.length) return;
          return { helpers: thin(list, 1500).filter((j) => j !== r && nearby(r, j)) };
        },
        key,
      );
  }
  for (const [i, name] of [...f.main.keys, 'row-order'].entries()) {
    const file = name === 'row-order';
    if (!file && (skip.test(name) || !hidden.some(value(i)))) continue;
    const key = file ? (r: Row) => String(r.line) : value(i);
    const parse = (r: Row) => /^(.*?)(\d{1,12})(\D*)$/.exec(key(r));
    if (!file && thin(open, 100).filter(parse).length < 0.5 * Math.min(100, open.length)) continue;
    const by = new Map<string, [number, Row][]>();
    let total = 0;
    for (const j of open) {
      const m = parse(j);
      if (!m) continue;
      const k = m[1] + '|' + m[3],
        xs = by.get(k) ?? [];
      xs.push([+m[2]!, j]);
      by.set(k, xs);
      total++;
    }
    let distinct = 0;
    for (const list of by.values()) {
      list.sort((a, b) => a[0] - b[0]);
      distinct += new Set(list.map((x) => x[0])).size;
    }
    if (distinct < total * 0.8) continue;
    run(
      file ? 'row-order' : 'order',
      [name],
      (r) => {
        const m = parse(r);
        if (!m) return;
        const xs = by.get(m[1] + '|' + m[3]);
        if (!xs) return;
        const n = +m[2]!,
          idx = lower(xs, (x) => x[0], n);
        if (
          file &&
          (!xs[idx - 1] ||
            n - xs[idx - 1]![0] > 3 ||
            (xs[idx + (xs[idx]?.[1] === r ? 1 : 0)]?.[0] ?? Infinity) - n > 3)
        )
          return;
        const pair = xs
          .slice(Math.max(0, idx - 4), idx + 5)
          .filter((x) => x[1] !== r && nearby(r, x[1]))
          .sort((a, b) => Math.abs(a[0] - n) - Math.abs(b[0] - n))[0];
        if (pair) return { helpers: [pair[1]], gap: Math.abs(pair[0] - n) };
      },
      key,
    );
    if (
      !file &&
      [...by.values()].some(
        (xs) =>
          xs.length >= 5 &&
          xs.at(-1)![0] - xs[0]![0] === xs.length &&
          xs.some(
            ([n], i) =>
              n - (xs[i - 1]?.[0] ?? n) === 2 && !hidden.some((r) => Number(parse(r)?.[2]) === n - 1),
          ),
      )
    )
      out.push({ row: null, d: 2, reason: 'gap', keys: [name], fix: 'review', severity: 'look' });
  }
  for (const rec of [true, false]) {
    const who = rec ? value(f.main.keys.indexOf('recordedBy')) : () => '*';
    const time = (r: Row) => r.date.time;
    const by = group(
      open.filter((j) => Number.isFinite(time(j))),
      who,
    );
    for (const list of by.values()) list.sort((a, b) => time(a) - time(b));
    for (const precision of ['instant', 'day', 'month', 'year'] as const) {
      const targets = hidden.filter((r) => r.date.precision === precision);
      if (!targets.length) continue;
      const instant = precision === 'instant',
        len = { instant: 10, day: 10, month: 7, year: 4 }[precision];
      const key = (r: Row) => who(r) + (instant ? time(r) : r.date.iso.slice(0, len));
      const calendar = instant
        ? null
        : group(
            open.filter((j) => who(j) && j.date.iso),
            key,
          );
      const keys = f.main.keys.filter((k) =>
        /^(eventDate|eventTime|day|month|year|verbatimEventDate)$/.test(k),
      );
      if (rec) keys.push('recordedBy');
      run(
        instant ? 'time' : 'period',
        keys,
        (r) => {
          if (!who(r) || !Number.isFinite(time(r))) return;
          if (calendar)
            return { helpers: thin(calendar.get(key(r)) ?? [], 1500).filter((j) => j !== r && nearby(r, j)) };
          const list = by.get(who(r));
          if (!list) return;
          const i = lower(list, time, time(r));
          let closest: Row | undefined,
            gap = Infinity;
          for (const sign of [-1, 1])
            for (let k = i + (sign === -1 ? -1 : 0); list[k]; k += sign) {
              const j = list[k]!,
                delta = Math.abs(time(j) - time(r));
              if (delta > 720 || delta >= gap) break;
              if (j !== r && nearby(r, j)) {
                closest = j;
                gap = delta;
                break;
              }
            }
          if (closest) return { helpers: [closest], gap };
        },
        key,
        targets,
      );
    }
  }
  out.push(...best.values());
  return self;
}
function lower<T>(a: T[], value: (x: T) => number, n: number) {
  let l = 0,
    h = a.length;
  while (l < h) {
    const m = (l + h) >> 1;
    if (value(a[m]!) < n) l = m + 1;
    else h = m;
  }
  return l;
}
