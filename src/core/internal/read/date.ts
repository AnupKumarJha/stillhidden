import { InputProblem, type OpenOptions } from '../../types.ts';
import { digits } from '../coordinates.ts';
import { required } from '../required.ts';

const months =
  'jan ene jan feb feb fev mar mar mar apr abr abr may may mai jun jun jun jul jul jul aug ago ago sep sep set oct oct out nov nov nov dec dic dez'.split(
    ' ',
  );
export type Stamp = {
  time: number;
  precision: 'instant' | 'day' | 'month' | 'year' | 'withheld';
  iso: string;
};
export const none: Stamp = { time: NaN, precision: 'withheld', iso: '' };
export function order(values: string[], choice?: OpenOptions['dateOrder']) {
  let a = 0,
    b = 0,
    c = 0;
  values.forEach((s, i) => {
    const m = /^(\d\d?)[/-](\d\d?)[/-]\d{4}/.exec(digits(s).trim());
    if (m) {
      c = i + 2;
      if (+required(m[1]) > 12) a = c;
      if (+required(m[2]) > 12) b = c;
    }
  });
  if (a && b) throw new InputProblem('mixed-order', [a, b]);
  if (c && !a && !b && !choice) throw new InputProblem('date-order', [c]);
  return a ? 'dmy' : b ? 'mdy' : choice;
}
export function stamp(raw: string, choice?: OpenOptions['dateOrder'], utc = false): Stamp {
  let s = digits(raw).trim();
  if (!s) return none;
  if (+s >= 20000 && +s <= 60000)
    s = new Date((+s - 25569) * 86400000).toISOString().slice(0, Number.isInteger(+s) ? 10 : 19);
  if (/^\d{4}\/\d{1,2}\/\d{1,2}(?:$|[ T])/.test(s))
    s = s.replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/, '$1-$2-$3');
  const interval = /^(\d{4}[^/]*)\/(\d{4}.*)$/.exec(s);
  if (interval) {
    const [a, b] = [
      stamp(required(interval[1]), choice, utc).iso,
      stamp(required(interval[2]), choice, utc).iso,
    ];
    if (!a || !b) return none;
    return stamp(a.slice(0, [10, 7, 4].find((n) => a.slice(0, n) === b.slice(0, n) && a.length >= n) ?? 0));
  }
  s = s
    .replace(/^(\d\d?)[/-](\d\d?)[/-](\d{4})/, (_, a, b, y) =>
      choice === 'mdy' ? `${y}-${a}-${b}` : `${y}-${b}-${a}`,
    )
    .replace(
      /^(\d\d?)(?: de)?[ -]([a-zç]+)\.?(?: de)?[ -](\d{4})/i,
      (_, d, m, y) => `${y}-${Math.floor(months.indexOf(m.toLowerCase().slice(0, 3)) / 3) + 1}-${d}`,
    )
    .replace(
      /^([a-zç]+)\.?\s+(\d\d?),?\s+(\d{4})/i,
      (_, m, d, y) => `${y}-${Math.floor(months.indexOf(m.toLowerCase().slice(0, 3)) / 3) + 1}-${d}`,
    );
  const m =
    /^(\d{4})(?:-(\d\d?)(?:-(\d\d?)(?:[ T](\d\d?):(\d\d)(?::(\d\d)(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?)?)?$/.exec(
      s,
    );
  if (!m) return none;
  const [, y, mo, d, h, mi, sec, zone] = m;
  const iso = [y, mo, d]
    .filter((x): x is string => Boolean(x))
    .map((x) => x.padStart(2, '0'))
    .join('-');
  const time = Date.UTC(
    +required(y),
    Number(mo || 1) - 1,
    Number(d || 1),
    +(h || 0),
    +(mi || 0),
    +(sec || 0),
  );
  if (!Number.isFinite(time) || !new Date(time).toISOString().startsWith(iso) || +(mi || 0) > 59) return none;
  const instant =
    utc && zone ? Date.parse(`${iso}T${required(h).padStart(2, '0')}:${mi}:${sec || '00'}${zone}`) : time;
  return { time: instant / 60000, iso, precision: h ? 'instant' : d ? 'day' : mo ? 'month' : 'year' };
}
