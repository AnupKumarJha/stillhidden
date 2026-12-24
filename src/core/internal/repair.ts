import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  type Cleaned,
  type InputFile,
  InputProblem,
  type Level,
  type Plan,
  type PlanName,
  type PlanOptions,
  type Survey,
} from '../types.ts';
import { examine } from './check.ts';
import { axis, digits, scan } from './coordinates.ts';
import { match, value } from './detect.ts';
import { levels, med, toSquare } from './geo.ts';
import type { Evidence } from './links.ts';
import { type Change, note } from './note.ts';
import { base, zip } from './read/archive.ts';
import { get, openSurvey, type Row, state } from './read/survey.ts';
import { csv, fileOf, serialize, type Table } from './read/table.ts';
export const hash = (s: string) => bytesToHex(sha256(new TextEncoder().encode(s)));
const revealingPath = (name: string) => name.split('/').some((part) => scan(part).length);
const plans: PlanName[] = ['links', 'links-wider', 'links-neighbours', 'leave-out'];
type Options = PlanOptions & { date?: string; organisation?: string };
const clone = (t: Table) => ({
  ...t,
  headers: [...t.headers],
  keys: [...t.keys],
  rows: t.rows.map((r) => r.slice()),
});
const set = (t: Table, r: string[], k: string, v: string) => {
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
function grid(t: Table, r: string[], level: Level) {
  const a = axis(get(t, r, 'decimalLatitude')),
    b = axis(get(t, r, 'decimalLongitude'));
  if (!Number.isFinite(a + b) || !(a || b)) return;
  if (Number(get(t, r, 'coordinateUncertaintyInMeters')) >= toSquare(a, b, level).uncertainty) return;
  const sq = toSquare(a, b, level);
  const u = Number(get(t, r, 'coordinateUncertaintyInMeters')) || 0;
  set(t, r, 'decimalLatitude', sq.latitude);
  set(t, r, 'decimalLongitude', sq.longitude);
  set(t, r, 'coordinateUncertaintyInMeters', String(sq.uncertainty + Math.ceil(u)));
}
function redact(s: string) {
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
function camera(tables: Table[], hidden: Row[], drop: boolean, level: Level) {
  const [t, d, m] = tables as [Table, Table, Table];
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
            grid(table, r, level);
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
function reduce(t: Table, c: string[], r: Row) {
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
function perform(s: Survey, name: PlanName, o: Options) {
  if (!plans.includes(name) || !o.salt) throw new InputProblem('option');
  const start = examine(s, o),
    before = start.result,
    drop = name === 'leave-out',
    cam = s.kind === 'camera-trap-package';
  const teams = new Map(
    start.hidden.map((r) => [value(start.f, r, 'occurrenceID'), value(start.f, r, 'recordedBy')]),
  );
  const level =
    name === 'links-wider' ? levels[Math.max(0, levels.indexOf(before.level) - 1)]! : before.level;
  const log = new Map<Change, Set<string>>(),
    fields: Record<string, number> = Object.create(null),
    keyPairs = [['old', 'new']];
  const record = (change: Change, id: string) => {
    const ids = log.get(change) ?? new Set<string>();
    ids.add(id);
    log.set(change, ids);
  };
  let current = start,
    files: InputFile[] = [],
    passes = 0,
    others = 0,
    cleaned = 0;
  const omitted = new Set<string>();
  for (; passes < 10; ) {
    passes++;
    o.onProgress?.('repair', passes, 10);
    const { f, evidence, hidden } = current,
      tables = f.tables.map(clone),
      t = tables[0] ?? clone(f.main);
    const held = new Set(hidden),
      squares = new Set(hidden.filter((r) => r.p).map((r) => JSON.stringify(toSquare(...r.p!, level))));
    const older = o.older ? state(o.older) : null,
      previous = older ? match(f, older) : null;
    const by = new Map<Row, Evidence[]>();
    for (const e of evidence)
      if (e.row && !e.public && (e.severity !== 'look' || (e.reason === 'height' && o.roundHeights))) {
        const list = by.get(e.row) ?? [];
        list.push(e);
        by.set(e.row, list);
      }
    const move = evidence.some((e) => e.fix === 'move' && e.severity !== 'look'),
      rekey = evidence.some(
        (e) => e.fix === 'cut' && e.keys.includes('occurrenceID') && e.severity !== 'look',
      );
    const first = new Map<string, Row>(),
      later: string[][] = [],
      removed = new Set<string>();
    const rows: string[][] = [];
    for (const [i, r] of f.rows.entries()) {
      const cells = t.rows[i]!,
        id = value(f, r, 'occurrenceID') || 'row-' + r.line;
      if (held.has(r) && drop) {
        removed.add(id);
        omitted.add(base(value(f, r, 'associatedMedia')));
        record('omit', id);
        continue;
      }
      if (rekey) {
        const key = hash(o.salt + id).slice(0, 16);
        if (!scan(id).length) keyPairs.push([id, key]);
        set(t, cells, 'occurrenceID', key);
      }
      if (!held.has(r)) {
        if (
          passes === 1 &&
          name === 'links-neighbours' &&
          r.p &&
          squares.has(JSON.stringify(toSquare(...r.p, level))) &&
          r.side < level
        ) {
          grid(t, cells, level);
          others++;
          record('grid', id);
        }
        rows.push(cells);
        continue;
      }
      const findings = by.get(r) ?? [];
      const old = previous?.get(r);
      const prior = old?.p && older && r.p && findings.some((e) => e.reason === 'overlap') ? old : null;
      const update = (k: string, v: string) => set(t, cells, k, v);
      const who = get(t, cells, 'occurrenceID') || id;
      if (prior && older) {
        for (const k of ['decimalLatitude', 'decimalLongitude', 'coordinateUncertaintyInMeters'])
          update(k, value(older, prior, k));
        record('cut', who);
      } else if (
        !cam &&
        r.p &&
        (findings.some((e) => e.reason === 'precision') ||
          (passes === 1 && r.side < level && name === 'links-wider'))
      ) {
        const sq = toSquare(...r.p, level);
        update('decimalLatitude', sq.latitude);
        update('decimalLongitude', sq.longitude);
        update('coordinateUncertaintyInMeters', String(sq.uncertainty + Math.ceil(r.u)));
        record('grid', who);
      }
      for (const e of findings) {
        if (e.reason === 'repeat') {
          const k = e.keys[0]!,
            group = k + '|' + value(f, r, k),
            source = first.get(group);
          if (!source) first.set(group, r);
          else
            for (const field of ['decimalLatitude', 'decimalLongitude', 'coordinateUncertaintyInMeters'])
              update(field, value(f, source, field));
          record('cut', who);
        }
        if (e.fix === 'cut' || e.fix === 'redact' || e.fix === 'round')
          for (const k of e.keys) {
            if (
              (cam && ['deploymentID', 'eventID', 'occurrenceID', 'mediaID'].includes(k)) ||
              (k === 'occurrenceID' && rekey)
            )
              continue;
            const v = get(t, cells, k);
            if (!v) continue;
            const next =
              e.fix === 'redact'
                ? redact(v)
                : e.fix === 'round'
                  ? v.replace(/-?\d+(?:\.\d+)?/, (n) => String(Math.round(+n / 500) * 500))
                  : /Elevation|Number/.test(k)
                    ? ''
                    : '[withheld]';
            if (v !== next) {
              update(k, next);
              fields[k] = (fields[k] ?? 0) + 1;
              record('cut', who);
            }
          }
        if (e.fix === 'strip') record('cut', who);
      }
      if (findings.some((e) => e.fix === 'reduce')) {
        reduce(t, cells, r);
        const length = get(t, cells, 'eventDate').length;
        const team = teams.get(id);
        if (
          team &&
          get(t, cells, 'eventDate') !== value(f, r, 'eventDate') &&
          length > 0 &&
          !findings.some((e) => e.fix === 'cut' && e.keys.includes('recordedBy'))
        )
          update('recordedBy', team);
        record(length === 7 ? 'month' : length === 4 ? 'year' : 'cut', who);
      }
      if (findings.some((e) => e.reason === 'offset')) record('locality', who);
      if (move) record('cut', who);
      if (!cam && [...log.values()].some((ids) => ids.has(who))) {
        for (const [key, msg] of [
          ['informationWithheld', 'Linked attributes restricted.'],
          ['dataGeneralizations', 'See treatment record.'],
        ] as const) {
          const v = get(t, cells, key);
          if (!v.includes(msg)) update(key, (v + ' ' + msg).trim());
        }
      }
      if (move) later.push(cells);
      else rows.push(cells);
    }
    t.rows = rows.concat(
      later.sort((a, b) => hash(o.salt + a.join('|')).localeCompare(hash(o.salt + b.join('|')))),
    );
    const retained = cam ? camera(tables, hidden, drop, level) : null;
    if (cam && !drop) {
      for (const r of hidden) record('grid', value(f, r, 'occurrenceID'));
      others = f.rows.filter(
        (r) =>
          !held.has(r) && hidden.some((h) => value(f, h, 'deploymentID') === value(f, r, 'deploymentID')),
      ).length;
    }
    for (const table of tables.slice(1)) {
      if (table.meta) table.rows = table.rows.filter((r) => !removed.has(get(table, r, 'coreid')));
      for (const row of table.rows)
        for (const [i, v] of row.entries()) if (scan(v).length) row[i] = redact(v);
    }
    for (const table of tables) {
      table.headers = table.headers.map((h, i) => (scan(h).length ? 'column ' + (i + 1) : h));
      table.skip = table.skip.map((line) => line.map(redact));
    }
    files = tables
      .map(serialize)
      .map((file) => (revealingPath(file.name) ? { ...file, name: 'survey.csv' } : file));
    for (const file of f.files) {
      if (tables.some((t) => t.name === file.name)) continue;
      const n = base(file.name),
        pic = f.pictures.get(n);
      if (pic) {
        if (drop && (omitted.has(n) || !f.rows.length || (retained && !retained.has(n)))) continue;
        if (!pic.clean) throw new InputProblem('jpeg');
        if (passes === 1) cleaned++;
        files.push({
          name: revealingPath(file.name) ? 'image-' + files.length + '.jpg' : file.name,
          bytes: pic.clean,
        });
      } else if (/\.(xml|json|txt)$/i.test(n))
        files.push(
          fileOf(
            revealingPath(file.name)
              ? scan(n).length
                ? 'metadata-' + files.length + '.' + n.split('.').at(-1)
                : n
              : file.name,
            redact(new TextDecoder().decode(file.bytes)),
          ),
        );
    }
    if ((!t.rows.length && f.rows.length) || !files.length) {
      current = {
        ...start,
        hidden: [],
        evidence: [],
        result: {
          ...before,
          cohortMedian: undefined,
          selfTest: null,
          detectors: before.detectors.map((d) => ({
            ...d,
            ran: false,
            findings: 0,
            whyNot: 'no-table' as const,
          })),
          notChecked: [{ code: 'no-table' }],
          sensitiveRows: 0,
          rowsWithLeaks: 0,
          findings: [],
          outcome: 'no-leak-found',
          closest: null,
        },
      };
      break;
    }
    const after = openSurvey(files, f.opts);
    current = examine(after, { sensitive: o.sensitive, level, older: o.older }, drop);
    if (drop) break;
    if (!current.evidence.some((e) => e.severity !== 'look' && !e.public && e.reason !== 'surroundings'))
      break;
    if (cam) break;
    if (passes === 10) throw new InputProblem('repair');
  }
  const prior = before.findings.filter((x) => x.alreadyPublic);
  const recheck =
    drop && prior.length
      ? {
          ...current.result,
          outcome: 'leaks-found' as const,
          closest: before.closest,
          findings: [...current.result.findings, ...prior],
        }
      : current.result;
  const dates = { instant: 0, day: 0, month: 0, year: 0, withheld: 0 };
  for (const r of current.hidden) dates[r.date.precision]++;
  const plan: Plan = {
    name,
    recommended: false,
    reachesLevel:
      drop || (recheck.outcome === 'no-leak-found' && !recheck.findings.some((x) => x.alreadyPublic)),
    closestBefore: before.closest,
    closestAfter: recheck.closest,
    squareBefore: med(start.hidden.map((r) => r.side * 111320)) || null,
    squareAfter: med(current.hidden.map((r) => r.side * 111320)) || null,
    dates,
    fieldsWithheld: fields,
    otherRowsChanged: others,
    rowsLeftOut: drop ? start.hidden.length : 0,
    photographsCleaned: cleaned,
    passes,
  };
  const output: Cleaned = {
    files: start.f.zip ? [{ name: 'survey.zip', bytes: zip(files) }] : files,
    note: note(log, o.date, o.organisation),
    privateKey: keyPairs.length > 1 ? fileOf('PRIVATE-identifiers.csv', csv(keyPairs)) : null,
    recheck,
  };
  return { plan, output };
}
export function planRepairs(s: Survey, o: PlanOptions): Plan[] {
  const all = plans.map((name) => perform(s, name, o).plan);
  const recommended =
    s.kind === 'camera-trap-package'
      ? 'leave-out'
      : all.find((p) => p.name !== 'links-neighbours' && p.reachesLevel)?.name;
  return all.map((p) => ({ ...p, recommended: p.name === recommended }));
}
export function applyPlan(s: Survey, name: PlanName, o: Options): Cleaned {
  return perform(s, name, o).output;
}
