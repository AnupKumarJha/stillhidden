// Bundles the library and the command-line tool with esbuild and emits type declarations.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync } from 'node:fs';

import { notices } from './notices.mjs';

const quiet = process.argv.includes('--quiet');
let esbuild;
try {
  esbuild = await import('esbuild');
} catch {
  // Installed without dev dependencies: nothing to build, the published package already contains lib/ and bin/.
  process.exit(0);
}
mkdirSync('lib', { recursive: true });
mkdirSync('bin', { recursive: true });
notices('lib');
const shared = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  logLevel: quiet ? 'error' : 'info',
  loader: { '.csv': 'text', '.txt': 'text' },
};
await esbuild.build({
  ...shared,
  platform: 'neutral',
  entryPoints: {
    index: 'src/core/index.ts',
    proof: 'src/proof/checks.ts',
    harness: 'src/proof/harness.ts',
    'known-answers': 'src/proof/exchange.ts',
  },
  outdir: 'lib',
});
if (existsSync('src/cli/main.ts')) {
  await esbuild.build({
    ...shared,
    entryPoints: ['src/cli/main.ts'],
    outfile: 'bin/cli.js',
    banner: { js: '#!/usr/bin/env node' },
  });
  chmodSync('bin/cli.js', 0o755);
}
// npm packs a Git dependency after prepare, including its declaration files.
// Quiet controls logging only. Both install paths must ship the same API.
execFileSync('tsc', ['-p', 'tsconfig.lib.json'], { stdio: 'inherit' });
if (!existsSync('lib/index.d.ts')) throw new Error('Missing public TypeScript declarations');
