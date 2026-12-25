import { expect, it } from 'vitest';
import * as api from '../src/core/index.ts';
import { scan } from '../src/core/internal/coordinates.ts';
import { between, type Point } from '../src/core/internal/geo.ts';
import { fileOf } from '../src/core/internal/read/table.ts';
import { required } from '../src/core/internal/required.ts';
import { groups } from '../src/proof/checks.ts';
import { demoSurvey } from '../src/proof/demo.ts';

function nearTruth(raw: unknown, targets: Point[]) {
  const s = typeof raw === 'string' ? raw : JSON.stringify(raw);
  for (const text of [s, s.replaceAll('"', ' ').replaceAll('[', ' ').replaceAll(']', ' ')]) {
    for (const m of scan(text))
      if (targets.some((p) => between(p, [m.lat, m.lon]) < 3000 || between(p, [m.lon, m.lat]) < 3000))
        return true;
    for (const [a, b] of targets) if (s.includes(String(a)) || s.includes(String(b))) return true;
  }
  return false;
}
it('118 comparisons and a narrow runtime surface', () => {
  expect(groups.flatMap((g) => g.checks)).toHaveLength(118);
  expect(Object.keys(api).sort()).toEqual(
    'InputProblem applyPlan blurredAgain checkSurvey explainFinding explainProblem formatDistance openOriginal openSurvey planRepairs toSquare version writeReport'
      .split(' ')
      .sort(),
  );
});
it('harm-1 reports, notes, handles and plans carry no positions', () => {
  for (let i = 0; i < 200; i++) {
    const truth: Point = [-12.45551 - i * 0.000001, -118.64401 + i * 0.000001];
    const open: Point = [truth[0] + 0.001, truth[1] + 0.002];
    const file = fileOf(
      'survey.csv',
      `id,species,lat,lon,accuracy,remarks\na,hidden,-12.40,-118.72,15500,"geo:${truth.join(',')}"\nb,open,${open.join(',')},25,ordinary`,
    );
    const survey = api.openSurvey([file]),
      o = { sensitive: ['hidden'], level: 0.1 as const, salt: String(i) };
    const result = api.checkSurvey(survey, o),
      plans = api.planRepairs(survey, o);
    const share: unknown[] = [survey, result, plans];
    for (const language of ['en', 'es'] as const) {
      for (const format of ['text', 'json', 'csv'] as const)
        share.push(api.writeReport(result, { format, language }));
      for (const f of result.findings) share.push(api.explainFinding(f, language));
      share.push(
        api.formatDistance(result.closest ?? 0, language),
        api.explainProblem(new api.InputProblem('one').problem, language),
      );
    }
    for (const plan of plans) {
      const a = api.applyPlan(survey, plan.name, o);
      share.push(a.recheck, ...a.note.map((f) => new TextDecoder().decode(f.bytes)));
      for (const f of a.files)
        expect(
          nearTruth(
            new TextDecoder()
              .decode(f.bytes)
              .split('\n')
              .filter((x) => x.includes('hidden'))
              .join('\n'),
            [truth],
          ),
        ).toBe(false);
    }
    expect(nearTruth(share, [truth, open])).toBe(false);
  }
}, 30000);
it('harm-4 changing a supposed original does not supply individual ranges', () => {
  const { s } = demoSurvey(6);
  const survey = api.openSurvey([
    fileOf(
      's.csv',
      'id,species,lat,lon,accuracy,date,observer\n' +
        Array.from({ length: 11 }, (_, i) =>
          [
            i,
            i ? 'open' : 'hidden',
            i ? -12.45555 : -12.4,
            i ? -118.64444 : -118.7,
            i ? 30 : 15500,
            `2026-01-01T03:0${i % 10}`,
            'A',
          ].join(','),
        ).join('\n'),
    ),
  ]);
  const outputs = new Set<string>();
  for (let k = 0; k < 500; k++) {
    const file = fileOf(
      'original.csv',
      'id,lat,lon\n' +
        Array.from({ length: 11 }, (_, i) =>
          [
            i,
            i ? -12.45555 : -12.45 + Math.sin(k) * 0.04,
            i ? -118.64444 : -118.65 + Math.cos(k) * 0.04,
          ].join(','),
        ).join('\n'),
    );
    const original = api.openOriginal([file], survey);
    const options = { original, sensitive: ['hidden'] };
    if (!k) expect(() => api.checkSurvey(s, options)).toThrow();
    outputs.add(JSON.stringify(api.checkSurvey(survey, options)));
  }
  expect(outputs.size).toBe(1);
});
it('harm-4b duplicated hidden rows and 30+ row surveys cannot be probed as a median oracle', () => {
  // 30x duplicated single hidden row (Attack A) and 35 distinct hidden rows (Attack A2)
  const openRows = Array.from({ length: 20 }, (_, i) => [
    `O${i}`,
    'open',
    (10.1 + i * 0.005).toFixed(5),
    (40.1 + i * 0.005).toFixed(5),
    '25',
    `S${i % 5}`,
  ]);
  const hiddenRows = Array.from({ length: 35 }, (_, i) => [
    `H${i}`,
    'hidden',
    '10.1',
    '40.1',
    '15500',
    `S${i % 5}`,
  ]);
  const survey = api.openSurvey([
    fileOf(
      's.csv',
      [
        'id,species,lat,lon,accuracy,locationID',
        ...openRows.map((r) => r.join(',')),
        ...hiddenRows.map((r) => r.join(',')),
      ].join('\n'),
    ),
  ]);
  const outputs = new Set<string>();
  for (let k = 0; k < 25; k++) {
    const orig = api.openOriginal(
      [
        fileOf(
          'orig.csv',
          [
            'id,lat,lon',
            ...openRows.map((r) => [r[0], r[2], r[3]].join(',')),
            ...hiddenRows.map((r, i) =>
              [
                r[0],
                i === 0 ? (10.1 + Math.sin(k) * 0.08).toFixed(5) : r[2],
                i === 0 ? (40.1 + Math.cos(k) * 0.08).toFixed(5) : r[3],
              ].join(','),
            ),
          ].join('\n'),
        ),
      ],
      survey,
    );
    const res = api.checkSurvey(survey, { original: orig, sensitive: ['hidden'] });
    expect('cohortMedian' in res).toBe(false);
    outputs.add(JSON.stringify(res));
  }
  expect(outputs.size).toBe(1);

  // Reject a fake original whose open rows disagree with the published survey (< 95% agreement)
  const badOrig = api.openOriginal(
    [
      fileOf(
        'bad.csv',
        [
          'id,lat,lon',
          ...openRows.map((r, i) => [r[0], i < 2 ? '10.9' : r[2], r[3]].join(',')),
          ...hiddenRows.map((r) => [r[0], r[2], r[3]].join(',')),
        ].join('\n'),
      ),
    ],
    survey,
  );
  expect(() => api.checkSurvey(survey, { original: badOrig, sensitive: ['hidden'] })).toThrow();
});
it('harm-3 and harm-6 refuse bulk inputs and never promise protection', async () => {
  const f = fileOf('one.csv', 'a,b\nx,y');
  expect(() => api.openSurvey([f, { ...f, name: 'two.csv' }])).toThrow();
  expect(() => api.openSurvey([{ ...f, name: 'https://example.org/test.csv' }])).toThrow();
  const { s, options } = demoSurvey(1);
  for (const language of ['en', 'es'] as const)
    expect(api.writeReport(api.checkSurvey(s, options), { language, format: 'text' })).not.toMatch(
      /\b(safe|secure|anonymous|guarantee|seguro|anónimo|garantiza)\b/i,
    );
  const { en } = await import('../src/web/text/en.ts');
  const { es } = await import('../src/web/text/es.ts');
  expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  for (const dict of [en, es]) {
    expect(typeof dict.after).toBe('string');
    for (const [k, v] of Object.entries(dict)) {
      const text = Array.isArray(v) ? v.join(' ') : v;
      expect(text, k).not.toMatch(/\b(safe|secure|anonymous|guarantee|seguro|anónimo|garantiza)\b/i);
    }
  }
});
it('redacts headers and normalized digits without losing the rest of the note', () => {
  for (const point of ['-१२.४५५५१, -११८.६४४०१', '-١٢.٤٥٥٥١, -١١٨.٦٤٤٠١', '−12.45551, −118.64401']) {
    const s = api.openSurvey([
      fileOf(
        'survey.csv',
        `id,species,lat,lon,accuracy,"geo:-12.45551,-118.64401"\na,hidden,-12.4,-118.7,15500,"start ${point} end"\n`,
      ),
    ]);
    const opts = { sensitive: ['hidden'], level: 0.1 as const, salt: 'demo' };
    const result = api.checkSurvey(s, opts);
    expect(result.findings.filter((f) => f.reason === 'written')).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain('12.45551');
    const a = api.applyPlan(s, 'links', opts);
    const text = new TextDecoder().decode(required(a.files[0]).bytes);
    expect(text).toContain('start [position withheld] end');
    expect(text).not.toContain('12.45551');
    expect(a.recheck.outcome).toBe('no-leak-found');
  }
});
it('no inferred centroid goes into the repaired files', () => {
  const s = api.openSurvey([
    fileOf(
      'table.csv',
      'id,species,lat,lon,accuracy\na,hidden,-12.4,-118.7,15500\na,hidden,-12.44,-118.72,15500',
    ),
  ]);
  const opts = { sensitive: ['hidden'], level: 0.1 as const, salt: 'example' };
  expect(api.checkSurvey(s, opts).findings.some((f) => f.reason === 'repeat')).toBe(true);
  for (const plan of api.planRepairs(s, opts)) {
    const result = api.applyPlan(s, plan.name, opts);
    expect(new TextDecoder().decode(required(result.files[0]).bytes)).not.toMatch(/-12\.42|-118\.71/);
  }
});
it('checks an enclosing photo folder even when the image itself is clean', async () => {
  const { readFileSync } = await import('node:fs');
  const s = api.openSurvey([
    { name: '-12.45551,-118.64401/site.jpg', bytes: readFileSync('data/photos/no-metadata.jpg') },
  ]);
  const opts = { sensitive: 'all' as const, salt: 'test' };
  expect(api.checkSurvey(s, opts).outcome).toBe('leaks-found');
  const cleaned = api.applyPlan(s, 'links', opts);
  expect(cleaned.files[0]?.name).toBe('image-0.jpg');
  expect(cleaned.recheck.outcome).toBe('no-leak-found');
});

