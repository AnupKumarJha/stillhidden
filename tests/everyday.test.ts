import { describe, expect, it } from 'vitest';
import {
  applyPlan,
  checkSurvey,
  explainProblem,
  type InputProblem,
  openOriginal,
  openSurvey,
  planRepairs,
  writeReport,
} from '../src/core/index.ts';
import { typical } from '../src/core/internal/geo.ts';
import { clock, stamp } from '../src/core/internal/read/date.ts';
import { get, openRelated, state } from '../src/core/internal/read/survey.ts';
import { fileOf } from '../src/core/internal/read/table.ts';
import { metres } from '../src/core/internal/read/values.ts';
import { required } from '../src/core/internal/required.ts';
import cam from '../src/proof/data/camtrap.ts';
import { companions, headings, o, read, redated, shared } from '../src/proof/everyday.ts';

const text = (files: readonly { bytes: Uint8Array }[]) => new TextDecoder().decode(files[0]?.bytes);
const problem = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    return (e as InputProblem).problem;
  }
  throw new Error('Expected a problem');
};
const place = { lat: 'decimalLatitude', lon: 'decimalLongitude', u: 'coordinateUncertaintyInMeters' };

describe('one open row is enough', () => {
  for (const column of shared)
    it(`${column} with one to three companions is reported and cut`, () => {
      for (const count of [1, 2, 3]) {
        const s = companions(column, count);
        const found = checkSurvey(s, o);
        expect(found.outcome).toBe('leaks-found');
        expect(found.findings.find((f) => f.reason === 'equal')).toMatchObject({
          row: count + 11,
          columns: [column],
        });
        const fixed = applyPlan(s, 'links', o);
        expect(text(fixed.files).split('\r\n')[count + 10]).not.toContain('Piedra Gorda');
        expect(fixed.recheck.findings.some((f) => f.reason === 'equal')).toBe(false);
      }
    });
  it('reports a remote station inside a long, well calibrated survey', () => {
    for (const visits of [1, 2, 3]) {
      const rows: (string | number)[][] = [['scientificName', 'locationID', place.lat, place.lon, place.u]];
      for (let i = 0; i < 12; i++)
        for (let k = 0; k < (i < 11 ? 30 : visits); k++)
          rows.push(['Avis communis', `S${i + 1}`, 5 + i * 0.31, -74 + (i % 4) * 0.37, 30]);
      rows.push(['Orchis ficta', 'S12', 8.4, -72.9, 8000]);
      expect(checkSurvey(read(rows), o).findings.filter((f) => f.reason === 'equal')).toMatchObject([
        { severity: 'leak', columns: ['locationID'], within: 30, finerThanBlur: true },
      ]);
    }
  });
  it('does not take NA, unknown or a withheld mark for a shared station', () => {
    for (const mark of ['NA', 'unknown', '[withheld]', 'sin dato', '-'])
      expect(
        checkSurvey(
          read([
            ['scientificName', 'locationID', place.lat, place.lon],
            ['Orchis ficta', mark, 5.1, -74.1],
            ['Avis communis', mark, 5.10412, -74.10231],
          ]),
          o,
        ).findings,
      ).toEqual([]);
  });
  it('does not count a companion that is blurred as coarsely as the hidden row', () => {
    const survey = (lat: number, lon: number, u: number) =>
      checkSurvey(
        read([
          ['scientificName', 'locationID', place.lat, place.lon, place.u],
          ['Orchis ficta', 'S-A', 5.1, -74.1, 8000],
          ['Avis communis', 'S-A', lat, lon, u],
        ]),
        o,
      ).outcome;
    expect(survey(5.1, -74.1, 8000)).toBe('no-leak-found');
    expect(survey(5.10412, -74.10231, 30)).toBe('leaks-found');
    // Trailing zeros are lost in a spreadsheet. The stated 30 m still counts.
    expect(survey(5.1, -74.1, 30)).toBe('leaks-found');
  });
  it('finds the station again in a note, an event number and a file name, and removes it there', () => {
    const s = read([
      ['scientificName', 'Estación', 'eventID', 'Foto', 'Observaciones', place.lat, place.lon, place.u],
      [
        'Orchis ficta',
        '',
        'CT-09-2026-03',
        'CT09_0001.jpg',
        'Quebrada a 300 m de la estación CT 09',
        5.1,
        -74.1,
        8000,
      ],
      ['Avis communis', 'CT-09', 'x', 'y.jpg', '', 5.10412, -74.10231, 30],
      ['Avis communis', 'CT-10', 'z', 'w.jpg', '', 6.10412, -74.10231, 30],
    ]);
    const named = checkSurvey(s, o).findings.filter((f) => f.reason === 'mention');
    expect(named.map((f) => f.columns[0]).sort()).toEqual(['Foto', 'Observaciones', 'eventID']);
    const { files, recheck } = applyPlan(s, 'links', o);
    const orchid = text(files)
      .split('\r\n')
      .find((line) => line.startsWith('Orchis'));
    expect(orchid).toContain('Quebrada a 300 m de la estación [withheld]');
    expect(orchid).not.toMatch(/CT.?09/);
    expect(recheck.outcome).toBe('no-leak-found');
  });
});

