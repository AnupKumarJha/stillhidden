import { describe, expect, it } from 'vitest';
import { applyPlan, checkSurvey, openOriginal, openSurvey, planRepairs } from '../src/core/index.ts';
import { openRelated } from '../src/core/internal/read/survey.ts';
import { csv, fileOf, parse, readText } from '../src/core/internal/read/table.ts';
import { required } from '../src/core/internal/required.ts';
import type { PlanName } from '../src/core/types.ts';
import cam from '../src/proof/data/camtrap.ts';

// The export a Colombian or Spanish museum makes: semicolons, decimal commas, accents and Excel's UTF-8 mark.
const heading = ['Catálogo', 'Especie', 'Estación', 'Latitud', 'Longitud', 'Incertidumbre', 'Localidad'];
const numeric = [3, 4, 5];
type Written = { mark: ',' | '.'; km?: boolean; blurred?: boolean; exact?: boolean };
function rows({ mark, km, blurred = true, exact }: Written) {
  const as = (n: number, places: number) => n.toFixed(places).replace('.', mark);
  const out = [heading.map((h) => (km && h === 'Incertidumbre' ? 'Incertidumbre (km)' : h))];
  for (let i = 0; i < 60; i++) {
    const hidden = i % 5 === 0,
      // Hidden rows visit six stations twice, and wander a few kilometres each time.
      station = hidden ? (i / 5) % 6 : i % 11,
      lat = 5.14 + station * 0.031 + (hidden ? (i % 3) * 0.03 : 0),
      lon = -73.91 + station * 0.027;
    const rough = hidden && blurred && !exact,
      metres = rough ? 7845 : 15;
    out.push([
      `MHN-${1000 + i}`,
      hidden ? 'Orchis ficta' : 'Avis communis',
      `CT${station}`,
      as(lat, rough ? 1 : 5),
      as(lon, rough ? 1 : 5),
      km ? as(metres / 1000, 3) : String(metres),
      'Vereda La Unión',
    ]);
  }
  return out;
}
const file = (table: string[][], bom = true, sep = ';') =>
  fileOf('muestreo.csv', (bom ? '\ufeff' : '') + csv(table, sep));
const plans: PlanName[] = ['links', 'links-wider', 'links-neighbours', 'leave-out'];
const o = { sensitive: ['Orchis ficta'], level: 0.1 as const, salt: 'notation' };
const back = (bytes: Uint8Array | undefined, sep = ';') => parse(readText(required(bytes)).text, sep);
const marks = (table: string[][], column: number) =>
  new Set(table.slice(1).flatMap((r) => required(r[column]).match(/[.,]/g) ?? []));

