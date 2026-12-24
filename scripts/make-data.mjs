import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

mkdirSync('src/proof/data', { recursive: true });
for (const folder of ['demo', 'frozen', 'photos', 'camtrap', 'crosscheck']) {
  const data = Object.fromEntries(
    readdirSync('data/' + folder)
      .filter((f) => /\.(csv|jpg|json)$/.test(f))
      .sort()
      .map((f) => [f, readFileSync('data/' + folder + '/' + f, f.endsWith('.jpg') ? 'base64' : 'utf8')]),
  );
  const path = 'src/proof/data/' + folder + '.ts',
    text = 'export default ' + JSON.stringify(data) + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(path, 'utf8') !== text) throw Error(path);
  } else writeFileSync(path, text);
}