it('written positions give the same warning and repair regardless of latitude or distance from the blur', () => {
  const replies = new Set<string>();
  for (const lat of ['-12.40000', '-12.41111', '-12.45551', '-12.98423']) {
    const survey = api.openSurvey([
      fileOf(
        's.csv',
        `id,species,lat,lon,accuracy,remarks\na,hidden,-12.4,-118.7,15500,"geo:${lat},-118.70000"`,
      ),
    ]);
    const o = { sensitive: ['hidden'], salt: 'test' };
    const result = api.checkSurvey(survey, o);
    expect(result.findings).toMatchObject([{ reason: 'written', within: null }]);
    const plans = api.planRepairs(survey, o);
    replies.add(JSON.stringify([result, plans, ...plans.map((p) => api.applyPlan(survey, p.name, o))]));
  }
  expect(replies.size).toBe(1);
});

it('strips APP metadata and never infers a GPS error from an unstated precision', async () => {
  const { readFileSync } = await import('node:fs');
  const base = readFileSync('data/photos/no-metadata.jpg');
  const replies = new Set<string>();
  for (const tag of [224, 225, 226, 237, 254]) {
    for (const lat of ['-12.40123', '-12.43333']) {
      const text = Buffer.from(`ICC_PROFILE\0geo:${lat},-118.74001`);
      const bytes = Buffer.concat([
        base.subarray(0, 2),
        Buffer.from([255, tag, 0, text.length + 2]),
        text,
        base.subarray(2),
      ]);
      const survey = api.openSurvey([{ name: 'photo.jpg', bytes }]);
      const o = { sensitive: 'all' as const, salt: 'test' };
      const result = api.checkSurvey(survey, o);
      expect(result.findings).toMatchObject([{ reason: 'photo', within: null }]);
      const output = api.applyPlan(survey, 'links', o);
      expect(new TextDecoder().decode(required(output.files[0]).bytes)).not.toContain(lat);
      replies.add(JSON.stringify([result, output]));
    }
  }
  expect(replies.size).toBe(1);
});

