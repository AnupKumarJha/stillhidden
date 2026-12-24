import { applyPlan, openSurvey } from '../core/index.ts';
import { axis, scan } from '../core/internal/coordinates.ts';
import { diagonal, dist, levels, type Point, toSquare } from '../core/internal/geo.ts';
import { distanceError, heading, offset } from '../core/internal/locality.ts';
import { fromMgrs, toUtm, utmBand } from '../core/internal/projection.ts';
import { get, state } from '../core/internal/read/survey.ts';
import { fileOf } from '../core/internal/read/table.ts';
import { required } from '../core/internal/required.ts';
import cross from './data/crosscheck.ts';
import { rng } from './plant.ts';
export function geo(i: number) {
  const args = [
    [0, 1],
    [60, 1],
    [30, 0.1],
    [85, 0.1],
    [0, 0.01],
    [60, 0.01],
    [30, 0.001],
    [0, 1 / 60],
    [60, 0.1 / 60],
    [30, 1 / 3600],
    [10.27, 0.01],
    [10, 0.5],
  ];
  if (i < 12) return diagonal(...(args[i] as Point)) / (i >= 10 ? 1000 : 1);
  if (i < 14) {
    const u = toUtm(40.5, -73.5, 18, true);
    return i === 12 ? u.e - 500000 : u.n;
  }
  if (i < 16) {
    const u = toUtm(43 + 38 / 60 + 33.24 / 3600, -79 - 23 / 60 - 13.7 / 3600);
    return i === 14 ? u.e : u.n;
  }
  if (i < 18)
    return Math.max(
      ...cross['utm_mgrs.csv']
        .trim()
        .split('\n')
        .slice(1)
        .map((line) => {
          const [a, b, z, , e, n, g] = line.split(',') as [
            string,
            string,
            string,
            string,
            string,
            string,
            string,
          ];
          const m = required(/^(\d+)(\w)(\w\w)(\d+)$/.exec(g));
          const p =
            i === 16
              ? ([+a, +b] as Point)
              : required(fromMgrs(+z, required(m[2]), required(m[3]), required(m[4]))).p;
          const u = toUtm(...p, +z);
          return Math.hypot(u.e - +e, u.n - +n);
        }),
    );
  if (i === 18)
    return Math.max(
      ...cross['geodesic.csv']
        .trim()
        .split('\n')
        .slice(1)
        .map((line) => {
          const [a, b, c, d, m] = line.split(',').map(Number) as [number, number, number, number, number];
          return Math.abs(dist(a, b, c, d) / m - 1);
        }),
    );
  const u = toUtm(51.500721, -0.12443);
  return i === 19 ? u.e : u.zone + utmBand(51.500721);
}
export function blur(i: number) {
  if (!i) return levels.join(', ');
  if (i === 1) {
    const s = openSurvey([
      fileOf(
        'ala.csv',
        'species,decimalLatitude,decimalLongitude\nhidden,-35.12345,146.67890\nopen,-35.0,146.0',
      ),
    ]);
    const cleaned = openSurvey(
      applyPlan(s, 'leave-out', { sensitive: ['hidden'], level: 0.1, salt: 'ala' }).files,
    );
    const row = state(cleaned).rows.find((r) => r.species === 'hidden');
    return row
      ? [
          get(state(cleaned).main, row.cells, 'decimalLatitude'),
          get(state(cleaned).main, row.cells, 'decimalLongitude'),
        ].join(', ')
      : ', ';
  }
  if (i === 5) {
    const s = openSurvey([
      fileOf(
        'ala.csv',
        'species,decimalLatitude,decimalLongitude\nhidden,-35.0,146.0\nopen,-35.29187,149.100137',
      ),
    ]);
    const cleaned = openSurvey(
      applyPlan(s, 'links', { sensitive: ['hidden'], level: 0.1, salt: 'ala' }).files,
    );
    const f = state(cleaned),
      row = required(f.rows.find((r) => r.species === 'open'));
    return [get(f.main, row.cells, 'decimalLatitude'), get(f.main, row.cells, 'decimalLongitude')].join(', ');
  }
  if (i <= 6) {
    const [a, b, rule] = required(
      [
        [-35.12345, 146.6789, -1],
        [-37.046409, 146.239014, 1],
        [-18.406655, 146.2541, 2],
        [-42.067518, 145.278568, 3],
        [-35.29187, 149.100137, 0],
        [-35.276771, 149.112539, 1],
      ][i - 1],
    ) as [number, number, number];
    const sq = toSquare(a, b, required(levels[rule]));
    return [sq.latitude, sq.longitude].join(', ');
  }
  if (i === 7) return (dist(-0.1, 0, 0.1, 0) * dist(0, 0, 0, 0.2)) / 1e6;
  const r = rng(20261224);
  let sum = 0;
  for (let n = 0; n < 20000; n++) sum += dist(36 + r() * 0.2, r() * 0.2, 36 + r() * 0.2, r() * 0.2);
  return sum / 2e7;
}
export function squareOffsets() {
  const r = rng(20261224);
  let sum = 0;
  for (let i = 0; i < 20000; i++) {
    let x = 0,
      y = 0;
    for (let k = 0; k < 50; k++) {
      x += r() * 2 - 1;
      y += r() * 2 - 1;
    }
    sum += (Math.hypot(x, y) * 0.69) / 0.7652 / 50;
  }
  return sum / 20000;
}
const harmless = [
  '12.5 km NE of camp, 3.250 kg, 14.125 cm',
  'wing 12.345 tail 14.567',
  '2026-03-14 04:12:33',
  'ISBN 978-3-16-148410-0',
  'pH 7.125, temp 21.375',
  'catalogue 123456 7890123',
  'ratio 0.123/0.456',
  'collected 12 E of road, 5 N of bridge',
  'Quadrat 12 S 34 E',
  '32 1234567 7654321',
  'weight 12.345, 118.644 g',
  '1.234 5.678',
];
export function written(i: number, t: string) {
  if (i === 2) return axis(t).toFixed(4);
  if (i < 12) {
    const p = required(scan(t)[0]),
      n = [3, 4, 10].includes(i) ? 3 : 4;
    return [p.lat.toFixed(n), p.lon.toFixed(i === 4 ? 2 : n)].join(', ');
  }
  if (i === 12) return harmless.flatMap(scan).length;
  if (i === 13) return ['N', 'NE', 'NNE'].map(heading).join(', ');
  if (i === 14) return 2 * 10 * Math.sin((heading('NE') * Math.PI) / 360);
  if (i === 15) return required(offset('8 km E and 6 km N')).half / 1000;
  if (i === 16)
    return [10.1, 10.25, 10.5, 10.6, 10.75, 10, 15, 30, 33, 100, 140, 200, 1000, 2000].filter(
      (n, k) => distanceError(n) === [0.05, 0.125, 0.25, 0.05, 0.125, 0.5, 0.5, 0.5, 0.5, 5, 5, 5, 50, 50][k],
    ).length;
  const p = required(offset(t));
  return `${p.d / 1000} km, ${p.dir}`;
}
