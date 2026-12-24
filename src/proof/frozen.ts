import { med, middle, type Point } from '../core/internal/geo.ts';
import { group } from '../core/internal/neighbourhood.ts';
import { required } from '../core/internal/required.ts';
import frozen from './data/frozen.ts';

function calculate() {
  const rows = frozen['common-species.csv']
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [square, person, day, t, x, y, species] = line.split(',').map(Number) as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      return { square, person, day, t, p: [x, y] as Point, species, month: Math.floor(day / 30) };
    });
  const errors = Array.from({ length: 7 }, () => [] as number[]);
  for (const square of group(rows, (r) => String(r.square)).values())
    for (const r of square) {
      const helpers = square.filter((j) => j.species !== r.species);
      const d = (p: Point) => Math.hypot(p[0] - r.p[0], p[1] - r.p[1]);
      required(errors[0]).push(d([10000, 10000]));
      const day = helpers.filter((j) => j.day === r.day),
        month = helpers.filter((j) => j.month === r.month);
      const own = (j: typeof r) => j.person === r.person,
        near = day.filter(own);
      if (near.length)
        required(errors[1]).push(
          d(near.reduce((a, b) => (Math.abs(a.t - r.t) <= Math.abs(b.t - r.t) ? a : b)).p),
        );
      for (const [i, js] of [near, day, month.filter(own), month, helpers].entries())
        if (js.length) required(errors[i + 2]).push(d(middle(js.map((j) => j.p))));
    }
  return errors;
}
let cached: number[][] | undefined;
export function common(i: number, n: number) {
  cached ??= calculate();
  const a = required(cached[i === 7 ? 1 : i]);
  if (a.length !== n) throw Error('Different number of trials');
  return i === 7 ? a.filter((x) => x < 100).length / n : med(a);
}
