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
  // The commonest older copy is the file itself, already released, with a heading nobody told us about.
  const released = join(tmp, 'released.csv'),
    plots = ['id,species,Parcela,lat,lon,accuracy'];
  for (let i = 0; i < 40; i++)
    plots.push(`r${i},open,P${i % 10},${(5 + (i % 10) / 3).toFixed(4)}${i},-73.88${i + 10},12`);
  plots.push('h,hidden,P3,6,-73.9,7850');
  writeFileSync(released, plots.join('\n'));
  for (const plan of ['links', 'links-wider', 'links-neighbours', 'leave-out']) {
    const out = join(tmp, `released-${plan}`),
      report = cli(
        ...[3, 'fix', released, '--sensitive', 'hidden', '--older', released, '--plan', plan, '--out', out],
      );
    assert.match(report, /The older published copy still gives away 1 selected row\./);
    assert.match(report, /Parcela.* · Already public/);
    assert.doesNotMatch(report, /found no leak|None remain/);
  }
  // The file a Spanish-language Excel writes: its UTF-8 mark, semicolons, decimal commas and accents.
  const spanish = join(tmp, 'muestreo.csv'),
    lines = ['\ufeffCatálogo;Especie;Estación;Latitud;Longitud;Incertidumbre'];
  for (let i = 0; i < 12; i++) lines.push(`MHN-${i};abierta;CT${i};5,24${i + 10};-73,88${i + 10};15`);
  lines.push('MHN-20;oculta;CT3;5,2;-73,9;7845');
  writeFileSync(spanish, lines.join('\r\n'));
  cli(0, 'fix', spanish, '--sensitive', 'oculta', '--plan', 'links-neighbours', '--out', join(tmp, 'es'));
  const saved = readFileSync(join(tmp, 'es', 'muestreo.csv'), 'utf8');
  assert.ok(saved.startsWith('\ufeffCatálogo;Especie;Estación;'), 'byte-order mark and accents');
  assert.match(saved, /abierta;CT\d+;5,2;-73,9;7845/);
  assert.doesNotMatch(saved, /\d\.\d/);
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
