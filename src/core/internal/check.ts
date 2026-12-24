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
import { between, med } from './geo.ts';
import { type Evidence, links } from './links.ts';
import { label, selection, state, verified } from './read/survey.ts';
export const rasd = 'http://rs.gbif.org/vocabulary/dwc/rasd/';
export function examine(survey: Survey, o: CheckOptions, removed = false) {
  const f = state(survey),
    { hidden, level } = removed ? { hidden: [], level: o.level ?? 0.1 } : selection(f, o),
    set = new Set(hidden),
    open = f.rows.filter((r) => !set.has(r) && r.p);
  const original = o.original ? verified(survey, o.original, hidden) : null;
  const evidence: Evidence[] = [];
  const side = med(hidden.map((r) => (r.side >= 0.001 ? r.side : level))) || level;
  o.onProgress?.('links', 0, f.rows.length);
  const selfTest = open.length ? links(f, hidden, open, Math.min(1, Math.max(level, side)), evidence) : null;
  o.onProgress?.('photos', 0, f.pictures.size);
  const missing = inspect(f, hidden, open, level, evidence, o.older ? state(o.older) : undefined);
  const findings = evidence.map((e, i): Finding => {
    const code =
      e.d === 6 || (e.d === 2 && e.keys.some((k) => k === 'habitat' || k.startsWith('field')))
        ? 'exposureViaContextualAttribute'
        : e.d === 2
          ? 'exposureViaSurveyInformation'
          : [3, 4].includes(e.d)
            ? 'speciesLocation'
            : null;
    const columns = e.keys.map((k) => label(f.main.headers[f.main.keys.indexOf(k)] ?? k));
    return {
      id: [e.d, String(e.row?.line ?? 0).padStart(6, '0'), e.reason, i].join('-'),
      row: e.row?.line ?? null,
      table: 'records',
      columns,
      reason: e.reason,
      detector: e.d,
      severity: e.severity,
      helpers: e.count ?? 0,
      within: e.w ?? null,
      usuallyWithin: e.nine ?? null,
      basis: e.basis ?? 'this-file',
      measured: null,
      alreadyPublic: e.public ?? false,
      leakType: code
        ? { iri: `${rasd}reason/${code}`, label: code.replace(/[A-Z]/g, (x) => ` ${x.toLowerCase()}`) }
        : null,
      repair: e.fix,
    };
  });
  // A guessed "original" can turn individual errors into a ranging oracle.
  // Release a cohort median only, never a distance to an individual input.
  let cohortMedian: number | undefined;
  if (original) {
    const errors = new Map<number, number>();
    for (const e of evidence) {
      const p = e.row && original.get(e.row);
      if (p && e.p && e.row)
        errors.set(e.row.line, Math.min(errors.get(e.row.line) ?? Infinity, between(e.p, p)));
    }
    if (errors.size >= 30 && errors.size === hidden.length)
      cohortMedian = Number(med([...errors.values()]).toPrecision(2));
  }
  const leaks = findings.filter((x) => x.severity !== 'look');
  const notChecked: Array<CheckResult['notChecked'][number]> = [
    { code: 'pixels' },
    { code: 'terrain' },
    { code: 'outside' },
  ];
  if (missing) notChecked.push({ code: 'missing', count: missing });
  if (f.extra) notChecked.push({ code: 'unsupported', count: f.extra });
  if (survey.problems.some((p) => p.code === 'jpeg')) notChecked.push({ code: 'unreadable' });
  if (o.original) {
    notChecked.push({ code: 'private-distance' });
    if (o.original.unmatched) notChecked.push({ code: 'unmatched-original', count: o.original.unmatched });
  }
  const detectors = ([1, 2, 3, 4, 5, 6, 7] as DetectorNumber[]).map((number) => {
    const whyNot: NotRunCode | undefined =
      number === 5
        ? !f.pictures.size
          ? 'no-photo'
          : undefined
        : number === 7 && !o.older
          ? 'no-older'
          : !f.rows.length
            ? 'no-table'
            : number === 2 && !open.length
              ? 'no-open'
              : undefined;
    if (whyNot && !notChecked.some((x) => x.code === whyNot)) notChecked.push({ code: whyNot });
    return { number, ran: !whyNot, whyNot, findings: findings.filter((e) => e.detector === number).length };
  });
  const result: CheckResult = {
    cohortMedian,
    toolVersion: version,
    level,
    sensitiveRows: hidden.length,
    rowsWithLeaks: new Set(leaks.map((x) => x.row).filter(Boolean)).size,
    closest: leaks.reduce<number | null>(
      (m, x) => (x.within === null ? m : Math.min(m ?? Infinity, x.within)),
      null,
    ),
    findings,
    detectors,
    notChecked,
    selfTest,
    outcome: leaks.length ? 'leaks-found' : 'no-leak-found',
  };
  return { result, evidence, hidden, f, open };
}
export const checkSurvey = (survey: Survey, o: CheckOptions) => examine(survey, o).result;
