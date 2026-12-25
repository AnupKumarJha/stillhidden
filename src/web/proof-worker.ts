import { groups } from '../proof/checks.ts';
import { runAll, summarise } from '../proof/harness.ts';

self.onmessage = async () => {
  postMessage({ count: groups.reduce((n, g) => n + g.checks.length, 0) });
  const results = await runAll(groups, (result, g) => {
    const { run, ...check } = result.check;
    postMessage({ group: g.id, row: { ...result, check } });
  });
  const { total, match, differs, fail, error } = summarise(results);
  postMessage({ totals: { total, match, differs, fail: fail + error } });
};
