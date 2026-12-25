import { describe, expect, it } from 'vitest';
import { applyPlan, openSurvey, planRepairs } from '../src/core/index.ts';
import { state } from '../src/core/internal/read/survey.ts';
import { fileOf } from '../src/core/internal/read/table.ts';
import { placed, repaired, salt, unphysical } from './unphysical.ts';

const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const orchid = (r: string[]) => r[1] === 'Orchis ficta';
/** The rows whose place in the file is the last thing left: the date is down to a month or a year. */
const shortened = (rows: string[][]) => rows.filter((r) => !orchid(r) || (r[2] ?? '').length <= 7);
const sum = (all: { tried: number; close: number }[]) =>
  all.reduce((a, b) => ({ tried: a.tried + b.tried, close: a.close + b.close }));

describe('after dates are shortened', () => {
  it('the order of the rows no longer places a hidden record within 300 m', () => {
    const surveys = seeds.map((seed) => repaired(unphysical(seed), 'links-neighbours'));
    // Were the rows left where they stood, two in five of those with an open neighbour could be placed.
    expect(sum(surveys.map((x) => placed(shortened(x.inOldOrder), x.truth)))).toEqual({
      tried: 217,
      close: 85,
    });
    // What is left is the one hidden row that happens to follow the last open row.
    expect(sum(surveys.map((x) => placed(shortened(x.published), x.truth)))).toEqual({ tried: 2, close: 1 });
    for (const x of surveys) {
      const first = x.published.findIndex(orchid);
      expect(x.published.slice(first).every(orchid)).toBe(true);
    }
  });
  it('a full date that no check blamed still places a few, as docs/LIMITS.md says', () => {
    const full = seeds.map((seed) => {
      const x = repaired(unphysical(seed), 'links-neighbours'),
        rows = x.published.filter((r) => !orchid(r) || (r[2] ?? '').length > 7);
      return placed(rows, x.truth, (r) => `${r[2]}${r[3]}`);
    });
    expect(sum(full)).toEqual({ tried: 153, close: 17 });
  });
  it('neither does a running number', () => {
    for (const seed of seeds) {
      const x = repaired(unphysical(seed, true), 'links-neighbours'),
        numbered = shortened(x.published).filter((r) => r[0]);
      expect(placed(numbered, x.truth, (r) => r[0] ?? '').tried).toBe(0);
    }
  });
  it('and the treatment note says so, without listing the records in their old order', () => {
    const x = repaired(unphysical(1), 'links-neighbours');
    expect(x.note).toContain('row order');
    expect(x.note).toMatch(/\d+ records moved to the end of the table and shuffled/);
    const joins = x.note
      .split('occurrenceID,treatmentID')[1]
      ?.trim()
      .split(/\r?\n/)
      .map((line) => line.split(','));
    for (const treatment of new Set(joins?.map((j) => j[1]))) {
      const ids = joins?.filter((j) => j[1] === treatment).map((j) => j[0]);
      expect(ids).toEqual([...(ids ?? [])].sort());
    }
  });
});

const walk = (id: boolean) => {
  const lines = [`${id ? 'occurrenceID,' : ''}scientificName,eventDate,recordedBy,lat,lon,accuracy`];
  for (let i = 0; i < 60; i++) {
    const hidden = i % 12 === 5,
      time = `2026-04-03T${String(6 + Math.floor(i / 12)).padStart(2, '0')}:${String((i % 12) * 5).padStart(2, '0')}`;
    lines.push(
      `${id ? `A${100 + i},` : ''}${hidden ? 'Orchis ficta' : 'Avis communis'},${time},Ana,${
        hidden ? '5.05,-74.05,7900' : `${(5.02 + i * 0.001).toFixed(5)},-74.02000,12`
      }`,
    );
  }
  return lines.join('\n');
};
const options = { sensitive: ['Orchis ficta'], level: 0.1 as const, salt };
const read = (bytes?: Uint8Array) => new TextDecoder().decode(bytes);

it('counts the moved rows on the plan', () => {
  const plans = planRepairs(openSurvey([fileOf('walk.csv', walk(true))]), options);
  expect(plans.map((p) => [p.name, p.rowsMoved])).toEqual([
    ['links', 5],
    ['links-wider', 5],
    ['links-neighbours', 5],
    ['leave-out', 0],
  ]);
});
it('never prints an old row number in the note when records have no identifier', () => {
  const { note } = applyPlan(openSurvey([fileOf('walk.csv', walk(false))]), 'links', options);
  expect(note.map((f) => read(f.bytes)).join('')).not.toMatch(/row-\d/);
});
it('uses the new identifiers in the note', () => {
  const { note, files } = applyPlan(openSurvey([fileOf('walk.csv', walk(true))]), 'links', options),
    survey = read(files[0]?.bytes);
  const ids = read(note[1]?.bytes)
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(',')[0] ?? '');
  expect(ids.length).toBeGreaterThan(0);
  expect(ids.every((id) => id.length === 16 && survey.includes(id))).toBe(true);
});
it('moves the rows of an extension table as well, and keeps them joined', () => {
  const term = (names: string[], from: number) =>
    names.map((name, i) => `<field index="${i + from}" term="${name}"/>`).join('');
  const head = '<files><location>';
  const meta = `<archive><core ignoreHeaderLines="1">${head}core.csv</location></files><id index="0"/>${term(
    ['scientificName', 'eventDate', 'recordedBy', 'decimalLatitude', 'decimalLongitude'],
    1,
  )}${term(['coordinateUncertaintyInMeters'], 6)}</core><extension>${head}ext.csv</location></files><coreid index="0"/>${term(
    ['measurementRemarks'],
    1,
  )}</extension></archive>`;
  const core = walk(true),
    ext = core
      .split('\n')
      .slice(1)
      .map((line) => `${line.split(',')[0]},leaf ${line.split(',')[1] === 'Orchis ficta' ? 'x' : 'y'}`)
      .join('\n');
  const survey = openSurvey([fileOf('meta.xml', meta), fileOf('core.csv', core), fileOf('ext.csv', ext)]);
  const [t, e] = state(openSurvey(applyPlan(survey, 'links', options).files)).tables;
  expect(e?.rows.slice(-5).every((r) => r[1] === 'leaf x')).toBe(true);
  expect(e?.rows.slice(-5).map((r) => r[0])).toEqual(t?.rows.slice(-5).map((r) => r[0]));
  expect(e?.rows.slice(-5).every((r) => r[0]?.length === 16)).toBe(true);
});
