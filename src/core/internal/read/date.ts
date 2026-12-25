import { InputProblem, type OpenOptions } from '../../types.ts';
import { digits } from '../coordinates.ts';
import { required } from '../required.ts';
import { absent } from './values.ts';

const months =
  'jan ene jan feb feb fev mar mar mar apr abr abr may may mai jun jun jun jul jul jul aug ago ago sep sep set oct oct out nov nov nov dec dic dez'.split(
    ' ',
  );
const month = (name: string) => Math.floor(months.indexOf(name.toLowerCase().slice(0, 3)) / 3) + 1;
export type Stamp = {
  time: number;
  precision: 'instant' | 'day' | 'month' | 'year' | 'withheld';
  iso: string;
  /** Some date or time text was present and could not be read. */
  unread?: boolean;
};
export const none: Stamp = { time: NaN, precision: 'withheld', iso: '' };
const illegible: Stamp = { ...none, unread: true };

// Excel separates "a. m." with a no-break space, some versions a narrow one.
const tidy = (s: string) =>
  digits(s)
    .replace(/[\u202f\u2007\u2009]/g, ' ')
    .trim();
const numeric = /^(\d\d?)([/.-])(\d\d?)\2(\d{4}|\d\d)(?!\d)/;
export function order(values: string[], choice?: OpenOptions['dateOrder']) {
  let a = 0,
    b = 0,
    c = 0;
  values.forEach((s, i) => {
    const m = numeric.exec(tidy(s));
    if (m) {
      // Dates written with dots put the day first. Only slashes and hyphens are open to question.
      if (m[2] !== '.') c = i + 2;
      if (+required(m[1]) > 12) a = i + 2;
      if (+required(m[3]) > 12) b = i + 2;
    }
  });
  if (a && b) throw new InputProblem('mixed-order', [a, b]);
  if (c && !a && !b && !choice) throw new InputProblem('date-order', [c]);
  return a ? 'dmy' : b ? 'mdy' : choice;
}