it('drops alternate coordinate axes and handles DMS in the first data row', () => {
  for (const columns of [
    'latitude,longitude',
    'lat,lon',
    'verbatimLatitude,verbatimLongitude',
    'latitud,longitud',
  ]) {
    const survey = api.openSurvey([
      fileOf(
        's.csv',
        `id,species,lat,lon,${columns}\na,hidden,S 12 25 31,W 118 42 35,-12.45551,-118.64401\nb,open,11.0289,-117.8292,,\nc,open,11.0281,-117.9811,,`,
      ),
    ]);
    expect(survey.rows).toBe(3);
    const o = { sensitive: ['hidden'], level: 0.1 as const, salt: 'test' };
    expect(api.checkSurvey(survey, o).findings.map((x) => x.reason)).toEqual([
      'precision',
      'written',
      'written',
    ]);
    const output = api.applyPlan(survey, 'links', o);
    expect(new TextDecoder().decode(required(output.files[0]).bytes)).not.toMatch(/25 31|42 35|45551|64401/);
  }
});

it('neither edited repeats nor alternate older files return a range to a centre', () => {
  const open = (x: string) => api.openSurvey([fileOf('s.csv', `id,species,lat,lon,accuracy\n${x}`)]);
  const o = { sensitive: ['hidden'], salt: 'test' };
  const a = 'a,hidden,-12.4,-118.7,15500';
  const replies = new Set<string>();
  for (const lat of ['-12.41', '-12.46', '-12.75']) {
    const b = `a,hidden,${lat},-118.65,15500`;
    const repeat = api.checkSurvey(open(`${a}\n${b}`), o);
    const older = api.checkSurvey(open(a), { ...o, older: open(b) });
    expect(repeat.findings[0]?.reason).toBe('repeat');
    expect(older.findings[0]?.reason).toBe('overlap');
    replies.add(JSON.stringify([repeat, older]));
  }
  expect(replies.size).toBe(1);
});

