import { applyPlan, checkSurvey, openSurvey, toSquare, writeReport } from '../core/index.ts';
import { scan } from '../core/internal/coordinates.ts';
import { state } from '../core/internal/read/survey.ts';
import { csv, fileOf } from '../core/internal/read/table.ts';
import { required } from '../core/internal/required.ts';
import type { CheckResult, Level, Survey } from '../core/types.ts';
import cross from './data/crosscheck.ts';
import demo from './data/demo.ts';
import { rng } from './plant.ts';

// Invented surveys of the size and shape people really keep in a spreadsheet.
export const o = { sensitive: ['Orchis ficta'], level: 0.1 as const, salt: 'everyday' };
export const read = (rows: (string | number)[][], options = {}) =>
  openSurvey([fileOf('survey.csv', csv(rows.map((r) => r.map(String))))], options);
export const shared = [
  'eventID',
  'parentEventID',
  'locationID',
  'deploymentID',
  'locality',
  'associatedMedia',
  'organismID',
];
/** Ten sites. The last holds one hidden orchid and only a few open rows. The others are never visited twice under one name. */
export function companions(column: string, count: number, elsewhere = 0) {
  const r = rng(count * 31 + column.length),
    rows: (string | number)[][] = [
      ['scientificName', column, 'decimalLatitude', 'decimalLongitude', 'coordinateUncertaintyInMeters'],
    ];
  for (let i = 0; i < 9 + elsewhere; i++)
    for (let k = 0; k <= (elsewhere ? 3 : 0); k++)
      rows.push([
        'Avis communis',
        `Site ${String.fromCharCode(66 + i)}`,
        (-14 - i * 0.31 - r() * 0.02).toFixed(5),
        (-118 - i * 0.27).toFixed(5),
        10,
      ]);
  for (let i = 0; i < count; i++)
    rows.push(['Avis communis', 'Piedra Gorda', (-12.24298 - i / 1e5).toFixed(5), '-118.64644', 10]);
  rows.push(['Orchis ficta', 'Piedra Gorda', -12.3, -118.6, 15500]);
  return read(rows);
}
const named = (r: CheckResult, column: string) =>
  r.outcome === 'leaks-found' &&
  r.findings.some((f) => f.reason === 'equal' && f.severity !== 'look' && f.columns.includes(column));
export function sweep(repair: boolean) {
  let hits = 0;
  for (const column of shared)
    for (const count of [1, 2, 3])
      for (const elsewhere of [0, 10]) {
        const s = companions(column, count, elsewhere);
        if (!repair) hits += Number(named(checkSurvey(s, o), column));
        else {
          // Three rows in one spot are also a cluster, which no column edit undoes.
          const { recheck } = applyPlan(s, 'links', o);
          hits += Number(!recheck.findings.some((f) => f.detector === 2 && f.severity !== 'look'));
        }
      }
  return hits;
}

/** Headings for a plot column, known to the tool or not. The people who type them do not ask first. */
export const plots = [
  ...[
    'Parcela',
    'Cuadrante',
    'Finca',
    'Vereda',
    'Transecto',
    'Trampa',
    'Estación',
    'municipality',
    'habitat',
  ],
  ...['eventID', 'parentEventID', 'locationID', 'deploymentID', 'organismID', 'locality', 'verbatimLocality'],
  'recordedBy',
];
type Release = { ids?: string; open?: boolean };
/** Eighty-four rows at ten plots, nine of them blurred orchids that share a plot name with open rows. */
export function plotted(column: string, { ids = 'MHN', open = true }: Release = {}) {
  const r = rng(777),
    sites = Array.from({ length: 10 }, () => [-3.4 - r() * 0.3, -76.2 - r() * 0.3] as const),
    rows: (string | number)[][] = [
      ['catalogNumber', 'scientificName', column, 'decimalLatitude', 'decimalLongitude', 'Incertidumbre'],
    ];
  for (let i = 1; i <= 84; i++) {
    const hidden = i % 9 === 0,
      at = Math.floor(r() * 10),
      [lat, lon] = required(sites[at]).map((x) => x + (r() - 0.5) / 5000) as [number, number];
    if (hidden || open)
      rows.push([
        `${ids}-${i}`,
        hidden ? 'Orchis ficta' : 'Avis communis',
        `Año${at + 1}`,
        lat.toFixed(hidden ? 1 : 5),
        lon.toFixed(hidden ? 1 : 5),
        hidden ? 7850 : 12,
      ]);
  }
  return read(rows);
}
export const every = ['links', 'links-wider', 'links-neighbours', 'leave-out'] as const;
/** Repairs that name every orchid as already public through its plot, and never sound like an all-clear. */
export function republished(release: Release) {
  let hits = 0;
  for (const column of plots)
    for (const plan of every) {
      const { recheck } = applyPlan(plotted(column), plan, { ...o, older: plotted(column, release) }),
        told = recheck.findings.filter((f) => f.alreadyPublic && f.columns.includes(column)),
        partners = release.ids ? 1 : 9;
      hits += Number(
        recheck.outcome === 'leaks-found' &&
          recheck.alreadyPublicRows === 9 &&
          told.length === partners &&
          (['en', 'es'] as const).every(
            (language) =>
              !/found no leak|no encontraron|None remain|No quedan/.test(
                writeReport(recheck, { format: 'text', language }),
              ),
          ),
      );
    }
  return hits;
}
/** The other way round: a copy that was repaired before it was published must not raise an alarm. */
export const withheld = () =>
  plots.filter((column) => {
    const s = plotted(column),
      older = openSurvey(applyPlan(s, 'links-neighbours', o).files),
      { recheck } = applyPlan(s, 'links-neighbours', { ...o, older });
    return recheck.outcome === 'no-leak-found' && recheck.alreadyPublicRows === null;
  }).length;

