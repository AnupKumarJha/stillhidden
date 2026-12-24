import { required } from './required.ts';
export function distanceError(d: number) {
  const f = d % 1;
  if (f === 0.5) return 0.25;
  if (f === 0.25 || f === 0.75) return 0.125;
  if (f) return 0.5 / 10 ** (String(d).split('.')[1]?.length ?? 1);
  return d >= 100 && d % 10 === 0 ? (d >= 1000 && d % 100 === 0 ? 50 : 5) : 0.5;
}
export const heading = (d: string) => 45 / 2 ** (d.length - 1);
export function offset(text: string) {
  const pattern =
    /(\d+(?:[.,]\d+)?)\s*(km|mi|m)\s+(?:al |ao )?(north|south|east|west|norte|sur|sul|este|oeste|leste|[nsewo]{1,3})\b/gi;
  const parts = [...text.matchAll(pattern)].map((m) => {
    const d = Number(required(m[1]).replace(',', '.')),
      unit = required(m[2]).toLowerCase(),
      scale = unit === 'km' ? 1000 : unit === 'mi' ? 1609.344 : 1;
    const word = required(m[3]).toUpperCase(),
      dir = word.length > 3 || word === 'SUR' || word === 'SUL' ? required(word[0]) : word;
    return { dir, d: d * scale, error: distanceError(d) * scale };
  });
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