it('credits the self-test to the station, and to nothing once the station is gone', () => {
  const rows: (string | number)[][] = [['scientificName', 'Estación', place.lat, place.lon, place.u]];
  for (let i = 0; i < 40; i++) rows.push(['Avis communis', `CT-${i % 8}`, 5.08123 + (i % 8), -74.12345, 30]);
  const s = read([...rows, ['Orchis ficta', 'CT-3', 8.1, -74.1, 8000]]);
  const found = checkSurvey(s, o);
  expect(found.selfTest).toMatchObject({ columns: ['Estación'], samePlace: true, tested: 40 });
  expect(writeReport(found, { format: 'text', language: 'en' })).toContain('at the same recorded position');
  expect(writeReport(found, { format: 'text', language: 'en' })).not.toMatch(/within 0 m/);
  const { recheck } = applyPlan(s, 'links', o);
  expect(recheck.findings.some((f) => f.columns.includes('Estación'))).toBe(false);
  expect(recheck.selfTest).toBeNull();
});
describe('each side of every threshold', () => {
  const half = 0.5 * typical(0, 0.1);
  const degrees = (m: number) => m / 111320;
  // Four open rows at the same distance north, south, east and west of the blurred point.
  const ring = (m: number) =>
    checkSurvey(
      read([
        ['scientificName', 'locationID', place.lat, place.lon, place.u],
        ['Orchis ficta', 'S-A', 0.1, 10.1, 7900],
        ...[
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].map(([a, b]) => [
          'Avis communis',
          'S-A',
          (0.1 + degrees(m) * Number(a)).toFixed(6),
          (10.1 + degrees(m) * Number(b)).toFixed(6),
          10,
        ]),
      ]),
      { ...o, level: 0.1 },
    ).findings;
  it('calls a shared station a leak below half the typical error, and a narrowing above it', () => {
    const at = (m: number) => ring(m).find((f) => f.reason === 'equal')?.severity;
    expect(at(half * 0.95)).toBe('leak');
    expect(at(half * 1.05)).toBe('narrows');
    expect(at(half * 1.9)).toBeUndefined();
  });
  it('reports a cluster below half the typical error only', () => {
    const at = (m: number) => ring(m).some((f) => f.reason === 'surroundings');
    expect(at(half * 0.95)).toBe(true);
    expect(at(half * 1.05)).toBe(false);
  });
  it('calls a time a leak only when it beats the other rows nearby', () => {
    // Twenty stops 300 m apart. Walked in order, the clock gives the place
    // away. Visited in a scattered order, it adds little to the map.
    const walk = (step: number) =>
      checkSurvey(
        read([
          ['scientificName', 'recordedBy', 'eventDate', place.lat, place.lon, place.u],
          ['Orchis ficta', 'Ana', '2026-03-14T05:54', 0.1, 10.1, 7900],
          ...Array.from({ length: 20 }, (_, i) => [
            'Avis communis',
            'Ana',
            new Date(Date.UTC(2026, 2, 14, 4, i * 12)).toISOString().slice(0, 16),
            (0.1 + degrees(300) * (((i * step) % 20) - 9.5)).toFixed(6),
            '10.100000',
            10,
          ]),
        ]),
        o,
      ).findings.find((f) => f.reason === 'time')?.severity;
    expect(walk(1)).toBe('leak');
    expect(walk(7)).not.toBe('leak');
  });
  it('links the same person across twelve hours and no longer', () => {
    const at = (time: string) =>
      checkSurvey(
        read([
          ['scientificName', 'recordedBy', 'eventDate', place.lat, place.lon, place.u],
          ['Orchis ficta', 'Ana', '2026-03-14T04:00', 0.1, 10.1, 7900],
          ['Avis communis', 'Ana', `2026-03-14T${time}`, 0.11234, 10.09123, 10],
        ]),
        o,
      ).findings.some((f) => f.reason === 'time');
    expect(at('15:59')).toBe(true);
    expect(at('16:01')).toBe(false);
  });
});

