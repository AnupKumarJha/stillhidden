// Write the copyright and licence texts for the exact packages in this build.
import { readFileSync, writeFileSync } from 'node:fs';

export function notices(out, site = false) {
  const packages = ['fflate', '@noble/hashes'];
  if (site) packages.push('preact', '@fontsource/overpass', '@fontsource/overpass-mono');
  const texts = packages.map((name) => {
    const root = `node_modules/${name}`;
    const { version } = JSON.parse(readFileSync(`${root}/package.json`, 'utf8'));
    return `${name} ${version}\n\n${readFileSync(`${root}/LICENSE`, 'utf8').trim()}`;
  });
  writeFileSync(`${out}/THIRD-PARTY.txt`, `${texts.join('\n\n')}\n`);
}
