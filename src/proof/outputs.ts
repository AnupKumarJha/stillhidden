import { applyPlan, checkSurvey, openSurvey, writeReport } from '../core/index.ts';
import { scan } from '../core/internal/coordinates.ts';
import { type Change, note, types } from '../core/internal/note.ts';
import { metadata } from '../core/internal/read/archive.ts';
import { jpeg } from '../core/internal/read/jpeg.ts';
import { get, state } from '../core/internal/read/survey.ts';
import { fileOf, parse } from '../core/internal/read/table.ts';
import { hash } from '../core/internal/repair.ts';
import { required } from '../core/internal/required.ts';
import cam from './data/camtrap.ts';
import photos from './data/photos.ts';
import { demoSurvey } from './demo.ts';
import { planted, rng } from './plant.ts';

const files = Object.entries(photos)
  .filter(([n]) => n.endsWith('.jpg'))
  .map(([name, b]) => ({ name, bytes: Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) }));
export function photo(i: number, n: string) {
  const p = jpeg(files.find((f) => f.name === n)?.bytes ?? new Uint8Array());
  if (i === 2) return required(p.error);
  if (i === 3 || i === 5) return !!p.point;
  if (i === 7) return !!p.unreadable;
  if (i === 8)
    return files.filter((f) => {
      const clean = jpeg(f.bytes).clean;
      return clean && jpeg(clean).point;
    }).length;
  if (i === 9)
    return files
      .filter((f) => f.name !== 'truncated.jpg')
      .every((f) => {
        const a = jpeg(f.bytes),
          b = jpeg(required(a.clean));
        const image = (x: Uint8Array) =>
          x.slice(
            x.findIndex((c, i) => c === 255 && x[i + 1] === 218),
            x.findIndex((c, i) => c === 255 && x[i + 1] === 217),
          );
        const turn =
          f.name === 'orientation-only.jpg' ? 6 : f.name === 'gps-and-orientation.jpg' ? 8 : undefined;
        return (
          b.orientation === turn &&
          image(f.bytes).length > 0 &&
          String(image(f.bytes)) === String(image(required(a.clean)))
        );
      });
  return required(p.point)
    .map((v) => v.toFixed(4))
    .join(', ');
}
export function formats(i: number) {
  const xml =
    '<archive><core><files><location>x.csv</location></files><id index="0"/><field term="scientificName" default="Invented"/></core></archive>';
  if (!i) {
    const m = required(metadata(xml)[0]);
    return [m.sep, JSON.stringify(m.line).slice(1, -1), m.quote, m.enc, m.skip].join('|');
  }
  if (i === 1) return openSurvey([fileOf('meta.xml', xml), fileOf('x.csv', 'a\nb')]).species[0]?.rows ?? 0;
  if (i === 2) {
    // Transcribed independently from RASD vocabulary v0.3, lines 110–400.
    const terms = new Set(
      [
        'reason/speciesLocation',
        'reason/exposureViaSurveyInformation',
        'reason/exposureViaContextualAttribute',
        'treatment/coordinatesReplacedByGrid',
        'treatment/generaliseDateToMonth',
        'treatment/generaliseDateToYear',
        'treatment/withholdAttributes',
        'treatment/generaliseLocality',
        'treatment/withholdRecords',
      ].map((term) => `http://rs.gbif.org/vocabulary/dwc/rasd/${term}`),
    );
    const log = new Map((Object.keys(types) as Change[]).map((change) => [change, new Set(['a'])] as const));
    const records = parse(new TextDecoder().decode(required(note(log, new Map())[0]).bytes), ',').slice(1);
    const emitted = records.flatMap((row) => [row[4], row[8]]);
    const { survey } = planted(101, 'all', 6);
    for (const f of checkSurvey(survey, { sensitive: ['hidden'], level: 0.1 }).findings)
      if (f.leakType) emitted.push(f.leakType.iri);
    return emitted.filter((k) => !k || !terms.has(k)).length;
  }
  if (i === 3) return new TextDecoder().decode(required(note(new Map(), new Map())[0]).bytes).trim();
  if (i === 4) return hash('abc');
  const s = openSurvey(Object.entries(cam).map(([n, t]) => fileOf(n, t))),
    f = state(s),
    species = 'Mustela putorius';
  if (i === 5) return s.rows;
  if (i === 6)
    return new Set(
      f.rows.filter((r) => r.species === species).map((r) => get(f.main, r.cells, 'deploymentID')),
    ).size;
  const o = { sensitive: [species], level: 0.1 as const, salt: 'test' };
  if (i === 7) return checkSurvey(s, o).findings.filter((x) => x.reason === 'deployment').length;
  const output = applyPlan(s, 'leave-out', o);
  const next = openSurvey(output.files);
  return (
    (next.species.find((x) => x.name === species)?.rows ?? 0) +
    ' / ' +
    new TextDecoder().decode(required(output.note[0]).bytes).match(/(\d+) records/)?.[1]
  );
}
export function fixed() {
  const r = rng(42);
  const s = openSurvey([
    fileOf(
      'fixed.csv',
      'species,locationID,lat,lon,accuracy\n' +
        Array.from({ length: 50 }, () =>
          ['hidden', 'site', 10 + r() * 0.1, 30 + r() * 0.1, 12000].join(','),
        ).join('\n'),
    ),
  ]);
  return checkSurvey(s, { sensitive: 'all', level: 0.1 }).findings.filter((x) => x.detector === 3).length;
}
export function own(i: number) {
  const o = { sensitive: ['hidden'], salt: 'sample', level: 0.1 as const };
  if (i < 4) {
    let count = 0;
    for (const seed of [101, 202]) {
      const { survey } = planted(seed, !i ? 'none' : i === 1 ? 'locationID' : 'all', i >= 2 ? 6 : 40);
      if (i < 2) {
        const result = checkSurvey(survey, o);
        count +=
          i === 0
            ? result.findings.filter((f) => f.detector === 2 && f.severity !== 'look').length
            : result.sensitiveRows - result.rowsWithLeaks;
      } else {
        const a = applyPlan(survey, 'links', o);
        if (i === 2)
          count += a.recheck.findings.filter((f) => f.detector === 2 && f.severity !== 'look').length;
        else if (
          String(required(a.files[0]).bytes) !==
          String(required(applyPlan(survey, 'links', o).files[0]).bytes)
        )
          count++;
      }
    }
    return i === 1 ? (count === 0 ? 'all' : `${count} missed`) : i === 3 ? count === 0 : count;
  }
  const { s, options } = demoSurvey(15);
  if (i === 4) {
    const r = checkSurvey(s, options);
    return `${required(r.findings.find((f) => f.within === r.closest)).row} / ${r.closest}`;
  }
  if (i === 5) return applyPlan(s, 'links', options).recheck.outcome;
  const r = checkSurvey(s, { ...options, original: undefined });
  return [
    JSON.stringify(s),
    ...(['text', 'csv', 'json'] as const).map((format) => writeReport(r, { format, language: 'en' })),
  ].flatMap(scan).length;
}