describe('dates as people write them', () => {
  it('reads the same minute in every spelling', () => {
    const want = Date.UTC(2026, 2, 4, 16, 12) / 60000;
    for (const [date, time] of [
      ['4/3/2026 4:12 PM'],
      ['4/3/2026 4:12 p. m.'],
      ['4/3/26 16:12'],
      ['4.3.2026 16.12'],
      ['4-Mar-26 16:12'],
      ['4 de marzo de 2026, 16h12'],
      ['miércoles 4 marzo 2026 16:12'],
      ['20260304T1612'],
      ['2026-03-04 4:12 pm'],
      ['2026-03-04', '1612'],
      ['2026-03-04', '16h12'],
      ['2026-03-04', '16:12:00Z/17:00:00Z'],
      ['2026-03-04', '0,675'],
      ['46085', '4:12 PM'],
      ['46085.675'],
      ['2026-03-04T16:12/2026-03-04T17:00'],
    ])
      expect([date, time, stamp(required(date), 'dmy', false, time)]).toMatchObject([
        date,
        time,
        { time: want, precision: 'instant', iso: '2026-03-04' },
      ]);
  });
  it('separates noon from midnight and refuses times that do not exist', () => {
    expect(clock('12:05 AM')?.minutes).toBe(5);
    expect(clock('12:05 PM')?.minutes).toBe(725);
    for (const bad of ['25:10', '9:75', '2561', 'dawn', '7']) expect(clock(bad)).toBeNull();
    expect(stamp('2026-03-04', undefined, false, 'dawn')).toMatchObject({ precision: 'day', unread: true });
    expect(stamp('4/3/99', 'dmy').iso).toBe('1999-03-04');
    expect(stamp('NA').unread).toBeUndefined();
  });
  it('takes the order from the file, never from the first row', () => {
    const iso = (dates: string[]) =>
      state(read([['species', 'date'], ...dates.map((d) => ['a', d])])).rows.map((r) => r.date.iso);
    expect(iso(['4/3/2026', '14/3/2026', '5/3/26'])).toEqual(['2026-03-04', '2026-03-14', '2026-03-05']);
    expect(iso(['3/4/2026', '3/14/2026', '3/5/26'])).toEqual(['2026-03-04', '2026-03-14', '2026-03-05']);
    expect(problem(() => iso(['3/4/26'])).code).toBe('date-order');
    expect(iso(['3.4.2026'])).toEqual(['2026-04-03']);
  });
  it('does not give the all-clear over a date it could not read', () => {
    const survey = (hidden: string, open: string[]) =>
      checkSurvey(
        read([
          ['scientificName', 'eventDate', place.lat, place.lon, place.u],
          ['Orchis ficta', hidden, 5.1, -74.1, 8000],
          ...open.map((d, i) => ['Avis communis', d, 7 + i / 3, -74.12345, 30]),
        ]),
        o,
      );
    const good = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04'];
    expect(survey('full moon 14', good)).toMatchObject({ outcome: 'inconclusive' });
    expect(survey('2026-03-14', [...good, 'moon 3'])).toMatchObject({ outcome: 'inconclusive' });
    expect(survey('NA', [...good, 'moon 3'])).toMatchObject({ outcome: 'no-leak-found' });
    expect(survey('2026-03-14', good)).toMatchObject({ outcome: 'no-leak-found' });
    expect(survey('full moon 14', good).notChecked).toContainEqual({ code: 'dates', count: 1 });
  });
  it('blurs every spelling it can read', () => {
    const s = redated((x) => [
      `${x.m}/${x.d}/${x.y} ${x.h % 12 || 12}:${String(x.i).padStart(2, '0')} ${x.h < 12 ? 'AM' : 'PM'}`,
    ]);
    const { recheck } = applyPlan(s, 'links', { ...o, sensitive: ['Lucernictis ficta'] });
    expect(recheck.outcome).toBe('no-leak-found');
  });
});

