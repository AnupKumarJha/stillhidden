import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import benchmark from '../../docs/benchmark.json';
import { required } from '../core/internal/required.ts';
import type { Result } from '../proof/harness.ts';
import { Bolts, Dot, Footer, l, Navigation, t } from './shared.tsx';
import { claims, sections } from './text/proof-es.ts';

type Row = Result & { group: string };
const es = l === 'es';
const headings: Record<string, string> = {
  geo: 'Measuring on the globe',
  blur: 'Rules for blurring',
  avg: 'Repeated releases',
  txt: 'Places in text',
  pho: 'Photographs',
  sym: 'Planted fields',
  fmt: 'Formats and vocabulary',
  com: 'Common species',
  day: 'Small surveys and everyday spreadsheets',
  own: 'Repair and disclosure tests',
};
function explain(r: Row) {
  if (!es) return r.check.knownDifference;
  if (r.check.id === 'geo-20') return 'El valor de la guía difiere unos 2,8 m del cálculo y de PROJ.';
  if (r.check.id === 'geo-21') return 'La latitud del ejemplo corresponde a la banda U.';
  return 'El modelo uniforme en una celda predice una distancia menor que la publicada. Se desconoce la causa.';
}
const fmt = (v: unknown) =>
  typeof v === 'number' ? v.toLocaleString(l, { maximumSignificantDigits: 8 }) : String(v);