it('withholds adjacent unlabeled high-precision axes without exposing their values', () => {
  const s = api.openSurvey([
    fileOf(
      's.csv',
      'id,species,lat,lon,accuracy,note,other\na,hidden,-12.4,-118.7,15500,-12.45551,-118.64401',
    ),
  ]);
  const opts = { sensitive: ['hidden'], salt: 'test' };
  expect(api.checkSurvey(s, opts).findings[0]?.columns).toEqual(['note', 'other']);
  const after = api.applyPlan(s, 'links', opts);
  expect(new TextDecoder().decode(required(after.files[0]).bytes)).not.toMatch(/45551|64401/);
});

it('an uncertainty tag on any one open row cannot identify which record helped', () => {
  for (const tag of [21, 47, 143, 1600, 9000]) {
    // Moving the same tag from one open row to the other must change nothing.
    const results = new Set<string>();
    for (const selected of [false, true]) {
      const s = api.openSurvey([
        fileOf(
          's.csv',
          [
            'id,species,lat,lon,accuracy,observer,date,eventID',
            'a,hidden,-12.4,-118.7,12000,team,2026-03-11T10:00,E',
            `b,open,-12.41111,-118.72001,${selected ? tag : 92},team,2026-03-11T10:00,E`,
            `c,open,-12.45679,-118.7,${selected ? 92 : tag},team,2026-03-11T11:37,F`,
          ].join('\n'),
        ),
      ]);
      const opts = { sensitive: ['hidden'], level: 0.1 as const, salt: 'test' };
      const result = api.checkSurvey(s, opts);
      expect(result.findings.find((x) => x.reason === 'time')).toMatchObject({
        within: null,
        usuallyWithin: null,
      });
      const plans = api.planRepairs(s, opts);
      // The cleaned survey itself retains user-supplied open rows.
      results.add(
        JSON.stringify([
          result,
          plans,
          ...plans.map((p) => {
            const { note, recheck, privateKey } = api.applyPlan(s, p.name, opts);
            return { note, recheck, privateKey };
          }),
        ]),
      );
    }
    expect(results.size).toBe(1);
  }
});

