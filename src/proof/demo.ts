import { examine } from '../core/internal/check.ts';
import { between, overlap, type Point } from '../core/internal/geo.ts';
import { openOriginal, openSurvey, state, verified } from '../core/internal/read/survey.ts';
import { fileOf } from '../core/internal/read/table.ts';
import { applyPlan } from '../core/internal/repair.ts';
import { required } from '../core/internal/required.ts';
import demo from './data/demo.ts';
export const sensitive = ['Lucernictis ficta'];
const first = demo['survey-first-copy.csv'],
  second = demo['survey-second-copy.csv'];
const photo = JSON.parse(demo['photo-position.json']) as {
  lat: number;
  lon: number;
  error: number;
  file: string;
};
export function demoSurvey(flags: number) {
  const lines = first.trimEnd().split('\n'),
    a = required(lines[29]).split(','),
    b = required(second.split('\n')[29]).split(',');
  for (const i of [1, 2, 3, 6, 7, 9])
    if (flags & ([6, 7].includes(i) ? 1 : i === 3 ? 4 : i === 9 ? 8 : 2)) a[i] = required(b[i]);
  lines[29] = a.join(',');
  const s = openSurvey([fileOf('survey.csv', lines.join('\n'))]);
  if (flags & 8) state(s).pictures.set(photo.file, { point: [photo.lat, photo.lon], error: photo.error });
  const original = openOriginal([fileOf('private.csv', demo['survey-private-original.csv'])], s);
  const options = {
    sensitive,
    original,
    older: flags & 1 ? openSurvey([fileOf('older.csv', first)]) : undefined,
    salt: 'invented',
  };
  return { s, options };
}
export function illustrate(flags: number, fix = false) {
  const { s, options } = demoSurvey(fix ? 15 : flags);
  const { hidden, evidence } = examine(s, options),
    r = required(hidden[0]),
    truth = required(verified(s, options.original, hidden).get(r));
  let distance = between(truth, required(r.p)),
    clue = 0;
  for (const e of evidence) {
    if (e.severity === 'look') continue;
    let point = e.p;
    if (e.reason === 'overlap' && options.older) {
      const old = required(state(options.older).rows[28]);
      point = overlap([r, old].map((row) => ({ p: required(row.p), r: row.u, side: 0 })))?.centre;
    }
    if (!point) continue;
    const d = between(truth, point);
    if (d < distance) {
      clue = e.d === 5 ? 8 : e.d === 7 ? 1 : e.reason === 'equal' ? 4 : 2;
      distance = d;
    }
  }
  if (fix) {
    const output = applyPlan(s, 'links', options);
    const clean = state(openSurvey(output.files)),
      row = required(clean.rows.find((j) => j.species === sensitive[0]));
    distance = between(truth, row.p as Point);
    clue = 0;
  }
  return { distance: Number(distance.toPrecision(2)), clue };
}
