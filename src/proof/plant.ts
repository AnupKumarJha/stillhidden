import { checkSurvey } from '../core/internal/check.ts';
import { openSurvey } from '../core/internal/read/survey.ts';
import { csv, fileOf } from '../core/internal/read/table.ts';
import { required } from '../core/internal/required.ts';
export function rng(seed: number) {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const symFields =
  'recordNumber eventDate verbatimEventDate locality locationID decimalLatitude decimalLongitude verbatimCoordinates locationRemarks georeferenceRemarks geodeticDatum minimumElevationInMeters maximumElevationInMeters verbatimElevation habitat associatedTaxa'.split(
    ' ',
  );
export function plant(field: string) {
  const axis = field.startsWith('decimal');
  const rows = [['species', 'lat', 'lon', ...(axis ? [] : [field])]];
  const text: Record<string, string> = {
    verbatimCoordinates: '43 38 33N 79 23 13W',
    locationRemarks: 'Check station 17T 630000 4833400',
    georeferenceRemarks: 'https://www.google.com/maps?q=43.6422,-79.3882',
    verbatimElevation: '1243 m',
  };
  for (let i = 0; i < 40; i++) {
    const hidden = i === 2,
      site = Math.floor(i / 4),
      offset = site * 0.006 + i * 0.00001;
    const a = hidden ? (field === 'decimalLatitude' ? '43.64220' : '43.6') : (43.58 + offset).toFixed(5),
      b = hidden ? (field === 'decimalLongitude' ? '-79.38820' : '-79.4') : (-79.419 + offset / 2).toFixed(5);
    let v = String(site + 1000);
    if (field === 'recordNumber') v = String(120 + i);
    else if (field === 'eventDate' || field === 'verbatimEventDate')
      v =
        (field === 'eventDate' ? '2026-03-14T' : '14 Mar 2026 ') +
        String(site + 4).padStart(2, '0') +
        ':' +
        String(10 + (i % 4));
    else if (field in text) v = hidden ? required(text[field]) : '';
    else if (field === 'geodeticDatum') v = `local grid, camp ${site + 3}`;
    else if (!field.includes('Elevation')) v = `small ridge ${String.fromCharCode(65 + site)}`;
    rows.push([hidden ? 'hidden' : 'open', a, b, ...(axis ? [] : [v])]);
  }
  const s = openSurvey([fileOf('planted.csv', csv(rows))]);
  const detector = ['decimalLatitude', 'decimalLongitude'].includes(field)
    ? 4
    : field === 'verbatimElevation'
      ? 6
      : field in text
        ? 1
        : 2;
  return checkSurvey(s, { sensitive: ['hidden'], level: 0.1 }).findings.some(
    (f) =>
      f.detector === detector &&
      f.row === 4 &&
      f.columns.includes(field === 'decimalLatitude' ? 'lat' : field === 'decimalLongitude' ? 'lon' : field),
  );
}
export function planted(seed: number, keep: string, days = 40) {
  const random = rng(seed),
    sites = Array.from({ length: 60 }, (_, k) => ({
      lat: 10 + random() * 0.5,
      lon: 40 + random() * 0.5,
      station: `S${String.fromCharCode(65 + (k % 26))}${String.fromCharCode(65 + Math.floor(k / 26))}`,
    }));
  const header = [
    'species',
    'lat',
    'lon',
    'occurrenceID',
    'locationID',
    'eventID',
    'parentEventID',
    'habitat',
    'locality',
    'custom',
    'recordNumber',
    'associatedMedia',
    'recordedBy',
    'eventDate',
  ];
  const rows: string[][] = [],
    truth = new Map<string, [number, number]>();
  let index = 0;
  for (let day = 0; day < days; day++)
    for (let team = 0; team < 5; team++) {
      if (random() < 0.3) continue;
      const site = required(sites[Math.floor(random() * sites.length)]);
      let { lat, lon } = site,
        t = (day * 3 + team * 37) * 1440 + 360 + Math.floor(random() * 120);
      const n = 6 + Math.floor(random() * 14);
      for (let j = 0; j < n; j++) {
        lat += (random() - 0.5) * 0.0016;
        lon += (random() - 0.5) * 0.0016;
        t += 1 + Math.floor(random() * 12);
        const h = random() < 0.04,
          id = `${Math.floor(random() * 1e14).toString(36)}x`;
        const date = new Date(Date.UTC(2024, 0, 1) + t * 60000).toISOString();
        const s = site.station;
        const fields = [
          s,
          `E${day}-${team}`,
          `G${Math.floor(day / 5)}-${team}`,
          s,
          s,
          s,
          String(++index),
          `IMG_${index}.jpg`,
          `P${team}`,
          date,
        ];
        const cells = fields.map((v, i) =>
          !h || keep === header[i + 4] || keep === 'all'
            ? v
            : keep === 'month' && i === 9
              ? v.slice(0, 7)
              : keep === 'day' && i === 9
                ? v.slice(0, 10)
                : keep === 'month' && i === 8
                  ? v
                  : '',
        );
        if (h) truth.set(id, [lat, lon]);
        rows.push([h ? 'hidden' : 'open', lat.toFixed(h ? 1 : 6), lon.toFixed(h ? 1 : 6), id, ...cells]);
      }
    }
  if (keep !== 'order' && keep !== 'all')
    rows.sort((a, b) => Number(a[0] === 'hidden') - Number(b[0] === 'hidden'));
  return { survey: openSurvey([fileOf('survey.csv', csv([header, ...rows]))]), truth };
}