describe('a repaired column keeps its decimal mark', () => {
  for (const mark of [',', '.'] as const)
    for (const km of [false, true])
      for (const plan of plans)
        it(`${plan}, ${km ? 'kilometres' : 'metres'}, marked with "${mark}"`, () => {
          const input = rows({ mark, km }),
            survey = openSurvey([file(input)]),
            output = applyPlan(survey, plan, o),
            cells = back(output.files[0]?.bytes);
          for (const column of numeric)
            for (const m of marks(cells, column)) expect(m, heading[column]).toBe(mark);
          if (plan === 'leave-out') return;
          // The test means nothing unless the plan rewrote places.
          const changed = cells
            .slice(1)
            .filter((r) => !input.some((x) => x[3] === r[3] && x[4] === r[4] && x[5] === r[5]));
          if (plan !== 'links') expect(changed.length).toBeGreaterThan(0);
          for (const r of cells.slice(1)) expect(r).toHaveLength(cells[0]?.length ?? 0);
        });

  it('snaps to a private original written with either mark', () => {
    // A random blur of up to three kilometres, drawn again for every record.
    const published = rows({ mark: ',' }).map((r, i) =>
      i % 5 === 1
        ? r.with(3, (Number(r[3]?.replace(',', '.')) + (i % 7) / 250).toFixed(3).replace('.', ','))
        : r,
    );
    for (const other of [',', '.'] as const) {
      const survey = openSurvey([file(published)]),
        original = openOriginal([file(rows({ mark: other, exact: true }))], survey, { idColumn: 'Catálogo' }),
        cells = back(applyPlan(survey, 'links', { ...o, original }).files[0]?.bytes),
        hidden = cells.filter((r) => r[1] === 'Orchis ficta');
      for (const r of hidden) expect(r[3]).toMatch(/^5,\d$/);
      for (const column of numeric) expect([...marks(cells, column)].join('')).toMatch(/^,?$/);
    }
  });

  it('copies an older published row in the mark and unit of the new file', () => {
    const published = rows({ mark: '.', km: true }),
      next = rows({ mark: ',' }).map((r, i) => (i % 5 === 1 ? r.with(3, r[3] === '5,2' ? '5,3' : '5,2') : r)),
      survey = openSurvey([file(next)]),
      older = openRelated([file(published)], survey),
      cells = back(applyPlan(survey, 'links', { ...o, older }).files[0]?.bytes),
      hidden = cells.filter((r) => r[1] === 'Orchis ficta');
    for (const column of numeric) expect([...marks(cells, column)].join('')).toMatch(/^,?$/);
    // The repair cuts the catalogue number, so compare the places as a list.
    const places = (table: string[][]) =>
      table
        .filter((r) => r[1] === 'Orchis ficta')
        .map((r) => r[3]?.replace('.', ','))
        .sort();
    expect(places(cells)).toEqual(places(published));
    for (const r of hidden) expect(r[5]).toBe('7845');
  });

  it('leaves a comma inside quotes when the comma also separates columns', () => {
    const survey = openSurvey([file(rows({ mark: ',' }), true, ',')]),
      cells = back(applyPlan(survey, 'links-neighbours', o).files[0]?.bytes, ',');
    expect(new Set(cells.map((r) => r.length)).size).toBe(1);
    for (const column of numeric) expect([...marks(cells, column)].join('')).toMatch(/^,?$/);
  });

  it('keeps each cell as it was when a column already mixes both marks', () => {
    const input = rows({ mark: ',' }).map((r, i) =>
        i > 0 && i % 2 ? r.map((v, c) => (numeric.includes(c) ? v.replace(',', '.') : v)) : r,
      ),
      survey = openSurvey([file(input)]),
      cells = back(applyPlan(survey, 'links-neighbours', o).files[0]?.bytes);
    for (const r of cells.slice(1)) {
      const before = required(input.find((x) => x[0] === r[0]));
      expect(r[3]?.match(/[.,]/)?.[0]).toBe(before[3]?.match(/[.,]/)?.[0]);
      expect(r[4]?.match(/[.,]/)?.[0]).toBe(before[4]?.match(/[.,]/)?.[0]);
    }
  });

  it('rounds a height written with a thousands point, a decimal comma or a range', () => {
    const input = rows({ mark: ',' }).map((r, i) => [
        ...r,
        i
          ? required(['2.650', '2650,5', '2612-2688 m', '2.650,5'][Math.floor(i / 5) % 4])
          : 'verbatimElevation',
        i ? '2.650' : 'minimumElevationInMeters',
        i ? '2.650' : 'maximumElevationInMeters',
      ]),
      survey = openSurvey([file(input)]),
      cells = back(applyPlan(survey, 'links', { ...o, roundHeights: true }).files[0]?.bytes).filter(
        (r) => r[1] === 'Orchis ficta',
      );
    expect(new Set(cells.map((r) => r[7]))).toEqual(new Set(['2500', '2500-2500 m']));
    expect(new Set(cells.map((r) => r[8]))).toEqual(new Set(['2500']));
  });
});

