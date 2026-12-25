import { describe, expect, it } from 'vitest';
import { groups } from '../src/proof/checks.ts';
import { lintChecks, runCheck } from '../src/proof/harness.ts';

describe('proof checks', () => {
  it('the list itself is well formed', () => expect(lintChecks(groups)).toEqual([]));
  for (const g of groups) {
    describe(g.title, () => {
      for (const c of g.checks) {
        it(`${c.id}: ${c.claim}`, async () => {
          const r = await runCheck(c);
          expect(r.error).toBeUndefined();
          expect(r.verdict, `expected ${c.expected}, got ${r.actual}`).toBe(
            c.knownDifference ? 'differs' : 'match',
          );
        });
      }
    });
  }
});
it('uses the displayed counts in the README', async () => {
  const { readFileSync } = await import('node:fs');
  const rows = readFileSync('README.md', 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('|'))
    .map((l) => l.split('|').map((c) => c.trim()));
  const totals = rows.find((row) => row[1] === 'Total');
  expect(totals?.slice(2, 6)).toEqual(['116', '112', '4', '0']);
  expect(groups.flatMap((g) => g.checks).filter((c) => c.knownDifference)).toHaveLength(4);
});