function Table({
  header,
  rows,
}: {
  header: string[];
  rows: (string | number | boolean | preact.JSX.Element)[][];
}) {
  return (
    <table>
      <thead>
        <tr>
          {header.map((x) => (
            <th key={x}>{x}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={String(row[0])}>
            {row.map((v, i) => (
              <td key={header[i]} data-label={header[i]}>
                {typeof v === 'object' ? v : fmt(v)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Comparisons({ rows }: { rows: Row[] }) {
  return (
    <Table
      header={['ID', t.claim, t.published, t.ours, '±', t.source]}
      rows={rows.map((r) => {
        const c = r.check,
          group = required(c.id.split('-')[0]),
          index = Number(c.id.split('-')[1]) - 1;
        const claim = es
          ? group === 'sym'
            ? `Detectar ${c.claim.slice(7)}`
            : claims[group]?.[index]
          : c.claim;
        return [
          c.id,
          <>
            {claim}
            <br />
            {r.verdict === 'differs' && <strong>{explain(r)}</strong>}
          </>,
          c.expected,
          r.actual ?? '—',
          c.tolerance ?? 0,
          <a href={c.source.url} target="_blank" rel="noreferrer">
            {!c.source.where.startsWith(c.source.title) && (
              <>
                {c.source.title}
                <Dot />
              </>
            )}
            {c.source.where}
          </a>,
        ];
      })}
    />
  );
}
function Evidence() {
  return (
    <>
      <section class="notice">
        <h2>{t.research}</h2>
        <p>
          {es
            ? 'Estudio anterior del equipo, 24 de diciembre de 2026. Sin datos originales en esta página. Se puede repetir la prueba de la muestra sin ubicaciones.'
            : 'Earlier project study, 24 December 2026. These country results were computed separately. The comparison above reruns a frozen sample with places removed.'}
        </p>
        <Table
          header={
            es
              ? [
                  'País',
                  'Ocultas',
                  'Detectadas',
                  'Mediana prevista (m)',
                  'Mediana real (m)',
                  'Mitad',
                  '9 de 10',
                ]
              : ['Country', 'Hidden', 'Found', 'Predicted median (m)', 'Actual median (m)', 'Half', '9 in 10']
          }
          rows={[
            [es ? 'Sudáfrica' : 'South Africa', 192, 161, 22, 63, '37%', '88%'],
            ['India', 47, 34, 53, 45, '56%', '97%'],
            [es ? 'Brasil' : 'Brazil', 143, 131, 49, 44, '43%', '95%'],
            [es ? 'México' : 'Mexico', 82, 71, 39, 101, '44%', '93%'],
            ['Colombia', 44, 38, 11, 6, '53%', '87%'],
            ['Argentina', 65, 58, 45, 37, '53%', '84%'],
            [es ? 'España' : 'Spain', 89, 79, 89, 94, '42%', '86%'],
          ]}
        />
      </section>
      <section class="notice">
        <h2>{t.plant}</h2>
        <p>
          {es
            ? 'Cálculo previo con npm run bench en 12 muestreos inventados. Se cuenta el vínculo más preciso por fila. Un fallo indica un error mayor que el típico de la cuadrícula.'
            : 'Computed beforehand by npm run bench on 12 invented surveys. Counts use the closest link per row. A miss means its true error exceeded typical grid error.'}
        </p>
        <Table
          header={
            es
              ? [
                  'Campo',
                  'Ocultas',
                  'Detectadas',
                  'Sin detectar',
                  'Dentro de la mitad',
                  'Dentro de 9 de 10',
                  'Fallos',
                ]
              : ['Planting', 'Hidden', 'Detected', 'Undetected', 'Within half', 'Within 9 in 10', 'Misses']
          }
          rows={benchmark.rows.map((x) => [
            x.field,
            x.total,
            x.hits,
            x.total - x.hits,
            x.half,
            x.nine,
            x.missed,
          ])}
        />
        <p>
          {es
            ? 'Sin vínculos simulados, el entorno dio 252 avisos y 19 fallos.'
            : 'With no planted links, the surroundings test issued 252 findings, including 19 misses.'}
        </p>
        <h3>{t.thin}</h3>
        <p>
          {es
            ? 'Las especies comunes de parques y ciudades no representan todas las colecciones. Nunca se probaron especies sensibles reales. El mes es una pista poco fiable. Las pruebas de texto, fotos, localidades y versiones anteriores usan ejemplos simulados. No hay revisión experta.'
            : 'Common species from parks and towns may not represent traps, herbaria or marine surveys. No real sensitive species were tested. Month clues are unreliable. Text, photos, directions and older releases have planted tests only. No expert has reviewed this work.'}
        </p>
      </section>
    </>
  );
}
function Proof() {
  const [rows, set] = useState<Row[]>([]),
    [totals, finish] = useState<{ total: number; match: number; differs: number; fail: number }>(),
    [count, expect] = useState(0),
    worker = useRef<Worker | null>(null);
  function start() {
    delete document.documentElement.dataset.proof;
    set([]);
    finish(undefined);
    const w = new Worker(new URL('./proof-worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = ({ data }) => {
      if (data.count) expect(data.count);
      if (data.row) set((a) => [...a, { ...data.row, group: data.group }]);
      if (data.totals) {
        const { total, match, differs, fail } = data.totals;
        document.documentElement.dataset.proof = JSON.stringify({ total, match, differs, fail });
        finish(data.totals);
        w.terminate();
      }
    };
    w.postMessage('run');
  }
  useEffect(() => {
    start();
    return () => worker.current?.terminate();
  }, []);
  const misses = rows.filter((r) => r.verdict !== 'match');
  return (
    <>
      <Navigation proof />
      <main class="proof">
        <section class="board">
          <Bolts />
          <h1>
            {t.proof}
            <Dot />
            Still Hidden
          </h1>
          <p role="status">
            {totals ? (
              <>
                {totals.total} {t.comparison}
                <Dot />
                {totals.match} {t.match}
                <Dot />
                {totals.differs} {t.differs}
                <Dot />
                {totals.fail} {t.fail}
              </>
            ) : (
              `${rows.length} / ${count} ${t.comparison}`
            )}
          </p>
          <button class="fix" type="button" disabled={!totals} onClick={start}>
            {t.run}
          </button>
        </section>
        <section class="notice">
          <h2>{es ? 'Diferencias y fallos' : 'Differences and failures'}</h2>
          <Comparisons rows={misses} />
        </section>
        <section class="notice">
          <h2>{es ? 'Todas las comparaciones' : 'All comparisons'}</h2>
          {Object.entries(headings).map(([id, name]) => {
            const group = rows.filter((r) => r.group === id);
            return (
              <details key={id}>
                <summary>
                  {es ? sections[id] : name}
                  <Dot />
                  {group.length}
                </summary>
                <Comparisons rows={group} />
              </details>
            );
          })}
        </section>
        <Evidence />
      </main>
      <Footer />
    </>
  );
}
render(<Proof />, required(document.getElementById('app')));