const minute = { y: 2026, m: 3, d: 14, h: 4, i: 12 };
type When = typeof minute;
const two = (n: number) => String(n).padStart(2, '0');
const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const twelve = (x: When, a: string, b: string) => `${x.h % 12 || 12}:${two(x.i)} ${x.h < 12 ? a : b}`;
/** One minute as it leaves a spreadsheet, a camera or a notebook. Two cells mean a date and a time column. */
export const spellings: ((x: When) => string[])[] = [
  (x) => [`${x.y}-${two(x.m)}-${two(x.d)}T${two(x.h)}:${two(x.i)}`],
  (x) => [`${x.m}/${x.d}/${x.y} ${twelve(x, 'AM', 'PM')}`],
  (x) => [`${x.d}/${x.m}/${x.y} ${twelve(x, 'a.\u00a0m.', 'p.\u00a0m.')}`],
  (x) => [`${x.m}/${x.d}/${two(x.y % 100)} ${x.h}:${two(x.i)}`],
  (x) => [`${x.d}.${x.m}.${x.y} ${x.h}:${two(x.i)}`],
  (x) => [`${x.d}-${month[x.m - 1]}-${two(x.y % 100)} ${x.h}:${two(x.i)}`],
  (x) => [`${x.d} de ${meses[x.m - 1]}. de ${x.y}, ${twelve(x, 'a. m.', 'p. m.')}`],
  (x) => [`${x.y}${two(x.m)}${two(x.d)}T${two(x.h)}${two(x.i)}`],
  (x) => [`${x.y}-${two(x.m)}-${two(x.d)}`, twelve(x, 'AM', 'PM')],
  (x) => [`${x.y}-${two(x.m)}-${two(x.d)}`, two(x.h) + two(x.i)],
  (x) => [`${x.y}-${two(x.m)}-${two(x.d)}`, `${x.h}h${two(x.i)}`],
  (x) => [`${x.y}-${two(x.m)}-${two(x.d)}`, String((x.h * 60 + x.i) / 1440)],
];
/** The demonstration survey with nothing but its date text rewritten. */
export function redated(spell: (x: When) => string[]) {
  const lines = demo['survey-second-copy.csv']
      .trim()
      .split('\n')
      .slice(1)
      .map((x) => x.split(',')),
    pair = spell(minute).length === 2;
  return read([
    [
      'eventDate',
      ...(pair ? ['eventTime'] : []),
      'scientificName',
      'decimalLatitude',
      'decimalLongitude',
      'coordinateUncertaintyInMeters',
    ],
    ...lines.map((c) => {
      const m = /(\d+)-(\d+)-(\d+)T(\d+):(\d+)/.exec(c[1] ?? '');
      const cells = m
        ? spell({ y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), h: Number(m[4]), i: Number(m[5]) })
        : pair
          ? ['', '']
          : [''];
      return [...cells, c[4] ?? '', c[6] ?? '', c[7] ?? '', c[8] ?? ''];
    }),
  ]);
}
const invented = { sensitive: ['Lucernictis ficta'], level: 0.1 as const };
export function dates() {
  const first = checkSurvey(redated(required(spellings[0])), invented).closest;
  return spellings.filter((s) => {
    const r = checkSurvey(redated(s), invented);
    return first !== null && r.closest === first && r.findings.some((f) => f.reason === 'time');
  }).length;
}
export const undated = () => {
  const r = checkSurvey(
    redated((x) => [`day ${x.d}, moon ${x.h}`]),
    invented,
  );
  return `${r.outcome}, ${r.notChecked.some((x) => x.code === 'dates') ? 'dates listed' : 'silent'}`;
};

