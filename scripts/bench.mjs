import { build } from 'esbuild';

await build({
  entryPoints: ['scripts/bench.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'lib/bench.js',
});
await import('../lib/bench.js');
