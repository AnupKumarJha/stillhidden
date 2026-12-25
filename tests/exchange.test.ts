import { expect, it } from 'vitest';
import { groups as list } from '../src/proof/checks.ts';
import { groups } from '../src/proof/exchange.ts';
import { runAll, summarise } from '../src/proof/harness.ts';

it('gives another program the same list with the same outcome', async () => {
  const ours = summarise(await runAll(list));
  expect(summarise(await runAll(groups))).toEqual(ours);
  for (const c of groups.flatMap((g) => g.checks))
    expect(typeof c.expected === 'string' && /^-?\d+(\.\d+)?$/.test(c.expected), c.id).toBe(false);
}, 60_000);