describe('uncertainty', () => {
  it('reads units and missing marks', () => {
    for (const [cell, want] of [
      ['NA', 0],
      ['', 0],
      ['30 m', 30],
      ['15.5 km', 15500],
      ['± 20 metros', 20],
      ['1.234.567', 1234567],
      ['1,234.5', 1234.5],
      ['1 500', 1500],
      ['100 ft', 30.48],
      ['१००', 100],
      ['about a mile', null],
      ['-5', null],
    ] as const)
      expect([cell, metres(cell)]).toEqual([cell, want]);
    expect(metres('15,500', 'thousands')).toBe(15500);
    expect(metres('15,500', 'decimal')).toBe(15.5);
    expect(metres('8', undefined, 1000)).toBe(8000);
  });
  const table = (lat: string, cells: string[], options = {}) =>
    openSurvey(
      [
        fileOf(
          's.csv',
          `species;lat;lon;Incertidumbre (m)\n${cells.map((c) => `a;${lat};10,5;${c}`).join('\n')}`,
        ),
      ],
      options,
    );
  it('asks when a mark could separate thousands, and names the column', () => {
    const p = problem(() => table('5.12345', ['15,500']));
    expect(p).toMatchObject({ code: 'comma', rows: [2], column: 'Incertidumbre (m)' });
    expect(explainProblem(p, 'es')).toContain('Incertidumbre (m)');
    expect(problem(() => table('5,12345', ['8.000'])).code).toBe('comma');
    const u = (s: ReturnType<typeof openSurvey>) => state(s).rows.map((r) => r.u);
    expect(u(table('5.12345', ['15,500'], { comma: 'thousands' }))).toEqual([15500]);
    // In a file with decimal commas the comma cannot also separate thousands.
    expect(u(table('5,12345', ['15,500']))).toEqual([15.5]);
    expect(u(table('5.12345', ['15,500', '7,25']))).toEqual([15.5, 7.25]);
  });
  it('warns about one unreadable cell and still checks the file', () => {
    const s = table('5.12345', ['30', 'roughly', 'NA']);
    expect(s.problems).toMatchObject([
      { code: 'uncertainty-unread', stops: false, rows: [3], column: 'Incertidumbre (m)' },
    ]);
    expect(checkSurvey(s, { sensitive: 'all' }).outcome).not.toBe('inconclusive');
  });
  it('adds the record’s own uncertainty to the square and overwrites the column it found, in its unit', () => {
    for (const [heading, cell, want] of [
      ['Incertidumbre (m)', '8000', '86260'],
      ['Incertidumbre (km)', '8', '86.26'],
    ] as const) {
      const s = read([
        ['scientificName', 'lat', 'lon', heading],
        ['Orchis ficta', 5.6, -73.1, cell],
        ['Avis communis', 9.12345, -73.12345, 30],
      ]);
      const after = state(openSurvey(applyPlan(s, 'links-wider', o).files));
      expect(after.main.headers.filter((h) => /ncert/.test(h))).toEqual([heading]);
      const row = required(after.rows[0]);
      expect(get(after.main, row.cells, 'decimalLatitude')).toBe('6');
      expect(get(after.main, row.cells, place.u)).toBe(want);
    }
  });
});

describe('columns', () => {
  it('prefers the standard name over X and Y, wherever they stand', () => {
    const s = read([
      ['X', 'Y', 'species', place.lat, place.lon],
      [601865, 509571, 'Orchis ficta', 4.6, -74.1],
    ]);
    expect(state(s).rows[0]?.p).toEqual([4.6, -74.1]);
    expect(
      checkSurvey(s, o)
        .findings.filter((f) => f.reason === 'written')
        .map((f) => f.columns[0]),
    ).toEqual(['X', 'Y']);
  });
  it('leaves measurements of animals and pictures alone', () => {
    const s = read([
      [
        'scientificName',
        'tail long',
        'bboxX',
        'x',
        'elevation',
        'este sitio',
        place.lat,
        place.lon,
        'coordinatePrecision',
      ],
      ['Orchis ficta', 12.55, 0.51234, 640, 2600, 'no', 4.6, -74.1, 0.12345],
    ]);
    expect(checkSurvey(s, o).findings.filter((f) => f.reason === 'written')).toEqual([]);
    expect(headings.length).toBe(10);
  });
  it('reads the headings of a Colombian field sheet', () => {
    const s = read([
      [
        'Número de catálogo',
        'Especie',
        'Fecha',
        'Hora',
        'Recolector',
        'Estación',
        'Latitud',
        'Longitud',
        'Incertidumbre (m)',
        'Observaciones',
      ],
      ['M1', 'a', '2026-03-14', '4:12', 'Ana', 'CT-01', 5.1, -74.1, 30, ''],
    ]);
    expect(s.columns.map((c) => c.role)).toEqual(
      `catalogNumber scientificName eventDate eventTime recordedBy locationID ${place.lat} ${place.lon} ${place.u} occurrenceRemarks`.split(
        ' ',
      ),
    );
  });
});

