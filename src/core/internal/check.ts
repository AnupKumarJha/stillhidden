import {
  type CheckOptions,
  type CheckResult,
  type DetectorNumber,
  type Finding,
  type NotRunCode,
  type Survey,
  version,
} from '../types.ts';
import { inspect } from './detect.ts';
import { med } from './geo.ts';
import { type Evidence, links } from './links.ts';
import { precision } from './neighbourhood.ts';
import { label, selection, state, verified } from './read/survey.ts';
export const rasd = 'http://rs.gbif.org/vocabulary/dwc/rasd/';
export function examine(survey: Survey, o: CheckOptions, removed = false) {
  const f = state(survey),
    { hidden, level } = removed ? { hidden: [], level: o.level ?? 0.1 } : selection(f, o),
    set = new Set(hidden),
    open = f.rows.filter((r) => !set.has(r) && r.p);
  if (o.original) verified(survey, o.original, hidden);
  const evidence: Evidence[] = [];
  const side = med(hidden.map((r) => (r.side >= 0.001 ? r.side : level))) || level;
  o.onProgress?.('links', 0, f.rows.length);
  const linked =
    open.length && hidden.length
      ? links(f, hidden, open, Math.min(1, Math.max(level, side)), evidence)
      : null;
  const heading = (k: string) => label(f.main.headers[f.main.keys.indexOf(k)] ?? k);
  const selfTest = linked?.self ? { ...linked.self, columns: linked.self.columns.map(heading) } : null;
  o.onProgress?.('photos', 0, f.pictures.size);
  const { missing, matched, linkedText } = inspect(
    f,
    hidden,
    open,
    level,
    evidence,
    o.older ? state(o.older) : undefined,
  );
  // A precision supplied for a single open row must not tag it as the
  // helper. Check calibrated ranges against the entire open file. Never
  // substitute a helper's own precision or the spread of the selected group.
  const coarsest = open.reduce((max, r) => Math.max(max, precision(r)), 0);
  const findings = evidence.map((e, i): Finding => {
    const code =
      e.d === 6 || (e.d === 2 && e.keys.some((k) => k === 'habitat' || k.startsWith('field')))
        ? 'exposureViaContextualAttribute'
        : e.d === 2
          ? 'exposureViaSurveyInformation'
          : [3, 4].includes(e.d)
            ? 'speciesLocation'
            : null;
    // The spread of a selected group stays private. Where it is smaller than
    // the open rows were recorded, that stated figure stands in for it.
    const localSpread =
      e.reason === 'surroundings' ||
      (e.reason === 'equal' && (e.count ?? 0) >= 3 && (e.w ?? 0) > (linked?.recorded ?? 0));
    const hideRange = localSpread || (e.d === 2 && (e.w ?? 0) < coarsest);
    const columns = e.keys.map(heading);
    return {
      id: [e.d, String(e.row?.line ?? 0).padStart(6, '0'), e.reason, i].join('-'),
      row: e.row?.line ?? null,
      table: 'records',
      columns,
      reason: e.reason,
      detector: e.d,
      severity: e.severity,
      helpers: e.count ?? 0,
      within: hideRange ? null : (e.w ?? null),
      usuallyWithin: hideRange ? null : (e.nine ?? null),
      basis: hideRange ? 'none' : (e.basis ?? 'this-file'),
      measured: null,
      finerThanBlur: e.severity === 'leak' && (e.d === 2 || e.reason === 'surroundings'),
      alreadyPublic: e.public ?? false,
      leakType: code
        ? { iri: `${rasd}reason/${code}`, label: code.replace(/[A-Z]/g, (x) => ` ${x.toLowerCase()}`) }
        : null,
      repair: e.fix,
    };
  });
  // Any distance computed against a supplied "original" — even a cohort median —
  // acts as a ranging oracle under repeated probing with fabricated files.
  // Never emit measured distances in the public check result.
  const leaks = findings.filter((x) => x.severity !== 'look');
  const notChecked: Array<CheckResult['notChecked'][number]> = [
    { code: 'pixels' },
    { code: 'terrain' },
    { code: 'outside' },
  ];
  if (missing) notChecked.push({ code: 'missing', count: missing });
  if (f.extra) notChecked.push({ code: 'unsupported', count: f.extra });
  const unreadable = survey.problems.some((p) => p.code === 'jpeg');
  const noPhoto = ![...f.pictures.values()].some((p) => !p.unreadable);
  const absent = hidden.filter((r) => !r.p).length;
  if (unreadable) notChecked.push({ code: 'unreadable' });
  if (absent) notChecked.push({ code: 'no-position', count: absent });
  // A date nobody could read links nothing here, and may link everything for
  // somebody else. Unread dates on open rows matter once a selected row has one.
  const unread = hidden.filter((r) => r.unread).length,
    others = open.filter((r) => r.unread).length,
    unreadDates = unread > 0 || (others > 0.1 * open.length && hidden.some((r) => r.date.iso));
  if (unreadDates) notChecked.push({ code: 'dates', count: unread + others });
  if (linked?.untested) notChecked.push({ code: 'few', count: linked.untested });
  const inconclusive =
    unreadDates ||
    unreadable ||
    survey.problems.some((p) => p.code === 'position') ||
    (hidden.length > 0 && absent === hidden.length && noPhoto && !linkedText) ||
    (!!o.older && !matched && !removed);

  if (o.original) {
    notChecked.push({ code: 'private-distance' });
    if (o.original.unmatched) notChecked.push({ code: 'unmatched-original', count: o.original.unmatched });
  }
  function skipped(n: DetectorNumber): NotRunCode | undefined {
    if (n === 5) return !f.pictures.size ? 'no-photo' : noPhoto ? 'unreadable' : undefined;
    if (n === 1) return;
    if (!hidden.length) return 'no-table';
    if (n === 7) return !o.older ? 'no-older' : !matched ? 'no-match' : undefined;
    if (n === 2 && !open.length) return 'no-open';
    if ((n === 3 || n === 4) && absent === hidden.length) return 'no-position';
  }
  const detectors = ([1, 2, 3, 4, 5, 6, 7] as DetectorNumber[]).map((number) => {
    const count = findings.filter((e) => e.detector === number).length;
    const whyNot = count ? undefined : skipped(number);
    if (whyNot && !notChecked.some((x) => x.code === whyNot)) notChecked.push({ code: whyNot });
    return { number, ran: !whyNot, whyNot, findings: count };
  });
  const result: CheckResult = {
    toolVersion: version,
    level,
    sensitiveRows: hidden.length,
    openRows: open.length,
    openUncertainty: med(open.filter((r) => r.u).map((r) => r.u)) || null,
    rowsWithLeaks: new Set(leaks.map((x) => x.row).filter(Boolean)).size,
    closest: leaks.reduce<number | null>(
      (m, x) => (x.within === null ? m : Math.min(m ?? Infinity, x.within)),
      null,
    ),
    findings,
    detectors,
    notChecked,
    selfTest,
    outcome: leaks.length
      ? 'leaks-found'
      : removed
        ? 'withheld'
        : inconclusive
          ? 'inconclusive'
          : 'no-leak-found',
  };
  return { result, evidence, hidden, f, open };
}
export const checkSurvey = (survey: Survey, o: CheckOptions) => examine(survey, o).result;
