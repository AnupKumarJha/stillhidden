/**
 * The same list for Known Answer, whose Cases page runs it beside other projects' lists. That format refuses a number written
 * as text, so a position such as "-121.1761" is given there as a number. Nothing else changes.
 */
import { groups as list } from './checks.ts';

type Value = string | number | boolean;
const asNumber = (v: Value): Value =>
  typeof v === 'string' && /^-?(0|[1-9]\d*)(\.\d+)?$/.test(v) && String(Number(v)) === v ? Number(v) : v;

export const groups = list.map((g) => ({
  ...g,
  checks: g.checks.map((c) => ({
    ...c,
    expected: asNumber(c.expected),
    run: async () => asNumber(await c.run()),
  })),
}));