it('detects and removes GeoJSON and separate axes without depending on longitude range', () => {
  for (const lon of [-118.64401, -68.64401, 170]) {
    const input = [
      fileOf(
        'datapackage.json',
        JSON.stringify({
          resources: ['observations', 'deployments', 'media'].map((name) => ({ name, path: `${name}.csv` })),
          spatial: { type: 'Point', coordinates: [lon, -12.45551] },
          other: { longitude: lon, latitude: -12.45551 },
        }),
      ),
      fileOf('observations.csv', 'observationID,deploymentID,mediaID,species\nx,a,b,hidden\ny,a,b,open'),
      fileOf(
        'deployments.csv',
        'deploymentID,latitude,longitude,coordinateUncertainty\na,-12.4,-118.7,15500',
      ),
      fileOf('media.csv', 'mediaID,deploymentID,filePath\nb,a,b.jpg'),
    ];
    const survey = api.openSurvey(input),
      o = { sensitive: ['hidden'], salt: 'test' };
    expect(api.checkSurvey(survey, o).findings.some((x) => x.reason === 'written')).toBe(true);
    const cleaned = api.applyPlan(survey, 'leave-out', o);
    const json = new TextDecoder().decode(
      required(cleaned.files.find((f) => f.name === 'datapackage.json')).bytes,
    );
    expect(JSON.parse(json)).toMatchObject({ other: {} });
    expect(json).not.toMatch(/45551|64401|spatial|longitude|latitude/);
  }
});

it('omits all listed photos when withholding a row and refuses empty JPEG shells', async () => {
  const { readFileSync } = await import('node:fs');
  const frame = readFileSync('data/photos/no-metadata.jpg');
  const survey = api.openSurvey([
    fileOf('s.csv', 'id,species,photo\na,hidden,one.jpg | two.jpg;three.jpg\nb,open,four.jpg'),
    ...['one', 'two', 'three', 'four'].map((n) => ({ name: `${n}.jpg`, bytes: frame })),
  ]);
  const out = api.applyPlan(survey, 'leave-out', { sensitive: ['hidden'], salt: 'test' });
  expect(out.files.map((f) => f.name)).toEqual(['s.csv', 'four.jpg']);
  const broken = api.openSurvey([{ name: 'shell.jpg', bytes: new Uint8Array([255, 216, 255, 217]) }]);
  expect(api.checkSurvey(broken, { sensitive: 'all' }).outcome).toBe('inconclusive');
});

it('redacts longitude-first free text and adjacent cells, including decimal commas', () => {
  for (const [header, text] of [
    ['remarks', '"-118.64401,-12.45551"'],
    ['remarks', '"longitud=-118.64401 latitud=-12.45551"'],
    ['remarks', '"-118,64401; -12,45551"'],
    ['thing,thing2', '-118.64401,-12.45551'],
  ]) {
    const s = api.openSurvey([
      fileOf('survey.csv', `id,species,lat,lon,accuracy,${header}\na,hidden,-12.4,-118.7,15500,${text}`),
    ]);
    const o = { sensitive: ['hidden'], salt: 'example' };
    expect(api.checkSurvey(s, o).outcome).toBe('leaks-found');
    const out = api.applyPlan(s, 'links', o);
    expect(new TextDecoder().decode(required(out.files[0]).bytes)).not.toMatch(/64401|45551/);
  }
});

it('cannot assess a camera deployment with no position and no attached image', () => {
  const s = api.openSurvey([
    fileOf(
      'datapackage.json',
      JSON.stringify({
        resources: ['observations', 'deployments', 'media'].map((name) => ({ name, path: `${name}.csv` })),
      }),
    ),
    fileOf('observations.csv', 'observationID,deploymentID,mediaID,species\nx,a,b,hidden'),
    fileOf('deployments.csv', 'deploymentID,latitude,longitude,coordinateUncertainty\na,,,'),
    fileOf('media.csv', 'mediaID,deploymentID,filePath\nb,a,b.jpg'),
  ]);
  expect(api.checkSurvey(s, { sensitive: 'all' }).outcome).toBe('inconclusive');
});
