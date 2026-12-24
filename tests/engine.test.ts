import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyPlan,
  blurredAgain,
  checkSurvey,
  openSurvey,
  planRepairs,
  toSquare,
} from '../src/core/index.ts';
import { dist } from '../src/core/internal/geo.ts';
import { fromUtm, toUtm } from '../src/core/internal/projection.ts';
import { zip } from '../src/core/internal/read/archive.ts';
import { stamp } from '../src/core/internal/read/date.ts';
import { jpeg } from '../src/core/internal/read/jpeg.ts';
import { state } from '../src/core/internal/read/survey.ts';
import { fileOf, parse } from '../src/core/internal/read/table.ts';
import { required } from '../src/core/internal/required.ts';
import cam from '../src/proof/data/camtrap.ts';
import photos from '../src/proof/data/photos.ts';
import { illustrate } from '../src/proof/demo.ts';

const table = (s: string) => openSurvey([fileOf('input.csv', s)]);
const o = { sensitive: ['hidden'], level: 0.1 as const, salt: 'example' };
describe('records', () => {
  for (const sep of [';', ',', '\t', '|'])
    it(`quoted line and doubled quote ${sep}`, () => {
      const t = table(
        '\ufeffsep=' +
          sep +
          '\r\nspecies' +
          sep +
          'note' +
          sep +
          'note\r\nhidden' +
          sep +
          '"one\r\ntwo""!"' +
          sep +
          'three\r\nother' +
          sep +
          '4',
      );
      expect(t.rows).toBe(2);
      expect(t.columns[2]?.name).toBe('note (2)');
      expect(t.problems[0]?.code).toBe('width');
      expect(required(state(t).rows[0]).cells[1]).toBe('one\r\ntwo"!');
    });
  it('other bytes', () => {
    for (const le of [true, false]) {
      const s = '\ufeffspecies,lat,lon\rhidden,१२.४,−११८.६';
      const b = new Uint8Array(s.length * 2);
      for (let i = 0; i < s.length; i++) new DataView(b.buffer).setUint16(i * 2, s.charCodeAt(i), le);
      expect(state(openSurvey([{ name: 'test.csv', bytes: b }])).rows[0]?.p).toEqual([12.4, -118.6]);
    }
    expect(
      openSurvey([{ name: 'x.csv', bytes: Uint8Array.from('species,x\ncafé,1', (s) => s.charCodeAt(0)) }])
        .problems[0]?.code,
    ).toBe('encoding-guessed');
  });
  it('rejects conflicts and bad input', () => {
    for (const raw of [
      '',
      'one line',
      'a,b',
      'lat,lon\n120,30',
      'species,date\na,01/04/2026',
      'species,date\na,14/03/2026\nb,03/14/2026',
    ])
      expect(() => table(raw)).toThrow();
    expect(() => openSurvey([fileOf('bad.xlsx', 'a,b\nc,d')])).toThrow();
    expect(table('lat;lon\n0;0\n1,5;2,5').problems[0]?.code).toBe('position');
    expect(table('lat,lon\nlatitude,longitude\n1,2\n3,4').problems[0]?.code).toBe('second-header');
    expect(table('date,year\n2026-02-01,2025').problems.some((p) => p.code === 'date-contradiction')).toBe(
      true,
    );
  });
  it('calendar', () => {
    for (const text of ['14 March 2026', '14 marzo 2026', '14 março 2026', '46095'])
      expect(stamp(text).iso).toBe('2026-03-14');
    expect(stamp('2026-03-01/2026-03-04').precision).toBe('month');
    expect(stamp('2026-02-29').precision).toBe('withheld');
  });
  it('no unbounded input', () => {
    expect(() => table(`x,y\n${'2,3\n'.repeat(200001)}`)).toThrow();
    expect(() => openSurvey([fileOf('../x.csv', 'a,b\nc,d')])).toThrow();
    expect(() =>
      openSurvey([{ name: 'a.zip', bytes: zip([fileOf('x.csv', 'a'.repeat(500000))]) }]),
    ).toThrow();
    expect(() => openSurvey([fileOf('meta.xml', '<archive/>')])).toThrow();
  });
  it('extension through coreid', () => {
    const s = openSurvey([
      fileOf(
        'meta.xml',
        '<archive><core><files><location>core.txt</location></files><id index="0"/><field index="1" term="scientificName"/></core><extension><files><location>ext.txt</location></files><coreid index="0"/><field index="1" term="remarks"/></extension></archive>',
      ),
      fileOf('core.txt', 'A,hidden\nB,open'),
      fileOf('ext.txt', 'A,"geo:12.345,43.567"'),
    ]);
    expect(checkSurvey(s, o).findings[0]?.reason).toBe('written');
    expect(applyPlan(s, 'links', o).recheck.outcome).toBe('no-leak-found');
  });
  it('retains valid camera joins after removal', () => {
    const s = openSurvey(Object.entries(cam).map(([name, text]) => fileOf(name, text)));
    const options = { ...o, sensitive: ['Mustela putorius'] };
    const a = applyPlan(s, 'leave-out', options);
    const [t, d, m] = state(openSurvey(a.files)).tables;
    const deps = new Set(required(d).rows.map((r) => r[0])),
      media = new Set(required(m).rows.map((r) => r[0]));
    expect(required(t).rows.every((r) => deps.has(r[1]) && (!r[2] || media.has(r[2])))).toBe(true);
    for (const file of a.note)
      expect(required(parse(new TextDecoder().decode(file.bytes), ',')[0]).length).toBeGreaterThan(1);
  });
});
it('inverse and distance invariants', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: -79000, max: 83000 }),
      fc.integer({ min: -179999, max: 179999 }),
      (x, y) => {
        const a = x / 1000,
          b = y / 1000,
          u = toUtm(a, b),
          p = fromUtm(u.zone, u.north, u.e, u.n);
        expect(dist(a, b, ...p)).toBeLessThan(0.01);
        expect(dist(a, b, 0, 0)).toBeCloseTo(dist(0, 0, a, b), 4);
      },
    ),
  );
  expect(() => toUtm(90, 10)).toThrow();
  expect(toSquare(-0.05, 180, 0.1)).toMatchObject({ latitude: '-0.1', longitude: '-180.0' });
  expect(dist(0, -179.99, 0, 179.99)).toBeLessThan(2300);
  expect(() => blurredAgain(51, 1)).toThrow();
});
it('arbitrary JPEG damage', () => {
  const b = Uint8Array.from(atob(photos['gps-and-orientation.jpg']), (x) => x.charCodeAt(0));
  fc.assert(
    fc.property(fc.uint8Array(), fc.integer({ min: 0, max: b.length }), (bytes, n) => {
      jpeg(new Uint8Array([...b.slice(0, n), ...bytes, ...b.slice(n)]));
    }),
    { numRuns: 500 },
  );
});
it('minimal edits, stable second pass, reparse', () => {
  fc.assert(
    fc.property(fc.integer({ min: 11001, max: 11999 }), (x) => {
      const s = table(
        'species,lat,lon,notes\nhidden,' +
          (x / 1000).toFixed(5) +
          ',32.67891,"geo:' +
          x / 1000 +
          ',32.67891"\nopen,12.11111,33.22222,test',
      );
      const a = applyPlan(s, 'links', o),
        b = openSurvey(a.files);
      expect(a.recheck.outcome).toBe('no-leak-found');
      expect(state(b).rows[1]?.cells.slice(0, 4)).toEqual(state(s).rows[1]?.cells);
      expect(applyPlan(b, 'links', o).files).toEqual(a.files);
      expect(b.rows).toBe(2);
    }),
    { numRuns: 60 },
  );
  const plans = planRepairs(table('species,lat,lon\nhidden,10.11111,20.12345\nopen,30.111,40.222'), o);
  expect(plans.filter((p) => p.recommended).map((p) => p.name)).toEqual(['links']);
  expect(plans.every((p) => p.passes <= 10)).toBe(true);
});
for (let k = 0; k < 16; k++)
  it(`invented combination ${k}`, () => {
    const band =
      k & 8 ? [80, 100] : k & 4 ? [250, 400] : k & 2 ? [1000, 1500] : k & 1 ? [4500, 6500] : [9000, 11000];
    const { distance } = illustrate(k);
    expect(distance).toBeGreaterThanOrEqual(required(band[0]));
    expect(distance).toBeLessThanOrEqual(required(band[1]));
  });
