import { formatDistance } from '../core/report.ts';
import { en } from './text/en.ts';
import { es } from './text/es.ts';
import './style.css';

const lang = new URLSearchParams(location.search).get('lang') || navigator.language;
export const l = lang.startsWith('es') ? 'es' : 'en',
  t = l === 'es' ? es : en;
document.documentElement.lang = l;
export const distance = (d: number | null) => (d === null ? '—' : formatDistance(d, l));
/** Overpass draws the middle dot tight against the next word. Give it room on both sides. */
export const Dot = () => <span class="dot">·</span>;
export function Navigation({ proof = false }: { proof?: boolean }) {
  return (
    <nav>
      <a class="brand" href={`./?lang=${l}`}>
        <img alt="" width="26" height="26" src="./icon.svg" />
        Still Hidden
      </a>
      <a href={proof ? `./?lang=${l}#survey` : '#survey'}>{t.check}</a>
      {!proof && <a href={`./proof?lang=${l}`}>{t.proof}</a>}
      <a lang={l === 'es' ? 'en' : 'es'} href={`?lang=${l === 'es' ? 'en' : 'es'}`}>
        {t.language}
      </a>
    </nav>
  );
}
export function Bolts() {
  return (
    <>
      <i class="bolt b1" />
      <i class="bolt b2" />
    </>
  );
}
const REPO = 'https://github.com/AnupKumarJha/stillhidden';
export function Footer() {
  return (
    <footer>
      {l === 'es' && <p>{t.warning}</p>}Still Hidden
      <Dot />
      Anup Kumar Jha
      <Dot />
      Apache-2.0
      <span class="papers">
        <a href={REPO}>{t.sourceCode}</a>
        <a href={`${REPO}/blob/main/docs/LIMITS.md`}>{t.limits}</a>
        <a href={`${REPO}/blob/main/docs/PROVENANCE.md`}>{t.howMade}</a>
        <a href="./THIRD-PARTY.txt">{t.licences}</a>
      </span>
    </footer>
  );
}
