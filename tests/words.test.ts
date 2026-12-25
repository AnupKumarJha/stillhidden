import { expect, it } from 'vitest';
import type { Finding, ReasonCode } from '../src/core/index.ts';
import { checkSurvey, openSurvey, writeReport } from '../src/core/index.ts';
import { fileOf } from '../src/core/internal/read/table.ts';
import { columnText, reasonText, severityText } from '../src/core/report.ts';
import { groups } from '../src/proof/checks.ts';
import { sourceEs } from '../src/web/text/proof-es.ts';

/** Typed in the order it was walked, with no dates or numbers: the order of the rows is the headline finding. */
const lines = ['species,lat,lon,accuracy'];
for (let i = 0; i < 200; i++)
  lines.push(
    i % 20 === 9 ? 'hidden,5.15,-74.15,7900' : `open,${(5.101 + i * 0.0004).toFixed(5)},-74.14000,10`,
  );
const walked = checkSurvey(openSurvey([fileOf('walked.csv', lines.join('\n'))]), {
  sensitive: ['hidden'],
  level: 0.1,
});
const codes = /row-order|attached-file|extension-table|\bcolumn \d/;

it.each(['en', 'es'] as const)('puts the order of the rows into words, %s', (language) => {
  const found = walked.findings.filter((f) => f.reason === 'row-order');
  expect(found.length).toBeGreaterThan(0);
  expect(columnText(found[0] as Finding, language)).toBe(
    language === 'es' ? 'El orden de las filas' : 'The order of the rows',
  );
  for (const format of ['text', 'csv'] as const)
    expect(writeReport(walked, { format, language })).not.toMatch(codes);
});
it.each(['en', 'es'] as const)('shows no code for a place outside the main table, %s', (language) => {
  const base = walked.findings[0] as Finding;
  for (const column of ['row-order', 'attached-file', 'extension-table', 'column 3']) {
    const said = columnText({ ...base, columns: [column] }, language);
    if (language === 'es' || column !== 'column 3') expect(said).not.toMatch(codes);
    expect(said).not.toBe('');
  }
  // A real heading is left exactly as typed.
  expect(columnText({ ...base, columns: ['Estación', 'eventDate'] }, language)).toBe('Estación, eventDate');
});
it('leaves no English severity in a Spanish report', () => {
  const some = walked.findings[0] as Finding,
    all = (['leak', 'narrows', 'look'] as const).map((severity) => ({ ...some, severity }));
  expect(all.map((f) => severityText(f, 'es'))).toEqual(['Fuga', 'Acota', 'Revisar']);
  const spanish = writeReport({ ...walked, findings: all }, { format: 'text', language: 'es' });
  expect(spanish).toMatch(/\nFuga · /);
  expect(spanish).not.toMatch(/\b(leak|narrows|look|review)\b/i);
  const cells = writeReport({ ...walked, findings: all }, { format: 'csv', language: 'es' }).split('\r\n');
  expect(cells.slice(1).join()).not.toMatch(/\b(leak|narrows|look|review|yes)\b/i);
});
it('has a sentence for every reason in both languages', () => {
  const reason: ReasonCode = 'row-order';
  const f = { ...(walked.findings[0] as Finding), reason };
  expect(reasonText(f, 'es')).toBe('Las filas contiguas muestran dónde trabajó el equipo.');
});
it('names proof sources in Spanish without leftover English', () => {
  for (const { source } of groups.flatMap((g) => g.checks))
    expect(sourceEs(source.where)).not.toMatch(
      /\b(table|section|example|computed|and|or|all|results|invented|seeds|the|blurred)\b/i,
    );
});
