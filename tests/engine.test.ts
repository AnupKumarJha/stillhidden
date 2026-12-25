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
import { axis, scan } from '../src/core/internal/coordinates.ts';
import { dist, overlap, typical } from '../src/core/internal/geo.ts';
import { offset } from '../src/core/internal/locality.ts';
import { fromMgrs, fromUtm, toUtm, utmBand } from '../src/core/internal/projection.ts';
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
  it('names the station when it covers its neighbourhood, but not a label that also covers other places', () => {
    const survey = (column: string, elsewhere: string) => {
      const rows = Array.from({ length: 30 }, (_, i) =>
        i < 10
          ? ['open', i === 9 ? 'other' : 'common', -12.4 - i / 10000, -118.7, 20]
          : ['open', elsewhere, -14.4 - i / 10, -118.7, 20],
      );
      return checkSurvey(
        table(
          `species,${column},lat,lon,accuracy\nhidden,common,-12.4,-118.7,15000\n${rows.map((r) => r.join(',')).join('\n')}`,
        ),
        o,
      ).findings.filter((x) => x.reason === 'equal');
    };
    expect(survey('locationID', 'far')).toMatchObject([{ severity: 'leak', columns: ['locationID'] }]);
    expect(survey('recordedBy', 'common')).toEqual([]);
    expect(survey('locality', 'common')).toEqual([]);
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

describe('geometry, parsing, locality, JPEG and package regressions', () => {
  it('handles overlap across the date line and near poles, and polar typical()', () => {
    const dl = overlap([
      { p: [0, 179.95], side: 0, r: 15000 },
      { p: [0, -179.95], side: 0, r: 15000 },
    ]);
    expect(dl).not.toBeNull();
    expect(Math.abs(Math.abs(required(dl).centre[1]) - 180)).toBeLessThan(0.05);
    const dlSq = overlap([
      { p: [0, 179.95], side: 0.2, r: 0 },
      { p: [0, -179.95], side: 0.2, r: 0 },
    ]);
    expect(dlSq).not.toBeNull();
    const pole = overlap([
      { p: [89.95, 0], side: 0, r: 15000 },
      { p: [89.95, 180], side: 0, r: 15000 },
    ]);
    expect(pole).not.toBeNull();
    expect(dist(90, 0, ...required(pole).centre)).toBeLessThan(500);
    expect(typical(90, 1)).toBeGreaterThan(1000);
    expect(utmBand(51.500721)).toBe('U');
    expect(fromMgrs(30, 'Z', 'AA', '1234')).toBeNull();
    expect(fromMgrs(30, 'U', 'AZ', '1234')).toBeNull();
    // Ellipsoidal dateline distance for < 3 deg separation (must stay accurate to < 2 m)
    expect(Math.abs(dist(0, 179.9, 0, -179.9) - 22263.9)).toBeLessThan(2);
  });

  it('parses merged headers, units second-headers, leading-tab TSV, CR sep= and Devanagari uncertainty', () => {
    const merged = table(
      'Survey 2026,,,,\noccurrenceID,scientificName,decimalLatitude,decimalLongitude,eventDate\n1,hidden,4.5,-74.1,2026-03-14\n2,open,4.51,-74.11,2026-03-14',
    );
    expect(merged.species.map((s) => s.name)).toEqual(['hidden', 'open']);
    expect(merged.problems.some((p) => p.code === 'second-header')).toBe(true);

    const units = table(
      'scientificName,decimalLatitude,decimalLongitude\n(species),lat (deg),lon (deg)\nhidden,4.5,-74.1\nopen,4.51,-74.11',
    );
    expect(units.problems.some((p) => p.code === 'second-header')).toBe(true);
    expect(state(units).rows[0]?.p).toEqual([4.5, -74.1]);

    const tsv = openSurvey([
      fileOf('t.tsv', '\tspecies\tlat\tlon\n1\thidden\t4.5\t-74.1\n2\topen\t4.51\t-74.11'),
    ]);
    expect(state(tsv).rows[0]?.p).toEqual([4.5, -74.1]);

    const cr = table('sep=;\rspecies;lat;lon\rhidden;4.5;-74.1\ropen;4.51;-74.11');
    expect(state(cr).rows[0]?.p).toEqual([4.5, -74.1]);

    const dev = table('species,lat,lon,uncertainty\nhidden,१२.४,−११८.७,१५५००\nopen,१२.४५,−११८.६४,३०');
    expect(state(dev).rows[0]?.u).toBe(15500);
    expect(state(dev).rows[1]?.u).toBe(30);
  });

  it('handles YYYY/MM/DD, abbreviated/month-first dates, UTC with blank rows, Spanish labels and hemisphere-first DMS', () => {
    expect(stamp('2026/03/14').iso).toBe('2026-03-14');
    expect(stamp('14 mar. 2026').iso).toBe('2026-03-14');
    expect(stamp('March 14, 2026').iso).toBe('2026-03-14');
    const utcMixed = table(
      'species,lat,lon,eventDate\nhidden,4.5,-74.1,2026-03-14T10:00:00Z\nopen,4.51,-74.11,2026-03-14T05:05:00-05:00\nopen,4.52,-74.12,',
    );
    const r = state(utcMixed).rows;
    expect(Math.abs(required(r[0]).date.time - required(r[1]).date.time)).toBe(5);
    expect(scan('latitud: 4.56, longitud: -74.12')).toHaveLength(1);
    expect(axis('N 41° 05\' 54"')).toBeCloseTo(41.0983, 4);
  });

  it('rejects common English/Spanish words in locality offsets and detects compound Spanish/Portuguese directions', () => {
    for (const clean of [
      '10 m on the rock',
      '50 m en bosque seco',
      '20 m new trail',
      '15 m so close to river',
      '5 km no path found',
      '100 m es un bosque',
    ])
      expect(offset(clean), clean).toBeNull();
    expect(offset('10 km noreste de Villa de Leyva')?.dir).toBe('NE');
    expect(offset('10 km noroeste de Bogotá')?.dir).toBe('NW');
    expect(offset('12 km suroeste de Medellín')?.dir).toBe('SW');
    expect(offset('10 km al sureste de Leticia')?.dir).toBe('SE');
    expect(offset('10 km a nordeste de Manaus')?.dir).toBe('NE');
    // End-to-end Detector 6 offset locality check
    const s = table(
      'species,lat,lon,accuracy,locality\nhidden,4.6,-74.1,15500,5 km noreste de Villa de Leyva\nopen,4.61,-74.11,25,Sendero',
    );
    expect(checkSurvey(s, o).findings.some((f) => f.detector === 6 && f.reason === 'offset')).toBe(true);
  });

  it('detects older copy finer positions and redacts Camtrap DP JSON spatial without breaking JSON', () => {
    const older = table(
      'occurrenceID,species,lat,lon,accuracy\nR1,hidden,4.56789,-74.12345,25\nR2,open,4.6,-74.1,25',
    );
    const newer = table(
      'occurrenceID,species,lat,lon,accuracy\nR1,hidden,4.6,-74.1,15500\nR2,open,4.6,-74.1,25',
    );
    const res = checkSurvey(newer, { ...o, older });
    expect(res.findings.some((f) => f.detector === 7 && f.reason === 'older' && f.alreadyPublic)).toBe(true);

    const dp = JSON.stringify({
      name: 'test',
      spatial: {
        type: 'Polygon',
        coordinates: [
          [
            [-74.12345, 4.56789],
            [-74.12345, 4.57789],
            [-74.11345, 4.57789],
            [-74.11345, 4.56789],
            [-74.12345, 4.56789],
          ],
        ],
      },
      resources: [
        { name: 'observations', path: 'observations.csv' },
        { name: 'deployments', path: 'deployments.csv' },
        { name: 'media', path: 'media.csv' },
      ],
    });
    const camSurvey = openSurvey([
      fileOf('datapackage.json', dp),
      fileOf(
        'deployments.csv',
        'deploymentID,locationID,latitude,longitude,coordinateUncertainty\nd1,L1,4.56789,-74.12345,50\n',
      ),
      fileOf('media.csv', 'mediaID,deploymentID,timestamp,filePath\nm1,d1,2026-03-14T04:12:00Z,a.jpg\n'),
      fileOf(
        'observations.csv',
        'observationID,deploymentID,mediaID,eventID,eventStart,scientificName\no1,d1,m1,e1,2026-03-14T04:12:00Z,hidden\no2,d1,m1,e1,2026-03-14T04:12:00Z,open\n',
      ),
    ]);
    const cleaned = applyPlan(camSurvey, 'leave-out', o);
    const outDp = new TextDecoder().decode(
      required(cleaned.files.find((f) => f.name === 'datapackage.json')).bytes,
    );
    expect(() => JSON.parse(outDp)).not.toThrow();
    expect(outDp).not.toContain('4.56789');
  });

  it('parses XMP 3-part DMS with hemisphere and detects coordinates in JPEG COM comments', () => {
    const makeJpeg = (marker: number, payload: Uint8Array) => {
      const len = payload.length + 2;
      return new Uint8Array([
        0xff,
        0xd8,
        0xff,
        marker,
        (len >> 8) & 0xff,
        len & 0xff,
        ...payload,
        0xff,
        0xda,
        0x00,
        0x04,
        0x00,
        0x00,
        0x01,
        0x02,
        0xff,
        0xd9,
      ]);
    };
    const xmp = jpeg(
      makeJpeg(
        0xe1,
        new TextEncoder().encode(
          'http://ns.adobe.com/xap/1.0/\0<rdf:Description exif:GPSLatitude="12,27,19.8S" exif:GPSLongitude="118,38,38.4W"/>',
        ),
      ),
    );
    expect(xmp.point?.[0]).toBeCloseTo(-12.4555, 4);
    expect(xmp.point?.[1]).toBeCloseTo(-118.644, 4);
    const com = jpeg(makeJpeg(0xfe, new TextEncoder().encode('Camera at 4.5678, -74.1234')));
    expect(com.point).toEqual([4.5678, -74.1234]);
    expect(jpeg(required(com.clean)).point).toBeUndefined();
  });
});

describe('reporting incomplete evidence', () => {
  it('distinguishes missing or bad positions, unreadable JPEGs and unrelated older copies from a negative check', () => {
    const valid = table('id,species,lat,lon,accuracy\na,hidden,-12.4,-118.7,15500');
    const invalid = table('id,species,lat,lon\na,hidden,200.5,-118.65432');
    const missing = table('id,species\na,hidden');
    const photos = openSurvey([fileOf('broken.jpg', 'not a photo')]);
    const older = table('id,species,lat,lon\nb,hidden,-12.3,-118.6');
    for (const r of [
      checkSurvey(invalid, o),
      checkSurvey(missing, o),
      checkSurvey(photos, { sensitive: 'all' }),
      checkSurvey(valid, { ...o, older }),
    ])
      expect(r.outcome).toBe('inconclusive');
    expect(checkSurvey(valid, o).outcome).toBe('no-leak-found');
    expect(planRepairs(invalid, o).map((p) => p.name)).toEqual(['leave-out']);
    expect(() => applyPlan(invalid, 'links', o)).toThrow('position');
  });
  it('does not present withholding or an older disclosure as a successful recheck', () => {
    const s = table('id,species,lat,lon,accuracy\na,hidden,-12.4,-118.7,15500');
    const older = table('id,species,lat,lon,accuracy\na,hidden,-12.45551,-118.64401,22');
    expect(applyPlan(s, 'leave-out', o).recheck.outcome).toBe('withheld');
    const opts = { ...o, older };
    const r = applyPlan(s, 'leave-out', opts).recheck;
    expect(r).toMatchObject({ outcome: 'leaks-found', sensitiveRows: 1, rowsWithLeaks: 1, closest: 22 });
    expect(r.detectors[6]).toMatchObject({ ran: true, findings: 1 });
    expect(planRepairs(s, opts).every((p) => !p.reachesLevel)).toBe(true);
  });
});

it('does not infer a tight cluster from copies of the same coarse grid cell', () => {
  const s = table(
    [
      'species,lat,lon,accuracy',
      'hidden,-12.4,-118.7,8000',
      ...Array.from({ length: 8 }, () => 'open,-12.4,-118.7,8000'),
    ].join('\n'),
  );
  expect(checkSurvey(s, o).findings.some((f) => f.reason === 'surroundings')).toBe(false);
});
