import type { CheckResult, Finding } from '../types.ts';
import type { Evidence } from './links.ts';
import { group } from './neighbourhood.ts';
import { get, label, type Row, type State, usable } from './read/survey.ts';
import type { Table } from './read/table.ts';
import { required } from './required.ts';

/** What an older published copy gives away about one selected row. No edit to the new file can take it back. */
interface Exposure {
  row: number | null;
  /** Selected rows of the older copy that have no partner in the new file. */
  loose: Set<Row>;
  columns: Set<string>;
  severity: Exclude<Finding['severity'], 'look'>;
  within: number | null;
  usuallyWithin: number | null;
  basis: Finding['basis'];
  finer: boolean;
}
type Clue = Pick<Finding, 'severity' | 'within' | 'usuallyWithin' | 'basis' | 'finerThanBlur'>;
/** Keyed by the row of the older copy, which stays the same whatever a repair does to the new file. */
export type Exposures = Map<Row | null, Exposure>;
const stated: Clue = {
  severity: 'leak',
  within: null,
  usuallyWithin: null,
  basis: 'none',
  finerThanBlur: false,
};
const axes = /^decimal(?:Latitude|Longitude)$/;
const dates = /^(?:eventDate|eventTime|day|month|year|verbatimEventDate)$/;
// Anybody can join two releases on these, so a value taken out of the new file
// counts as public even where no link was found.
const joins =
  /^(?:eventID|parentEventID|locationID|deploymentID|organismID|recordedBy|recordNumber|associatedMedia|locality|verbatimLocality|habitat)$/;

export function match(f: State, other: State, renamed?: Map<string, string>) {
  const found = new Map<Row, Row>();
  for (const keys of [['occurrenceID'], ['catalogNumber'], ['scientificName', 'eventDate', 'recordNumber']]) {
    const key = (s: State) => (r: Row) => {
      const parts = keys.map((k) => usable(get(s.main, r.cells, k)));
      if (s === f && keys[0] === 'occurrenceID') parts[0] = renamed?.get(parts[0] ?? '') ?? parts[0] ?? '';
      return parts.every(Boolean) ? JSON.stringify(parts) : '';
    };
    const by = group(other.rows, key(other));
    for (const [id, list] of group(f.rows, key(f))) {
      const rows = by.get(id);
      if (list.length === 1 && rows?.length === 1 && !found.has(required(list[0])))
        found.set(required(list[0]), required(rows[0]));
    }
  }
  return found;
}
/** The same column in another table. A heading we do not know, such as Parcela, is found by its own words. */
function same(from: Table, i: number, to: Table) {
  const key = from.keys[i] ?? '',
    words = (h = '') => h.normalize('NFC').trim().toLowerCase();
  if (!/^field\d+$/.test(key)) return to.keys.indexOf(key);
  const heading = words(from.headers[i]);
  return heading ? to.headers.findIndex((h) => words(h) === heading) : -1;
}
export function expose(
  to: Exposures,
  old: Row | null,
  row: Row | null,
  columns: Iterable<string>,
  clue: Clue = stated,
) {
  if (clue.severity === 'look') return;
  const key = row ? old : null;
  let x = to.get(key);
  if (!x) {
    x = {
      row: row?.line ?? null,
      loose: new Set(),
      columns: new Set(),
      severity: clue.severity,
      within: null,
      usuallyWithin: null,
      basis: 'none',
      finer: false,
    };
    to.set(key, x);
  }
  if (!row && old) x.loose.add(old);
  for (const c of columns) x.columns.add(c);
  if (clue.severity === 'leak') x.severity = 'leak';
  if (clue.finerThanBlur) x.finer = true;
  if (clue.within !== null && clue.within < (x.within ?? Infinity)) {
    x.within = clue.within;
    x.usuallyWithin = clue.usuallyWithin;
    x.basis = clue.basis;
  }
}
const finerDate = (a: Row, b: Row) =>
  a.date.iso.length > b.date.iso.length || (a.date.precision === 'instant' && b.date.precision !== 'instant');
/**
 * Hold each selected row against its partner in the older copy. Two different
 * blurs go into the evidence, because reusing the first one repairs them.
 */
