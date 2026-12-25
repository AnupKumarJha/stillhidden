import { skip } from './links.ts';
import type { State } from './read/survey.ts';
import { required } from './required.ts';

const numbered = (s: string) => /^(.*?)(\d{1,12})(\D*)$/.exec(s.trim());

/**
 * Columns whose numbers grow with the date: running numbers, picture names, weeks of the season. Once a date has been
 * shortened such a number still says between which two dated rows the record was made, so it has to go as well.
 * The order check cannot be left to find this. It asks where a typical neighbour stands, and in a survey that
 * jumps about the typical neighbour is far away while many a real one is close.
 */
export function followsDates(f: State, open: State['rows']): string[] {
  const dated = open.filter((r) => Number.isFinite(r.date.time)).sort((a, b) => a.date.time - b.date.time);
  return f.main.keys.filter((name, i) => {
    if (skip.test(name) || /Elevation|Depth/.test(name)) return false;
    const series = new Map<string, { n: number; time: number }[]>();
    for (const r of dated) {
      const m = numbered(r.cells[i] ?? '');
      if (!m) continue;
      const kind = `${m[1]}|${m[3]}`,
        list = series.get(kind) ?? [];
      list.push({ n: Number(m[2]), time: r.date.time });
      series.set(kind, list);
    }
    let up = 0,
      down = 0;
    for (const list of series.values())
      for (let step = 1; step < list.length; step *= 2)
        for (let k = step; k < list.length; k++) {
          const a = required(list[k - step]),
            b = required(list[k]);
          if (a.time === b.time || a.n === b.n) continue;
          if (b.n > a.n) up++;
          else down++;
        }
    return Math.max(up, down) > 0 && Math.max(up, down) >= 0.75 * (up + down);
  });
}
