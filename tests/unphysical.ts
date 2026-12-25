/**
 * Surveys no real team could walk: plots about 20 km apart, minutes from one record to the next, mixed with short
 * walks. A typical neighbour in the file is then far away, so no check blames the row order, yet many a row
 * was still recorded beside its neighbour. Found by a reviewer on 25 Dec 2026.
 */
import { applyPlan, openSurvey, type PlanName } from '../src/core/index.ts';

type Place = [number, number];
type Record = { cells: string[]; hidden: boolean; place: Place };
const species = 'Orchis ficta';
const header =
  'catalogNumber,scientificName,eventDate,recordedBy,Transecto,decimalLatitude,decimalLongitude,coordinateUncertaintyInMeters';
export const salt = 'an-unphysical-survey-salt';

function dice(seed: number) {
  let s = seed;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, normal: () => Math.sqrt(-2 * Math.log(next() + 1e-9)) * Math.cos(2 * Math.PI * next()) };
}
export const kilometres = (a: Place, b: Place) =>
  Math.hypot((a[0] - b[0]) * 110.6, (a[1] - b[1]) * 111.3 * Math.cos(a[0] / 57.3));

/** `running` numbers the records in the order they were made. Otherwise a number says nothing. */
export function unphysical(seed: number, running = false): Record[] {
  const { next, normal } = dice(seed),
    anywhere = (): Place => [4 + next() * 0.4, -75 + next() * 0.4],
    step = (p: Place, by: number): Place => [p[0] + normal() * by, p[1] + normal() * by],
    plots = Array.from({ length: 12 }, (_, i) => ({ name: `Z${i * 7 + 3}`, place: anywhere() })),
    records: Record[] = [];
  for (let day = 1; day <= 20; day++)
    for (const who of ['Ana', 'Luz']) {
      let place = anywhere(),
        minute = 360 + next() * 60;
      for (let k = 0; k < 6; k++) {
        const plot = next() < 0.5 ? plots[Math.floor(next() * plots.length)] : undefined;
        place = plot ? step(plot.place, 0.0003) : step(place, 0.002);
        minute += 3 + next() * 15;
        const hidden = next() < 0.06,
          number = running ? records.length + 1 : Math.floor(next() * 1e7),
          two = (n: number) => String(Math.floor(n)).padStart(2, '0'),
          axis = (x: number) => (hidden ? (Math.floor(x * 10) / 10 + 0.05).toFixed(2) : x.toFixed(5));
        records.push({
          hidden,
          place,
          cells: [
            `N${String(number).padStart(7, '0')}`,
            hidden ? species : `Avis ${k % 3}`,
            `2026-04-${two(day)}T${two(minute / 60)}:${two(minute % 60)}`,
            who,
            plot?.name ?? '',
            axis(place[0]),
            axis(place[1]),
            hidden ? '7900' : '12',
          ],
        });
      }
    }
  return records;
}
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const table = (bytes: Uint8Array) =>
  text(bytes)
    .replace(/^\ufeff/, '')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(','));

/** Rows a stranger can place by looking at who stands next to them. `sort` says how the stranger lines them up. */
export function placed(
  published: string[][],
  truth: (row: string[]) => Place,
  sort?: (row: string[]) => string,
) {
  const rows = sort ? [...published].sort((a, b) => sort(a).localeCompare(sort(b))) : published,
    at = (r: string[]): Place => [Number(r[5]), Number(r[6])],
    reach = { tried: 0, close: 0 };
  for (const [i, r] of rows.entries()) {
    if (r[1] !== species) continue;
    // Only a neighbour inside the published square can be a clue.
    const half = Number(r[7]) > 20_000 ? 0.5 : 0.05,
      beside = [rows[i - 1], rows[i + 1]].filter(
        (o): o is string[] =>
          !!o &&
          o[1] !== species &&
          Math.abs(at(o)[0] - at(r)[0]) <= half + 1e-6 &&
          Math.abs(at(o)[1] - at(r)[1]) <= half + 1e-6,
      );
    if (!beside.length) continue;
    reach.tried++;
    const guess = [0, 1].map((k) => beside.reduce((a, o) => a + Number(at(o)[k]), 0) / beside.length);
    if (kilometres(guess as Place, truth(r)) < 0.3) reach.close++;
  }
  return reach;
}
/** Repair one such survey. Gives the published rows, the same rows put back in their old order, and the truth. */
export function repaired(records: Record[], plan: PlanName) {
  const bytes = new TextEncoder().encode(
      `${[header, ...records.map((r) => r.cells.join(','))].join('\n')}\n`,
    ),
    survey = openSurvey([{ name: 'survey.csv', bytes }]),
    result = applyPlan(survey, plan, { sensitive: [species], level: 0.1, salt }),
    published = table(result.files.find((f) => f.name === 'survey.csv')?.bytes ?? new Uint8Array()),
    names = new Map(
      (result.privateKey ? table(result.privateKey.bytes) : []).map((r) => [r[1] ?? '', r[0] ?? '']),
    ),
    index = new Map(records.map((r, i) => [r.cells[0] ?? '', i])),
    line = (r: string[]) => index.get(names.get(r[0] ?? '') ?? r[0] ?? '') ?? -1;
  return {
    outcome: result.recheck.outcome,
    note: result.note.map((f) => text(f.bytes)).join('\n'),
    published,
    inOldOrder: [...published].sort((a, b) => line(a) - line(b)),
    truth: (r: string[]): Place => records[line(r)]?.place ?? [0, 0],
  };
}
