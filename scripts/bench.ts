import { writeFileSync } from 'node:fs';
import { applyPlan } from '../src/core/index.ts';
import { examine } from '../src/core/internal/check.ts';
import { value } from '../src/core/internal/detect.ts';
import { between, typical } from '../src/core/internal/geo.ts';
import { required } from '../src/core/internal/required.ts';
import { planted } from '../src/proof/plant.ts';

const rows = [],
  repair = [];
for (const field of [
  'none',
  'locationID',
  'eventID',
  'parentEventID',
  'habitat',
  'locality',
  'custom',
  'recordNumber',
  'associatedMedia',
  'eventDate',
  'day',
  'month',
  'order',
]) {
  let total = 0,
    hits = 0,
    missed = 0,
    half = 0,
    nine = 0,
    surroundings = 0,
    wrong = 0,
    unmeasured = 0;
  for (let n = 1; n <= 12; n++) {
    const { survey, truth } = planted(n * 101, field);
    const { hidden, evidence, f } = examine(survey, { sensitive: ['hidden'], level: 0.1 });
    total += hidden.length;
    for (const row of hidden) {
      const p = required(truth.get(value(f, row, 'occurrenceID'))),
        threshold = typical(p[0], 0.1);
      const links = evidence.filter((e) => e.row === row && e.severity !== 'look' && e.p);
      const area = links.find((e) => e.reason === 'surroundings');
      if (area?.p) {
        surroundings++;
        if (between(area.p, p) > threshold) wrong++;
      }
      // A link found from too few rows has no predicted distance to score.
      const best = links.filter((e) => e.d === 2).sort((a, b) => (a.w ?? Infinity) - (b.w ?? Infinity))[0];
      if (!best?.p) continue;
      hits++;
      if (best.w === undefined) {
        unmeasured++;
        continue;
      }
      const d = between(best.p, p);
      if (d <= best.w) half++;
      if (d <= required(best.nine)) nine++;
      if (d > threshold) missed++;
    }
  }
  rows.push({ field, total, hits, missed, half, nine, surroundings, wrong, unmeasured });
  console.log(rows.at(-1));
}
for (let n = 1; n <= 12; n++) {
  const { survey } = planted(n * 101, 'all');
  for (const name of ['links', 'links-wider', 'links-neighbours'] as const) {
    const { recheck } = applyPlan(survey, name, { sensitive: ['hidden'], level: 0.1, salt: 'benchmark' });
    repair.push({ seed: n * 101, name, remaining: recheck.rowsWithLeaks, closest: recheck.closest });
  }
}
writeFileSync('docs/benchmark.json', `${JSON.stringify({ rows, repair }, null, 2)}\n`);
