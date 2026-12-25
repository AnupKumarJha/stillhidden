import { digits } from '../coordinates.ts';

/** What spreadsheets and R write for "nothing here". Two such cells share no station. */
export const absent = (s: string) =>
  !s.trim() ||
  /^(?:\[.*|n\/?a\.?|nan|null|none|n\.?d\.?|s\/?[dnf]|sin (?:datos?|fecha|hora|informaci[oó]n|registro)|not (?:recorded|available|known)|unknown|unk|desconocid[oa]|no (?:data|disponible|registrad[oa])|[-–—.?]+|#n\/a)$/i.test(
    s.trim(),
  );

export type Comma = 'thousands' | 'decimal';
const scale: Record<string, number> = { km: 1000, k: 1000, mi: 1609.344, ft: 0.3048, cm: 0.01 };
/**
 * Metres from a cell such as 30, "30 m", "± 15.5 km" or "NA". Null means the text cannot be read.
 * "15,500" is fifteen and a half metres or fifteen and a half kilometres. The caller asks, and passes the answer here.
 */
export function metres(raw: string, comma?: Comma, unit = 1): number | null {
  if (absent(raw)) return 0;
  const m =
    /^(?:[±~≈<≤]|\+\/?-|ca?\.|aprox\.?)?\s*(\d[\d.,\s]*)\s*(km|kms|kil[oó]met(?:ers?|res?|ros?)|mi|miles?|millas?|ft|feet|pies|cm|m\.?|mts?\.?|met(?:ers?|res?|ros?))?$/i.exec(
      digits(raw).trim(),
    );
  if (!m) return null;
  let n = (m[1] ?? '').trim();
  if (/^\d{1,3}(?: \d{3})+$/.test(n)) n = n.replaceAll(' ', '');
  const marks = n.match(/[.,]/g) ?? [];
  if (/^\d{1,3}(?:[.,]\d{3})$/.test(n) && comma) n = comma === 'thousands' ? n.replace(/[.,]/, '') : n;
  else if (marks.length > 1) {
    const last = Math.max(n.lastIndexOf('.'), n.lastIndexOf(','));
    n =
      new Set(marks).size === 1
        ? n.replace(/[.,]/g, '')
        : `${n.slice(0, last).replace(/[.,]/g, '')}.${n.slice(last + 1)}`;
  }
  const value = Number(n.replace(',', '.'));
  if (!Number.isFinite(value)) return null;
  const u = (m[2] ?? '').toLowerCase();
  const factor = !u
    ? unit
    : (scale[/^(?:km|kil)/.test(u) ? 'km' : /^mi/.test(u) ? 'mi' : /^(?:f|p)/.test(u) ? 'ft' : u] ?? 1);
  // Unit arithmetic adds binary noise. No survey states an uncertainty below a tenth of a millimetre.
  return Math.round(value * factor * 1e4) / 1e4;
}
/** A mark followed by exactly three digits, in a file whose other numbers do not settle what it means. */
export function doubtful(cells: string[], axes: string[]) {
  const commas = axes.some((s) => /^\s*[+-]?\d+,\d/.test(digits(s)));
  const mark = commas ? '.' : ',';
  const suspect = (s: string) => new RegExp(`^\\D*\\d{1,3}\\${mark}\\d{3}(?!\\d|[.,])`).test(digits(s));
  if (cells.some((s) => new RegExp(`\\d\\${mark}(?:\\d{1,2}|\\d{4,})(?!\\d|[.,])`).test(digits(s))))
    return [];
  return cells.flatMap((s, i) => (suspect(s) ? [i] : []));
}
