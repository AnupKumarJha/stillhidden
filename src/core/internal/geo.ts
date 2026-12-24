import { means } from '../averaging-table.ts';
import type { Level } from '../types.ts';
import { required } from './required.ts';
export const levels: Level[] = [1, 0.1, 0.01, 0.001];
const rad = Math.PI / 180,
  e2 = 0.00669437999014;
export type Point = [number, number];
export function dist(a: number, b: number, c: number, d: number) {
  const dl = (((d - b + 540) % 360) - 180) * rad,
    dy = (c - a) * rad,
    phi = ((a + c) * rad) / 2;
  if (Math.max(Math.abs(dl), Math.abs(dy)) > 3 * rad) {
    const h = Math.sin(dy / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dl / 2) ** 2;
    return 12742017.6 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const w = 1 - e2 * Math.sin(phi) ** 2,
    N = 6378137 / Math.sqrt(w);
  return Math.hypot(((N * (1 - e2)) / w) * dy, N * Math.cos(phi) * dl);
}
export const diagonal = (a: number, c: number) => dist(a - c / 2, 0, a + c / 2, c);
export const typical = (a: number, c: number) =>
  0.3989 * Math.sqrt(dist(a - c / 2, 0, a + c / 2, 0) * dist(a, 0, a, c));
export const between = (a: Point, b: Point) => dist(...a, ...b);
export function med(v: number[]) {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b),
    h = s.length >> 1;
  return s.length % 2 ? required(s[h]) : (required(s[h - 1]) + required(s[h])) / 2;
}
export function pct(v: number[], p: number) {
  if (!v.length) return NaN;
  return required([...v].sort((a, b) => a - b)[Math.floor(v.length * p)]);
}
export const middle = (v: Point[]): Point => [med(v.map((p) => p[0])), med(v.map((p) => p[1]))];
export function toSquare(latitude: number, longitude: number, level: Level) {
  if (!levels.includes(level) || !(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180))
    throw new RangeError('Invalid grid');
  const round = (n: number) => Math.sign(n) * Math.round(Math.abs(n) * (1 / level) + 1e-11) * level;
  const a = round(latitude),
    b = round(longitude),
    places = levels.indexOf(level);
  return {
    latitude: a.toFixed(places),
    longitude: (b === 180 ? -180 : b).toFixed(places),
    uncertainty: Math.ceil(diagonal(a, level) / 2),
  };
}
export function blurredAgain(copies: number, first: number) {
  if (!Number.isInteger(copies) || copies < 1 || copies > 50 || !Number.isFinite(first) || first < 0)
    throw new RangeError('Invalid range');
  return {
    aroundThePlace: first / Math.sqrt(copies),
    insideOneSquare: (first * required(means[copies - 1])) / required(means[0]),
    sameEveryTime: first,
  };
}
export type Area = { p: Point; side: number; r: number };
export function overlap(areas: Area[]) {
  let south = -90,
    north = 90,
    west = -180,
    east = 180;
  for (const {
    p: [a, b],
    side,
    r,
  } of areas) {
    const dy = side ? side / 2 : r / 110574,
      dx = side ? side / 2 : r / (111320 * Math.cos(a * rad));
    south = Math.max(south, a - dy);
    north = Math.min(north, a + dy);
    west = Math.max(west, b - dx);
    east = Math.min(east, b + dx);
  }
  if (north <= south || east <= west) return null;
  const pts: Point[] = [];
  let x = 0,
    y = 0;
  for (let i = 0; i < 240; i++)
    for (let j = 0; j < 240; j++) {
      const p: Point = [
        south + ((i + 0.5) / 240) * (north - south),
        west + ((j + 0.5) / 240) * (east - west),
      ];
      if (areas.every((a) => a.side || between(p, a.p) <= a.r)) {
        pts.push(p);
        x += p[0];
        y += p[1];
      }
    }
  if (!pts.length) return null;
  const centre: Point = [x / pts.length, y / pts.length],
    errors = pts.map((p) => between(p, centre));
  return { centre, half: med(errors), nine: pct(errors, 0.9) };
}