describe('a second file from the same museum', () => {
  const file = (id: string, exact: boolean, taxon = 'Taxón') =>
    [
      [id, taxon, 'Latitud', 'Longitud', 'Incertidumbre (m)'],
      ...Array.from({ length: 14 }, (_, i) =>
        i === 3 && !exact
          ? [`MHN-${i}`, 'Orchis ficta', 5.4, -74.1, 8000]
          : [`MHN-${i}`, i === 3 ? 'Orchis ficta' : 'Avis communis', (5 + i / 8).toFixed(5), -74.12345, 30],
      ),
    ]
      .map((r) => r.join(','))
      .join('\n');
  const open = (s: string, options = {}) => openSurvey([fileOf('a.csv', s)], options);
  it('is matched by catalogue number, or by the column the user chose', () => {
    for (const id of ['Número de catálogo', 'catalogNumber'])
      expect(openOriginal([fileOf('b.csv', file(id, true))], open(file(id, false)))).toEqual({
        matched: 14,
        unmatched: 0,
      });
    const s = open(file('Ficha', false), { columns: { occurrenceID: 'Ficha', scientificName: 'Taxón' } });
    const original = openOriginal([fileOf('b.csv', file('Ficha', true))], s);
    expect(original.matched).toBe(14);
    expect(checkSurvey(s, { ...o, original }).outcome).toBe('no-leak-found');
    expect(
      checkSurvey(s, { ...o, older: openRelated([fileOf('b.csv', file('Ficha', true))], s) }).outcome,
    ).toBe('leaks-found');
  });
  it('says which column was compared when nothing matches', () => {
    const s = open(file('Número de catálogo', false));
    const p = problem(() =>
      openOriginal([fileOf('b.csv', file('Número de catálogo', true).replaceAll('MHN', 'XYZ'))], s),
    );
    expect(p).toMatchObject({ code: 'original', column: 'Número de catálogo' });
    expect(explainProblem(p, 'en')).toContain('Número de catálogo');
  });
});

it('keeps two offsets of one site apart from one rounding of two sites', () => {
  const repeats = (points: number[][], column = 'locationID') =>
    checkSurvey(
      read([
        ['scientificName', column, 'lat', 'lon', 'accuracy'],
        ...points.map((p) => ['Orchis ficta', 'A', ...p, 8000]),
      ]),
      o,
    ).findings.filter((f) => f.reason === 'repeat').length;
  expect(
    repeats([
      [5.61, -73.12],
      [5.64, -73.17],
    ]),
  ).toBe(2);
  expect(
    repeats([
      [5.6, -73.1],
      [5.7, -73.2],
    ]),
  ).toBe(0);
  expect(
    repeats(
      [
        [5.61234, -73.12],
        [6.64111, -73.17],
      ],
      'team',
    ),
  ).toBe(0);
});
it('cuts the event from a camera-trap package when it promises to cut the links', () => {
  const s = openSurvey(Object.entries(cam).map(([name, t]) => fileOf(name, t)));
  const options = { sensitive: ['Mustela putorius'], level: 0.1 as const, salt: 'x' };
  const linked = checkSurvey(s, options).findings.filter((f) => f.repair === 'cut' && f.severity !== 'look');
  expect(new Set(linked.flatMap((f) => f.columns))).toContain('eventID');
  const { recheck } = applyPlan(s, 'links', options);
  expect(recheck.findings.filter((f) => f.repair === 'cut' && f.severity !== 'look')).toEqual([]);
  expect(planRepairs(s, options).find((p) => p.recommended)?.name).toBe('leave-out');
});
it('says so when a selected row was never blurred at all', () => {
  const survey = (lat: number, lon: number, u: number) =>
    checkSurvey(
      read([
        ['scientificName', place.lat, place.lon, place.u],
        ['Orchis ficta', lat, lon, u],
        ['Avis communis', 7.123, -74.123, 187],
        ['Avis communis', 8.123, -74.123, 187],
      ]),
      { sensitive: o.sensitive },
    );
  expect(survey(5.123, -74.543, 187).findings).toMatchObject([{ reason: 'unblurred', severity: 'leak' }]);
  expect(survey(5.1, -74.5, 8000).outcome).toBe('no-leak-found');
});