describe('a repaired file keeps its byte-order mark', () => {
  const starts = (bytes: Uint8Array | undefined) =>
    [...required(bytes).subarray(0, 3)].join() === '239,187,191';
  it('writes the mark back for every plan, and never adds one', () => {
    for (const bom of [true, false])
      for (const plan of planRepairs(openSurvey([file(rows({ mark: ',' }), bom)]), o)) {
        const survey = openSurvey([file(rows({ mark: ',' }), bom)]),
          bytes = applyPlan(survey, plan.name, o).files[0]?.bytes;
        expect(starts(bytes), plan.name).toBe(bom);
        expect(back(bytes)[0]?.slice(0, 3)).toEqual(['Catálogo', 'Especie', 'Estación']);
        // One mark, not two, after a second trip.
        const again = applyPlan(openSurvey([{ name: 'again.csv', bytes: required(bytes) }]), 'leave-out', {
          ...o,
          sensitive: ['Avis communis'],
        }).files[0]?.bytes;
        expect(starts(again)).toBe(bom);
        expect(readText(required(again)).text.startsWith('Catálogo')).toBe(true);
      }
  });

  it('keeps the mark and the letters of a text file inside an archive', () => {
    const bytes = (text: string) => Uint8Array.from([...text].map((c) => c.charCodeAt(0))),
      utf = fileOf('notas.txt', '\ufeffVereda La Unión'),
      wide = new Uint8Array(
        new Uint16Array([...'\ufeff5.24260, -73.88352'].map((c) => c.charCodeAt(0))).buffer,
      ),
      terms = [
        'catalogNumber',
        'scientificName',
        'locationID',
        'decimalLatitude',
        'decimalLongitude',
        'coordinateUncertaintyInMeters',
        'locality',
      ],
      meta = `<archive xmlns="http://rs.tdwg.org/dwc/text/"><core encoding="UTF-8" fieldsTerminatedBy=";" linesTerminatedBy="\\r\\n" fieldsEnclosedBy='"' ignoreHeaderLines="1" rowType="http://rs.tdwg.org/dwc/terms/Occurrence"><files><location>muestreo.csv</location></files><id index="0"/>${terms.map((t, i) => `<field index="${i}" term="http://rs.tdwg.org/dwc/terms/${t}"/>`).join('')}</core></archive>`,
      survey = openSurvey([
        fileOf('meta.xml', meta),
        file(rows({ mark: ',' })),
        { name: 'leame.txt', bytes: bytes('Estación 5.24260, -73.88352') },
        utf,
        { name: 'ancho.txt', bytes: wide },
      ]);
    expect(checkSurvey(survey, o).outcome).toBe('leaks-found');
    const { files } = applyPlan(survey, 'links-neighbours', o),
      of = (name: string) => required(files.find((f) => f.name === name)).bytes;
    expect(readText(of('leame.txt'))).toMatchObject({
      text: 'Estación [position withheld]',
      encoding: 'windows-1252',
    });
    expect(of('notas.txt')).toEqual(utf.bytes);
    expect(readText(of('ancho.txt'))).toMatchObject({ text: '[position withheld]', encoding: 'utf-16le' });
    expect(starts(of('muestreo.csv'))).toBe(true);
    for (const column of numeric)
      expect([...marks(back(of('muestreo.csv')), column)].join('')).toMatch(/^,?$/);
  });

  it('keeps both in the deployments of a camera-trap package', () => {
    const input = Object.entries(cam).map(([name, text]) => {
      if (!name.endsWith('deployments.csv')) return fileOf(name, text);
      const table = parse(text, ','),
        at = ['latitude', 'longitude'].map((h) => required(table[0]).indexOf(h));
      return fileOf(
        name,
        `\ufeff${csv(table.map((r, i) => r.map((v, c) => (i && at.includes(c) ? v.replace('.', ',') : v))))}`,
      );
    });
    const survey = openSurvey(input),
      { files } = applyPlan(survey, 'links', { ...o, sensitive: 'all' }),
      out = required(files.find((f) => f.name.endsWith('deployments.csv'))).bytes,
      cells = back(out, ',');
    expect(starts(out)).toBe(true);
    for (const h of ['latitude', 'longitude'])
      expect([...marks(cells, required(cells[0]).indexOf(h))], h).toEqual([',']);
  });
});
