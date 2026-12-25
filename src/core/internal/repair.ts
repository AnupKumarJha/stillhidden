import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  type Cleaned,
  type InputFile,
  InputProblem,
  type Plan,
  type PlanName,
  type PlanOptions,
  type Survey,
} from '../types.ts';
import { beside, examine } from './check.ts';
import { scan } from './coordinates.ts';
import { value } from './detect.ts';
import { including, match, together } from './earlier.ts';
import {
  camera,
  carry,
  clone,
  grid,
  redact,
  reduce,
  roundHeights,
  set,
  setPlace,
  setUncertainty,
  withoutNames,
  writeCopy,
} from './edits.ts';
import { diagonal, levels, med, toSquare } from './geo.ts';
import type { Evidence } from './links.ts';
import { type Change, note } from './note.ts';
import { base, zip } from './read/archive.ts';
import { get, openSurvey, type Row, state, verified } from './read/survey.ts';
import { csv, fileOf } from './read/table.ts';
import { required } from './required.ts';
import { followsDates } from './sequence.ts';
export const hash = (s: string) => bytesToHex(sha256(new TextEncoder().encode(s)));
const plans: PlanName[] = ['links', 'links-wider', 'links-neighbours', 'leave-out'];
type Options = PlanOptions & { date?: string; organisation?: string };
function perform(s: Survey, name: PlanName, o: Options, start = examine(s, o)) {
  if (!plans.includes(name) || !o.salt) throw new InputProblem('option');
  const before = start.own,
    drop = name === 'leave-out',
    cam = s.kind === 'camera-trap-package';
  if (!drop && s.problems.some((p) => p.code === 'position')) throw new InputProblem('position');
  const originalPoints = o.original ? verified(s, o.original, start.hidden) : null;
  const teams = new Map(
    start.hidden.map((r) => [value(start.f, r, 'occurrenceID'), value(start.f, r, 'recordedBy')]),
  );
  const level =
    name === 'links-wider' ? required(levels[Math.max(0, levels.indexOf(before.level) - 1)]) : before.level;
  const log = new Map<Change, Set<string>>(),
    fields: Record<string, number> = Object.create(null),
    keyPairs = [['old', 'new']],
    renamed = new Map<string, string>(),
    // The identifier each record carries in the published copy, by the one it came with. Empty if it has none.
    published = new Map<string, string>();
  const record = (change: Change, from: string) => {
    const ids = log.get(change) ?? new Set<string>();
    ids.add(from);
    log.set(change, ids);
  };
  // Rows change places and names between passes. This says which record now stands where.
  let origin = start.f.rows.map((r) => value(start.f, r, 'occurrenceID') || `row-${r.line}`);
  const moved = new Set<string>();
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
      tables = f.tables.map((table) => clone(table, f.opts.comma)),
      t = tables[0] ?? clone(f.main);
    const held = new Set(hidden),
      squares = new Set(
        hidden.filter((r) => r.p).map((r) => JSON.stringify(toSquare(...required(r.p), level))),
      );
    const older = o.older ? state(o.older) : null,
      previous = older ? match(f, older, renamed) : null;
    const by = new Map<Row, Evidence[]>();
    for (const e of evidence)
      if (e.row && (e.severity !== 'look' || (e.reason === 'height' && o.roundHeights))) {
        const list = by.get(e.row) ?? [];
        list.push(e);
        by.set(e.row, list);
      }
    const leaks = evidence.filter((e) => e.severity !== 'look'),
      shorten = leaks.some((e) => e.fix === 'reduce'),
      running = shorten && !cam && !drop ? followsDates(f, current.open) : [],
      // Whatever linked a hidden row to its neighbours, standing between them says the same. So once a date,
      // a station or a number has to go, the place in the file goes too, whether or not a check blamed it.
      move = leaks.some((e) => e.row && e.d === 2 && ['move', 'reduce', 'cut', 'name'].includes(e.fix)),
      rekey =
        running.includes('occurrenceID') ||
        leaks.some((e) => e.fix === 'cut' && e.keys.includes('occurrenceID'));
    const first = new Map<string, Row>(),
      removed = new Set<string>();
    const keys = new Map<string, string>();
    type Line = { cells: string[]; from: string };
    const rows: Line[] = [],
      later: Line[] = [];
    for (const [i, r] of f.rows.entries()) {
      const cells = required(t.rows[i]),
        id = value(f, r, 'occurrenceID') || `row-${r.line}`,
        from = origin[i] ?? id;
      if (held.has(r) && drop) {
        removed.add(id);
        for (const name of value(f, r, 'associatedMedia').split(/[|;]/)) omitted.add(base(name.trim()));
        record('omit', from);
        continue;
      }
      if (rekey) {
        const key = hash(o.salt + id).slice(0, 16);
        if (!scan(id).length) keyPairs.push([id, key]);
        renamed.set(key, renamed.get(id) ?? id);
        keys.set(id, key);
        set(t, cells, 'occurrenceID', key);
      }
      published.set(from, get(t, cells, 'occurrenceID'));
      if (!held.has(r)) {
        if (
          passes === 1 &&
          name === 'links-neighbours' &&
          r.p &&
          squares.has(JSON.stringify(toSquare(...r.p, level))) &&
          // A large uncertainty can accompany very precise written axes.
          // Treat neighbours by grid membership, independent of a link.
          r.precision < diagonal(0, level) &&
          grid(t, cells, level, f.opts.comma)
        ) {
          others++;
          record('grid', from);
        }
        rows.push({ cells, from });
        continue;
      }
      const findings = by.get(r) ?? [];
      const old = previous?.get(r);
      const prior = old?.p && older && r.p && findings.some((e) => e.reason === 'overlap') ? old : null;
      const update = (k: string, v: string) => set(t, cells, k, v);
      if (prior && older) {
        // The older file may use another decimal mark or another unit.
        setPlace(t, cells, value(older, prior, 'decimalLatitude'), value(older, prior, 'decimalLongitude'));
        if (prior.u) setUncertainty(t, cells, prior.u);
        else update('coordinateUncertaintyInMeters', value(older, prior, 'coordinateUncertaintyInMeters'));
        record('cut', from);
      } else if (
        !cam &&
        r.p &&
        (findings.some((e) => e.reason === 'precision') ||
          (passes === 1 && r.side < level && name === 'links-wider'))
      ) {
        const sq = toSquare(...r.p, level);
        setPlace(t, cells, sq.latitude, sq.longitude);
        setUncertainty(t, cells, sq.uncertainty + Math.ceil(r.u));
        record('grid', from);
      }
      for (const e of findings) {
        if (e.reason === 'repeat') {
          const origPt = passes === 1 ? originalPoints?.get(r) : undefined;
          if (origPt) {
            const sq = toSquare(...origPt, level);
            setPlace(t, cells, sq.latitude, sq.longitude);
            setUncertainty(t, cells, sq.uncertainty);
            record('grid', from);
          } else {
            const k = required(e.keys[0]),
              group = `${k}|${value(f, r, k)}`,
              source = first.get(group);
            if (!source) first.set(group, r);
            else {
              setPlace(t, cells, value(f, source, 'decimalLatitude'), value(f, source, 'decimalLongitude'));
              update('coordinateUncertaintyInMeters', value(f, source, 'coordinateUncertaintyInMeters'));
            }
            record('cut', from);
          }
        }
        if (e.fix === 'cut' || e.fix === 'redact' || e.fix === 'round' || e.fix === 'name')
          for (const k of e.keys) {
            if (
              (cam && ['deploymentID', 'occurrenceID', 'mediaID'].includes(k)) ||
              (k === 'occurrenceID' && rekey)
            )
              continue;
            const v = get(t, cells, k);
            if (!v) continue;
            const next =
              e.fix === 'redact'
                ? redact(v)
                : e.fix === 'name'
                  ? withoutNames(v, e.names ?? [])
                  : e.fix === 'round'
                    ? roundHeights(t, k, v)
                    : /Elevation|Number/.test(k) || (cam && k === 'eventID')
                      ? ''
                      : '[withheld]';
            if (v !== next) {
              update(k, next);
              fields[k] = (fields[k] ?? 0) + 1;
              record('cut', from);
            }
          }
        if (e.fix === 'strip') record('cut', from);
      }
      if (findings.some((e) => e.fix === 'reduce')) {
        for (const k of running)
          if (k !== 'occurrenceID' && get(t, cells, k)) {
            update(k, /Number/.test(k) ? '' : '[withheld]');
            fields[k] = (fields[k] ?? 0) + 1;
            record('cut', from);
          }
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
        record(length === 7 ? 'month' : length === 4 ? 'year' : 'cut', from);
      }
      if (findings.some((e) => e.reason === 'offset')) record('locality', from);
      if (move) {
        record('order', from);
        moved.add(from);
      }
      if (!cam && [...log.values()].some((ids) => ids.has(from))) {
        for (const [key, msg] of [
          ['informationWithheld', 'Linked attributes restricted.'],
          ['dataGeneralizations', 'See treatment record.'],
        ] as const) {
          const v = get(t, cells, key);
          if (!v.includes(msg)) update(key, `${v} ${msg}`.trim());
        }
      }
      (move ? later : rows).push({ cells, from });
    }
    // The key of this shuffle is never published. Only what the row now says goes into it.
    const shuffled = later
      .map((line) => ({ line, at: hash(o.salt + line.cells.join('|')) }))
      .sort((a, b) => a.at.localeCompare(b.at))
      .map((x) => x.line);
    const lines = [...rows, ...shuffled];
    t.rows = lines.map((x) => x.cells);
    origin = lines.map((x) => x.from);
    if (!cam)
      carry(
        tables,
        keys,
        shuffled.map((x) => get(t, x.cells, 'occurrenceID')),
      );
    const retained = cam ? camera(tables, hidden, drop, level, f.opts.comma) : null;
    if (cam && !drop) {
      for (const r of hidden) record('grid', value(f, r, 'occurrenceID'));
      others = f.rows.filter(
        (r) =>
          !held.has(r) && hidden.some((h) => value(f, h, 'deploymentID') === value(f, r, 'deploymentID')),
      ).length;
    }
    const copy = writeCopy(f, tables, drop, removed, omitted, retained);
    files = copy.files;
    if (passes === 1) cleaned = copy.cleaned;
    if ((!t.rows.length && f.rows.length) || !files.length) {
      current = {
        ...start,
        hidden: [],
        open: [],
        evidence: [],
        exposed: new Map(),
        own: {
          ...before,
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
          outcome: 'withheld',
          closest: null,
        },
      };
      break;
    }
    const after = openSurvey(files, f.opts);
    current = examine(after, { sensitive: o.sensitive, level, older: o.older }, { removed: drop, renamed });
    if (drop) break;
    if (
      !current.evidence.some(
        (e) => e.severity !== 'look' && !['surroundings', 'unblurred'].includes(e.reason),
      )
    )
      break;
    if (cam) break;
    if (passes === 10) throw new InputProblem('repair');
  }
  // An older copy whose rows or dates we could not read may still tell others
  // something, also about rows left out.
  const unmatched = drop && !!o.older && !start.partner.size,
    doubt = current.own.outcome !== 'leaks-found' && (unmatched || start.unreadBefore > 0);
  const own = {
    ...current.own,
    outcome: doubt ? ('inconclusive' as const) : current.own.outcome,
    notChecked: [
      ...current.own.notChecked,
      ...(unmatched ? [{ code: 'no-match' as const }] : []),
      ...(start.unreadBefore ? [{ code: 'dates' as const, count: start.unreadBefore }] : []),
    ],
  };
  // A row can disappear or get a replacement ID during repair. Neither
  // change can retract an earlier disclosure.
  const partner = new Map([...start.partner, ...current.partner]),
    lasting = together(start.exposed, current.exposed),
    joined = beside(current.f, current.open, partner, o, before.level),
    recheck = including(own, together(lasting, joined), before.sensitiveRows);
  const dates = { instant: 0, day: 0, month: 0, year: 0, withheld: 0 };
  for (const r of current.hidden) dates[r.date.precision]++;
  const plan: Plan = {
    name,
    recommended: false,
    reachesLevel: recheck.outcome === 'withheld' || recheck.outcome === 'no-leak-found',
    leaksBefore: before.rowsWithLeaks,
    leaksAfter: own.rowsWithLeaks,
    alreadyPublicRows: recheck.alreadyPublicRows,
    closestBefore: before.closest,
    closestAfter: own.closest,
    squareBefore: med(start.hidden.map((r) => r.side * 111320)) || null,
    squareAfter: med(current.hidden.map((r) => r.side * 111320)) || null,
    dates,
    fieldsWithheld: fields,
    otherRowsChanged: others,
    rowsLeftOut: drop ? start.hidden.length : 0,
    photographsCleaned: cleaned,
    rowsMoved: moved.size,
    passes,
  };
  const output: Cleaned = {
    files: start.f.zip ? [{ name: 'survey.zip', bytes: zip(files) }] : files,
    note: note(log, published, o.date, o.organisation),
    privateKey: keyPairs.length > 1 ? fileOf('PRIVATE-identifiers.csv', csv(keyPairs)) : null,
    recheck,
  };
  // No repair of this file reaches the older copy, so it has no say in which one we suggest.
  return { plan, output, clean: ['withheld', 'no-leak-found'].includes(current.own.outcome) };
}
export function planRepairs(s: Survey, o: PlanOptions): Plan[] {
  const start = examine(s, o);
  const all = plans.flatMap((name) => {
    try {
      const { plan, clean } = perform(s, name, o, start);
      return [{ plan, clean }];
    } catch (error) {
      if (
        name !== 'leave-out' &&
        error instanceof InputProblem &&
        ['repair', 'position', 'jpeg'].includes(error.problem.code)
      )
        return [];
      throw error;
    }
  });
  const recommended =
    s.kind === 'camera-trap-package'
      ? 'leave-out'
      : (all.find((p) => p.plan.name !== 'links-neighbours' && p.clean)?.plan.name ?? 'leave-out');
  return all.map(({ plan }) => ({ ...plan, recommended: plan.name === recommended }));
}
export function applyPlan(s: Survey, name: PlanName, o: Options): Cleaned {
  return perform(s, name, o).output;
}