export function compare(
  f: State,
  older: State,
  partner: Map<Row, Row>,
  evidence: Evidence[],
  clues: readonly Finding[],
  to: Exposures,
) {
  const name = (i: number) => label(older.main.headers[i] ?? ''),
    held = (r: Row, i: number) => usable(r.cells[i]?.trim() ?? ''),
    named = (r: Row, like: RegExp) =>
      older.main.keys.flatMap((k, i) => (like.test(k) && held(r, i) ? [name(i)] : []));
  for (const [old, r] of partner) {
    if (old.p && (!r.p || (old.u || old.precision) < (r.u || r.precision) * 0.9)) {
      const columns = named(old, axes);
      expose(to, old, r, columns.length ? columns : ['decimalLatitude', 'decimalLongitude'], {
        ...stated,
        within: old.u || old.precision,
        basis: 'written',
      });
    } else if (r.p && old.p && (r.p[0] !== old.p[0] || r.p[1] !== old.p[1]))
      evidence.push({
        row: r,
        d: 7,
        reason: 'overlap',
        keys: ['decimalLatitude', 'decimalLongitude'],
        fix: 'reuse',
        severity: 'leak',
      });
    const cleared = older.main.keys.flatMap((k, i) => {
      if (axes.test(k) || dates.test(k) || !held(old, i)) return [];
      const now = r.cells[same(older.main, i, f.main)]?.trim() ?? '';
      return !usable(now) && (joins.test(k) || now.startsWith('[')) ? [name(i)] : [];
    });
    if (finerDate(old, r)) cleared.push(...named(old, dates));
    if (cleared.length) expose(to, old, r, cleared);
  }
  // Whatever a repair is about to cut here stays readable there.
  const pairs = new Map([...partner].map(([old, r]) => [r, old]));
  for (const [i, e] of evidence.entries()) {
    const old = e.row && pairs.get(e.row),
      clue = clues[i];
    if (!e.row || !old || !clue || e.d !== 2) continue;
    if ((e.reason === 'time' || e.reason === 'period') && finerDate(e.row, old)) continue;
    const columns = e.keys
      .map((k) => same(f.main, f.main.keys.indexOf(k), older.main))
      .filter((j) => {
        const v = held(old, j);
        return v && (e.reason !== 'mention' || e.names?.some((n) => v.includes(n)));
      });
    if (columns.length) expose(to, old, e.row, columns.map(name), clue);
  }
}
/**
 * The open rows of the new file written under the headings of the older one,
 * or nothing if the older copy already holds them all.
 */
export function newcomers(f: State, open: Row[], older: State, before: Row[]): Row[] {
  const at = older.main.keys.map((_, i) => same(older.main, i, f.main)),
    text = (r: Row) => JSON.stringify([r.p, r.cells]),
    seen = new Set(before.map(text));
  const rows = open.map((j) => ({
    ...j,
    // Row numbers of two files say nothing about each other. The minus sign
    // keeps the row-order check from pairing them.
    line: -j.line,
    cells: at.map((i) => j.cells[i] ?? ''),
  }));
  return rows.some((r) => !seen.has(text(r))) ? rows : [];
}
/** The exposures found before a repair, and those the repair itself brought about. */
export function together(a: Exposures, b: Exposures): Exposures {
  const all: Exposures = new Map([...a].map(([k, x]) => [k, { ...x, columns: new Set(x.columns) }]));
  for (const [k, x] of b) {
    const had = all.get(k);
    if (!had) all.set(k, x);
    else {
      for (const c of x.columns) had.columns.add(c);
      had.row = x.row;
      if (x.severity === 'leak') had.severity = 'leak';
      if (x.within !== null && x.within < (had.within ?? Infinity)) {
        had.within = x.within;
        had.usuallyWithin = x.usuallyWithin;
        had.basis = x.basis;
      }
    }
  }
  return all;
}
/** A result about one file, with what an older copy of it still tells everybody. */
export function including(own: CheckResult, public_: Exposures, sensitiveRows: number): CheckResult {
  if (!public_.size) return own;
  const extra = [...public_].map(([old, x]): Finding => {
    return {
      id: `7-${String(x.row ?? 0).padStart(6, '0')}-older-${old?.line ?? 0}`,
      row: x.row,
      table: 'records',
      columns: [...x.columns].sort(),
      reason: 'older',
      detector: 7,
      severity: x.severity,
      helpers: 0,
      within: x.within,
      usuallyWithin: x.usuallyWithin,
      basis: x.basis,
      measured: null,
      finerThanBlur: x.finer,
      alreadyPublic: true,
      leakType: null,
      repair: 'withdraw',
    };
  });
  const loose = public_.get(null)?.loose.size ?? 0,
    lines = (list: readonly Finding[]) =>
      new Set(list.filter((x) => x.severity !== 'look' && x.row).map((x) => x.row)).size,
    findings = [...own.findings, ...extra];
  return {
    ...own,
    outcome: 'leaks-found',
    sensitiveRows,
    rowsWithLeaks: Math.min(sensitiveRows, lines(findings) + loose),
    alreadyPublicRows: lines(extra) + loose,
    closest: extra.reduce<number | null>(
      (m, x) => (x.within === null ? m : Math.min(m ?? Infinity, x.within)),
      own.closest,
    ),
    findings,
    detectors: own.detectors.map((d) =>
      d.number === 7 ? { number: 7, ran: true, findings: d.findings + extra.length } : d,
    ),
  };
}