/** The same invented point, 4.60971 N 74.08175 W, under headings met in field sheets. */
export const headings: [string, string, string, string][] = [
  ['Este', 'Norte', '601865', '509571'],
  ['easting', 'northing', '601865', '509571'],
  ['UTM_X', 'UTM_Y', '601865,4', '509571,2'],
  ['X', 'Y', '601865', '509571'],
  ['Coord. X', 'Coord. Y', '601 865', '509 571'],
  ['lat_gps', 'lon_gps', '4.60971', '-74.08175'],
  ['latitude_wgs84', 'longitude_wgs84', '4.60971', '-74.08175'],
  ['Latitud real', 'Longitud real', '4,60971', '-74,08175'],
  ['LatDeg', 'LatMin', '4', '36.583'],
  ['verbatimLatitude', 'verbatimLongitude', '4.60971', '-74.08175'],
];
export function beside([a, b, x, y]: [string, string, string, string], apart: boolean): Survey {
  const gap = apart ? ['temp'] : [];
  return read([
    ['scientificName', a, ...gap, b, 'decimalLatitude', 'decimalLongitude', 'coordinateUncertaintyInMeters'],
    ['Orchis ficta', x, ...gap.map(() => '21'), y, 4.6, -74.1, 7900],
    ['Avis a', '', ...gap.map(() => '21'), '', 4.704, -74.107, 10],
    ['Avis b', '', ...gap.map(() => '22'), '', 4.512, -74.031, 10],
  ]);
}
export function columns() {
  let hits = 0;
  for (const pair of headings)
    for (const apart of [false, true]) {
      const s = beside(pair, apart),
        cut = applyPlan(s, 'links', o);
      const left = new TextDecoder().decode(cut.files[0]?.bytes).split('\r\n')[1] ?? '';
      hits += Number(
        [pair[0], pair[1]].every((h) =>
          checkSurvey(s, o).findings.some((f) => f.reason === 'written' && f.columns.includes(h)),
        ) && !left.includes(pair[3]),
      );
    }
  return hits;
}
export const phrases = [
  'UTM 18N 601865E 509571N',
  '601865 mE, 509571 mN',
  'X: 601865 Y: 509571',
  'E 601865 / N 509571',
  '4,60971, -74,08175',
  '4.60971 y -74.08175',
  '4.60971 - 74.08175',
  'lat 4.60971 (lon -74.08175)',
  'https://www.google.com/maps/place/4.60971,-74.08175',
  'https://www.google.com/maps/search/4.60971,+-74.08175',
  'https://www.google.com/maps/place/4%C2%B036%2735.0%22N+74%C2%B004%2754.3%22W',
];
export const text = () => phrases.filter((s) => scan(s).length > 0).length;

/** Four stations worked by one collector, every hidden point rounded once to a tenth of a degree. */
export function roundedOnce() {
  const rows: (string | number)[][] = [
    ['species', 'field team', 'lat', 'lon', 'accuracy'],
    ['Orchis ficta', 'Ana', 5.6, -73.1, 8000],
    ['Orchis ficta', 'Ana', 5.7, -73.3, 8000],
    ['Orchis ficta', 'Ana', 5.7, -73.2, 8000],
    ['Orchis ficta', 'Ana', 5.8, -73.4, 8000],
  ];
  return checkSurvey(read(rows), o).findings.filter((f) => f.reason === 'repeat').length;
}
export function uncertainties() {
  const cells = ['NA', '30 m', '15.5 km', '±20', '1.234.567'];
  const s = read([
    ['species', 'lat', 'lon', 'accuracy'],
    ...cells.map((c, i) => ['Avis', 4 + i / 7, -74, c]),
  ]);
  return state(s)
    .rows.map((r) => r.u)
    .join(', ');
}
/** Corners of 100 squares farther from the published centre than the square says, by GeographicLib. */
export function corners() {
  return cross['corners.csv']
    .trim()
    .split('\n')
    .slice(1)
    .filter((line) => {
      const [level, lat, , , metres] = line.split(',').map(Number) as [Level, number, number, number, number];
      return metres > toSquare(lat, 0, level).uncertainty;
    }).length;
}
