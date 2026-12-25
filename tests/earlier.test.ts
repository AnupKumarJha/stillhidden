import { describe, expect, it } from 'vitest';
import { applyPlan, checkSurvey, openSurvey, planRepairs, writeReport } from '../src/core/index.ts';
import { state } from '../src/core/internal/read/survey.ts';
import { csv, fileOf } from '../src/core/internal/read/table.ts';
import { every, o, plots, plotted, read, republished, withheld } from '../src/proof/everyday.ts';

const text = (r: Parameters<typeof writeReport>[0]) => writeReport(r, { format: 'text', language: 'en' });

describe('an older published copy', () => {
  it('that is the unrepaired file is named after every repair, whatever the heading', () => {
    expect(republished({})).toBe(plots.length * every.length);
  });
  it('that holds only the hidden rows still joins the open rows of the new file', () => {
    expect(republished({ open: false })).toBe(plots.length * every.length);
  });
  it('with other identifiers is still read for the chosen species', () => {
    expect(republished({ ids: 'OLD' })).toBe(plots.length * every.length);
  });
  it('that was repaired before it was published raises no alarm', () => {
    expect(withheld()).toBe(plots.length);
  });
  it('is on the plan cards and does not sway which repair is suggested', () => {
    const s = plotted('Parcela'),
      alone = planRepairs(s, o),
      both = planRepairs(s, { ...o, older: s });
    expect(alone.every((p) => p.alreadyPublicRows === null)).toBe(true);
    for (const [i, p] of both.entries())
      expect(p).toEqual({ ...alone[i], alreadyPublicRows: 9, reachesLevel: false });
  });
  it('gives each row one finding, with the figure the check of that copy would give', () => {
    const s = plotted('Parcela'),
      r = checkSurvey(s, { ...o, older: s }),
      told = r.findings.filter((f) => f.alreadyPublic);
    expect(told).toHaveLength(9);
    expect(new Set(r.findings.map((f) => f.id)).size).toBe(r.findings.length);
    expect(Math.min(...told.map((f) => f.within ?? Infinity))).toBe(checkSurvey(s, o).closest);
    expect(text(r)).toContain(
      'Leaks in 9 of 9 rows or associated files. The older published copy still gives',
    );
  });
  it('is still found when the repair replaces the identifiers or turns the cells to [withheld]', () => {
    const s = plotted('Parcela'),
      repaired = openSurvey(applyPlan(s, 'links-neighbours', o).files);
    expect(state(repaired).rows.some((r) => r.cells.includes('[withheld]'))).toBe(true);
    expect(checkSurvey(repaired, o).outcome).toBe('no-leak-found');
    const r = checkSurvey(repaired, { ...o, older: s });
    expect(r).toMatchObject({ outcome: 'leaks-found', alreadyPublicRows: 9, rowsWithLeaks: 9 });
    expect(text(r)).toContain('No repair of this file changes that.');
  });
  it('that says where the animal is in a note or a time is reported through that column', () => {
    const rows = (note: string, u: number) => [
      ['catalogNumber', 'scientificName', 'Notas', 'decimalLatitude', 'decimalLongitude', 'uncertainty'],
      ['a', 'Orchis ficta', note, u > 99 ? -12.3 : -12.3123, u > 99 ? -118.6 : -118.6123, u],
      ['b', 'Avis a', '', -14.12345, -118.12345, 10],
    ];
    const r = applyPlan(read(rows('', 7900)), 'leave-out', {
      ...o,
      older: read(rows('12.31234, -118.61234', 7900)),
    }).recheck;
    expect(r).toMatchObject({ outcome: 'leaks-found', alreadyPublicRows: 1 });
    expect(r.findings[0]?.columns).toEqual(['Notas']);
  });
  it('that cannot be compared leaves the answer open, also when the rows are left out', () => {
    const older = read([
      ['catalogNumber', 'scientificName', 'decimalLatitude', 'decimalLongitude'],
      ['x', 'Orquídea sin nombre', -3.5, -76.3],
    ]);
    expect(applyPlan(plotted('Parcela'), 'leave-out', { ...o, older }).recheck.outcome).toBe('inconclusive');
  });
  it('that misses some of the chosen rows says how many', () => {
    const s = openSurvey(applyPlan(plotted('Parcela'), 'links-neighbours', o).files),
      f = state(s),
      dropped = f.rows.findLast((r) => r.species === o.sensitive[0]),
      kept = f.rows.filter((r) => r !== dropped).map((r) => r.cells),
      older = openSurvey([fileOf('older.csv', csv([f.main.headers, ...kept]))]);
    const r = checkSurvey(s, { ...o, older });
    expect(r.outcome).toBe('no-leak-found');
    expect(r.notChecked).toContainEqual({ code: 'no-match', count: 1 });
    expect(text(r)).toContain('rows with no match in the older copy (1)');
  });
});
