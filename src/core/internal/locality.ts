import { required } from './required.ts';
export function distanceError(d: number) {
  const f = d % 1;
  if (f === 0.5) return 0.25;
  if (f === 0.25 || f === 0.75) return 0.125;
  if (f) return 0.5 / 10 ** (String(d).split('.')[1]?.length ?? 1);
  return d >= 100 && d % 10 === 0 ? (d >= 1000 && d % 100 === 0 ? 50 : 5) : 0.5;
}
export const heading = (d: string) => 45 / 2 ** (d.length - 1);
const fullWords: Record<string, string> = {
  north: 'N',
  norte: 'N',
  south: 'S',
  sur: 'S',
  sul: 'S',
  east: 'E',
  este: 'E',
  leste: 'E',
  west: 'W',
  oeste: 'W',
  northeast: 'NE',
  noreste: 'NE',
  nordeste: 'NE',
  northwest: 'NW',
  noroeste: 'NW',
  southeast: 'SE',
  sureste: 'SE',
  sudeste: 'SE',
  southwest: 'SW',
  suroeste: 'SW',
  sudoeste: 'SW',
};
const dir3 = 'NNE|NNW|NNO|ENE|ESE|SSE|SSW|SSO|WNW|WSW|ONO|OSO';
const dir2Any = 'NE|NW|SW';
const dir2Upper = 'NO|SE|SO';
const dir1Upper = 'N|S|E|W|O';
const words = Object.keys(fullWords).join('|');
export function offset(text: string) {
  // Match full compass words (case-insensitive) or valid 16-point compass abbreviations.
  // Require uppercase for short abbreviations that collide with common words (en, on, no, so, se, es, new).
  const pattern = new RegExp(
    `(\\d+(?:[.,]\\d+)?)\\s*(km|mi|m)\\s+(?:(?:al|ao|a|to the)\\s+)?(${words}|${dir3}|${dir2Any}|${dir2Upper}|${dir1Upper})\\b`,
    'gi',
  );
  const parts = [...text.matchAll(pattern)]
    .map((m) => {
      const raw = required(m[3]),
        lower = raw.toLowerCase();
      if (!(lower in fullWords)) {
        const up = raw.toUpperCase();
        if (up.length <= 2 && /^(N|S|E|W|O|NO|SE|SO)$/.test(up) && raw !== up) return null;
      }
      const d = Number(required(m[1]).replace(',', '.')),
        unit = required(m[2]).toLowerCase(),
        scale = unit === 'km' ? 1000 : unit === 'mi' ? 1609.344 : 1;
      const dir = fullWords[lower] ?? raw.toUpperCase();
      return { dir, d: d * scale, error: distanceError(d) * scale };
    })
    .filter((x): x is { dir: string; d: number; error: number } => x !== null);
  const [a, b] = parts;
  if (!a) return null;
  const across = b && /^[NS]$/.test(a.dir) !== /^[NS]$/.test(b.dir);
  return {
    ...a,
    half: across
      ? Math.hypot(a.error, b.error)
      : Math.hypot(a.error, 2 * a.d * Math.sin((heading(a.dir) * Math.PI) / 360)),
  };
}