/** Minutes after midnight and the offset written with them, or null when the text is not a time of day. */
export function clock(raw: string): { minutes: number; zone?: string } | null {
  // An interval begins somewhere. Its first moment is enough to find a neighbour in time.
  let s = tidy(raw).split('/')[0]?.trim().toLowerCase() ?? '';
  const zone = /(?<=\d\s*)(z|[+-]\d\d:?\d\d)$/.exec(s)?.[1];
  if (zone) s = s.slice(0, -zone.length).trim();
  const half = /\s*([ap])\.?\s*m\.?$/.exec(s);
  if (half) s = s.slice(0, half.index);
  if (/^0?[.,]\d+$/.test(s) && !half) return { minutes: Number(s.replace(',', '.')) * 1440, zone };
  const m =
    /^(\d\d?)\s*(?:[:.h]|hrs?\.?)\s*(\d\d)(?:\s*(?:[:.m']|min\.?)\s*(?:(\d\d)(?:[.,]\d+)?\s*s?)?)?\s*(?:h|hrs?|horas?)?\.?$/.exec(
      s,
    ) ??
    /^(\d{1,2})(\d\d)(\d\d)?\s*(?:h|hrs?|horas?)?\.?$/.exec(s) ??
    (half ? /^(\d\d?)$/ : /^(\d\d?)\s*(?:h|hrs?|horas?)\.?$/).exec(s);
  if (!m) return null;
  let hour = +required(m[1]);
  const minute = +(m[2] ?? 0),
    second = +(m[3] ?? 0);
  if (half && hour <= 12) hour = (hour % 12) + (half[1] === 'p' ? 12 : 0);
  if (hour > 23 || minute > 59 || second > 59) return null;
  return { minutes: hour * 60 + minute + second / 60, zone };
}

// Spreadsheets read 00 to 29 as this century.
const year = (y: string) => (y.length === 4 ? y : String(+y < 30 ? 2000 + +y : 1900 + +y));
function calendar(s: string, choice: OpenOptions['dateOrder']): { parts: string[]; rest: string } | null {
  let m = /^(\d{4})(\d\d)(\d\d)(?=$|[ T])/.exec(s);
  if (m) return { parts: m.slice(1, 4), rest: s.slice(m[0].length) };
  m = /^(\d{4})(?:([-/.])(\d\d?)(?:\2(\d\d?))?)?(?=$|[ T,])/.exec(s);
  if (m) return { parts: [m[1], m[3], m[4]].filter((x) => x !== undefined), rest: s.slice(m[0].length) };
  m = numeric.exec(s);
  if (m) {
    const swap = choice === 'mdy' && m[2] !== '.';
    return {
      parts: [year(required(m[4])), required(m[swap ? 1 : 3]), required(m[swap ? 3 : 1])],
      rest: s.slice(m[0].length),
    };
  }
  m = /^(\d\d?)[/.-](\d{4})$/.exec(s);
  if (m) return { parts: [required(m[2]), required(m[1])], rest: '' };
  s = s.replace(
    /^(?:mon|tue|wed|thu|fri|sat|sun|lun|martes|mi[eé]|jue|vie|s[aá]b|dom|seg|ter[cç]a|qua|qui|sex)[a-zé-]*\.?,?\s+(?=\S)/i,
    '',
  );
  m = /^(\d\d?)(?:\s+de)?[\s./-]+([a-zç]+)\.?(?:\s+del?)?[\s,./-]+(\d{4}|\d\d)(?!\d)/i.exec(s);
  if (m && month(required(m[2])) > 0)
    return {
      parts: [year(required(m[3])), String(month(required(m[2]))), required(m[1])],
      rest: s.slice(m[0].length),
    };
  m = /^([a-zç]+)\.?\s+(\d\d?)(?:st|nd|rd|th)?,?\s+(\d{4})(?!\d)/i.exec(s);
  if (m && month(required(m[1])) > 0)
    return {
      parts: [required(m[3]), String(month(required(m[1]))), required(m[2])],
      rest: s.slice(m[0].length),
    };
  m = /^([a-zç]+)\.?(?:\s+del?)?[\s./-]+(\d{4})$/i.exec(s);
  if (m && month(required(m[1])) > 0)
    return { parts: [required(m[2]), String(month(required(m[1])))], rest: '' };
  return null;
}
export function stamp(raw: string, choice?: OpenOptions['dateOrder'], utc = false, time = ''): Stamp {
  let s = tidy(raw);
  if (absent(s)) return none;
  const serial = /^\d{5}(?:[.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : 0;
  if (serial >= 20000 && serial <= 60000)
    s = new Date(Math.round((serial - 25569) * 1440) * 60000)
      .toISOString()
      .slice(0, Number.isInteger(serial) ? 10 : 16);
  const interval = /^(\d{4}[^/]*)\/(\d{4}.*)$/.exec(s);
  if (interval) {
    const [a, b] = [
      stamp(required(interval[1]), choice, utc).iso,
      stamp(required(interval[2]), choice, utc).iso,
    ];
    if (!a || !b) return illegible;
    const first = stamp(required(interval[1]), choice, utc);
    if (a === b && first.precision === 'instant') return first;
    return stamp(a.slice(0, [10, 7, 4].find((n) => a.slice(0, n) === b.slice(0, n) && a.length >= n) ?? 0));
  }
  // ISO 8601 lets the end of an interval drop what it shares with the start.
  s = s.replace(/^(\d{4}-\d\d)-\d\d\/\d\d$/, '$1');
  const found = calendar(s, choice);
  if (!found) return illegible;
  const [y, mo, d] = found.parts;
  const iso = found.parts.map((x) => x.padStart(2, '0')).join('-');
  const base = Date.UTC(+required(y), Number(mo || 1) - 1, Number(d || 1));
  if (!Number.isFinite(base) || !new Date(base).toISOString().startsWith(iso)) return illegible;
  const rest = found.rest.replace(/^[T ,]+/, '');
  const text = rest || (absent(time) ? '' : time);
  const at = d && text ? clock(text) : null;
  const zone = at?.zone && at.zone !== 'z' ? at.zone.replace(':', '') : '';
  const ahead = utc && zone ? (zone[0] === '-' ? -1 : 1) * (+zone.slice(1, 3) * 60 + +zone.slice(3, 5)) : 0;
  return {
    time: base / 60000 + (at?.minutes ?? 0) - ahead,
    iso,
    precision: at ? 'instant' : d ? 'day' : mo ? 'month' : 'year',
    ...(text && d && !at ? { unread: true } : {}),
  };
}
