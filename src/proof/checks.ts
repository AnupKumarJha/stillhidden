import { limit, means } from '../core/averaging-table.ts';
import { blurredAgain } from '../core/internal/geo.ts';
import { required } from '../core/internal/required.ts';
import {
  columns,
  corners,
  dates,
  every,
  headings,
  phrases,
  plots,
  republished,
  roundedOnce,
  shared,
  spellings,
  sweep,
  text,
  uncertainties,
  undated,
  withheld,
} from './everyday.ts';
import { common } from './frozen.ts';
import type { Group } from './harness.ts';
import { fixed, formats, own, photo } from './outputs.ts';
import { plant } from './plant.ts';
import { blur, geo, squareOffsets, written } from './reference.ts';

const sources = {
  GBP: {
    title: 'Georeferencing Best Practices, GBIF',
    url: 'https://docs.gbif.org/georeferencing-best-practices/1.0/en/',
  },
  CH: {
    title: 'Best practices for sensitive species data, GBIF',
    url: 'https://docs.gbif.org/sensitive-species-best-practices/master/en/',
  },
  CWM: {
    title: 'Cassa and others 2008, re-identifying blurred addresses',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2526988/',
  },
  SNY: {
    title: 'Snyder, Map Projections, USGS Professional Paper 1395',
    url: 'https://pubs.usgs.gov/pp/1395/report.pdf',
  },
  DWC: { title: 'Darwin Core terms, TDWG', url: 'https://dwc.tdwg.org/terms/' },
  DWT: { title: 'Darwin Core text guide, TDWG', url: 'https://dwc.tdwg.org/text/' },
  SYM: {
    title: 'Symbiota collection manager guide',
    url: 'https://docs.symbiota.org/Collection_Manager_Guide/Data_Publishing/redacting_obscuring_data/',
  },
  ALA: {
    title: 'Atlas of Living Australia, sensitive data tests',
    url: 'https://raw.githubusercontent.com/AtlasOfLivingAustralia/sds/d3caedad9879268b716dc08473207daf98c91a43/src/test/java/au/org/ala/sds/util/GeneralisedLocationTest.java',
  },
  ALA2: {
    title: 'Atlas of Living Australia, sensitive data tests',
    url: 'https://raw.githubusercontent.com/AtlasOfLivingAustralia/sds/d3caedad9879268b716dc08473207daf98c91a43/src/test/java/au/org/ala/sds/GeneraliseTest.java',
  },
  INA: {
    title: 'iNaturalist help',
    url: 'https://help.inaturalist.org/en/support/solutions/articles/151000169938-what-is-geoprivacy-what-does-it-mean-for-an-observation-to-be-obscured-',
  },
  OBS: {
    title: 'Distribution modelling study, PubMed Central',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12451486/',
  },
  RASD: {
    title: 'Sensitive species treatment draft, TDWG',
    url: 'https://github.com/tdwg/sensitive-species-extension',
  },
  CDP: {
    title: 'Camtrap DP example package, TDWG',
    url: 'https://github.com/tdwg/camtrap-dp/tree/main/example',
  },
  REPO: {
    title: 'Data in this repository',
    url: 'https://github.com/AnupKumarJha/stillhidden/tree/main/data',
  },
  CIPA: { title: 'Exif standard, CIPA', url: 'https://www.cipa.jp/e/std/std-sec.html' },
  BDQ: {
    title: 'Biodiversity data quality test file, TDWG',
    url: 'https://raw.githubusercontent.com/tdwg/bdq/master/tg2/_review/docs/guide/implementers/TG2_test_validation_data.csv',
  },
  RFC: { title: 'RFC 5870, geo addresses', url: 'https://www.rfc-editor.org/rfc/rfc5870#section-6.2' },
  OLC: {
    title: 'Open Location Code test data, Google',
    url: 'https://github.com/google/open-location-code/blob/main/test_data/decoding.csv',
  },
  NIST: {
    title: 'SHA-256 examples, NIST FIPS 180-4',
    url: 'https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values',
  },
  WUTM: {
    title: 'Wikipedia, Universal Transverse Mercator',
    url: 'https://en.wikipedia.org/wiki/Universal_Transverse_Mercator_coordinate_system',
  },
  PAIR: { title: 'OEIS A091505, two points in a square', url: 'https://oeis.org/A091505' },
  CENTRE: { title: 'OEIS A103712, from a point to the centre of a square', url: 'https://oeis.org/A103712' },
  ISO: { title: 'Wikipedia, ISO 6709', url: 'https://en.wikipedia.org/wiki/ISO_6709' },
  HASH: { title: 'Wikipedia, Geohash', url: 'https://en.wikipedia.org/wiki/Geohash' },
  WMGRS: {
    title: 'Wikipedia, Military Grid Reference System',
    url: 'https://en.wikipedia.org/wiki/Military_Grid_Reference_System',
  },
};
export const groups: Group[] = [];
function add(
  id: string,
  claim: string,
  key: keyof typeof sources,
  where: string,
  expected: number | string | boolean,
  tolerance: number,
  toleranceReason: string,
  run: () => number | string | boolean,
  knownDifference?: string,
) {
  required(groups.at(-1)).checks.push({
    id,
    claim,
    source: { ...sources[key], where },
    expected,
    tolerance,
    toleranceReason,
    run,
    knownDifference,
  });
}
groups.push({ id: 'geo', title: 'Measuring on the globe', about: 'Measuring on the globe', checks: [] });
add(
  'geo-01',
  'One degree of rounding at the equator hides a place by this much',
  'GBP',
  'Table 3',
  156904,
  1,
  '1 m: the table prints whole metres and mixes rounding up and to nearest',
  () => geo(0),
);
add('geo-02', 'and at 60\u00b0', 'GBP', 'Table 3', 124605, 1, '1 m, same', () => geo(1));
add('geo-03', 'A tenth of a degree at 30\u00b0', 'GBP', 'Table 3', 14697, 1, '1 m, same', () => geo(2));
add('geo-04', 'and near the pole', 'GBP', 'Table 3', 11211, 1, '1 m, same', () => geo(3));
add('geo-05', 'A hundredth at the equator', 'GBP', 'Table 3', 1570, 1, '1 m, same', () => geo(4));
add('geo-06', 'A hundredth at 60\u00b0', 'GBP', 'Table 3', 1246, 1, '1 m, same', () => geo(5));
add('geo-07', 'A thousandth at 30\u00b0', 'GBP', 'Table 3', 147, 1, '1 m, same', () => geo(6));
add('geo-08', 'One minute at the equator', 'GBP', 'Table 3', 2615, 1, '1 m, same', () => geo(7));
add('geo-09', 'A tenth of a minute at 60\u00b0', 'GBP', 'Table 3', 208, 1, '1 m, same', () => geo(8));
add('geo-10', 'One second at 30\u00b0', 'GBP', 'Table 3', 41, 1, '1 m, same', () => geo(9));
add(
  'geo-11',
  "The guide's worked example",
  'GBP',
  'Example 4',
  1.5568,
  5e-5,
  '0.00005 km: printed to 4 decimals',
  () => geo(10),
);
add(
  'geo-12',
  'Half a degree near the tropics',
  'GBP',
  'Example 4',
  77.87,
  0.005,
  '0.005 km: printed to 2 decimals',
  () => geo(11),
);
add(
  'geo-13',
  'Transverse Mercator, east',
  'SNY',
  'p. 269 to 270',
  127106.5,
  0.05,
  '0.05 m: printed to 0.1 m',
  () => geo(12),
);
add('geo-14', 'Transverse Mercator, north', 'SNY', 'p. 269 to 270', 4484124.4, 0.05, '0.05 m, same', () =>
  geo(13),
);
add(
  'geo-15',
  'A tower in Toronto, UTM east',
  'WUTM',
  'Locating a position',
  630084,
  1,
  '1 m: whole metres, input to 0.1\u2033',
  () => geo(14),
);
add('geo-16', 'and north', 'WUTM', 'Locating a position', 4833438, 1, '1 m, same', () => geo(15));
add(
  'geo-17',
  'Largest difference from PROJ over 200 places',
  'REPO',
  'computed with PROJ 9.8.1',
  0,
  0.01,
  '0.01 m: the file has 3 decimals of easting and 7 of latitude',
  () => geo(16),
);
add(
  'geo-18',
  'Largest difference from GeoTrans grid references',
  'REPO',
  'computed with `mgrs`',
  0,
  0.75,
  "0.75 m: a 1 m square's centre is up to 0.71 m from its corner reading",
  () => geo(17),
);
add(
  'geo-19',
  'Largest relative error against GeographicLib, 200 pairs',
  'REPO',
  'crosscheck/geodesic.csv',
  0,
  0.0002,
  '0.0002: error of the mid-latitude formula at 100 km',
  () => geo(18),
);
add(
  'geo-20',
  "The guide's London example, east",
  'GBP',
  'UTM section',
  699582,
  1,
  '1 m.',
  () => geo(19),
  'The guide is about 2.8 m east of the PROJ and Kr\u00fcger results.',
);
add(
  'geo-21',
  'and its zone letter',
  'GBP',
  'UTM section',
  '30T',
  0,
  'exact.',
  () => geo(20),
  'Latitude 51.5\u00b0 N falls in band U.',
);
groups.push({ id: 'blur', title: 'Rules for blurring', about: 'Rules for blurring', checks: [] });
add('blur-01', 'The four levels', 'CH', 'Table 7', '1, 0.1, 0.01, 0.001', 0, 'exact', () => blur(0));
add('blur-02', 'Withheld means empty', 'ALA', 'GeneralisedLocationTest.java', ', ', 0, 'exact', () =>
  blur(1),
);
add('blur-03', '10 km rule', 'ALA', 'GeneralisedLocationTest.java', '-37.0, 146.2', 0, 'exact text', () =>
  blur(2),
);
add('blur-04', '1 km rule', 'ALA', 'GeneralisedLocationTest.java', '-18.41, 146.25', 0, 'exact text', () =>
  blur(3),
);
add('blur-05', '100 m rule', 'ALA', 'GeneralisedLocationTest.java', '-42.068, 145.279', 0, 'exact text', () =>
  blur(4),
);
add(
  'blur-06',
  'No rule leaves the place alone',
  'ALA',
  'GeneralisedLocationTest.java',
  '-35.29187, 149.100137',
  0,
  'exact text',
  () => blur(5),
);
add(
  'blur-07',
  '10 km rule, second test file',
  'ALA2',
  'GeneraliseTest.java',
  '-35.3, 149.1',
  0,
  'exact text',
  () => blur(6),
);
add(
  'blur-08',
  "iNaturalist's square covers about 500 km\u00b2",
  'INA',
  'What is geoprivacy',
  500,
  10,
  '10 km\u00b2: the page says "about". Ours is 492.4',
  () => blur(7),
);
add(
  'blur-09',
  'Its typical distance in Korea',
  'OBS',
  'n = 65, SD 5.0 km',
  10.3,
  1.24,
  '1.24 km: two standard errors of the published mean',
  () => blur(8),
);
add(
  'blur-10',
  'Second species',
  'OBS',
  'n = 75, SD 5.9 km',
  13.0,
  1.36,
  '1.36 km, same.',
  () => blur(9),
  'Uniform points in one square underestimate the published mean. The cause is unknown.',
);
add(
  'blur-11',
  'Third species',
  'OBS',
  'n = 172, SD 5.3 km',
  12.5,
  0.81,
  '0.81 km, same.',
  () => blur(10),
  'The fixed-square simulation underestimates this species too. The cause is unknown.',
);
add(
  'blur-12',
  'Corners of 100 squares that lie outside the uncertainty stated for the square',
  'REPO',
  'crosscheck/corners.csv, GeographicLib 2.1, 200 distances',
  0,
  0,
  'Exact comparison',
  corners,
);
groups.push({
  id: 'avg',
  title: 'Blurring the same place again',
  about: 'Blurring the same place again',
  checks: [],
});
add(
  'avg-01',
  'Ten copies',
  'CWM',
  'Results',
  0.2,
  0.05,
  '0.05 km: one decimal',
  () => blurredAgain(10, 0.5505 * Math.sqrt(Math.PI / 2)).aroundThePlace,
);
add(
  'avg-02',
  'Fifty copies',
  'CWM',
  'Results',
  0.1,
  0.05,
  '0.05 km: one decimal. Ours 0.0976',
  () => blurredAgain(50, 0.5505 * Math.sqrt(Math.PI / 2)).aroundThePlace,
);
add(
  'avg-03',
  'A hundred copies are ten times closer',
  'CWM',
  'Discussion',
  10,
  0,
  '0',
  () => (blurredAgain(1, 1000).aroundThePlace / blurredAgain(10, 1000).aroundThePlace) ** 2,
);
add('avg-04', 'Fifty copies, square offsets, "just under 0.1 km"', 'CWM', 'Results', true, 0, 'exact', () =>
  (() => {
    const d = squareOffsets();
    return d > 0.09 && d < 0.1;
  })(),
);
add(
  'avg-05',
  'Two random points in one square',
  'PAIR',
  'the constant, 0.5214',
  0.521405,
  0.001,
  '0.001: 400,000 draws give a standard error of 0.0004',
  () => required(means[0]),
);
add(
  'avg-06',
  'Where averaging stops in a fixed square',
  'CENTRE',
  'the constant, 0.3826',
  0.382598,
  0.001,
  '0.001, same',
  () => limit,
);
add(
  'avg-07',
  'Repeated points in one fixed square are not reported as shrinking',
  'REPO',
  'an invented place, blurred again and again',
  0,
  0,
  'exact',
  () => fixed(),
);
groups.push({ id: 'txt', title: 'Places written as text', about: 'Places written as text', checks: [] });
add(
  'txt-01',
  'Spaces instead of symbols',
  'DWC',
  'verbatimCoordinates',
  '-41.0983, -121.0928',
  0,
  'exact at 4 decimals',
  () => written(0, '41 05 54S 121 05 34W'),
);
add('txt-02', 'UTM', 'DWC', 'position from PROJ', '43.6422, -79.3882', 0, 'exact at 4 decimals', () =>
  written(1, '17T 630000 4833400'),
);
add(
  'txt-03',
  'One axis with d and quotes',
  'DWC',
  'verbatimLongitude',
  '-121.1761',
  0,
  'exact at 4 decimals',
  () => written(2, '121d 10\' 34" W'),
);
add('txt-04', 'In words', 'BDQ', 'dataID 95', '-23.712, 140.500', 0, 'exact at 3 decimals', () =>
  written(3, '23 degrees 42.72 minutes south 140 degrees 30 minutes east'),
);
add(
  'txt-05',
  'Southern UTM coordinates with spaces',
  'BDQ',
  'dataID 106, input only. Reference from PROJ 9.8.1, EPSG 32754',
  '-23.712, 139.92',
  0,
  'exact at the decimals printed',
  () => written(4, '54K 0390210 7377243'),
);
add('txt-06', 'Web address for a place', 'RFC', 'section 6.2', '13.4125, 103.8667', 0, 'exact', () =>
  written(5, 'geo:13.4125,103.8667'),
);
add('txt-07', 'ISO form', 'ISO', 'the Mount Everest example', '27.5916, 86.5640', 0, 'exact', () =>
  written(6, '+27.5916+086.5640+8850CRSWGS_84/'),
);
add('txt-08', 'Polygon, longitude first', 'DWC', 'footprintWKT', '20.5000, 10.5000', 0, 'exact', () =>
  written(7, 'POLYGON ((10 20, 11 20, 11 21, 10 21, 10 20))'),
);
add('txt-09', 'Plus code', 'OLC', 'decoding.csv', '20.3701, 2.7822', 0, 'exact at 4 decimals', () =>
  written(8, '7FG49QCJ+2V'),
);
add('txt-10', 'Shorter Plus code', 'OLC', 'decoding.csv', '47.0001, 8.0001', 0, 'exact at 4 decimals', () =>
  written(9, '8FVC2222+22'),
);
add('txt-11', 'Geohash', 'HASH', 'the ezs42 example', '42.605, -5.603', 0, 'exact at 3 decimals', () =>
  written(10, 'geohash: ezs42'),
);
add(
  'txt-12',
  'Military grid',
  'WMGRS',
  'the 4QFJ example',
  '21.4098, -157.9161',
  0,
  'exact at 4 decimals',
  () => written(11, '4QFJ 12345 67890'),
);
add(
  'txt-13',
  'Twelve weights, times, codes and descriptions yield no coordinate pair',
  'REPO',
  'invented phrases, src/proof/reference.ts',
  0,
  0,
  'exact',
  () => written(12, 'examples in reference.ts'),
);
add('txt-14', 'Direction words', 'GBP', 'section 3.4.5', '45, 22.5, 11.25', 0, 'exact', () =>
  written(13, 'N, NE, NNE'),
);
add('txt-15', '"10 km NE"', 'GBP', 'Table 4 and section 3.4.5', 3.9, 0.005, '0.005 km: two decimals', () =>
  written(14, '10 km, NE'),
);
add(
  'txt-16',
  '"8 km E and 6 km N"',
  'GBP',
  'orthogonal example',
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: the source prints three decimals
  0.707,
  0.0005,
  '0.0005 km: three decimals',
  () => written(15, 'both'),
);
add('txt-17', 'How exact is a written distance', 'GBP', 'Table 5', 14, 0, 'exact', () =>
  written(16, '14 values from 10.1 km to 2000 m'),
);
add('txt-18', 'A real locality from the standard', 'DWC', 'verbatimLocality', '25 km, NNE', 0, 'exact', () =>
  written(17, '25 km NNE Bariloche por R. Nac. 237'),
);
groups.push({ id: 'pho', title: 'Photographs', about: 'Photographs', checks: [] });
add(
  'pho-01',
  'Degrees, minutes, seconds, south and west',
  'CIPA',
  'GPS attributes, dms-south-west.jpg',
  '-12.4555, -118.6440',
  0,
  'Exact comparison',
  () => photo(0, 'dms-south-west.jpg'),
);
add(
  'pho-02',
  'The dd/1, mmmm/100, 0/1 form',
  'CIPA',
  'GPS attributes, minutes-hundredths.jpg',
  '12.4555, 118.6440',
  0,
  'Exact comparison',
  () => photo(1, 'minutes-hundredths.jpg'),
);
add(
  'pho-03',
  'Tag 31, stated error',
  'CIPA',
  'GPS attributes, dms-south-west.jpg',
  90,
  0,
  'Exact comparison',
  () => photo(2, 'dms-south-west.jpg'),
);
add(
  'pho-04',
  'Zero denominators mean no position',
  'CIPA',
  'GPS attributes, no-fix-zero-denominator.jpg',
  false,
  0,
  'Exact comparison',
  () => photo(3, 'no-fix-zero-denominator.jpg'),
);
add(
  'pho-05',
  'Position only in XMP',
  'CIPA',
  'GPS attributes, xmp-only.jpg',
  '-12.4555, -118.6440',
  0,
  'Exact comparison',
  () => photo(4, 'xmp-only.jpg'),
);
add(
  'pho-06',
  'Position after the end of the picture',
  'CIPA',
  'GPS attributes, trailer-with-position.jpg',
  true,
  0,
  'Exact comparison',
  () => photo(5, 'trailer-with-position.jpg'),
);
add(
  'pho-07',
  'Little-endian',
  'CIPA',
  'GPS attributes, little-endian.jpg',
  '-12.4555, -118.6440',
  0,
  'Exact comparison',
  () => photo(6, 'little-endian.jpg'),
);
add(
  'pho-08',
  'A cut-off file is reported, not fatal',
  'CIPA',
  'GPS attributes, truncated.jpg',
  true,
  0,
  'Exact comparison',
  () => photo(7, 'truncated.jpg'),
);
add(
  'pho-09',
  'After cleaning, no file has a position',
  'CIPA',
  'GPS attributes, all ten',
  0,
  0,
  'Exact comparison',
  () => photo(8, 'all ten'),
);
add(
  'pho-10',
  'Cleaning keeps the picture and its turn',
  'CIPA',
  'GPS attributes, all readable',
  true,
  0,
  'Exact comparison',
  () => photo(9, 'all readable'),
);
groups.push({ id: 'sym', title: 'Sixteen planted fields', about: 'Sixteen planted fields', checks: [] });
add('sym-01', 'Detect recordNumber', 'SYM', 'Redacting data, recordNumber', true, 0, 'Exact comparison', () =>
  plant('recordNumber'),
);
add('sym-02', 'Detect eventDate', 'SYM', 'Redacting data, eventDate', true, 0, 'Exact comparison', () =>
  plant('eventDate'),
);
add(
  'sym-03',
  'Detect verbatimEventDate',
  'SYM',
  'Redacting data, verbatimEventDate',
  true,
  0,
  'Exact comparison',
  () => plant('verbatimEventDate'),
);
add('sym-04', 'Detect locality', 'SYM', 'Redacting data, locality', true, 0, 'Exact comparison', () =>
  plant('locality'),
);
add('sym-05', 'Detect locationID', 'SYM', 'Redacting data, locationID', true, 0, 'Exact comparison', () =>
  plant('locationID'),
);
add(
  'sym-06',
  'Detect decimalLatitude',
  'SYM',
  'Redacting data, decimalLatitude',
  true,
  0,
  'Exact comparison',
  () => plant('decimalLatitude'),
);
add(
  'sym-07',
  'Detect decimalLongitude',
  'SYM',
  'Redacting data, decimalLongitude',
  true,
  0,
  'Exact comparison',
  () => plant('decimalLongitude'),
);
add(
  'sym-08',
  'Detect verbatimCoordinates',
  'SYM',
  'Redacting data, verbatimCoordinates',
  true,
  0,
  'Exact comparison',
  () => plant('verbatimCoordinates'),
);
add(
  'sym-09',
  'Detect locationRemarks',
  'SYM',
  'Redacting data, locationRemarks',
  true,
  0,
  'Exact comparison',
  () => plant('locationRemarks'),
);
add(
  'sym-10',
  'Detect georeferenceRemarks',
  'SYM',
  'Redacting data, georeferenceRemarks',
  true,
  0,
  'Exact comparison',
  () => plant('georeferenceRemarks'),
);
add(
  'sym-11',
  'Detect geodeticDatum',
  'SYM',
  'Redacting data, geodeticDatum',
  true,
  0,
  'Exact comparison',
  () => plant('geodeticDatum'),
);
add(
  'sym-12',
  'Detect minimumElevationInMeters',
  'SYM',
  'Redacting data, minimumElevationInMeters',
  true,
  0,
  'Exact comparison',
  () => plant('minimumElevationInMeters'),
);
add(
  'sym-13',
  'Detect maximumElevationInMeters',
  'SYM',
  'Redacting data, maximumElevationInMeters',
  true,
  0,
  'Exact comparison',
  () => plant('maximumElevationInMeters'),
);
add(
  'sym-14',
  'Detect verbatimElevation',
  'SYM',
  'Redacting data, verbatimElevation',
  true,
  0,
  'Exact comparison',
  () => plant('verbatimElevation'),
);
add('sym-15', 'Detect habitat', 'SYM', 'Redacting data, habitat', true, 0, 'Exact comparison', () =>
  plant('habitat'),
);
add(
  'sym-16',
  'Detect associatedTaxa',
  'SYM',
  'Redacting data, associatedTaxa',
  true,
  0,
  'Exact comparison',
  () => plant('associatedTaxa'),
);
groups.push({ id: 'fmt', title: 'Formats and vocabulary', about: 'Formats and vocabulary', checks: [] });
add(
  'fmt-01',
  'Defaults of a Darwin Core Archive',
  'DWT',
  'attribute table',
  ',|\\n|"|utf-8|0',
  0,
  'Exact comparison',
  () => formats(0),
);
add(
  'fmt-02',
  'A default species applies to both rows',
  'DWT',
  'field element',
  2,
  0,
  'Exact comparison',
  () => formats(1),
);
add(
  'fmt-03',
  'Every tested treatment and reason IRI matches the draft vocabulary',
  'RASD',
  'vocabulary v0.3',
  0,
  0,
  'Exact comparison',
  () => formats(2),
);
add(
  'fmt-04',
  "The note has the draft's 16 columns in order",
  'RASD',
  'schema draft v0.2',
  'treatmentID,treatmentField,verbatimTreatmentReason,treatmentReason,treatmentReasonIRI,treatmentReasonSource,treatmentType,verbatimTreatmentType,treatmentTypeIRI,treatmentTypeSource,treatmentDescription,treatmentStartDate,treatmentEndDate,treatmentOrganization,treatmentOrganizationID,treatmentInEffect',
  0,
  'Exact comparison',
  () => formats(3),
);
add(
  'fmt-05',
  'SHA-256',
  'NIST',
  'one-block message abc',
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  0,
  'Exact comparison',
  () => formats(4),
);
add(
  'cam-01',
  'Observations in the trimmed example package',
  'CDP',
  'observations.csv',
  495,
  0,
  'Exact comparison',
  () => formats(5),
);
add(
  'cam-02',
  'All 12 polecat observations are tied to one deployment',
  'CDP',
  'observations.csv',
  1,
  0,
  'Exact comparison',
  () => formats(6),
);
add(
  'cam-03',
  'With the polecat blurred, the deployment gives it away in all 12',
  'CDP',
  'observations.csv, blurred for this test',
  12,
  0,
  'Exact comparison',
  () => formats(7),
);
add(
  'cam-04',
  'After plan 4 the package holds none, and the note counts 12',
  'CDP',
  'observations.csv, blurred for this test',
  '0 / 12',
  0,
  'Exact comparison',
  () => formats(8),
);
groups.push({
  id: 'com',
  title: 'Common species, places removed',
  about: 'Common species, places removed',
  checks: [],
});
add(
  'com-01',
  'middle of the square',
  'REPO',
  'holdout.py, n = 6,519',
  8217.7,
  0.05,
  'Reference rounded to the last printed digit',
  () => common(0, 6519),
);
add(
  'com-02',
  'nearest in time, same person, same day',
  'REPO',
  'holdout.py, n = 5,594',
  40.3,
  0.05,
  'Reference rounded to the last printed digit',
  () => common(1, 5594),
);
add(
  'com-03',
  'same person, same day',
  'REPO',
  'holdout.py, n = 5,594',
  199.6,
  0.05,
  'Reference rounded to the last printed digit',
  () => common(2, 5594),
);
add(
  'com-04',
  'same day, person withheld',
  'REPO',
  'holdout.py, n = 5,624',
  202.6,
  0.05,
  'Reference rounded to the last printed digit',
  () => common(3, 5624),
);
add(
  'com-05',
  'same person, same 30 days',
  'REPO',
  'holdout.py, n = 6,250',
  424.1,
  0.05,
  'Reference rounded to the last printed digit',
  () => common(4, 6250),
);
add(
  'com-06',
  'same 30 days, person withheld',
  'REPO',
  'holdout.py, n = 6,316',
  497.6,
  0.05,
  'Reference rounded to the last printed digit',
  () => common(5, 6316),
);
add(
  'com-07',
  'no link at all, middle of the open rows',
  'REPO',
  'holdout.py, n = 6,513',
  859.1,
  0.05,
  'Reference rounded to the last printed digit',
  () => common(6, 6513),
);
add(
  'com-08',
  'share of com-02 under 100 m',
  'REPO',
  'holdout.py, n = 5,594',
  0.6446,
  5e-5,
  'Reference rounded to the last printed digit',
  () => common(7, 5594),
);
groups.push({
  id: 'day',
  title: 'Small surveys and everyday spreadsheets',
  about: 'A handful of open rows, and dates and positions as people type them',
  checks: [],
});
add(
  'day-01',
  'Hidden rows sharing a site or event with one, two or three open rows, reported under that column',
  'REPO',
  'Invented surveys, src/proof/everyday.ts, 7 columns',
  shared.length * 3 * 2,
  0,
  'Exact comparison',
  () => sweep(false),
);
add(
  'day-02',
  'The same surveys with no link left after Cut the links',
  'REPO',
  'Invented surveys, src/proof/everyday.ts, 7 columns',
  shared.length * 3 * 2,
  0,
  'Exact comparison',
  () => sweep(true),
);
add(
  'day-03',
  'Ways of writing one date and time that lead to the same finding',
  'REPO',
  'Invented surveys, src/proof/everyday.ts, demo survey',
  spellings.length,
  0,
  'Exact comparison',
  dates,
);
add(
  'day-04',
  'Dates nobody could read are reported and stop the all-clear',
  'REPO',
  'Invented surveys, src/proof/everyday.ts, demo survey',
  'inconclusive, dates listed',
  0,
  'Exact comparison',
  undated,
);
add(
  'day-05',
  'Exact positions under other headings, side by side and apart, found and removed',
  'REPO',
  'Invented surveys, src/proof/everyday.ts',
  headings.length * 2,
  0,
  'Exact comparison',
  columns,
);
add(
  'day-06',
  'Coordinates as people write them in a note',
  'REPO',
  'Invented surveys, src/proof/everyday.ts',
  phrases.length,
  0,
  'Exact comparison',
  text,
);
add(
  'day-07',
  'Different places rounded once to one grid, mistaken for repeated blurs',
  'REPO',
  'Invented surveys, src/proof/everyday.ts',
  0,
  0,
  'Exact comparison',
  roundedOnce,
);
add(
  'day-08',
  'Uncertainty written as NA, 30 m, 15.5 km, ±20 and 1.234.567, in metres',
  'REPO',
  'Invented surveys, src/proof/everyday.ts',
  '0, 30, 15500, 20, 1234567',
  0,
  'Exact comparison',
  uncertainties,
);
add(
  'day-09',
  'A repair names every row that the copy published earlier still gives away, whatever the plot column is called',
  'REPO',
  'Invented surveys, src/proof/everyday.ts, 17 headings, 4 repairs, 3 kinds of older copy',
  plots.length * every.length * 3,
  0,
  'Exact comparison',
  () => republished({}) + republished({ open: false }) + republished({ ids: 'OLD' }),
);
add(
  'day-10',
  'A copy that was repaired before it was published raises no false alarm',
  'REPO',
  'Invented surveys, src/proof/everyday.ts, 17 headings',
  plots.length,
  0,
  'Exact comparison',
  withheld,
);
groups.push({ id: 'own', title: 'The tool against itself', about: 'The tool against itself', checks: [] });
add(
  'own-01',
  'Files with nothing planted raise no link finding',
  'REPO',
  'Seeds 101 and 202 or demo',
  0,
  0,
  'Exact comparison',
  () => own(0),
);
add(
  'own-02',
  'A planted station number is found by some detector in every hidden row',
  'REPO',
  'Seeds 101 and 202',
  'all',
  0,
  'Exact comparison',
  () => own(1),
);
add(
  'own-03',
  'After plan 1 the tool finds no link in its own output',
  'REPO',
  'Seeds 101 and 202 or demo',
  0,
  0,
  'Exact comparison',
  () => own(2),
);
add(
  'own-04',
  'The same input and salt give the same bytes',
  'REPO',
  'Seeds 101 and 202',
  true,
  0,
  'Exact comparison',
  () => own(3),
);
add(
  'own-05',
  'The demo with everything on',
  'REPO',
  'Seeds 101 and 202 or demo',
  '30 / 90',
  0,
  'Exact comparison',
  () => own(4),
);
add(
  'own-06',
  'The demo after the repair',
  'REPO',
  'Seeds 101 and 202 or demo',
  'no-leak-found',
  0,
  'Exact comparison',
  () => own(5),
);
add(
  'own-07',
  'No coordinate pair detected in the demo summary or its reports without an original',
  'REPO',
  'Seeds 101 and 202 or demo',
  0,
  0,
  'Exact comparison',
  () => own(6),
);