it('repaired demo returns to original blur', () =>
  expect(illustrate(15, true).distance).toBe(illustrate(0).distance));

describe('link and blur boundaries', () => {
  it('requires six distinct copies before inferring a fixed square', () => {
    const copies = (n: number) =>
      table(
        'species,locationID,lat,lon,accuracy\n' +
          Array.from({ length: n }, (_, i) =>
            ['hidden', 'same', -12.41 - i / 1000, -118.63 - i / 1000, 15500].join(','),
          ).join('\n'),
      );
    for (const n of [5, 6]) {
      const repeats = checkSurvey(copies(n), o).findings.filter((x) => x.reason === 'repeat');
      expect(repeats).toHaveLength(n === 5 ? 5 : 0);
    }
  });
  it('does not treat a label shared by 90% of local observations as a link', () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      ['open', i === 9 ? 'other' : 'common', -12.4 - i / 10000, -118.7, 20].join(','),
    );
    const s = table(
      `species,locationID,lat,lon,accuracy\nhidden,common,-12.4,-118.7,15000\n${rows.join('\n')}`,
    );
    expect(checkSurvey(s, o).findings.some((x) => x.reason === 'equal')).toBe(false);
  });
  it('does not infer a tight surrounding area from two distant clusters', () => {
    const rows = Array.from({ length: 20 }, (_, i) =>
      ['open', i % 2 ? -12.445 : -12.355, -118.7, 20].join(','),
    );
    const s = table(`species,lat,lon,accuracy\nhidden,-12.4,-118.7,8000\n${rows.join('\n')}`);
    expect(checkSurvey(s, o).findings.some((x) => x.reason === 'surroundings')).toBe(false);
  });
  it('flags a single missing number, but ignores a complete series', () => {
    for (const gap of [true, false]) {
      const rows = Array.from({ length: 9 }, (_, i) =>
        ['open', `AA${gap && i > 3 ? i + 1 : i}`, -12.4 - i / 10000, -118.7, 20].join(','),
      );
      const s = table(
        `species,recordNumber,lat,lon,accuracy\nhidden,other,-12.4,-118.7,8000\n${rows.join('\n')}`,
      );
      expect(checkSurvey(s, o).findings.some((x) => x.reason === 'gap')).toBe(gap);
    }
  });
});
