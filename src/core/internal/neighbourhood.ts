import { between, diagonal, med, middle, type Point, pct, typical } from './geo.ts';
import type { Evidence } from './links.ts';
import type { Row } from './read/survey.ts';
import { required } from './required.ts';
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
  return a.length <= n ? a : Array.from({ length: n }, (_, i) => required(a[Math.floor((i * a.length) / n)]));
}
export function lower<T>(a: T[], value: (x: T) => number, n: number) {
  let l = 0,
    h = a.length;
  while (l < h) {
    const m = (l + h) >> 1;
    if (value(required(a[m])) < n) l = m + 1;
    else h = m;
  }
  return l;
}
export const centre = (rows: Row[]) => middle(rows.map((r) => required(r.p)));
export const precision = (r: Row) => r.u || Math.max(1, r.precision / 2);

// Use the same local baseline for holdout trials and marked records.
export function neighbourhood(hidden: Row[], open: Row[], side: number, out: Evidence[]) {
  const grid = group(
    open,
    (r) => `${Math.floor(required(r.p)[0] / side)}/${Math.floor(required(r.p)[1] / side)}`,
  );
  const published = new Set(hidden);
  const cache = new Map<string, Row[]>();
  function region(r: Row) {
    if (!r.p) return open;
    const raw = published.has(r),
      [a, b] = raw ? r.p : (r.p.map((x) => Math.round(x / side) * side) as Point);
    const key = `${a}/${b}`;
    let found = cache.get(key);
    if (!found) {
      found = [];
      const rad = diagonal(a, side) * 0.5;
      const span = Math.min(180 / side, Math.ceil(1 / Math.cos((a * Math.PI) / 180)));
      if (span > 8 || Math.abs(b) > 180 - side * span)
        found = open.filter((j) => between([a, b], required(j.p)) <= rad);
      else
        for (let y = -1; y <= 1; y++)
          for (let x = -span; x <= span; x++) {
            const list = grid.get(`${Math.floor(a / side) + y}/${Math.floor(b / side) + x}`);
            if (list) for (const j of list) if (between([a, b], required(j.p)) <= rad) found.push(j);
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
    const n = rows.length ? between(required(r.p), centre(rows)) : base(r);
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
        errors = sample.map((j) => between(p, required(j.p)));
      // Several rows rounded to one cell have zero observed spread.
      // The written axes bound what the group can tell us, even with
      // no reported uncertainty. Never emit this local statistic.
      const resolution = Math.max(1, med(sample.map((j) => j.precision / 2)));
      stats = {
        w: Math.max(resolution, med(errors)),
        nine: Math.max(resolution, pct(errors, 0.9)),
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
    return between(c, required(j.p)) <= diagonal(c[0], side) * 0.625;
  };
  return { floor, trials, base, baseline, nearby, region };
}
