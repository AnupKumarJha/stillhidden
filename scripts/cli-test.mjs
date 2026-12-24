import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const tmp = mkdtempSync('lib/run-');
const cli = (status, ...args) => {
  const r = spawnSync(process.execPath, ['bin/cli.js', ...args], { encoding: 'utf8' });
  assert.equal(r.status, status, r.stderr);
  return r.stdout;
};
try {
  assert.match(readFileSync('lib/index.d.ts', 'utf8'), /checkSurvey/);
  assert.match(readFileSync('lib/THIRD-PARTY.txt', 'utf8'), /MIT License/);
  assert.match(readFileSync('dist/THIRD-PARTY.txt', 'utf8'), /SIL Open Font License/);
  const file = 'data/demo/survey-second-copy.csv',
    s = ['--sensitive', 'Lucernictis ficta'];
  assert.match(cli(0, '--lang', 'es', '--help'), /resultado no concluyente/);
  const a = cli(1, 'check', file, ...s);
  assert.equal(cli(1, 'check', file, ...s), a);
  const dir = join(tmp, 'copy');
  cli(0, 'fix', file, ...s, '--plan', 'links', '--out', dir);
  cli(0, 'check', join(dir, 'survey-second-copy.csv'), ...s);
  cli(2, 'check', 'https://example.org/input.csv', ...s);
  cli(2, 'check', file, file, ...s);
  cli(2, 'check', 'data/demo', '--all');
  cli(2, 'check', file, '--sensitive', 'unknown');
  writeFileSync(join(tmp, 'old.csv'), 'id,species,lat,lon\na,hidden,10.12345,20.67890\nb,open,12.3,23.4');
  writeFileSync(join(tmp, 'new.csv'), 'id,species,lat,lon\na,hidden,10.1,20.7\nb,open,12.3,23.4');
  cli(
    3,
    'fix',
    join(tmp, 'new.csv'),
    '--sensitive',
    'hidden',
    '--older',
    join(tmp, 'old.csv'),
    '--out',
    join(tmp, 'older'),
    '--plan',
    'links',
  );
  const absent = join(tmp, 'absent.csv');
  writeFileSync(absent, 'id,species\na,hidden');
  assert.match(cli(2, 'check', absent, '--all'), /Cannot tell/);
  assert.match(cli(2, 'check', absent, '--all', '--lang', 'es'), /No hay datos suficientes/);
  assert.match(cli(2, 'check', 'data/photos/truncated.jpg', '--all'), /Cannot tell/);
  assert.match(
    cli(0, 'fix', absent, '--all', '--plan', 'leave-out', '--out', join(tmp, 'empty')),
    /None remain/,
  );
  for (const folder of ['lib', 'bin', 'dist/assets'])
    for (const file of readdirSync(folder).filter((f) => f.endsWith('.js')))
      assert.doesNotMatch(
        readFileSync(join(folder, file), 'utf8'),
        /\bfetch\s*\(|XMLHttpRequest|WebSocket|node:http|node:net/,
        file,
      );
  console.log('Local CLI and bundle checks passed.');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
